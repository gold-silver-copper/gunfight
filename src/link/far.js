// The page's end of the link: asks the host, and gives a promise of the answer.

import { Host } from './host.js';

export class Far {
  /** With `here` the host runs in the page, where a test can reach it. */
  constructor(here = false) {
    this.waiting = new Map();
    this.next = 1;
    /** Why there is no host, once that is known. */
    this.broken = '';
    if (here) {
      this.host = new Host((answer) => { const a = structuredClone(answer); queueMicrotask(() => this.hear(a)); });
      this.send = (m) => this.host.hear(structuredClone(m));
    } else {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => this.hear(e.data);
      worker.onerror = (e) => {
        this.broken = e.message || 'the game could not be started';
        for (const id of [...this.waiting.keys()]) this.hear({ id, error: this.broken });
      };
      this.send = (m) => worker.postMessage(m);
    }
  }

  ask(ask, more = {}) {
    const id = this.next++;
    return new Promise((done, fail) => {
      if (this.broken) return void fail(new Error(this.broken));
      this.waiting.set(id, { done, fail });
      this.send({ id, ask, ...more });
    });
  }

  hear({ id, out, error }) {
    const w = this.waiting.get(id);
    this.waiting.delete(id);
    if (error !== undefined) w?.fail(new Error(error));
    else w?.done(out);
  }
}
