import { Particle, Constraint, lerp, rand, swimPulse, clamp } from "./physics.js";

const PALETTES = [
  { bell: "#7ef0d8", core: "#2ec4b6", tip: "#ffc857", accent: "#ff7a6e" },
  { bell: "#9ad7ff", core: "#4f8cff", tip: "#c9a7ff", accent: "#7ef0d8" },
  { bell: "#ffb4a8", core: "#ff7a6e", tip: "#ffc857", accent: "#7ef0d8" },
  { bell: "#b8fff0", core: "#3dd6c6", tip: "#ffe08a", accent: "#ff9ecd" },
];

export class Jellyfish {
  constructor(x, y, options = {}) {
    this.size = options.size ?? rand(0.7, 1.35);
    this.palette = options.palette ?? PALETTES[(Math.random() * PALETTES.length) | 0];
    this.glow = options.glow ?? rand(0.55, 1);
    this.phase = Math.random();
    this.pulseRate = rand(0.28, 0.48);
    this.thrustBoost = 0;
    this.alive = true;
    this.age = 0;
    this.hueShift = rand(0, Math.PI * 2);

    this.bellRadiusX = 38 * this.size;
    this.bellRadiusY = 28 * this.size;
    this.segments = 16;
    this.tentacleCount = Math.round(rand(8, 14));
    this.oralArmCount = Math.round(rand(3, 5));

    this.center = new Particle(x, y, { mass: 2.2 * this.size });
    this.rim = [];
    this.constraints = [];
    this.tentacles = [];
    this.oralArms = [];
    this.trail = [];

    this.#buildBell(x, y);
    this.#buildTentacles();
    this.#buildOralArms();
  }

  #buildBell(x, y) {
    for (let i = 0; i < this.segments; i++) {
      const a = (i / this.segments) * Math.PI * 2 - Math.PI / 2;
      const px = x + Math.cos(a) * this.bellRadiusX;
      const py = y + Math.sin(a) * this.bellRadiusY * 0.85;
      const p = new Particle(px, py, { mass: 0.9 });
      this.rim.push(p);
      this.constraints.push(new Constraint(this.center, p, null, 0.42));
    }

