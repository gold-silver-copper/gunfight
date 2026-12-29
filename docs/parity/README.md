# Parity with the reference

The reference is `games/gunfight` in `gold-silver-copper/gameta-open` at
`52f93a6f9c395de9d02e087e12bff4951cae7b32`. It was read, never run. Three
audits list what its code does, with the file and line for each behaviour:

| Audit | Covers | Rows |
|---|---|---|
| [journey.md](journey.md) | Ten days out, title, sandbox, saves, HUD, camera | 156 |
| [combat.md](combat.md) | Bodies, guns, rounds, matter, senses, minds | 267 |
| [things.md](things.md) | Items, the outbreak worlds, picture, sound | 362 |

Where its documents and code disagree, the code is what counts. The audits
were made by reading. A handful of their claims were checked again by hand.

## Where the rewrite stands

A state is one of these. Only a passing check in CI makes something verified.

- **verified**: a named test in CI passes for it
- **written**: the code is there and no test shows it works
- **partial**: some of it is written; what is missing is named
- **missing**: not started

| Area | State | Evidence, or what is missing |
|---|---|---|
| Voxel matter, breaking, collapse | written | `tests/unit/matter.test.js` |
| Penetration, ricochet, spall | written | `tests/unit/matter.test.js` covers passing and stopping only |
| Movement, vault, lean, kick, melee | written | `tests/unit/people.test.js`; lean, kick and melee have no test |
| Guns, reloads, parts, fouling | written | `tests/unit/people.test.js` |
| Wounds, armour, treatment, crawling | written | `tests/unit/people.test.js` |
| Grenades, smoke, fuel | partial | Smoke and fuel have no test |
| Doors | written | `tests/unit/people.test.js` |
| Sight, light, hearing | partial | Weather and light rules have no test |
| Hostile minds | partial | `tests/unit/fights.test.js`; panic, flight, surrender and blood trails have no test |
| Quick fights, 22 themes | written | `tests/unit/fights.test.js` |
| Sandbox | partial | Snow and marksman added; starting positions are simpler than the reference |
| Ten days out | written | `tests/unit/journey.test.js` |
| Journey saves | written | `tests/unit/journey.test.js`, `tests/browser/play.spec.js` |
| Item catalogue | written | Counts in `tests/unit/journey.test.js` |
| Kit screen | written | `tests/browser/play.spec.js` |
| Picture | written | Pictures kept by the browser job |
| Sound | written | `tests/unit/sound.test.js` checks the samples, not how they sound |
| Outbreak worlds: residents, needs, homes, utilities, atlas, travel, calendar | missing | |
| Paper map, phones, field journal of messages | missing | |
| Outbreak saves: many worlds, autosave, recovery | missing | |
| Movable furniture | missing | Unreachable in the reference |
| Exporting a ground as a picture | missing | The day's card draws one |
| Playing from scripted commands | partial | `tools/sim.mjs` runs fights; there is no command language |

## Going past it

Each goal has a number to beat and a way to measure it. None is claimed until
the measurement is in this table. The reference's figures are its own, from its
`STATUS.md`, on its owner's desk machine. Ours come from CI runners, so times
are not a like-for-like comparison.

| Goal | The reference | Target | Measured |
|---|---|---|---|
| Worst simulation step in a themed bot fight | 7 to 55 ms | under 16 ms | not yet |
| Time to make a map | 0.5 to 1.5 s | under 0.5 s | not yet |
| Longest quiet stretch in a bot fight | 32 to 41 s in 5 of 40 | under 25 s in all | not yet |
| Same seed and same intents give the same fight | not promised | exact, tested | not yet |
| A kept journey goes on step for step as if never stopped | not promised | exact, tested | not yet |
| Every key can be changed | no | yes, tested | not yet |
| Gamepad | no | yes | not yet |
| Plays with no install, and offline once seen | no | yes, tested | not yet |
| Fallen matter becomes solid matter again | deleted within 6 s | yes, tested | not yet |
| Optics lengthen the look | no effect on the camera | yes | not yet |

## Chosen differences

- An emptied gun that is reloaded chambers itself. The reference needs a key
  that is easy to miss.
- An empty sprint is a walk. In the reference it flickers between the two.
- Creeping through a door is quiet, walking creaks, running bangs. The
  reference's documents say this; its code slams at a walk.
- The title offers a saved journey. The reference can only load from inside one.

## Decisions for the owner

- Loading after death stays, as in the reference. Should one life mean one life?
- Which licence the code is published under. None is granted yet.
