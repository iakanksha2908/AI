import { Particle, Constraint, lerp, rand, swimPulse, clamp } from "./physics.js";

const PALETTES = [
  { bell: "#b8fff3", core: "#5eead4", gonad: "#fde68a", arm: "#99f6e4", fringe: "#ecfeff" },
  { bell: "#dbeafe", core: "#7dd3fc", gonad: "#fbcfe8", arm: "#c4b5fd", fringe: "#f0f9ff" },
  { bell: "#ffe4e6", core: "#fda4af", gonad: "#fde68a", arm: "#fbcfe8", fringe: "#fff1f2" },
  { bell: "#dcfce7", core: "#6ee7b7", gonad: "#fef08a", arm: "#a7f3d0", fringe: "#f0fdf4" },
];

/**
 * Organic jellyfish: procedural soft dome + Verlet tentacle chains.
 * The physics skeleton is never drawn — only filled soft shapes.
 */
export class Jellyfish {
  constructor(x, y, options = {}) {
    this.size = options.size ?? rand(0.8, 1.45);
    this.palette = options.palette ?? PALETTES[(Math.random() * PALETTES.length) | 0];
    this.glow = options.glow ?? rand(0.7, 1);
    this.phase = Math.random();
    this.pulseRate = rand(0.2, 0.38);
    this.thrustBoost = 0;
    this.age = 0;
    this.hueShift = rand(0, Math.PI * 2);

    this.bellW = 52 * this.size;
    this.bellH = 34 * this.size;

    this.body = new Particle(x, y, { mass: 3 * this.size });
    this.constraints = [];
    this.tentacles = [];
    this.oralArms = [];
    this.trail = [];

    this.#buildTentacles();
    this.#buildOralArms();
  }

