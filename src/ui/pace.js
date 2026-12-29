// F10: what a frame costs. The graphics card is timed by drawing the same
// frame again and again and waiting for it to finish.

import { h, fill } from './dom.js';

export class Pace {
  constructor(root) {
    this.root = h('pre.pace', { hidden: true });
    root.append(this.root);
    this.frames = [];
    /** Every frame so far: how many, and the ms spent on steps, on their news and on drawing. */
    this.total = { n: 0, step: 0, take: 0, draw: 0, worst: 0 };
    this.gpu = null;
  }

  get on() {
    return !this.root.hidden;
  }

  toggle() {
    this.root.hidden = !this.root.hidden;
  }

  add(gap, step, take, draw) {
    const t = this.total;
    t.n++;
    t.step += step;
    t.take += take;
    t.draw += draw;
    t.worst = Math.max(t.worst, step);
    this.frames.push([gap, step, take, draw]);
    if (this.frames.length > 300) this.frames.shift();
  }

  /** The card's time for one frame (ms), over `n` drawn back to back. */
  measure(renderer, draw, n = 20) {
    const { gl } = renderer, one = new Uint8Array(4);
    const settle = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
    draw();
    settle();
    const t = performance.now();
    for (let i = 0; i < n; i++) draw();
    settle();
    this.gpu = (performance.now() - t) / n;
  }

  show(renderer, px) {
    if (!this.on || this.frames.length < 2) return;
    const row = (k) => {
      const v = this.frames.map((f) => f[k]).sort((a, b) => a - b), at = (q) => v[Math.floor(q * (v.length - 1))].toFixed(1).padStart(6);
      return `${at(0.5)}${at(0.95)}${at(1)}`;
    };
    const { stats, canvas } = renderer;
    fill(this.root, [
      '             half   95%  worst', `frame ms   ${row(0)}`, `steps ms   ${row(1)}  on their own thread`, `news ms    ${row(2)}`, `draw ms    ${row(3)}`, '',
      `whole frame ${this.gpu ? `${this.gpu.toFixed(1)} ms` : 'not timed'}  (F10 twice times it)`,
      `${canvas.width}x${canvas.height}, ${px} to a pixel`, `${stats.boxes} boxes  ${stats.lights} lights  ${stats.painted} bricks painted`,
    ].join('\n'));
  }
}
