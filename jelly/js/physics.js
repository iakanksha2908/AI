/** Verlet particle with optional pinning and mass. */
export class Particle {
  constructor(x, y, options = {}) {
    this.x = x;
    this.y = y;
    this.ox = x;
    this.oy = y;
    this.ax = 0;
    this.ay = 0;
    this.mass = options.mass ?? 1;
    this.pinned = options.pinned ?? false;
    this.radius = options.radius ?? 2;
  }

  applyForce(fx, fy) {
    this.ax += fx / this.mass;
    this.ay += fy / this.mass;
  }

  integrate(dt, damping) {
    if (this.pinned) {
      this.ox = this.x;
      this.oy = this.y;
      this.ax = 0;
      this.ay = 0;
      return;
    }

    const vx = (this.x - this.ox) * damping;
    const vy = (this.y - this.oy) * damping;
    this.ox = this.x;
    this.oy = this.y;
    this.x += vx + this.ax * dt * dt;
    this.y += vy + this.ay * dt * dt;
    this.ax = 0;
    this.ay = 0;
  }
}

/** Distance constraint (spring) between two particles. */
export class Constraint {
  constructor(a, b, length = null, stiffness = 0.5) {
    this.a = a;
    this.b = b;
    this.length =
      length ?? Math.hypot(b.x - a.x, b.y - a.y);
    this.stiffness = stiffness;
  }

  solve() {
    const dx = this.b.x - this.a.x;
    const dy = this.b.y - this.a.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const diff = ((dist - this.length) / dist) * this.stiffness;
    const ox = dx * diff * 0.5;
    const oy = dy * diff * 0.5;

    if (!this.a.pinned) {
      this.a.x += ox;
      this.a.y += oy;
    }
    if (!this.b.pinned) {
      this.b.x -= ox;
      this.b.y -= oy;
    }
  }
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function rand(min, max) {
  return min + Math.random() * (max - min);
}

export function pick(arr) {
  return arr[(Math.random() * arr.length) | 0];
}

/** Smooth pulse wave used for swimming contractions. */
export function swimPulse(phase) {
  // Asymmetric bell pulse: quick contract, slow relax
  const t = phase % 1;
  if (t < 0.22) {
    return Math.sin((t / 0.22) * Math.PI);
  }
  return Math.sin(((1 - t) / 0.78) * Math.PI) * 0.35;
}
