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

States and measurements below are from the CI run of `96d964e`, unless they say
otherwise. What has been added since is under "Beyond the reference".

| Area | State | Evidence, or what is missing |
|---|---|---|
| Voxel matter, breaking, collapse | verified | `tests/unit/matter.test.js` |
| Penetration, ricochet, spall | partial | `tests/unit/matter.test.js` covers passing and stopping; ricochet and spall have no test |
| Movement, vault, lean, kick, melee | partial | `tests/unit/people.test.js` covers walking and vaulting; lean, kick and melee tests await CI |
| Guns, reloads, parts, fouling | partial | `tests/unit/people.test.js` covers firing, reloading and counting rounds; parts and fouling have no test |
| Wounds, armour, treatment, crawling | verified | `tests/unit/people.test.js` |
| Grenades, smoke, fuel | partial | `tests/unit/people.test.js` covers blasts; smoke and fuel tests await CI |
| Doors | verified | `tests/unit/people.test.js` |
| Sight, light, hearing | partial | `tests/unit/people.test.js` covers sight; weather, light and wall-loss tests await CI |
| Hostile minds | partial | `tests/unit/fights.test.js`; surrender and blood-trail tests await CI; panic and flight have no test |
| Quick fights, 22 themes | verified | `tests/unit/fights.test.js` |
| Sandbox | partial | Snow and marksman added; starting positions are simpler than the reference |
| Ten days out | verified | `tests/unit/journey.test.js`: the roads, and every day walked to the end |
| Journey saves | verified | `tests/unit/journey.test.js`, `tests/browser/play.spec.js` |
| Item catalogue | verified | Counts in `tests/unit/journey.test.js` |
| Kit screen | partial | `tests/browser/play.spec.js` covers dragging and taking; turning, splitting and unloading have no browser test |
| Picture | written | Pictures kept by the browser job |
| Sound | written | `tests/unit/sound.test.js` checks the samples, not how they sound |
| Outbreak worlds: residents, needs, homes, utilities, atlas, travel, calendar | missing | |
| Paper map, phones, field journal of messages | missing | |
| Food, drink and phones | missing | Still required for the outbreak (THG-119 to THG-138, THG-184 to THG-186). The items are in the catalogue; nothing puts them in a world, and eating does nothing |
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
| Worst simulation step in a themed bot fight | 7 to 55 ms | under 16 ms | 11.6 ms in run of `96d964e`; 16 to 20 ms in the runs before it, so not held yet |
| Time to make a map | 0.5 to 1.5 s | under 0.5 s | 0.19 to 0.36 s, first measured run |
| Longest quiet stretch in a bot fight | 32 to 41 s in 5 of 40 | under 25 s in all | 39.9 s: missed |
| Same seed and same intents give the same fight | not promised | exact, tested | passes |
| A kept journey goes on step for step as if never stopped | not promised | exact, tested | passes |
| Every key can be changed | no | yes, tested | passes for one key; the rest share its code |
| Gamepad | no | yes | written: sticks and buttons; no test with a real one |
| Plays with no install, and offline once seen | no | yes, tested | passes |
| Fallen matter becomes solid matter again | deleted within 6 s | yes, tested | passes |
| Optics lengthen the look | no effect on the camera | yes | not yet |

## Beyond the reference

Each is checked by the named test in CI.

| What | Checked by |
|---|---|
| A quick fight is one district held by squads that share what they know, pin, flank, search, breach thin walls and call for help | `tests/unit/fights.test.js` |
| Nobody in a fight stands still for 25 seconds, by day or night, whether the player moves, holds a place or hides | `tools/still.mjs` |
| A radio post, an armoury and an aid post to take in any order, and a last stand in whichever is last | `tests/unit/fights.test.js`, measured by `tools/stakes.mjs` |
| A call for help takes time and can be stopped | `tests/unit/fights.test.js` |
| Grenades rigged to doors | `tests/unit/doors.test.js` |
| Lamps shot out, and darkness that hides whoever stands in it, by one rule for both sides | `tests/unit/dark.test.js` |
| Dust from broken masonry hides people for a while | `tests/unit/matter.test.js` |
| Bodies with weight: planted feet, reloads that are seen, people knocked back, to a knee and flat | `tests/unit/pose.test.js`, `tests/unit/people.test.js` |
| To act is to touch: lying flat, dragging a body, shoving loose furniture whole through the one grid, doors held by what stands behind them, and people who find that out and get in another way | `tests/unit/touch.test.js` |
| One body for everyone: fear, breath, exhaustion and pain build up and wear off, and hands, legs and heart follow from them | `tests/unit/body.test.js` |
| How one died, replayed from above | `tests/unit/death.test.js` |
| The player's own looks | `tests/unit/looks.test.js` |

How hard a last stand is for a person is not known: `tools/stakes.mjs` plays it
with one who cannot die, and compares one place with another.

## Chosen differences

- Squads hold the days of a journey as well. In runs by the tests' own player of
  all ten days, twelve of each, 72 of 120 ended in death in the first release
  and 97 of 120 since.

- An emptied gun that is reloaded chambers itself. The reference needs a key
  that is easy to miss.
- Near misses unsteady the player's hands as they do anyone's. The reference
  only sounds them.
- Nothing is laid over the picture for shock, blood loss or blasts.
- An empty sprint is a walk. In the reference it flickers between the two.
- Creeping through a door is quiet, walking creaks, running bangs. The
  reference's documents say this; its code slams at a walk.
- The title offers a saved journey. The reference can only load from inside one.

## Decisions for the owner

- Loading after death stays, as in the reference. Should one life mean one life?
- Whether a journey should be as hard as squads have made it.
- Which licence the code is published under. None is granted yet.
