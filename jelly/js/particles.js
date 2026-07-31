import { rand, clamp } from "./physics.js";

/** Floating plankton / bioluminescent motes in the water column. */
export class PlanktonField {
  constructor(width, height, count = 120) {
    this.width = width;
    this.height = height;
    this.particles = [];
    for (let i = 0; i < count; i++) {
      this.particles.push(this.#spawn(true));
    }
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  #spawn(randomY = false) {
    return {
      x: rand(0, this.width),
      y: randomY ? rand(0, this.height) : this.height + rand(10, 80),
      r: rand(0.6, 2.4),
      vx: rand(-0.08, 0.08),
      vy: rand(-0.25, -0.05),
      phase: rand(0, Math.PI * 2),
      twinkle: rand(0.6, 1.4),
      hue: Math.random() > 0.75 ? "amber" : "aqua",
    };
  }

  update(dt, current) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.phase += dt * p.twinkle;
      p.x += (p.vx + current.x * 8) * dt * 60;
      p.y += (p.vy + current.y * 4) * dt * 60;
      p.x += Math.sin(p.phase) * 0.15;

      if (p.y < -20 || p.x < -40 || p.x > this.width + 40) {
        this.particles[i] = this.#spawn(false);
        if (Math.random() > 0.5) {
          this.particles[i].y = rand(0, this.height);
          this.particles[i].x = Math.random() > 0.5 ? -10 : this.width + 10;
        }
      }
    }
  }

  draw(ctx, glow) {
    for (const p of this.particles) {
      const flicker = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(p.phase * 2));
      const color =
        p.hue === "amber"
          ? `rgba(255,200,87,${0.35 * flicker * glow})`
          : `rgba(126,240,216,${0.4 * flicker * glow})`;
      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();

      if (flicker > 0.85) {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5);
        g.addColorStop(0, color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/** Cursor wake — soft glowing current following the pointer. */
export class CursorWake {
  constructor() {
    this.points = [];
  }

  push(x, y, down) {
    this.points.push({
      x,
      y,
      life: 1,
      r: down ? 28 : 16,
    });
    if (this.points.length > 40) this.points.shift();
  }

  update(dt) {
    for (let i = this.points.length - 1; i >= 0; i--) {
      this.points[i].life -= dt * 1.8;
      this.points[i].r *= 1.01;
      if (this.points[i].life <= 0) this.points.splice(i, 1);
    }
  }

  draw(ctx) {
    for (const p of this.points) {
      const a = clamp(p.life * 0.22, 0, 0.35);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      g.addColorStop(0, `rgba(126,240,216,${a})`);
      g.addColorStop(1, "rgba(126,240,216,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
