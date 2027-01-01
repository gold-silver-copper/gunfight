// The host in a thread of its own.

import { Host } from './host.js';

const host = new Host((answer, handed = []) => postMessage(answer, handed));
onmessage = (e) => {
  host.hear(e.data).then(() => { if (e.data.ask === 'leave') idle(); });
};

// While there is no session there is time to rehearse, a little at a time.
const idle = () => { if (!host.session && host.rehearse(6)) setTimeout(idle, 2); };
setTimeout(idle, 50);
