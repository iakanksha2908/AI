import { Particle, Constraint, lerp, rand, swimPulse, clamp } from "./physics.js";

const PALETTES = [
  { bell: "#a8fff0", core: "#5eead4", gonad: "#fde68a", arm: "#99f6e4", fringe: "#ccfff5" },
  { bell: "#bfdbfe", core: "#7dd3fc", gonad: "#fbcfe8", arm: "#a5b4fc", fringe: "#e0f2fe" },
  { bell: "#fecdd3", core: "#fda4af", gonad: "#fde68a", arm: "#fbcfe8", fringe: "#ffe4e6" },
  { bell: "#bbf7d0", core: "#6ee7b7", gonad: "#fef08a", arm: "#a7f3d0", fringe: "#dcfce7" },
];

export class Jellyfish {
  constructor(x, y, options = {}) {
    this.size = options.size ?? rand(0.75, 1.4);
    this.palette = options.palette ?? PALETTES[(Math.random() * PALETTES.length) | 0];
    this.glow = options.glow ?? rand(0.65, 1);
    this.phase = Math.random();
    this.pulseRate = rand(0.22, 0.4);
    this.thrustBoost = 0;
    this.age = 0;
    this.hueShift = rand(0, Math.PI * 2);

    // Dome proportions — wide umbrella, shallow height
    this.bellRadiusX = 46 * this.size;
    this.bellRadiusY = 30 * this.size;
    this.segments = 20;
    this.tentacleCount = Math.round(rand(18, 28));
    this.oralArmCount = 4;

    this.center = new Particle(x, y, { mass: 2.4 * this.size });
    this.apex = new Particle(x, y - this.bellRadiusY * 0.85, { mass: 1.2 });
    this.rim = [];
    this.constraints = [];
    this.spokeConstraints = [];
    this.apexConstraint = null;
    this.tentacles = [];
    this.oralArms = [];
    this.trail = [];

    this.#buildBell(x, y);
    this.#buildTentacles();
    this.#buildOralArms();
  }

  #buildBell(x, y) {
    this.apexConstraint = new Constraint(
      this.center,
      this.apex,
      this.bellRadiusY * 0.85,
      0.5
    );
    this.constraints.push(this.apexConstraint);

    for (let i = 0; i < this.segments; i++) {
      const a = (i / this.segments) * Math.PI * 2 - Math.PI / 2;
      // Flatten underside slightly so silhouette reads as a dome, not a circle
      const flatten = a > 0 && a < Math.PI ? 0.55 : 1;
      const px = x + Math.cos(a) * this.bellRadiusX;
      const py = y + Math.sin(a) * this.bellRadiusY * flatten;
      const p = new Particle(px, py, { mass: 0.85 });
      this.rim.push(p);
      const spoke = new Constraint(this.center, p, null, 0.38);
      this.spokeConstraints.push(spoke);
      this.constraints.push(spoke);
      this.constraints.push(new Constraint(this.apex, p, null, 0.22));
    }

