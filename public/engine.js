// Moteur de rendu partagé : page public + aperçu de la régie.
// Tout est calculé localement à partir de l'état et de l'horloge du serveur,
// ce qui garde les effets synchronisés même avec de la latence réseau.
(function (root) {
  'use strict';
  const frac = (x) => x - Math.floor(x);
  const hash = (a, b) => frac(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  function hsv(h, s, v) {
    const f = (n) => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5) * 255, f(3) * 255, f(1) * 255];
  }

  const EFFECTS = [
    { id: 'none', label: 'Fixe', key: 'N' },
    { id: 'strobe', label: 'Strobe foule', key: 'S' },
    { id: 'strobe_random', label: 'Strobe aléatoire', key: 'X' },
    { id: 'pulse', label: 'Pulse', key: 'P' },
    { id: 'wave', label: 'Vague', key: 'W' },
    { id: 'sparkle', label: 'Scintille', key: 'K' },
    { id: 'rainbow', label: 'Arc-en-ciel', key: 'R' },
    { id: 'colorcycle', label: 'Cycle couleurs', key: 'C' },
    { id: 'random', label: 'Couleurs aléatoires', key: 'A' },
    // Effets qui utilisent la zone choisie par le participant (plan de salle). Sans zone : décalage aléatoire.
    { id: 'wave_x', label: 'Vague gauche → droite', key: 'G', zone: true },
    { id: 'wave_y', label: 'Vague scène → fond', key: 'H', zone: true },
    { id: 'zonecolor', label: 'Couleur par zone', key: 'Z', zone: true },
  ];

  // Fondu : interpole couleur et intensité quand l'état change
  class Fader {
    constructor() { this.from = null; this.to = null; this.t0 = 0; this.dur = 0; }
    current(now) {
      if (!this.to) return { color: [0, 0, 0], dim: 0 };
      const k = this.dur > 0 ? clamp((now - this.t0) / this.dur) : 1;
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; // ease in-out
      const f = this.from || this.to;
      return {
        color: f.color.map((c, i) => c + (this.to.color[i] - c) * e),
        dim: f.dim + (this.to.dim - f.dim) * e,
      };
    }
    track(state, now) {
      const target = { color: state.color.slice(), dim: state.dim };
      if (this.to && target.dim === this.to.dim && target.color.every((c, i) => c === this.to.color[i])) return;
      this.from = this.to ? this.current(now) : target;
      this.to = target; this.t0 = now; this.dur = Math.max(0, (state.fade || 0) * 1000);
    }
  }

  // Renvoie {r,g,b,level} pour un téléphone donné
  //   phase = valeur aléatoire 0..1 propre au téléphone
  //   pos   = position dans la salle si le participant a choisi sa zone : { x, y (0..1, y = 0 côté scène), color }
  function render(state, base, phase, serverNow, pos) {
    const t = (serverNow - state.effectStart) / 1000 * (state.speed || 1);
    let [r, g, b] = base.color, level = base.dim;
    switch (state.effect) {
      case 'strobe': level *= frac(t * 8) < 0.3 ? 1 : 0; break;
      case 'strobe_random': {
        // Chaque téléphone flashe à des instants différents
        const slot = Math.floor(t * 10 + phase * 7);
        level *= (hash(slot, phase * 1000) > 0.8 && frac(t * 10 + phase * 7) < 0.45) ? 1 : 0;
        break;
      }
      case 'pulse': level *= 0.5 - 0.5 * Math.cos(t * Math.PI * 2); break;
      case 'wave': level *= 0.5 + 0.5 * Math.sin((t * 0.6 - phase) * Math.PI * 2); break;
      case 'sparkle': {
        const on = hash(Math.floor(t * 12), phase * 1000) > 0.93;
        if (on) { r = g = b = 255; } else level *= 0.25;
        break;
      }
      case 'rainbow': [r, g, b] = hsv(frac(t * 0.15 + phase), 1, 1); break;
      case 'colorcycle': [r, g, b] = hsv(frac(t * 0.15), 1, 1); break;
      case 'random': [r, g, b] = hsv(hash(Math.floor(t * 2), phase * 999), 1, 1); break;
      case 'wave_x': case 'wave_y': {
        // Bande de lumière qui traverse la salle ; position réelle si connue, sinon aléatoire
        const p = pos ? (state.effect === 'wave_x' ? pos.x : pos.y) : phase;
        const w = 0.5 + 0.5 * Math.sin((t * 0.5 - p) * Math.PI * 2);
        level *= w * w * w;
        break;
      }
      case 'zonecolor': if (pos && pos.color) [r, g, b] = pos.color; break;
    }
    level *= state.master ?? 1;              // Master : multiplie l'intensité finale (0..1)
    return { r, g, b, level: clamp(level) };
  }

  root.PLEngine = { EFFECTS, Fader, render, hsv };
})(typeof window !== 'undefined' ? window : globalThis);