  #buildTentacles() {
    const count = Math.round(rand(14, 20));
    for (let t = 0; t < count; t++) {
      const u = t / (count - 1);
      // Spread across underside of bell
      const attachX = (u - 0.5) * this.bellW * 1.55;
      const long = t % 4 !== 0;
      const len = long
        ? Math.round(18 + this.size * 14 + rand(0, 8))
        : Math.round(6 + this.size * 4);
      const spacing = (long ? 5.8 : 4.2) * this.size;

      const root = new Particle(
        this.body.x + attachX,
        this.body.y + this.bellH * 0.35,
        { mass: 0.5 }
      );
      // Soft hitch to body — solved each frame by repositioning root, not drawn
      const chain = [root];
      for (let i = 1; i < len; i++) {
        const p = new Particle(root.x, root.y + i * spacing, {
          mass: 0.25 + i * 0.012,
        });
        chain.push(p);
        this.constraints.push(
          new Constraint(chain[i - 1], p, spacing, 0.68 - Math.min(0.3, i * 0.01))
        );
        if (i > 1) {
          this.constraints.push(
            new Constraint(chain[i - 2], p, spacing * 1.95, 0.05)
          );
        }
      }

      this.tentacles.push({
        chain,
        attachX,
        long,
        width: (long ? 1.5 : 2.1) * this.size * rand(0.85, 1.2),
        sway: rand(0, Math.PI * 2),
      });
    }
  }

  #buildOralArms() {
    for (let t = 0; t < 4; t++) {
      const angle = (t / 4) * Math.PI * 2 + Math.PI / 4;
      const len = Math.round(11 + this.size * 7);
      const spacing = 7.2 * this.size;
      const ox = Math.cos(angle) * this.bellW * 0.12;
      const root = new Particle(
        this.body.x + ox,
        this.body.y + this.bellH * 0.2,
        { mass: 0.7 }
      );
      const chain = [root];
      for (let i = 1; i < len; i++) {
        const p = new Particle(root.x + ox * 0.1 * i, root.y + i * spacing, {
          mass: 0.45,
        });
        chain.push(p);
        this.constraints.push(new Constraint(chain[i - 1], p, spacing, 0.52));
        if (i > 1) {
          this.constraints.push(
            new Constraint(chain[i - 2], p, spacing * 1.9, 0.06)
          );
        }
      }
      this.oralArms.push({ chain, ox, angle });
    }
  }

  get contraction() {
    return swimPulse(this.phase);
  }

  triggerPulse() {
    this.thrustBoost = 1;
    this.phase = 0;
  }

  update(dt, world) {
    this.age += dt;
    this.phase += dt * this.pulseRate * (1 + this.thrustBoost * 0.85);
    this.thrustBoost = Math.max(0, this.thrustBoost - dt * 0.85);

    const pulse = this.contraction;
    const thrust = pulse * (0.16 + this.thrustBoost * 0.2) * this.size;
    const targetY = world.height * (0.3 + 0.12 * Math.sin(this.hueShift));
    const depthErr = (this.body.y - targetY) / world.height;
    const buoyancy = -0.032 * this.size - depthErr * 0.06;
    const drift = Math.sin(this.age * 0.32 + this.hueShift) * 0.014;

    this.body.applyForce(
      drift + world.current.x * 0.03,
      buoyancy - thrust + world.current.y * 0.02
    );

    if (world.pointer.active) {
      const dx = world.pointer.x - this.body.x;
      const dy = world.pointer.y - this.body.y;
      const d = Math.hypot(dx, dy) || 1;
      const strength = clamp(260 / d, 0, 0.11) * (world.pointer.down ? 1.8 : 0.5);
      this.body.applyForce((dx / d) * strength, (dy / d) * strength);
    }

    this.body.integrate(dt * 60, 0.99);

    // Keep tentacle roots glued under the animated bell
    const bellW = this.bellW * (1 - pulse * 0.28);
    const bellH = this.bellH * (1 + pulse * 0.2);
    for (const t of this.tentacles) {
      const root = t.chain[0];
      root.x = this.body.x + t.attachX * (bellW / this.bellW);
      root.y = this.body.y + bellH * 0.42;
      root.ox = root.x;
      root.oy = root.y;
      root.pinned = true;
    }
    for (const arm of this.oralArms) {
      const root = arm.chain[0];
      root.x = this.body.x + arm.ox * (1 - pulse * 0.15);
      root.y = this.body.y + bellH * 0.25;
      root.ox = root.x;
      root.oy = root.y;
      root.pinned = true;
    }

    // Forces on free tentacle particles
    for (const t of this.tentacles) {
      for (let i = 1; i < t.chain.length; i++) {
        const p = t.chain[i];
        const depth = i / t.chain.length;
        p.applyForce(
          world.current.x * (0.014 + depth * 0.022) +
            Math.sin(this.age * 1.3 + t.sway + i * 0.3) * 0.006,
          0.014 * depth + world.current.y * 0.01
        );

        if (world.pointer.active) {
          const tdx = world.pointer.x - p.x;
          const tdy = world.pointer.y - p.y;
          const td = Math.hypot(tdx, tdy) || 1;
          if (td < 180) {
            const s = (1 - td / 180) * 0.04;
            p.applyForce(-tdy * s * 0.02, tdx * s * 0.02);
          }
        }
      }
    }

    for (const arm of this.oralArms) {
      for (let i = 1; i < arm.chain.length; i++) {
        const p = arm.chain[i];
        p.applyForce(
          world.current.x * 0.016 + Math.sin(this.age * 0.85 + arm.angle + i * 0.4) * 0.005,
          0.012 + world.current.y * 0.01
        );
      }
    }

    for (const t of this.tentacles) {
      for (let i = 1; i < t.chain.length; i++) t.chain[i].integrate(dt * 60, 0.985);
    }
    for (const arm of this.oralArms) {
      for (let i = 1; i < arm.chain.length; i++) arm.chain[i].integrate(dt * 60, 0.985);
    }

    for (let k = 0; k < 5; k++) {
      for (const c of this.constraints) c.solve();
      // Re-pin roots after solve
      for (const t of this.tentacles) {
        const root = t.chain[0];
        root.x = this.body.x + t.attachX * (bellW / this.bellW);
        root.y = this.body.y + bellH * 0.42;
      }
      for (const arm of this.oralArms) {
        const root = arm.chain[0];
        root.x = this.body.x + arm.ox * (1 - pulse * 0.15);
        root.y = this.body.y + bellH * 0.25;
      }
    }

    // Soft bounds on body
    const m = 60;
    if (this.body.x < m) this.body.x += (m - this.body.x) * 0.08;
    if (this.body.x > world.width - m) this.body.x -= (this.body.x - (world.width - m)) * 0.08;
    if (this.body.y < m) this.body.y += (m - this.body.y) * 0.1;
    if (this.body.y > world.height - m) {
      this.body.y -= (this.body.y - (world.height - m)) * 0.08;
      this.body.applyForce(0, -0.06);
    }

    if (pulse > 0.45 || Math.random() < 0.05) {
      this.trail.push({
        x: this.body.x + rand(-12, 12),
        y: this.body.y + bellH * 0.3 + rand(0, 10),
        life: 1,
        r: rand(2, 5) * this.size,
        color: Math.random() > 0.5 ? this.palette.gonad : this.palette.bell,
      });
    }
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= dt * 0.6;
      this.trail[i].y += dt * 8;
      if (this.trail[i].life <= 0) this.trail.splice(i, 1);
    }

    this._bellW = bellW;
    this._bellH = bellH;
  }

  #drawDome(ctx, g, pulse) {
    const cx = this.body.x;
    const cy = this.body.y;
    const bw = this._bellW ?? this.bellW;
    const bh = this._bellH ?? this.bellH;

    // Outer aura
    ctx.globalCompositeOperation = "lighter";
    const aura = ctx.createRadialGradient(cx, cy, bw * 0.15, cx, cy, bw * 2.6);
    aura.addColorStop(0, hexAlpha(this.palette.core, 0.3 * g * (0.5 + pulse * 0.5)));
    aura.addColorStop(0.5, hexAlpha(this.palette.bell, 0.1 * g));
    aura.addColorStop(1, hexAlpha(this.palette.bell, 0));
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, bw * 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Umbrella silhouette: upper dome + softly scalloped underside
    ctx.globalCompositeOperation = "source-over";
    ctx.beginPath();
    ctx.moveTo(cx - bw, cy);
    ctx.bezierCurveTo(
      cx - bw * 0.98,
      cy - bh * 1.35,
      cx + bw * 0.98,
      cy - bh * 1.35,
      cx + bw,
      cy
    );
    // Gentle underside curve (not a hard chord)
    const scallops = 7;
    for (let i = 0; i <= scallops; i++) {
      const u = i / scallops;
      const x = cx + bw - u * bw * 2;
      const wave = Math.sin(u * Math.PI * 3) * bh * 0.06 * (1 - pulse * 0.4);
      const y = cy + Math.sin(u * Math.PI) * bh * 0.22 + wave;
      if (i === 0) ctx.lineTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();

    const body = ctx.createRadialGradient(
      cx,
      cy - bh * 0.45,
      2,
      cx,
      cy + bh * 0.1,
      bw * 1.05
    );
    body.addColorStop(0, hexAlpha("#ffffff", 0.55 * g));
    body.addColorStop(0.25, hexAlpha(this.palette.bell, 0.62 * g));
    body.addColorStop(0.55, hexAlpha(this.palette.core, 0.38 * g));
    body.addColorStop(0.82, hexAlpha(this.palette.arm, 0.18 * g));
    body.addColorStop(1, hexAlpha(this.palette.bell, 0.04));
    ctx.fillStyle = body;
    ctx.fill();

    // Soft rim light — very diffuse, single pass
    ctx.globalCompositeOperation = "lighter";
    ctx.beginPath();
    ctx.moveTo(cx - bw, cy);
    ctx.bezierCurveTo(
      cx - bw * 0.98,
      cy - bh * 1.35,
      cx + bw * 0.98,
      cy - bh * 1.35,
      cx + bw,
      cy
    );
    ctx.strokeStyle = hexAlpha(this.palette.fringe, 0.14 * g);
    ctx.lineWidth = 12 * this.size;
    ctx.lineCap = "round";
    ctx.stroke();

    // Top sheen
    const sheen = ctx.createRadialGradient(
      cx - bw * 0.15,
      cy - bh * 0.55,
      0,
      cx,
      cy - bh * 0.2,
      bw * 0.65
    );
    sheen.addColorStop(0, hexAlpha("#ffffff", 0.28 * g));
    sheen.addColorStop(1, hexAlpha("#ffffff", 0));
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.ellipse(cx, cy - bh * 0.35, bw * 0.55, bh * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Four diffuse gonad glows
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const lx = cx + Math.cos(a) * bw * 0.28;
      const ly = cy - bh * 0.05 + Math.sin(a) * bh * 0.18;
      const lobe = ctx.createRadialGradient(lx, ly, 0, lx, ly, 20 * this.size);
      lobe.addColorStop(0, hexAlpha(this.palette.gonad, (0.28 + pulse * 0.3) * g));
      lobe.addColorStop(0.55, hexAlpha(this.palette.core, 0.08 * g));
      lobe.addColorStop(1, hexAlpha(this.palette.gonad, 0));
      ctx.fillStyle = lobe;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 14 * this.size, 10 * this.size, a, 0, Math.PI * 2);
      ctx.fill();
    }

    // Underside depth
    ctx.globalCompositeOperation = "source-over";
    const shade = ctx.createRadialGradient(cx, cy + bh * 0.15, 0, cx, cy, bw);
    shade.addColorStop(0, "rgba(2, 10, 18, 0.16)");
    shade.addColorStop(1, "rgba(2, 10, 18, 0)");
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.ellipse(cx, cy + bh * 0.05, bw * 0.85, bh * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  #ribbon(ctx, chain, halfW, fill) {
    if (chain.length < 2) return;
    const left = [];
    const right = [];
    for (let i = 0; i < chain.length; i++) {
      const p = chain[i];
      const prev = chain[Math.max(0, i - 1)];
      const next = chain[Math.min(chain.length - 1, i + 1)];
      let dx = next.x - prev.x;
      let dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const taper = Math.pow(1 - i / (chain.length - 1), 0.7);
      const w = halfW * (0.3 + 0.7 * taper);
      left.push({ x: p.x - dy * w, y: p.y + dx * w });
      right.push({ x: p.x + dy * w, y: p.y - dx * w });
    }

    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < left.length; i++) {
      const a = left[i - 1];
      const b = left[i];
      ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    ctx.lineTo(right[right.length - 1].x, right[right.length - 1].y);
    for (let i = right.length - 2; i >= 0; i--) {
      const a = right[i + 1];
      const b = right[i];
      ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  #softCurve(ctx, chain, width, color, alpha) {
    if (chain.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(chain[0].x, chain[0].y);
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1];
      const b = chain[i];
      ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    ctx.strokeStyle = hexAlpha(color, alpha);
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  draw(ctx, glowStrength) {
    const pulse = this.contraction;
    const g = this.glow * glowStrength;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // Tentacles behind the bell
    for (const t of this.tentacles) {
      if (!t.long) continue;
      this.#ribbon(ctx, t.chain, t.width * 1.2, hexAlpha(this.palette.fringe, 0.16 * g));
      this.#softCurve(
        ctx,
        t.chain,
        Math.max(0.8, t.width * 0.4),
        this.palette.bell,
        0.18 * g * (0.5 + pulse * 0.5)
      );
    }

    for (const arm of this.oralArms) {
      this.#ribbon(ctx, arm.chain, 7 * this.size, hexAlpha(this.palette.arm, 0.14 * g));
      this.#ribbon(
        ctx,
        arm.chain,
        3 * this.size,
        hexAlpha(this.palette.core, 0.1 * g * (0.4 + pulse * 0.6))
      );
    }

    for (const t of this.tentacles) {
      if (t.long) continue;
      this.#ribbon(ctx, t.chain, t.width * 1.1, hexAlpha(this.palette.fringe, 0.2 * g));
    }

    // Procedural dome on top — hides all attachment structure
    this.#drawDome(ctx, g, pulse);

    // Trail motes
    ctx.globalCompositeOperation = "lighter";
    for (const mote of this.trail) {
      const mg = ctx.createRadialGradient(mote.x, mote.y, 0, mote.x, mote.y, mote.r * 3);
      mg.addColorStop(0, hexAlpha(mote.color, mote.life * 0.4 * g));
      mg.addColorStop(1, hexAlpha(mote.color, 0));
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mote.x, mote.y, mote.r * 3 * mote.life, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

function hexAlpha(hex, a) {
  const n = hex.replace("#", "");
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${clamp(a, 0, 1)})`;
}
