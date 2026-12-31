// Keys and buttons to actions. Every action can be bound afresh; a press is
// kept until a step has read it, so a tap between two steps is never lost.

export const ACTIONS = [
  ['up', 'KeyW', 'move up', 'Move'], ['down', 'KeyS', 'move down', 'Move'], ['left', 'KeyA', 'move left', 'Move'], ['right', 'KeyD', 'move right', 'Move'],
  ['run', 'ShiftLeft', 'run', 'Move'], ['creep', 'ControlLeft', 'creep', 'Move'], ['crouch', 'KeyC', 'crouch', 'Move'], ['leanLeft', 'KeyQ', 'lean left', 'Move'], ['leanRight', 'KeyE', 'lean right', 'Move'], ['vault', 'Space', 'vault', 'Move'],
  ['fire', 'Mouse0', 'fire, throw, swing', 'Fight'], ['look', 'Mouse2', 'look further', 'Fight'], ['reload', 'KeyR', 'reload', 'Fight'], ['dropReload', 'Shift+KeyR', 'reload, drop the old one', 'Fight'], ['rack', 'KeyX', 'work the action, service', 'Fight'], ['mode', 'KeyV', 'fire mode', 'Fight'], ['check', 'KeyY', 'check the gun', 'Fight'],
  ['throw', 'KeyT', 'toss what is held', 'Fight'], ['melee', 'KeyG', 'swing or shove', 'Fight'], ['kick', 'KeyB', 'kick', 'Fight'], ['torch', 'KeyZ', 'torch', 'Fight'],
  ['slot1', 'Digit1', 'sling 1', 'Hands'], ['slot2', 'Digit2', 'sling 2', 'Hands'], ['slot3', 'Digit3', 'holster', 'Hands'],
  ['quick4', 'Digit4', 'quick slot 4', 'Hands'], ['quick5', 'Digit5', 'quick slot 5', 'Hands'], ['quick6', 'Digit6', 'quick slot 6', 'Hands'], ['quick7', 'Digit7', 'quick slot 7', 'Hands'], ['quick8', 'Digit8', 'quick slot 8', 'Hands'], ['quick9', 'Digit9', 'quick slot 9', 'Hands'], ['quick0', 'Digit0', 'quick slot 0', 'Hands'],
  ['putAway', 'KeyH', 'put away', 'Hands'], ['inspect', 'KeyU', 'look over yourself', 'Hands'], ['use', 'KeyF', 'take, open, leave', 'Hands'], ['kit', 'Tab', 'kit and search', 'Hands'], ['grip', 'KeyN', 'take hold, let go', 'Hands'], ['call', 'F6', 'call from a field post', 'Hands'],
  ['pause', 'Escape', 'pause', 'Screen'], ['help', 'F1', 'controls', 'Screen'], ['pace', 'F10', 'what a frame costs', 'Screen'], ['map', 'KeyM', 'map', 'Screen'], ['journal', 'KeyI', 'journal', 'Screen'], ['save', 'F5', 'save the journey', 'Screen'], ['load', 'F9', 'load the journey', 'Screen'],
].map(([id, key, name, group]) => ({ id, key, name, group }));

const PAD = { 0: 'vault', 1: 'crouch', 2: 'reload', 3: 'use', 4: 'leanLeft', 5: 'leanRight', 7: 'fire', 8: 'kit', 9: 'pause', 10: 'run', 11: 'kick', 12: 'slot1', 13: 'slot3', 14: 'quick4', 15: 'quick5' };