    for (let i = 0; i < this.segments; i++) {
      const a = this.rim[i];
      const b = this.rim[(i + 1) % this.segments];
      this.constraints.push(new Constraint(a, b, null, 0.62));
      const c = this.rim[(i + 2) % this.segments];
      this.constraints.push(new Constraint(a, c, null, 0.18));
    }
  }

  #buildTentacles() {
    const len = Math.round(14 + this.size * 10);
    for (let t = 0; t < this.tentacleCount; t++) {
      const rimIndex = Math.floor((t / this.tentacleCount) * this.segments);
      // Prefer lower half of the bell for tentacles
      const biased =
        (rimIndex + Math.floor(this.segments * 0.35)) % this.segments;
      const anchor = this.rim[biased];
      const chain = [anchor];
      const spacing = 7 * this.size * rand(0.85, 1.15);

      for (let i = 1; i < len; i++) {
        const p = new Particle(anchor.x, anchor.y + i * spacing, {
          mass: 0.35 + i * 0.02,
        });
        chain.push(p);
        this.constraints.push(
          new Constraint(chain[i - 1], p, spacing, 0.55 - i * 0.01)
        );
        if (i > 1) {
          this.constraints.push(
            new Constraint(chain[i - 2], p, spacing * 1.85, 0.08)
          );
        }
      }
      this.tentacles.push(chain);
    }
  }

  #buildOralArms() {
    const len = Math.round(10 + this.size * 6);
    for (let t = 0; t < this.oralArmCount; t++) {
      const angle = ((t + 0.5) / this.oralArmCount) * Math.PI - Math.PI / 2;
      const ax = this.center.x + Math.cos(angle) * this.bellRadiusX * 0.25;
      const ay = this.center.y + this.bellRadiusY * 0.35;
      const root = new Particle(ax, ay, { mass: 0.8 });
      this.constraints.push(new Constraint(this.center, root, null, 0.5));

      const chain = [root];
      const spacing = 8 * this.size;
      for (let i = 1; i < len; i++) {
        const p = new Particle(ax, ay + i * spacing, { mass: 0.55 });
        chain.push(p);
        this.constraints.push(new Constraint(chain[i - 1], p, spacing, 0.48));
      }
      this.oralArms.push(chain);
    }
  }

  get contraction() {
    return swimPulse(this.phase);
  }

  triggerPulse() {
    this.thrustBoost = 1;
    this.phase = 0;
  }

  #allParticles() {
    const list = [this.center, ...this.rim];
    for (const chain of this.tentacles) {
      for (let i = 1; i < chain.length; i++) list.push(chain[i]);
    }
    for (const chain of this.oralArms) {
      for (const p of chain) list.push(p);
    }
    return list;
  }

  update(dt, world) {
    this.age += dt;
    this.phase += dt * this.pulseRate * (1 + this.thrustBoost * 0.8);
    this.thrustBoost = Math.max(0, this.thrustBoost - dt * 0.85);

    const pulse = this.contraction;
    const restRX = this.bellRadiusX;
    const restRY = this.bellRadiusY;
    const contract = 1 - pulse * 0.28;
    const elongate = 1 + pulse * 0.18;

    // Retarget rim springs for swim morph
    for (let i = 0; i < this.segments; i++) {
      const a = (i / this.segments) * Math.PI * 2 - Math.PI / 2;
      const targetLen =
        Math.hypot(Math.cos(a) * restRX * contract, Math.sin(a) * restRY * elongate) *
        (0.92 + 0.08 * Math.sin(this.age * 1.3 + i));
      // first N constraints are center->rim
      this.constraints[i].length = targetLen;
    }

    // Buoyancy + swim thrust on center / rim
    const thrust = pulse * (0.12 + this.thrustBoost * 0.16) * this.size;
    const targetY = world.height * (0.28 + 0.12 * Math.sin(this.hueShift));
    const depthErr = (this.center.y - targetY) / world.height;
    const buoyancy = -0.028 * this.size - depthErr * 0.05;
    const drift = Math.sin(this.age * 0.4 + this.hueShift) * 0.01;

    this.center.applyForce(
      drift + world.current.x * 0.025,
      buoyancy - thrust + world.current.y * 0.02
    );

    for (const p of this.rim) {
      p.applyForce(
        world.current.x * 0.018 + rand(-0.002, 0.002),
        buoyancy * 0.7 - thrust * 0.65 + world.current.y * 0.015
      );
    }

    // Mouse / pointer attraction
    if (world.pointer.active) {
      const dx = world.pointer.x - this.center.x;
      const dy = world.pointer.y - this.center.y;
      const d = Math.hypot(dx, dy) || 1;
      const strength = clamp(220 / d, 0, 0.09) * (world.pointer.down ? 1.6 : 0.55);
      this.center.applyForce((dx / d) * strength, (dy / d) * strength);

      // Local water swirl on nearby tentacles
      for (const chain of this.tentacles) {
        for (let i = 2; i < chain.length; i++) {
          const p = chain[i];
          const tdx = world.pointer.x - p.x;
          const tdy = world.pointer.y - p.y;
          const td = Math.hypot(tdx, tdy) || 1;
          if (td < 160) {
            const s = (1 - td / 160) * 0.03;
            p.applyForce(-tdy * s * 0.02, tdx * s * 0.02);
          }
        }
      }
    }

    // Gentle drag / gravity on tentacles for trailing motion
    for (const chain of this.tentacles) {
      for (let i = 1; i < chain.length; i++) {
        const p = chain[i];
        const depth = i / chain.length;
        p.applyForce(
          world.current.x * (0.01 + depth * 0.02) + Math.sin(this.age * 1.5 + i) * 0.004,
          0.01 * depth + world.current.y * 0.01
        );
      }
    }

    for (const chain of this.oralArms) {
      for (let i = 1; i < chain.length; i++) {
        const p = chain[i];
        p.applyForce(
          world.current.x * 0.012 + Math.sin(this.age + i * 0.4) * 0.003,
          0.008 + world.current.y * 0.01
        );
      }
    }

    const particles = this.#allParticles();
    const damping = 0.985;
    for (const p of particles) {
      p.integrate(dt * 60, damping);
    }

    // Constraint solver iterations
    for (let k = 0; k < 4; k++) {
      for (const c of this.constraints) c.solve();
    }

    // Soft world bounds
    const margin = 40;
    for (const p of particles) {
      if (p.x < margin) p.x += (margin - p.x) * 0.05;
      if (p.x > world.width - margin) p.x -= (p.x - (world.width - margin)) * 0.05;
      if (p.y < margin) p.y += (margin - p.y) * 0.08;
      if (p.y > world.height - margin) {
        p.y -= (p.y - (world.height - margin)) * 0.06;
        this.center.applyForce(0, -0.04);
      }
    }

    // Bioluminescent trail
    if (pulse > 0.55 || Math.random() < 0.08) {
      this.trail.push({
        x: this.center.x + rand(-8, 8),
        y: this.center.y + rand(4, 18),
        life: 1,
        r: rand(1.2, 3.5) * this.size,
        color: Math.random() > 0.7 ? this.palette.tip : this.palette.bell,
      });
    }
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= dt * 0.7;
      this.trail[i].y += dt * 12;
      if (this.trail[i].life <= 0) this.trail.splice(i, 1);
    }
  }

  draw(ctx, glowStrength) {
    const pulse = this.contraction;
    const g = this.glow * glowStrength;
    const alpha = 0.45 + pulse * 0.4;

    ctx.save();

    // Soft bloom under body
    ctx.globalCompositeOperation = "lighter";
    const grd = ctx.createRadialGradient(
      this.center.x,
      this.center.y,
      4,
      this.center.x,
      this.center.y,
      this.bellRadiusX * 2.8
    );
    grd.addColorStop(0, hexAlpha(this.palette.core, 0.42 * g * alpha));
    grd.addColorStop(0.4, hexAlpha(this.palette.bell, 0.16 * g));
    grd.addColorStop(1, hexAlpha(this.palette.bell, 0));
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(this.center.x, this.center.y, this.bellRadiusX * 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Tentacles then oral arms
    this.#drawChains(ctx, this.tentacles, 0.85 * this.size, g, false);
    this.#drawChains(ctx, this.oralArms, 2.4 * this.size, g, true);

    // Bell membrane — smooth closed path
    ctx.globalCompositeOperation = "source-over";
    ctx.beginPath();
    const first = this.rim[0];
    ctx.moveTo(first.x, first.y);
    for (let i = 0; i < this.segments; i++) {
      const p = this.rim[i];
      const n = this.rim[(i + 1) % this.segments];
      const cx = (p.x + n.x) / 2;
      const cy = (p.y + n.y) / 2;
      ctx.quadraticCurveTo(p.x, p.y, cx, cy);
    }
    ctx.closePath();

    const bellGrad = ctx.createRadialGradient(
      this.center.x,
      this.center.y - this.bellRadiusY * 0.25,
      2,
      this.center.x,
      this.center.y + this.bellRadiusY * 0.1,
      this.bellRadiusX * 1.15
    );
    bellGrad.addColorStop(0, hexAlpha("#e9fffa", 0.5 * g));
    bellGrad.addColorStop(0.25, hexAlpha(this.palette.bell, 0.55 * g));
    bellGrad.addColorStop(0.65, hexAlpha(this.palette.core, 0.28 * g));
    bellGrad.addColorStop(1, hexAlpha(this.palette.accent, 0.12 * g));
    ctx.fillStyle = bellGrad;
    ctx.fill();

    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = hexAlpha(this.palette.bell, 0.5 + pulse * 0.35);
    ctx.lineWidth = 1.6 * this.size;
    ctx.stroke();

    // Inner dome highlight
    ctx.beginPath();
    ctx.ellipse(
      this.center.x,
      this.center.y - this.bellRadiusY * 0.15,
      this.bellRadiusX * 0.55,
      this.bellRadiusY * 0.4,
      0,
      0,
      Math.PI * 2
    );
    const hi = ctx.createRadialGradient(
      this.center.x,
      this.center.y - this.bellRadiusY * 0.3,
      0,
      this.center.x,
      this.center.y,
      this.bellRadiusX * 0.6
    );
    hi.addColorStop(0, hexAlpha("#ffffff", 0.22 * g));
    hi.addColorStop(1, hexAlpha("#ffffff", 0));
    ctx.fillStyle = hi;
    ctx.fill();

    // Radial gonads / glow lobes
    for (let i = 0; i < 4; i++) {
      const p = this.rim[Math.floor((i / 4) * this.segments)];
      const lx = lerp(this.center.x, p.x, 0.42);
      const ly = lerp(this.center.y, p.y, 0.42);
      const lobe = ctx.createRadialGradient(lx, ly, 0, lx, ly, 14 * this.size);
      lobe.addColorStop(0, hexAlpha(this.palette.tip, (0.7 + pulse * 0.3) * g));
      lobe.addColorStop(0.45, hexAlpha(this.palette.core, 0.25 * g));
      lobe.addColorStop(1, hexAlpha(this.palette.tip, 0));
      ctx.fillStyle = lobe;
      ctx.beginPath();
      ctx.arc(lx, ly, 14 * this.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Trail motes
    for (const mote of this.trail) {
      ctx.beginPath();
      ctx.fillStyle = hexAlpha(mote.color, mote.life * 0.6 * g);
      ctx.arc(mote.x, mote.y, mote.r * mote.life, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  #drawChains(ctx, chains, width, g, oral) {
    for (const chain of chains) {
      if (chain.length < 2) continue;

      // Glow pass
      ctx.beginPath();
      ctx.moveTo(chain[0].x, chain[0].y);
      for (let i = 1; i < chain.length; i++) {
        const p = chain[i];
        const prev = chain[i - 1];
        const mx = (prev.x + p.x) / 2;
        const my = (prev.y + p.y) / 2;
        ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
      }
      const last = chain[chain.length - 1];
      ctx.lineTo(last.x, last.y);

      const pulseTravel = (this.phase * 2 + (oral ? 0.3 : 0)) % 1;
      ctx.strokeStyle = hexAlpha(
        oral ? this.palette.core : this.palette.bell,
        (oral ? 0.28 : 0.16) * g
      );
      ctx.lineWidth = width * (oral ? 2.4 : 3.2);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();

      // Crisp core line with traveling bioluminescence
      ctx.beginPath();
      ctx.moveTo(chain[0].x, chain[0].y);
      for (let i = 1; i < chain.length; i++) {
        const p = chain[i];
        const prev = chain[i - 1];
        const mx = (prev.x + p.x) / 2;
        const my = (prev.y + p.y) / 2;
        ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
      }
      ctx.lineTo(last.x, last.y);
      ctx.strokeStyle = hexAlpha(this.palette.bell, oral ? 0.55 : 0.35);
      ctx.lineWidth = width;
      ctx.stroke();

      // Node sparks along pulse wave
      for (let i = 1; i < chain.length; i++) {
        const along = i / (chain.length - 1);
        const band = 1 - Math.min(1, Math.abs(along - pulseTravel) * 4.5);
        if (band <= 0.05) continue;
        const p = chain[i];
        const r = (oral ? 2.4 : 1.4) * this.size * band;
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
        glow.addColorStop(0, hexAlpha(this.palette.tip, 0.8 * band * g));
        glow.addColorStop(1, hexAlpha(this.palette.tip, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function hexAlpha(hex, a) {
  const n = hex.replace("#", "");
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${clamp(a, 0, 1)})`;
}
