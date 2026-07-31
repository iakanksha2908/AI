import { Jellyfish } from "./jellyfish.js";
import { PlanktonField, CursorWake } from "./particles.js";
import { rand, lerp, clamp } from "./physics.js";

const canvas = document.getElementById("ocean");
const ctx = canvas.getContext("2d", { alpha: false });
const countEl = document.getElementById("count");
const currentSlider = document.getElementById("current-slider");
const glowSlider = document.getElementById("glow-slider");
const spawnBtn = document.getElementById("spawn-btn");
const pulseBtn = document.getElementById("pulse-btn");

const world = {
  width: 0,
  height: 0,
  current: { x: 0, y: 0 },
  pointer: { x: 0, y: 0, active: false, down: false },
  glow: 0.7,
  currentStrength: 0.35,
};

const jellies = [];
let plankton;
let wake;
let dpr = 1;
let last = performance.now();
let currentAngle = rand(0, Math.PI * 2);
let reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  world.width = window.innerWidth;
  world.height = window.innerHeight;
  canvas.width = Math.floor(world.width * dpr);
  canvas.height = Math.floor(world.height * dpr);
  canvas.style.width = `${world.width}px`;
  canvas.style.height = `${world.height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (!plankton) {
    plankton = new PlanktonField(world.width, world.height, 140);
    wake = new CursorWake();
  } else {
    plankton.resize(world.width, world.height);
  }
}

function spawnJelly(x, y, size) {
  const px = x ?? rand(world.width * 0.2, world.width * 0.8);
  const py = y ?? rand(world.height * 0.15, world.height * 0.55);
  jellies.push(new Jellyfish(px, py, { size: size ?? rand(0.75, 1.4) }));
  if (jellies.length > 12) jellies.shift();
  updateCount();
}

function updateCount() {
  const n = jellies.length;
  countEl.textContent = `${n} ${n === 1 ? "jelly" : "jellies"}`;
}

function pulseAll() {
  for (const j of jellies) j.triggerPulse();
}

function drawBackground(t) {
  const g = ctx.createLinearGradient(0, 0, 0, world.height);
  g.addColorStop(0, "#0b2740");
  g.addColorStop(0.45, "#071828");
  g.addColorStop(1, "#030a12");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, world.width, world.height);

  // Slow god-rays
  const rayShift = Math.sin(t * 0.00015) * 40;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 5; i++) {
    const x = world.width * (0.15 + i * 0.18) + rayShift * (i % 2 === 0 ? 1 : -1);
    const ray = ctx.createLinearGradient(x, 0, x + 80, world.height);
    ray.addColorStop(0, "rgba(126,240,216,0.045)");
    ray.addColorStop(0.5, "rgba(46,196,182,0.02)");
    ray.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(x - 30, 0);
    ctx.lineTo(x + 50, 0);
    ctx.lineTo(x + 140, world.height);
    ctx.lineTo(x - 90, world.height);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawPointer() {
  if (!world.pointer.active) return;
  const { x, y, down } = world.pointer;
  const r = down ? 22 : 12;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.5);
  g.addColorStop(0, `rgba(216,255,244,${down ? 0.55 : 0.35})`);
  g.addColorStop(0.4, "rgba(126,240,216,0.18)");
  g.addColorStop(1, "rgba(126,240,216,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.strokeStyle = "rgba(216,255,244,0.65)";
  ctx.lineWidth = 1.2;
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.stroke();
}

function frame(now) {
  const rawDt = (now - last) / 1000;
  const dt = clamp(rawDt, 0.001, 0.033);
  last = now;

  world.glow = Number(glowSlider.value) / 100;
  world.currentStrength = Number(currentSlider.value) / 100;

  if (!reducedMotion) {
    currentAngle += dt * 0.15;
  }
  world.current.x = Math.cos(currentAngle) * 0.04 * world.currentStrength;
  world.current.y = Math.sin(currentAngle * 0.7) * 0.015 * world.currentStrength;

  drawBackground(now);

  plankton.update(dt, world.current);
  plankton.draw(ctx, world.glow);

  wake.update(dt);
  wake.draw(ctx);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const jelly of jellies) {
    jelly.update(dt, world);
    jelly.draw(ctx, world.glow);
  }
  ctx.restore();

  // Soft bloom pass: redraw faint larger copies
  if (world.glow > 0.4) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.12 * world.glow;
    for (const jelly of jellies) {
      ctx.save();
      ctx.translate(jelly.center.x, jelly.center.y);
      ctx.scale(1.08, 1.08);
      ctx.translate(-jelly.center.x, -jelly.center.y);
      jelly.draw(ctx, world.glow * 0.6);
      ctx.restore();
    }
    ctx.restore();
  }

  drawPointer();
  requestAnimationFrame(frame);
}

function pointerFromEvent(e) {
  if (e.touches && e.touches[0]) {
    return { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
  return { x: e.clientX, y: e.clientY };
}

function onPointerMove(e) {
  const p = pointerFromEvent(e);
  world.pointer.x = p.x;
  world.pointer.y = p.y;
  world.pointer.active = true;
  wake.push(p.x, p.y, world.pointer.down);
}

function onPointerDown(e) {
  // Ignore UI controls
  if (e.target.closest(".brand, .hud, .credit")) return;
  const p = pointerFromEvent(e);
  world.pointer.x = p.x;
  world.pointer.y = p.y;
  world.pointer.active = true;
  world.pointer.down = true;
  wake.push(p.x, p.y, true);

  // Double-tap / shift-click spawns near cursor
  if (e.shiftKey || (e.detail && e.detail >= 2)) {
    spawnJelly(p.x, p.y - 40, rand(0.7, 1.2));
  }
}

function onPointerUp() {
  world.pointer.down = false;
}

function onPointerLeave() {
  world.pointer.active = false;
  world.pointer.down = false;
}

window.addEventListener("resize", resize);
window.addEventListener("mousemove", onPointerMove, { passive: true });
window.addEventListener("mousedown", onPointerDown);
window.addEventListener("mouseup", onPointerUp);
window.addEventListener("mouseleave", onPointerLeave);
window.addEventListener("touchstart", onPointerDown, { passive: true });
window.addEventListener("touchmove", onPointerMove, { passive: true });
window.addEventListener("touchend", onPointerUp);
window.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    pulseAll();
  } else if (e.key === "n" || e.key === "N") {
    spawnJelly();
  }
});

spawnBtn.addEventListener("click", () => spawnJelly());
pulseBtn.addEventListener("click", () => pulseAll());

resize();

// Opening school — staggered sizes across the canvas
const intro = [
  [0.3, 0.35, 1.15],
  [0.55, 0.28, 0.9],
  [0.72, 0.48, 1.3],
  [0.42, 0.58, 0.75],
];
for (const [nx, ny, size] of intro) {
  spawnJelly(world.width * nx, world.height * ny, size);
}

requestAnimationFrame(frame);