    for (let i = 0; i < this.segments; i++) {
      const a = this.rim[i];
      const b = this.rim[(i + 1) % this.segments];
      this.constraints.push(new Constraint(a, b, null, 0.7));
      const c = this.rim[(i + 2) % this.segments];
      this.constraints.push(new Constraint(a, c, null, 0.2));
    }
  }

  #buildTentacles() {
    // Fine fringe + longer filaments only along the lower rim
    const lower = [];
    for (let i = 0; i < this.segments; i++) {
      const a = (i / this.segments) * Math.PI * 2 - Math.PI / 2;
      if (a > 0.15 && a < Math.PI - 0.15) lower.push(i);
    }

    for (let t = 0; t < this.tentacleCount; t++) {
      const rimIndex = lower[Math.floor((t / this.tentacleCount) * lower.length) % lower.length];
      const anchor = this.rim[rimIndex];
      const long = t % 3 !== 0;
      const len = long
        ? Math.round(16 + this.size * 14 + rand(0, 6))
        : Math.round(5 + this.size * 4);
      const spacing = (long ? 5.5 : 4.2) * this.size * rand(0.9, 1.1);
      const chain = [anchor];

      for (let i = 1; i < len; i++) {
        const p = new Particle(
          anchor.x + rand(-2, 2),
          anchor.y + i * spacing,
          { mass: 0.28 + i * 0.015 }
        );
        chain.push(p);
        this.constraints.push(
          new Constraint(chain[i - 1], p, spacing, 0.62 - Math.min(0.25, i * 0.012))
        );
        if (i > 1) {
          this.constraints.push(
            new Constraint(chain[i - 2], p, spacing * 1.92, 0.06)
          );
        }
      }
      this.tentacles.push({ chain, long, width: (long ? 1.1 : 1.6) * this.size * rand(0.85, 1.2) });
    }
  }

  #buildOralArms() {
    const len = Math.round(12 + this.size * 8);
    for (let t = 0; t < this.oralArmCount; t++) {
      const angle = (t / this.oralArmCount) * Math.PI * 2 + Math.PI / 4;
      const ax = this.center.x + Math.cos(angle) * this.bellRadiusX * 0.18;
      const ay = this.center.y + this.bellRadiusY * 0.15;
      const root = new Particle(ax, ay, { mass: 0.9 });
      this.constraints.push(new Constraint(this.center, root, null, 0.55));

      const chain = [root];
      const spacing = 7.5 * this.size;
      for (let i = 1; i < len; i++) {
        const p = new Particle(ax + Math.cos(angle) * i * 1.2, ay + i * spacing, {
          mass: 0.5,
        });
        chain.push(p);
        this.constraints.push(new Constraint(chain[i - 1], p, spacing, 0.5));
        if (i > 1) {
          this.constraints.push(
            new Constraint(chain[i - 2], p, spacing * 1.9, 0.07)
          );
        }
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
    const list = [this.center, this.apex, ...this.rim];
    for (const t of this.tentacles) {
      for (let i = 1; i < t.chain.length; i++) list.push(t.chain[i]);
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
    const contract = 1 - pulse * 0.32;
    const elongate = 1 + pulse * 0.22;

    // Morph dome for swim cycle
    for (let i = 0; i < this.segments; i++) {
      const a = (i / this.segments) * Math.PI * 2 - Math.PI / 2;
      const flatten = a > 0 && a < Math.PI ? 0.55 + pulse * 0.25 : 1;
      const rx = this.bellRadiusX * contract;
      const ry = this.bellRadiusY * elongate * flatten;
      this.spokeConstraints[i].length = Math.hypot(
        Math.cos(a) * rx,
        Math.sin(a) * ry
      );
    }
    this.apexConstraint.length = this.bellRadiusY * 0.85 * (1 + pulse * 0.12);

    const thrust = pulse * (0.14 + this.thrustBoost * 0.18) * this.size;
    const targetY = world.height * (0.32 + 0.1 * Math.sin(this.hueShift));
    const depthErr = (this.center.y - targetY) / world.height;
    const buoyancy = -0.03 * this.size - depthErr * 0.055;
    const drift = Math.sin(this.age * 0.35 + this.hueShift) * 0.012;

    this.center.applyForce(
      drift + world.current.x * 0.025,
      buoyancy - thrust + world.current.y * 0.02
    );
    this.apex.applyForce(drift * 0.6, buoyancy - thrust * 1.1);

    for (const p of this.rim) {
      p.applyForce(
        world.current.x * 0.016 + rand(-0.0015, 0.0015),
        buoyancy * 0.65 - thrust * 0.55 + world.current.y * 0.012
      );
    }

    if (world.pointer.active) {
      const dx = world.pointer.x - this.center.x;
      const dy = world.pointer.y - this.center.y;
      const d = Math.hypot(dx, dy) || 1;
      const strength = clamp(240 / d, 0, 0.1) * (world.pointer.down ? 1.7 : 0.5);
      this.center.applyForce((dx / d) * strength, (dy / d) * strength);

      for (const t of this.tentacles) {
        for (let i = 2; i < t.chain.length; i++) {
          const p = t.chain[i];
          const tdx = world.pointer.x - p.x;
          const tdy = world.pointer.y - p.y;
          const td = Math.hypot(tdx, tdy) || 1;
          if (td < 180) {
            const s = (1 - td / 180) * 0.035;
            p.applyForce(-tdy * s * 0.018, tdx * s * 0.018);
          }
        }
      }
    }

    for (const t of this.tentacles) {
      for (let i = 1; i < t.chain.length; i++) {
        const p = t.chain[i];
        const depth = i / t.chain.length;
        p.applyForce(
          world.current.x * (0.012 + depth * 0.02) +
            Math.sin(this.age * 1.4 + i * 0.35 + this.hueShift) * 0.005,
          0.012 * depth + world.current.y * 0.01
        );
      }
    }

    for (const chain of this.oralArms) {
      for (let i = 1; i < chain.length; i++) {
        const p = chain[i];
        p.applyForce(
          world.current.x * 0.014 + Math.sin(this.age * 0.9 + i * 0.5) * 0.004,
          0.01 + world.current.y * 0.01
        );
      }
    }

    const particles = this.#allParticles();
    for (const p of particles) p.integrate(dt * 60, 0.986);

    for (let k = 0; k < 5; k++) {
      for (const c of this.constraints) c.solve();
    }

    const margin = 48;
    for (const p of particles) {
      if (p.x < margin) p.x += (margin - p.x) * 0.05;
      if (p.x > world.width - margin) p.x -= (p.x - (world.width - margin)) * 0.05;
      if (p.y < margin) p.y += (margin - p.y) * 0.08;
      if (p.y > world.height - margin) {
        p.y -= (p.y - (world.height - margin)) * 0.07;
        this.center.applyForce(0, -0.05);
      }
    }

    if (pulse > 0.5 || Math.random() < 0.06) {
      this.trail.push({
        x: this.center.x + rand(-10, 10),
        y: this.center.y + this.bellRadiusY * 0.3 + rand(0, 12),
        life: 1,
        r: rand(1.5, 4) * this.size,
        color: Math.random() > 0.6 ? this.palette.gonad : this.palette.bell,
      });
    }
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= dt * 0.65;
      this.trail[i].y += dt * 10;
      if (this.trail[i].life <= 0) this.trail.splice(i, 1);
    }
  }

  #bellPath(ctx) {
    const pts = this.rim;
    const n = pts.length;
    ctx.beginPath();
    // Smooth closed silhouette through rim midpoints
    const m0x = (pts[n - 1].x + pts[0].x) / 2;
    const m0y = (pts[n - 1].y + pts[0].y) / 2;
    ctx.moveTo(m0x, m0y);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const next = pts[(i + 1) % n];
      const mx = (p.x + next.x) / 2;
      const my = (p.y + next.y) / 2;
      ctx.quadraticCurveTo(p.x, p.y, mx, my);
    }
    ctx.closePath();
  }

  #ribbonPath(chain, halfWidth) {
    if (chain.length < 2) return null;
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
      const taper = Math.pow(1 - i / (chain.length - 1), 0.65);
      const w = halfWidth * (0.35 + 0.65 * taper);
      left.push({ x: p.x - dy * w, y: p.y + dx * w });
      right.push({ x: p.x + dy * w, y: p.y - dx * w });
    }
    return { left, right };
  }

  #drawRibbon(ctx, chain, halfWidth, fillStyle) {
    const rib = this.#ribbonPath(chain, halfWidth);
    if (!rib) return;
    const { left, right } = rib;
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < left.length; i++) {
      const prev = left[i - 1];
      const p = left[i];
      ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2);
    }
    ctx.lineTo(right[right.length - 1].x, right[right.length - 1].y);
    for (let i = right.length - 2; i >= 0; i--) {
      const next = right[i + 1];
      const p = right[i];
      ctx.quadraticCurveTo(next.x, next.y, (next.x + p.x) / 2, (next.y + p.y) / 2);
    }
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  #drawSoftStroke(ctx, chain, width, color, alpha) {
    if (chain.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(chain[0].x, chain[0].y);
    for (let i = 1; i < chain.length; i++) {
      const prev = chain[i - 1];
      const p = chain[i];
      ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2);
    }
    const last = chain[chain.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.strokeStyle = hexAlpha(color, alpha);
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  draw(ctx, glowStrength) {
    const pulse = this.contraction;
    const g = this.glow * glowStrength;
    const cx = this.center.x;
    const cy = this.center.y;

    ctx.save();

    // Ambient aura — no geometry
    ctx.globalCompositeOperation = "lighter";
    const aura = ctx.createRadialGradient(
      cx,
      cy,
      this.bellRadiusX * 0.2,
      cx,
      cy,
      this.bellRadiusX * 3.2
    );
    aura.addColorStop(0, hexAlpha(this.palette.core, 0.28 * g * (0.55 + pulse * 0.45)));
    aura.addColorStop(0.45, hexAlpha(this.palette.bell, 0.1 * g));
    aura.addColorStop(1, hexAlpha(this.palette.bell, 0));
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, this.bellRadiusX * 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Long filaments — soft tapered ribbons, no nodes
    for (const t of this.tentacles) {
      if (!t.long) continue;
      this.#drawSoftStroke(
        ctx,
        t.chain,
        t.width * 3.2,
        this.palette.fringe,
        0.06 * g
      );
      this.#drawRibbon(
        ctx,
        t.chain,
        t.width * 0.9,
        hexAlpha(this.palette.fringe, 0.14 * g)
      );
      this.#drawSoftStroke(
        ctx,
        t.chain,
        t.width * 0.55,
        this.palette.bell,
        0.22 * g * (0.6 + 0.4 * pulse)
      );
    }

    // Oral arms — wider translucent veils
    for (const chain of this.oralArms) {
      this.#drawSoftStroke(ctx, chain, 14 * this.size, this.palette.arm, 0.08 * g);
      this.#drawRibbon(
        ctx,
        chain,
        5.5 * this.size,
        hexAlpha(this.palette.arm, 0.2 * g)
      );
      this.#drawRibbon(
        ctx,
        chain,
        2.2 * this.size,
        hexAlpha(this.palette.core, 0.16 * g * (0.5 + pulse * 0.5))
      );
    }

    // Short rim fringe
    for (const t of this.tentacles) {
      if (t.long) continue;
      this.#drawSoftStroke(ctx, t.chain, t.width * 2.4, this.palette.fringe, 0.12 * g);
      this.#drawSoftStroke(ctx, t.chain, t.width * 0.8, this.palette.bell, 0.28 * g);
    }

    // Bell body — gelatinous filled dome (no outline)
    ctx.globalCompositeOperation = "source-over";
    this.#bellPath(ctx);
    const body = ctx.createRadialGradient(
      cx,
      this.apex.y + this.bellRadiusY * 0.15,
      2,
      cx,
      cy + this.bellRadiusY * 0.15,
      this.bellRadiusX * 1.2
    );
    body.addColorStop(0, hexAlpha("#ffffff", 0.42 * g));
    body.addColorStop(0.2, hexAlpha(this.palette.bell, 0.5 * g));
    body.addColorStop(0.55, hexAlpha(this.palette.core, 0.28 * g));
    body.addColorStop(0.82, hexAlpha(this.palette.arm, 0.16 * g));
    body.addColorStop(1, hexAlpha(this.palette.bell, 0.03 * g));
    ctx.fillStyle = body;
    ctx.fill();

    // Soft luminous rim (thick blurry stroke, not a hard wire)
    ctx.globalCompositeOperation = "lighter";
    this.#bellPath(ctx);
    ctx.strokeStyle = hexAlpha(this.palette.fringe, 0.18 * g);
    ctx.lineWidth = 10 * this.size;
    ctx.stroke();
    this.#bellPath(ctx);
    ctx.strokeStyle = hexAlpha(this.palette.bell, 0.28 + pulse * 0.25);
    ctx.lineWidth = 3 * this.size;
    ctx.stroke();

    // Inner translucency / volume
    const volume = ctx.createRadialGradient(
      cx,
      cy - this.bellRadiusY * 0.2,
      0,
      cx,
      cy,
      this.bellRadiusX * 0.75
    );
    volume.addColorStop(0, hexAlpha("#ffffff", 0.2 * g));
    volume.addColorStop(0.5, hexAlpha(this.palette.bell, 0.08 * g));
    volume.addColorStop(1, hexAlpha("#ffffff", 0));
    ctx.fillStyle = volume;
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy - this.bellRadiusY * 0.1,
      this.bellRadiusX * 0.62,
      this.bellRadiusY * 0.48,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Four soft gonad horseshoes — organic blobs, not bright dots
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const lx = cx + Math.cos(a) * this.bellRadiusX * 0.32;
      const ly = cy + Math.sin(a) * this.bellRadiusY * 0.22;
      const lobe = ctx.createRadialGradient(lx, ly, 0, lx, ly, 16 * this.size);
      lobe.addColorStop(0, hexAlpha(this.palette.gonad, (0.55 + pulse * 0.35) * g));
      lobe.addColorStop(0.45, hexAlpha(this.palette.core, 0.18 * g));
      lobe.addColorStop(1, hexAlpha(this.palette.gonad, 0));
      ctx.fillStyle = lobe;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 11 * this.size, 8 * this.size, a, 0, Math.PI * 2);
      ctx.fill();
    }

    // Underside shadow for dome depth
    ctx.globalCompositeOperation = "source-over";
    const shade = ctx.createRadialGradient(
      cx,
      cy + this.bellRadiusY * 0.35,
      0,
      cx,
      cy + this.bellRadiusY * 0.1,
      this.bellRadiusX * 0.9
    );
    shade.addColorStop(0, "rgba(3, 12, 22, 0.18)");
    shade.addColorStop(1, "rgba(3, 12, 22, 0)");
    this.#bellPath(ctx);
    ctx.fillStyle = shade;
    ctx.fill();

    // Soft trail motes only
    ctx.globalCompositeOperation = "lighter";
    for (const mote of this.trail) {
      const mg = ctx.createRadialGradient(mote.x, mote.y, 0, mote.x, mote.y, mote.r * 3);
      mg.addColorStop(0, hexAlpha(mote.color, mote.life * 0.45 * g));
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
