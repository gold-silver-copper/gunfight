// The last fight seen from above. The ground stays still so a turn or a
// change of cover is easy to follow.

import { along } from '../sim/doors.js';
import { DT } from '../sim/world.js';
import { h } from './dom.js';
import { ground } from './plan.js';

const WIDTH = 480, HEIGHT = 240, YOU = '#85d8ef', ENEMY = '#ff7960', LAST = '#ffd260', INK = '#14181a';

/** Fit all the paths, with room for the marks at their ends. */
function view(tracks) {
  const points = tracks.flatMap((t) => t.path), xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.max(...ys), bottom = Math.min(...ys);
  const scale = Math.min(23, (WIDTH - 72) / (right - left), (HEIGHT - 72) / (top - bottom));
  return { scale, left: (left + right - WIDTH / scale) / 2, top: (top + bottom + HEIGHT / scale) / 2 };
}

function line(context, from, to, colour, width) {
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(to.x, to.y);
  context.strokeStyle = colour;
  context.lineWidth = width;
  context.stroke();
}

/** The point shows which way each person faced. A ring singles out the killer. */
function mark(context, point, colour, killer) {
  context.save();
  context.translate(point.x, point.y);
  context.rotate(-point.face);
  if (killer) {
    context.beginPath();
    context.arc(0, 0, 16, 0, 7);
    context.strokeStyle = INK;
    context.lineWidth = 6;
    context.stroke();
    context.strokeStyle = LAST;
    context.lineWidth = 3;
    context.stroke();
  }
  context.beginPath();
  context.arc(0, 0, 8, 0.7, Math.PI * 2 - 0.7);
  context.lineTo(14, 0);
  context.closePath();
  context.strokeStyle = INK;
  context.lineWidth = 4;
  context.stroke();
  context.fillStyle = colour;
  context.fill();
  context.restore();
}

/** The page's own frame drives this picture. A steady picture needs only one draw. */
export function replay({ world, me, replay: { tracks, lines, killer, sentence, end } }, steady) {
  const { scale, left, top } = view(tracks);
  const project = ({ x, y }) => ({ x: (x - left) * scale, y: (top - y) * scale });
  const map = h('canvas', { width: WIDTH, height: HEIGHT });
  ground(map, world, left, top, scale);
  const paper = map.getContext('2d');
  paper.fillStyle = '#14181a60';
  paper.fillRect(0, 0, WIDTH, HEIGHT);
  for (const d of world.doors) if (!d.gone) line(paper, project(d), project(along(d, 1)), '#dcc08e', 2);
  const canvas = h('canvas', { width: WIDTH * 2, height: HEIGHT * 2, role: 'img', 'aria-label': sentence });
  const context = canvas.getContext('2d');
  context.scale(2, 2);
  context.lineJoin = 'round';
  const paths = tracks.map(({ id, path }) => ({ id, colour: id === me.id ? YOU : ENEMY, points: path.map((p) => ({ ...p, ...project(p) })) }));
  const shots = lines.map((l) => ({ ...l, from: project(l), to: project({ x: l.tx, y: l.ty }) }));
  const key = (colour, name) => h('span', { style: { color: colour } }, name);
  const figure = h('figure.replay', canvas, h('div', key(YOU, '● You'), tracks.length > 1 ? key(ENEMY, '● Enemy') : null, killer ? key(LAST, '◯ Last blow') : null), h('figcaption', sentence));

  function draw(step) {
    if (canvas.dataset.step === String(step)) return;
    canvas.dataset.step = step;
    context.drawImage(map, 0, 0);
    const marks = [];
    for (const { points, colour, id } of paths) {
      context.beginPath();
      let at;
      for (const p of points) {
        if (p.step > step) break;
        context.lineTo(p.x, p.y);
        at = p;
      }
      context.lineWidth = 3;
      context.strokeStyle = colour + 'b0';
      context.stroke();
      if (at) marks.push({ at, colour, id });
    }
    for (const shot of shots) {
      const age = step - shot.step;
      if (age < 0 || (!steady && age > 24)) continue;
      const colour = shot.by === me.id ? YOU : shot.by === killer ? LAST : ENEMY;
      line(context, shot.from, shot.to, colour + (age > 24 ? '60' : 'ff'), 2);
    }
    for (const { at, colour, id } of marks) mark(context, at, colour, id === killer);
    if (!steady && end) line(context, { x: 0, y: HEIGHT - 1 }, { x: WIDTH * step / end, y: HEIGHT - 1 }, LAST, 2);
  }

  draw(end);
  const duration = end * DT * 1.4, hold = 1.5;
  let elapsed = 0;
  const play = (dt) => {
    elapsed = (elapsed + dt) % (duration + hold);
    draw(elapsed < hold ? end : Math.floor((elapsed - hold) / (DT * 1.4)));
  };
  return { figure, play: steady || !end ? null : play };
}