export function keyName(k) {
  if (!k) return '';
  const [a, b] = k.includes('+') ? k.split('+') : ['', k];
  const names = { Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', Escape: 'Esc', Backquote: '`' };
  return (a ? `${a}+` : '') + (names[b] ?? b.replace(/^Key|^Digit/, '').replace(/^Arrow/, ''));
}

export class Input {
  constructor(bindings = {}) {
    this.keys = Object.fromEntries(ACTIONS.map((a) => [a.id, bindings[a.id] ?? a.key]));
    this.held = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, inside: false };
    this.wheel = 0;
    this.pad = null;
    this.capture = null;
    /** The stance the crouch key was pressed in, until it is let go or has been held long enough to count. */
    this.from = null;
    this.long = 0;
    /** Whether F5 is the game's: only where there is something to save. */
    this.saves = () => false;
  }

  listen(target) {
    const down = (code, e) => {
      if (this.capture) {
        const take = this.capture;
        this.capture = null;
        e.preventDefault();
        take(code);
        return true;
      }
      const chord = e.shiftKey && !code.startsWith('Shift') ? `Shift+${code}` : null;
      let hit = chord && ACTIONS.find((a) => this.keys[a.id] === chord);
      if (!hit) hit = ACTIONS.find((a) => this.keys[a.id] === code);
      this.held.add(code);
      if (hit) {
        this.pressed.add(hit.id);
        if (chord && this.keys[hit.id] === chord) this.held.add(chord);
      }
      return !!hit;
    };
    const up = (code) => {
      this.held.delete(code);
      this.held.delete(`Shift+${code}`);
    };
    target.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return;
      if (e.repeat) return void (e.code === 'Tab' && e.preventDefault());
      if (down(e.code, e) && (e.code !== 'F5' || this.saves()) && (e.code === 'Tab' || e.code.startsWith('F') || e.code === 'Space' || e.ctrlKey)) if (!(e.code === 'Space' && e.target instanceof HTMLButtonElement)) e.preventDefault();
    });
    target.addEventListener('keyup', (e) => up(e.code));
    target.addEventListener('mousedown', (e) => down(`Mouse${e.button}`, e));
    target.addEventListener('mouseup', (e) => up(`Mouse${e.button}`));
    target.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.inside = true;
    });
    target.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    target.addEventListener('blur', () => this.clear());
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  clear() {
    this.held.clear();
    this.pressed.clear();
  }

  down(id) {
    return this.held.has(this.keys[id]) || !!this.pad?.held.has(id);
  }

  hit(id) {
    return this.pressed.has(id);
  }

  take(id) {
    const was = this.pressed.has(id);
    this.pressed.delete(id);
    return was;
  }

  /** Which other action already has a key, if one in play does. */
  clash(id) {
    return ACTIONS.find((a) => a.id !== id && this.keys[a.id] === this.keys[id]) ?? null;
  }

  bind(id, code) {
    this.keys[id] = code;
  }

  reset() {
    for (const a of ACTIONS) this.keys[a.id] = a.key;
  }

  changed() {
    return Object.fromEntries(ACTIONS.filter((a) => this.keys[a.id] !== a.key).map((a) => [a.id, this.keys[a.id]]));
  }

  /** Reads a gamepad, if there is one: sticks to walk and aim. */
  pollPad() {
    const g = globalThis.navigator?.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null;
    if (!g) return void (this.pad = null);
    const old = this.pad?.held ?? new Set(), held = new Set();
    for (const [i, id] of Object.entries(PAD)) if (g.buttons[i]?.pressed || g.buttons[i]?.value > 0.5) {
      held.add(id);
      if (!old.has(id)) this.pressed.add(id);
    }
    const dead = (v) => (Math.abs(v) < 0.18 ? 0 : v);
    this.pad = { held, x: dead(g.axes[0]), y: -dead(g.axes[1]), ax: dead(g.axes[2] ?? 0), ay: -dead(g.axes[3] ?? 0) };
  }

  /** The step's intent, aiming at a point on the ground. */
  intent(last, aim) {
    const ax = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0) + (this.pad?.x ?? 0);
    const ay = (this.down('up') ? 1 : 0) - (this.down('down') ? 1 : 0) + (this.pad?.y ?? 0);
    const l = Math.max(1, Math.hypot(ax, ay));
    const slots = ['slot1', 'slot2', 'slot3', 'quick4', 'quick5', 'quick6', 'quick7', 'quick8', 'quick9', 'quick0'];
    let act = null;
    const doing = [['throw', { do: 'throw' }], ['melee', { do: 'melee' }], ['kick', { do: 'kick' }], ['dropReload', { do: 'reload', emergency: true }], ['reload', { do: 'reload' }], ['rack', { do: 'rack' }], ['mode', { do: 'mode' }], ['check', { do: 'check' }], ['inspect', { do: 'inspect' }], ['torch', { do: 'torch' }], ['putAway', { do: 'putAway' }], ['use', { do: 'interact' }], ['grip', { do: 'grip' }], ...slots.map((s, n) => [s, { do: 'slot', n }])];
    for (const [id, a] of doing) if (this.hit(id)) { act = a; break; }
    // Someone flat on the ground is not over anything: the key gets them up.
    const rises = this.hit('vault') && last.stance === 'prone', stance = rises ? 'stand' : this.stance(last.stance);
    return {
      walkX: ax / l, walkY: ay / l, aimX: aim.x, aimY: aim.y, aimZ: aim.z ?? null, pace: this.down('run') ? 'run' : this.down('creep') ? 'creep' : 'walk', stance,
      trigger: this.down('fire') || this.hit('fire'), lean: (this.down('leanRight') ? 1 : 0) - (this.down('leanLeft') ? 1 : 0), vault: this.hit('vault') && !rises,
      useHeld: slots.slice(3).some((s) => this.down(s)), act,
    };
  }

  /** A tap goes to a knee and up from it, and from flat to a knee; holding the key goes all the way down, or up. */
  stance(now) {
    if (this.hit('crouch')) {
      this.from = now;
      this.long = 0;
      if (now === 'stand') now = 'crouch';
    }
    if (this.from === null) return now;
    const { from } = this;
    if (this.down('crouch')) {
      if (++this.long < HELD) return now;
      this.from = null;
      return from === 'prone' ? 'stand' : 'prone';
    }
    this.from = null;
    return from === 'stand' ? now : from === 'crouch' ? 'stand' : 'crouch';
  }

  /** Forgets the presses a step has read. */
  used() {
    for (const id of [...this.pressed]) if (!KEPT.has(id)) this.pressed.delete(id);
  }
}

/** Steps the crouch key is down before that is more than a tap. */
const HELD = 18;
const KEPT = new Set(['pause', 'help', 'pace', 'journal', 'save', 'load', 'kit', 'call']);
