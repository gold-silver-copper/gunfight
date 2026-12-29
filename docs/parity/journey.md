# Journey parity: ways in, the ten days, and everything around a fight

Reference: `gameta-open` at `52f93a6f9c395de9d02e087e12bff4951cae7b32`, folder `games/gunfight`. Every path below is relative to that folder. Line numbers are for that commit only.

Rows marked `reference: not shipped` are documented or proposed but absent or unreachable in the code.

## Feature table

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| JRN-001 | Launch: default | With no mode flag the game opens a new journey on its day 1 card. Clock-derived seed unless `--seed N` is given. The seed is printed. | src/main.rs:327, src/main.rs:356, src/play/days.rs:468 | Start with no arguments: day 1 card, world held at step 0. |
| JRN-002 | Launch: seed | `--seed N` (unsigned 32 bit) gives the same way out, days, grounds, people and loot every time. A seed that does not fit is refused. | src/main.rs:160, crates/sim/src/campaign/mod.rs:275, crates/sim/src/campaign/stage.rs:219 | Build seed N twice: identical itinerary, doors, item place, head count. |
| JRN-003 | Launch: title | `--world` opens the title over a dimmed quick-play world. No controls card is shown or counted until a game begins. | src/main.rs:309, src/windowed.rs:40, src/play.rs:148 | `--world` lands on the title. First-start card appears only on entering a game. |
| JRN-004 | Launch: quick fight | `--theme NAME` and/or `--room N` start a quick fight instead of a journey. Themes `street`, `block`, `town` start an unsaved outbreak of 1, 2, 4 districts and refuse `--room`. | src/main.rs:327, src/play.rs:841, crates/sim/src/run/mod.rs:218 | `--room 2` starts outside room 2 with room 1 marked cleared. |
| JRN-005 | Launch: Column | `--column` begins the journey on After the Column. Only valid for a journey in a window, or with `--map --day`. | src/main.rs:256, src/windowed.rs:52 | Card is headed After the Column. `--column --theme x` is refused. |
| JRN-006 | Launch: practice | `--day N` (1 to 10) plays one day of the seed's journey with the day-one kit. Refused with `--world`, `--theme`, `--room`, `--sim` or headless. | src/main.rs:250, src/play/days.rs:446 | Day 11 and day 0 give errors. Day 4 opens as practice. |
| JRN-007 | Launch: refuse, do not ignore | Unknown flags, missing values and flag combinations that would do nothing end with an error and the usage line. | src/main.rs:245, src/main.rs:324 | Each invalid combination exits non-zero with a reason. |
| JRN-008 | Tool: map picture | `--map FILE` writes a top-down PNG at 12 px per metre with no GPU. `--day N` draws that day, `--storey K` (from 1) a storey. Only the player is marked. Recovery days wash the whole last site gold. No people or items are marked. | src/main.rs:202, src/overview.rs:12, src/overview.rs:86, src/overview.rs:104 | Export a recovery day: gold covers one whole site, no point marker. |
| JRN-009 | Tool: simulation run | `--sim [S] [--bot]` steps a quick fight with no picture (3 s default) and prints per-room figures plus one `RESULT` line. Fails if any position is not finite. It never runs a journey. | src/main.rs:365, src/report.rs:135 | A headless soak prints rooms, hits, shots, time to kill, stall time, clock. |
| JRN-010 | Tool: headless frames | `NATIVE_HEADLESS=1` plays a quick fight for `FRAMES` (60) at 1280x800. Env scripts cursor, fire, clicks, presses, drags, zoom, scale, standing place, kills, gifts, bot. | src/main.rs:99, src/main.rs:558, src/main.rs:678 | Equivalent dev harness can press an action at frame N and save a picture. |
| JRN-011 | Tool: scripted play | `--script WxH[@S]` reads commands on stdin with no window or sound. `--blind` also drops the picture. A script never touches the player's data unless `SCRIPT_DATA_HOME` names a folder. | src/windowed.rs:28, src/windowed.rs:72, src/main.rs:247 | A scripted run leaves saves and settings untouched. |
| JRN-012 | Tool: status line | `status` answers one read-only line for a journey or sandbox. No key names a person or loose item at a distance. Asking changes nothing. | src/play/days.rs:1270, src/play/sandbox.rs:16, src/windowed.rs:232 | Two consecutive reads are equal and the step count is unchanged. |
| JRN-013 | Tool: road table | A small example prints the itineraries of many seeds and how often each scenario came up. | crates/sim/examples/roads.rs:12 | A script lists days, places, asks, shapes and headings for a seed range. |
| JRN-014 | Tool: fly camera | F10 flies a level camera over the map from 40 m. The fight waits meanwhile. | src/windowed.rs:89, src/windowed.rs:177, src/windowed.rs:200 | Toggling it freezes the world clock. |
| JRN-015 | Tool: timings | `GUNFIGHT_TIMINGS` set to anything prints reset and first-frame times on each world swap. | src/windowed.rs:82, src/windowed.rs:308 | Dev flag logs swap cost. |
| JRN-016 | Journey: ten days | A journey is ten days from ten separate pools. The way out is drawn first (boat, train, convoy or plane) and is known from day 1. | crates/sim/src/campaign/mod.rs:275, crates/sim/src/campaign/scenarios.rs:552 | Every seed yields 10 days, last one reaching the drawn way out. |
| JRN-017 | Journey: itinerary laws | Whole-road search obeys the laws listed in Rules. No seed fails. | crates/sim/src/campaign/mod.rs:287, crates/sim/src/campaign/mod.rs:319 | Property test over 3000 seeds: laws hold, no failure. |
| JRN-018 | Journey: continuity of direction | Each day is entered from the side the last was left by. A journey may go across its bearing, never back along it. | crates/sim/src/campaign/mod.rs:180, crates/sim/src/campaign/mod.rs:333 | For all seeds day n+1 heading equals day n exit side, never opposite the bearing. |
| JRN-019 | Journey: mirrored and turned ground | Ground is laid west to east, then optionally mirrored and turned to the heading. The exit sits at the side named on the card. | crates/sim/src/campaign/mod.rs:373, crates/sim/src/campaign/stage.rs:275, crates/sim/src/campaign/stage.rs:339 | Exit lies on the named side for all four headings, mirrored or not. |
| JRN-020 | Journey: goals | Four goals only: clear, eliminate one named person, recover one item, reach the way out. | crates/sim/src/campaign/mod.rs:84, crates/sim/src/campaign/stage.rs:126 | Each goal completes by its own event alone. |
| JRN-021 | Goal: clear | Met when nobody hostile is active. Dead, incapacitated, surrendered and escaped people all count as out. | crates/sim/src/campaign/stage.rs:110, crates/sim/src/campaign/stage.rs:128, crates/sim/src/bots/mod.rs:65 | Last active guard surrenders: exit opens. |
| JRN-022 | Goal: clear can reopen | Pursuers join the hostile list. If they arrive after the map was cleared, the goal is unmet again and the exit shuts until they are out. | crates/sim/src/campaign/stage.rs:128, crates/sim/src/campaign/stage.rs:825, src/play/days.rs:990 | Clear a day with pursuit pending, then pass 40 s and 30 m: exit shuts. |
| JRN-023 | Goal: eliminate | Met when the named person is no longer active, by any means. The target is the hostile farthest from the arrival within 4 m of the last site. | crates/sim/src/campaign/stage.rs:129, crates/sim/src/campaign/stage.rs:345 | Downing others does not open the exit. Target surrendering does. |
| JRN-024 | Goal: recover | Met while the item is anywhere in the survivor's keeping. Dropping it shuts the exit again. | crates/sim/src/campaign/stage.rs:115, crates/sim/src/campaign/stage.rs:130 | Pick up opens, put down closes. |
| JRN-025 | Goal: reach | Met from the start. The day is only to get to the way out. | crates/sim/src/campaign/stage.rs:131 | Exit prompt is live at step 1. |
| JRN-026 | Goal: exits ignore survivors | Once met, the way out opens whoever is standing. One interact press leaves. The prompt gives the number left standing. | src/play/days.rs:1183, src/play/days.rs:833 | Leave with 5 active: allowed, prompt says 5. |
| JRN-027 | Exit: reach | A way out or stairs can be used within 2.5 m. The nearest wins. Stairs are always open. | crates/sim/src/campaign/stage.rs:27, crates/sim/src/campaign/stage.rs:205 | At 2.4 m prompt shows, at 2.6 m it does not. |
| JRN-028 | Exit: refusals | Leaving is refused if not on the feet, if hands are busy or vaulting, or with a lit item. A short notice says why. | crates/sim/src/campaign/stage.rs:831, src/play/days.rs:725 | Press interact mid-reload at the exit: notice, same day. |
| JRN-029 | Exit: item under hand first | Interact takes what lies under the hand before using a door. The prompt says so and names the kit key. | src/play/days.rs:714, src/play/days.rs:1176 | Loot at the exit: first press takes, second press leaves. |
| JRN-030 | Exit: not yet | At a shut exit the prompt states the order still open. Pressing does nothing more. | src/play/days.rs:722, src/play/days.rs:1182 | Recover day without the item: NOT YET prompt, no travel. |
| JRN-031 | Exit: night bill | The prompt adds open wounds and the exact hit points they cost by morning. Not on practice or day 10. | src/play/days.rs:1188, crates/sim/src/campaign/stage.rs:923 | Two open wounds at 70 hp: quoted 8, next day starts at 62. |
| JRN-032 | Transit pass: jacket | A pass with no room in the kit and no free hand goes inside the jacket on interact. It leaves the ground, cannot be dropped, and the goal stays met. | crates/sim/src/campaign/stage.rs:138, crates/sim/src/campaign/stage.rs:166, src/play/days.rs:704 | Full kit and hands: pass still taken, goal met, not in inventory. |
| JRN-033 | Other recovery items | Insulin, antibiotics, filter and radio need one free cell or a free hand. Without it the prompt gives the reason and the kit key. | crates/sim/src/campaign/stage.rs:154, src/hud.rs:698, assets/data/items/salvage.ron:126 | Full kit: refused with a message, goal unmet. |
| JRN-034 | Transit pass: effect | On every later day before day 10 up to 4 fewer guards stand (2 on the Column road), never below 2. Works carried or in the jacket. | src/play/days.rs:863, crates/sim/src/campaign/stage.rs:299, src/play/days.rs:898 | Pass from day 4: day 6 street count falls from 6 to 2. |
| JRN-035 | Transit pass: street storey only | Other storeys of a building are built with no reduction. | src/play/days.rs:788, src/play/days.rs:864 | With a pass, storey 1 is thinned and storey 2 is not. |
| JRN-036 | Card: holds the world | A day card stops the clock until Enter, Space, interact or fire. Held keys are released on closing. | src/play.rs:258, src/play/days.rs:652 | World step count stays fixed while the card shows. The closing click fires no shot. |
| JRN-037 | Card: content | Head: way out, day number, title, place, sky. Ten pips. Middle: consequences, story, brief, field post offer. Foot: order, condition, keys. | src/play/days.rs:1832 | Every listed part is present on a 1280x720 card. |
| JRN-038 | Card: priority when small | Statements in the middle are shown whole or not at all, cut from the end, with three dots if there is room. Head and foot are always whole down to 400x240. | src/play/days.rs:1448, src/play/days.rs:1467 | At 400x240 order, condition and keys are readable. No half sentence. |
| JRN-039 | Card: picture | At 700x420 or larger, if the text fits, a diagram shows the ten-day way and today's ground. | src/play/days.rs:1818, src/play/days.rs:1941, src/play/days.rs:1699 | 960x540 usually shows it. 640x360 never does. |
| JRN-040 | Card: way strip | Each day has a country mark: past pale, today brass, future grey. Red marks under past days count those left standing, one each to 6, then a number. | src/play/days.rs:1705, src/play/days.rs:1713 | Leave 9 standing: the number 9 is under that day. |
| JRN-041 | Card: ground plan | Sites are drawn by kind with arrival, exit, whole-site search wash for recovery, and up to 3 red marks for pursuers. A building is drawn in section. | src/play/days.rs:1745, src/play/days.rs:1793, src/play/days.rs:1804 | No enemy or item position is drawn. |
| JRN-042 | Card: order wording | The order adds the exit side. Recovery names the last site kind to search. Buildings give storeys, direction, last storey name and the way back. | src/play/days.rs:1897 | Text matches ground, shape and heading. |
| JRN-043 | Card: consequence line | Says how many were left at yesterday's place and what they are doing. Wording differs for one, some, all and buildings. | src/play/days.rs:315 | Unit test number agreement for 0 to 15 left. |
| JRN-044 | Card: story callback | At most one line on the journey, by fixed precedence. Every number is counted, not supposed. | src/play/days.rs:385, src/play/days.rs:398 | Table test of each branch in order. |
| JRN-045 | Card: state callback | At most one line on the state: woke under 40 hp, else an empty gun, else empty hands. | src/play/days.rs:416 | 39 hp gives the hp line. A medkit in hand is not empty hands. |
| JRN-046 | Card: condition line | Shows hp of 100, overnight loss, rounds loaded in hand, all rounds carried, open wounds, part to treat, medkit rests. | src/play/days.rs:268, src/play/days.rs:249 | Loading a stowed gun raises only the carried total. |
| JRN-047 | Card: rest | H spends 40% of one medkit's packing for up to 30 hp and treats one injury. Repeatable. The condition line updates. Offered only when hurt and a rest is held. | src/play/days.rs:642, crates/sim/src/campaign/stage.rs:885, src/play/days.rs:1023 | 31 hp plus one rest gives 61. No medkit: nothing happens. |
| JRN-048 | Card: controls page | F1 shows the journey's own key list as bound. Enter, Space, F1, Esc or a click closes it. The briefing is still there after. | src/play/days.rs:602, src/play/days.rs:1241, src/play/days.rs:1492 | F1, Enter, card still showing. Enter again begins. |
| JRN-049 | Card: menu and quit | M goes to the title and Q quits, at once and with no confirmation or save. | src/play/days.rs:667 | From a card, M abandons an unsaved journey. |
| JRN-050 | Road choice | On the first card only, C switches the road, before the first step and never in practice. The ground is rebuilt: same places, fewer people. | src/play/days.rs:165, src/play/days.rs:635 | C twice restores the same head count. C does nothing on day 2. |
| JRN-051 | Road choice after restart | Restart from death or pause skips the card, so the road cannot be changed then. It keeps the road played. | src/play/days.rs:545, src/play/days.rs:547 | Die on Column, press R: Column day 1, no card. |
| JRN-052 | Column naming | The lighter road is named on every card, in the HUD, on the death page and at the end. The normal road is never named. | src/play/days.rs:1050, src/play/days.rs:1261, src/play/days.rs:1848, src/play/days.rs:2002 | Search all screens for the label on both roads. |
| JRN-053 | Column: fewer people | The day's cap, pursuit, building answer and pass effect are halved, rounded up. A normal day never has fewer than 2 people. | crates/sim/src/campaign/mod.rs:52, crates/sim/src/campaign/stage.rs:302, crates/sim/src/campaign/stage.rs:781 | Column day 1 caps at 8, day 2 at 6. |
| JRN-054 | Column: stripped posts | The daily supply gun and trauma kit exist only on the garrison road, days 2 to 9. | crates/sim/src/campaign/stage.rs:404 | Same seed, day 2: garrison ground has one more ground gun cache. |
| JRN-055 | Head count by day | Counts fall from 16 on day 1 to 1 on day 10. See Rules. | crates/sim/src/campaign/mod.rs:238, crates/sim/src/campaign/stage.rs:296 | Count hostiles per day for 50 seeds, none above its cap. |
| JRN-056 | Day 1: military base | Every opening is two base compounds full of soldiers and weapons. | crates/sim/src/campaign/scenarios.rs:207, crates/sim/src/campaign/scenarios.rs:208 | All seeds: day 1 sites are both `base`, cap 16. |
| JRN-057 | Day 1: armoury | 14 loaded military guns with spare feeds, up to 4 of them within 1.6 to 7 m of the start. Then up to 12 fixed finds where places remain. Same on both roads. | crates/sim/src/campaign/stage.rs:385, crates/sim/src/campaign/stage.rs:636 | Count day 1 ground guns: 14 when enough places exist. |
| JRN-058 | Day 1: waking in a room | Seven of eight openings start in a room. Six seconds after the card everyone hostile patrols to that room. | crates/sim/src/campaign/scenarios.rs:211, crates/sim/src/campaign/stage.rs:280, src/play/days.rs:977 | At 6 s all living hostiles have the room as a patrol end. Northgate does not. |
| JRN-059 | Day 3 need | Day 3 always recovers insulin, antibiotics, a filter or a radio. | crates/sim/src/campaign/scenarios.rs:274 | All seeds: day 3 goal is recover, never a pass. |
| JRN-060 | Day 10 duel | Exactly one hostile, on the last site, on either road. No pursuers and no pass effect. | crates/sim/src/campaign/stage.rs:296, crates/sim/src/bots/place.rs:66, src/play/days.rs:877 | 50 seeds, both roads: one hostile. Pursuit 0. |
| JRN-061 | Day 10 is still reach | The lone enemy need not be fought. The way out is open at once. | crates/sim/src/campaign/stage.rs:131, crates/sim/src/campaign/scenarios.rs:521 | Walk past the duel opponent and leave: journey ends. |
| JRN-062 | Carry over | Health, wounds, stamina, look and the whole item tree go to the next ground. The issued kit is replaced, not added to. Map marks are wiped. | crates/sim/src/campaign/stage.rs:745, crates/sim/src/map/travel.rs:96, crates/sim/src/map/travel.rs:120 | Item kinds, rounds, wear and nesting equal before and after. |
| JRN-063 | One clock | A new ground never starts earlier than the one left, so gun timers stay valid. | crates/sim/src/campaign/stage.rs:750 | First trigger pull after a very long day fires. |
| JRN-064 | Night | Each open wound closes and costs 4 hp, never below 21 by the bill. Trauma heals a little. | crates/sim/src/campaign/stage.rs:907, crates/sim/src/campaign/stage.rs:923, crates/sim/src/body/injury.rs:84 | 26 hp with 5 wounds wakes on 21. |
| JRN-065 | Pursuit: number | A third of those left active, rounded up, at most 3, then the road rule. | crates/sim/src/campaign/stage.rs:787 | 4 left gives 2, 7 or more gives 3. Column: 1 and 2. |
| JRN-066 | Pursuit: arrival | On open ground they appear once the day is over 40 s old and the survivor is over 30 m from where it began. A notice says so. | src/play/days.rs:981, src/play/days.rs:990 | At 39 s no arrival at any distance. |
| JRN-067 | Pursuit: where | 14 to 26 m from the survivor, walkable, out of sight, hunting freely. Anyone with no such place is dropped. | crates/sim/src/bots/place.rs:294, crates/sim/src/campaign/stage.rs:806 | Never spawns in view or under 14 m. |
| JRN-068 | Pursuit: cancelled | A saved field post stops pursuit that night. Day 10 always starts with none. | src/play/days.rs:878 | Save post, leave 9: next pursuit is 0. |
| JRN-069 | Building: storeys | Seven buildings of 2 or 3 storeys, up or down. Stairs alternate ends, so every storey is crossed both ways. | crates/sim/src/campaign/scenarios.rs:143, crates/sim/src/campaign/stage.rs:284, crates/sim/src/campaign/stage.rs:325 | Far stairs of one storey are at the near stairs of the next. |
| JRN-070 | Building: storeys kept | A visited storey keeps its bodies, damage, doors and items. It does not run while away. | src/play/days.rs:785, src/play/days.rs:819 | Down a guard, go up and back: still down. Blood and holes remain. |
| JRN-071 | Building: return to item | Drop the item on a storey and the bearing leads to the stairs toward it. No bearing on the same storey. | src/play/days.rs:810, crates/sim/src/campaign/stage.rs:192 | Leave it on storey 2, stand on 1: HUD says stairs. |
| JRN-072 | Building: one answer | On first reaching the street storey with the item, half of all left standing plus yesterday's pursuers come to the door, at most 3. Once only. | src/play/days.rs:801, crates/sim/src/campaign/stage.rs:781 | 4 standing and 1 pursuer: 3 come. Second visit: none. |
| JRN-073 | Building: answer forecast | While carrying upstairs the HUD says how many will wait. It falls as people are put down. | src/play/days.rs:1097 | Forecast equals the requested number on arrival. |
| JRN-074 | Building: exit shut without item | The street exit stays shut until the item is brought down. | crates/sim/src/campaign/stage.rs:205, crates/sim/src/campaign/stage.rs:331 | Try to leave from storey 1 early: refused. |
| JRN-075 | Building: corridor | No guard is posted in the corridor. Four pieces of cover are tried there. Every doorway keeps a clear threshold. | crates/sim/src/campaign/block.rs:546, crates/sim/src/campaign/block.rs:255 | No prop within the gap and 1.3 m either side. Body can pass each cover piece. |
| JRN-076 | Field post: place | Days 2 to 9, street storey, not practice. It is the first supply cache. A brass plus shows within 9 m if in sight. | src/play/days.rs:171, src/play/days.rs:1032 | Day 1 and 10 have none. No bearing leads to it. |
| JRN-077 | Field post: call | F6 within 2 m with a clear line starts a 5 s hold and sends every hostile there. | src/play/days.rs:180, src/play/days.rs:188 | Press at 1.9 m: all hostiles patrol to the post. |
| JRN-078 | Field post: radio or clinic | Even-numbered days are radio posts and free. Odd-numbered days (3, 5, 7, 9) are clinics and cost one medkit rest up front. | src/play/days.rs:195, src/play/days.rs:1042 | Day 3 without a rest: refused, nothing spent. |
| JRN-079 | Field post: lost or saved | Leaving range or line before 5 s loses it for good, with no refund. Holding saves it. One try a day. | src/play/days.rs:952, src/play/days.rs:954 | Step to 2.1 m at 3 s: lost, post gone. |
| JRN-080 | Field post: blocks travel | Stairs and exits are refused during a call. | src/play/days.rs:772 | Post beside the exit: cannot leave during the hold. |
| JRN-081 | Endings | Four endings by precedence: convoy, cut off, evacuated, alone. | src/play/days.rs:205 | Table test the four cases. |
| JRN-082 | End card | Shows OUT, clock, totals, ending and a line per day (down, left, hp). R replays the same seed and road, N or Enter a new seed, M title, Q quit. | src/play/days.rs:1975, src/play/days.rs:674 | Finish: ten rows. R returns to the first card. |
| JRN-083 | Death ends the run | After death the exit does nothing. After 1 s the DEAD page shows. | src/play.rs:43, src/play/days.rs:694, src/play.rs:263 | Dead at the exit: interact does not travel. |
| JRN-084 | Death: fast retry | A fresh R press during that second restarts at once. R held at death must be released first. A win never skips the beat. | src/play.rs:485, src/play.rs:458 | Hold R through death: no restart until released and pressed. |
| JRN-085 | Death page: journey lines | Adds day, title, place, road and journey time above the usual lines. | src/play/days.rs:1248, src/play.rs:786 | First line reads day N of 10 and the place. |
| JRN-086 | Death page: cause | Killed or bled out, time alive, last hit (whose, weapon, distance) or grenade or fuel blast, up to 3 parts bled from, seed. | src/killed.rs:54, src/killed.rs:26 | Die to own grenade: named as your own grenade with distance. |
| JRN-087 | Practice identity | A practice says so on its head, card and end. It ends with its day. R begins the same day again, N the same day number of a new seed. It has no field post, pursuit or night quote. | src/play/days.rs:851, src/play/days.rs:1852, src/play/days.rs:1982, src/play/days.rs:676 | Finish: PRACTICE OVER, never OUT. |
| JRN-088 | Save: journey | F5 saves the journey to one slot, on a card, in the fight or on the end card. Not when dead or on the pause page. Any earlier save is replaced. | src/play/days.rs:613, src/play/days.rs:599, src/store.rs:273 | Save, act, F9: same body, kit, storey, card, step. |
| JRN-089 | Load: journey | F9 loads on a card, in the fight, on the end card or on the death page. Not on the pause, controls or journal page. It can also replace a different seed. | src/play/days.rs:614, src/play/days.rs:747 | Die, press F9: back at the save. |
| JRN-090 | Load: from title | reference: not shipped. The title has no entry for the journey slot. Start any journey, then press F9. | src/title.rs:813, src/play/days.rs:593 | Decide deliberately. A Continue journey row would be an addition. |
| JRN-091 | Save: exact state | Saves mid-action, during a call, and every visited storey. Unfinished hands continue. | src/play/days.rs:127, src/play/days.rs:133, crates/sim/src/checkpoint.rs:174 | Save mid-reload, load: reload resumes at the same progress. |
| JRN-092 | Save: refusals | Torn, altered, other-version, other-content or inconsistent saves are refused whole. Play goes on and a line says why. | src/store.rs:320, src/play/days.rs:137, crates/sim/src/checkpoint.rs:198 | Truncate one byte: refused, current journey untouched. |
| JRN-093 | Save: never automatic | A journey has no autosave. Quitting, closing or going to the title loses unsaved progress. | src/play/session.rs:186, src/play/session.rs:223, src/windowed.rs:149 | Close the window mid-journey: slot unchanged. |
| JRN-094 | Save: slot survives | Neither death nor finishing deletes the slot. | src/store.rs:293, src/play/days.rs:846 | Finish a journey, press F9: older save loads. |
| JRN-095 | Sky per day | Light, cloud, warmth and name follow the country and the day's seed. The card names it. It affects sight for both sides. | crates/sim/src/campaign/mod.rs:191, src/play.rs:393 | Sky named on the card equals the one in the sim. |
| JRN-096 | Sky: indoor | No rain, snow or fog inside a building. The way is dim, the last storey bright and cold. | crates/sim/src/campaign/mod.rs:200, src/play/days.rs:570 | All storeys report zero precipitation. |
| JRN-097 | Sky: weather | Outdoors, cloud 0.9 or more brings rain 0.7. Daylight under 0.5 brings fog 0.45. | src/play/days.rs:570 | A grey noon rains. A dusk is foggy. |
| JRN-098 | Torches | At daylight under 0.62 everyone starts with the torch on. | crates/sim/src/campaign/stage.rs:552 | Dusk day: guards carry lit torches at step 0. |
| JRN-099 | Lamps | Red beacons at every way out and stair, cool or warm lamps by site, corridor rows in blocks, up to 3 lamps on a site with none. | crates/sim/src/campaign/stage.rs:425, crates/sim/src/campaign/stage.rs:462, crates/sim/src/campaign/stage.rs:498 | Each door has a beacon. Bridges are lit. |
| JRN-100 | Loot: daily finds | Each ground gets one worn item and one medical item, more on some days. | crates/sim/src/campaign/stage.rs:632 | See the finds table. |
| JRN-101 | Loot: furniture | Wardrobes, lockers, crates and filing cabinets are searchable and hold 1 or 2 items set by the seed when the storey is made. | crates/sim/src/campaign/furnishings.rs:82, crates/sim/src/campaign/furnishings.rs:141 | Take one, leave, return: still gone. |
| JRN-102 | Loot: added furniture | Open grounds get themed furniture in spare corners, clear of doors, standing places and the start. | crates/sim/src/campaign/furnishings.rs:18 | No added prop blocks an entry or spot. |
| JRN-103 | No needs | No hunger, thirst or sleep on a journey. Drink, eat and sleep keys do nothing. | crates/sim/src/campaign/stage.rs:293, src/play/session.rs:242 | 15 minutes on one ground gives no needs notices. |
| JRN-104 | Paper map key | M in the fight still opens the paper map, since each arrival is issued a sheet. | src/play.rs:309, crates/sim/src/map/travel.rs:137 | Decide whether to keep. It opens in a journey. |
| JRN-105 | Zoom is not cover | Enemies may fire at whatever the opening view would show, however far in the player zooms. Zooming out widens it. Journey only. | src/play.rs:402 | Zoom in fully: enemy 6 m off may still fire. |
| JRN-106 | HUD: day line | Top right: day of 10, title, storey, journey clock. Half size if over 60% of the width. | src/play/days.rs:1048 | Matches state at every size. |
| JRN-107 | HUD: order line | Top left: the order, with count left on clear days or a stair bearing on recover days. Brass once met, then the way out bearing. | src/play/days.rs:1062, src/play/days.rs:1070 | No bearing to people or items ever appears. |
| JRN-108 | HUD: notices | Passing notices sit above the order, wrapped, with three dots if cut. Hidden under the kit screen. | src/play/days.rs:1115 | Long notice never overlaps the order at 400x240. |
| JRN-109 | HUD: ground labels | WAY OUT dim until open then brass, UP, DOWN. A label gives way to text already there. | src/play/days.rs:1207 | Labels never cover other words. |
| JRN-110 | HUD: named target outline | Only the live named person gets an outline, and only on eliminate days, never on a card. Drawing limits it to where seen. | src/play/days.rs:553 | Outline goes when the goal is met. |
| JRN-111 | HUD: readout | HP, bleeding, shock, part to treat, crawl state, armour hits, gun with tags, warnings, task bar. | src/hud.rs:459 | See the HUD table. |
| JRN-112 | HUD: figure and wind | 15-part body figure tinted by damage with pulsing bleeds, and a stamina bar. | src/hud.rs:408, src/hud.rs:433 | Leg hit tints that leg. Below 20% wind turns red. |
| JRN-113 | HUD: magazine | Rounds drawn one each to 40, with count plus chambered round. | src/hud.rs:578 | 29 plus chambered shows 29+1. |
| JRN-114 | HUD: slots | Weapons 1 to 3 and quick slots 4 to 0 bottom right, the held one lit. Lifted or halved only if they would cross the readout. | src/hud.rs:770, src/hud.rs:139 | At 400x240 no text overlaps. |
| JRN-115 | HUD: crosshair | Opens with spread. A dot marks the pointer when climb has carried the aim off it. A laser adds a red dot. | src/hud.rs:308 | Recoil opens the arms by projected spread. |
| JRN-116 | HUD: morale label | Near the cursor and in sight: SURRENDERED, FLEEING, PANIC, PINNED. | src/hud.rs:112 | Label only within 90 px and if seen. |
| JRN-117 | HUD: senses | Dark edges by blood loss, off in steady or high contrast. MUFFLED with seconds left after loud noise. | src/hud.rs:71, src/play.rs:650 | Steady on: no vignette, muffled text stays. |
| JRN-118 | HUD: pick-up prompt | Names the item or container, or the reason it cannot be taken. | src/hud.rs:665 | Prompt equals what the key then does. |
| JRN-119 | Camera | Straight down, leads toward the cursor, whole-number zoom, never shakes. Steady turns the lead off. | src/camera.rs:39, src/camera.rs:64 | Steady: view centre equals the body always. |
| JRN-120 | Pause page | Esc stops the clock. Resume, again, new seed, journal, controls, title, quit. | src/play.rs:706 | Clock equal before and after a pause. |
| JRN-121 | Pause: journey restarts | R restarts the journey, or the practice day, with no card. N does the same with a new seed. Neither asks first. | src/play.rs:563, src/play/days.rs:545 | From day 5, R: day 1 at once. |
| JRN-122 | Click-through guard | A click or key that closes a page or the kit does nothing in the fight until pressed again. | src/play.rs:376 | Click resume and hold: no shot. |
| JRN-123 | Field journal | I opens paged notes with the world held: date and weather, condition, carried water and food, people met, last 6 map marks. A and D or the wheel turn pages. Leaves the way it came. | src/play/journal.rs:26, crates/sim/src/journal.rs:64, src/pages.rs:151 | From pause, Esc returns to pause. |
| JRN-124 | Controls card | The full key card opens once at a profile's first quick game or world. Never unasked on a journey. | src/play.rs:158, src/pages.rs:252 | Fresh profile, journey: none. Quick play: shown once. |
| JRN-125 | Title: rows | Ten days out, Continue, Quick play, Customize quick play, Sandbox, New world, Load world, Settings, Controls, Quit. | src/title.rs:813 | All present in this order. |
| JRN-126 | Title: first focus | Focus starts on Continue if a usable world is kept, else on Quick play, not on Ten days out. | src/title.rs:231 | Fresh profile, press Enter: quick play. |
| JRN-127 | Title: input | Mouse, arrows, Tab, Enter, Space, Esc, F1. Off rows are skipped. All input is used up. | src/title.rs:338, src/title.rs:432 | Typing letters on the menu chooses nothing. |
| JRN-128 | Title: quick play | One press starts a random fight of 2 or 3 sites. Win by clearing all rooms. Best time is kept. | src/play/session.rs:83, src/play.rs:461, assets/data/gunfight.ron:14 | Clear: CLEARED page with time and best. |
| JRN-129 | Title: custom quick play | Pick place (random, themes, street, block, town) and seed. Empty seed means fresh each time. Again and new seed keep the place. | src/title.rs:872, src/play.rs:589 | Seed 42 at market repeats exactly. |
| JRN-130 | Title: sandbox | Two pages of options and Launch on both. See Rules. | src/title.rs:855, src/title/sandbox.rs:34 | Launch starts the chosen setup. |
| JRN-131 | Sandbox: presets | Four presets. Changing preset resets every option except the seed. Edited presets are marked. | src/title/sandbox.rs:60, src/title/sandbox.rs:77, src/title/sandbox.rs:99 | Change weather, then preset: weather resets. |
| JRN-132 | Sandbox: opening | The player starts in a room 1.25 m from a real door, first enemy 2 m beyond it. Treatment uses an open lane instead. | crates/sim/src/map/sandbox.rs:94, crates/sim/src/map/sandbox.rs:109, crates/sim/src/map/sandbox.rs:117 | Geometry check for 4 buildings and 20 seeds. |
| JRN-133 | Sandbox: ordinary fight | Only starting conditions are set. AI, treatment and ending are the normal ones. Weather and light stay fixed. | src/play/sandbox.rs:1, src/play/sandbox.rs:69 | Rain setup still rains after 5 minutes. |
| JRN-134 | Sandbox: zero enemies | No objective and no ending. The HUD says PRACTICE with the clock. | crates/sim/src/map/sandbox.rs:85, src/hud.rs:619 | Runs on until left. |
| JRN-135 | Sandbox: edit and replay | R replays, N rerolls the seed, M returns to the same setup. No best time, no save. | src/play.rs:557, src/play.rs:573, src/play.rs:462, src/pages.rs:44 | M from pause: options as launched. |
| JRN-136 | Sandbox: launch failure | If no clear door or too few places exist, the setup page shows the reason. | crates/sim/src/map/sandbox.rs:38, crates/sim/src/map/sandbox.rs:54, src/play.rs:576 | Error text shown, options kept. |
| JRN-137 | Settings | Volume 0 to 100% by 10, camera lead or steady, size auto to 4x limited by the window, contrast. Kept in the profile. | src/title.rs:888, src/kept.rs:12, src/title.rs:72 | Restart: settings persist. |
| JRN-138 | Settings: unreadable file | An unreadable profile is left untouched and nothing is written for the session. | src/kept.rs:53, src/kept.rs:116 | Corrupt file bytes are unchanged after a settings edit. |
| JRN-139 | Outbreak: new world | Name, seed and size (1, 2, 4 districts, default 2) create a kept world. | src/title.rs:913, src/play/session.rs:113 | Created world appears in Load. |
| JRN-140 | Outbreak: load and delete | Kept worlds list newest played first with age, day, state, seed. Delete asks, with keep as default. Broken worlds are listed with the reason. | src/store.rs:516, src/title.rs:945, src/title.rs:660 | One corrupt file does not hide the others. |
| JRN-141 | Outbreak: autosave | Saves every 18000 steps (5 min), on waking, on death, on P, on leaving by road and on window close. | src/play/session.rs:223, src/play/session.rs:186, src/windowed.rs:149 | Kill the process: at most 5 minutes lost. |
| JRN-142 | Outbreak: failed save | The pause page opens with the reason. The live world stays. Discard and quit is offered. | src/play/session.rs:197, src/play.rs:515 | Disk full: no progress is dropped silently. |
| JRN-143 | Outbreak: recovery | A damaged latest save falls back to the previous one with a warning. A death is never undone that way. | src/store.rs:466, src/store.rs:725 | Corrupt current: warning, previous state. |
| JRN-144 | Outbreak: death and successor | Death leaves the world vacant. Continuing asks, then a new person arrives there. | src/play/session.rs:134, src/title.rs:567 | Old body and items remain. |
| JRN-145 | Outbreak: travel | Two presses at the road within 4 s leave for the next settlement. Zombies left add a detour. No return. | src/play/travel.rs:10, crates/sim/src/map/travel.rs:44 | One press only prompts. 8 left gives a 10 h detour. |
| JRN-146 | Improvised melee | A swing or thrown item hits one person once, respecting cover, and never consumes the item. Swings damage matter too. | crates/sim/src/brawl.rs:33, crates/sim/src/brawl.rs:164, crates/sim/src/brawl.rs:211 | Bat needs several swings to down 100 hp. |
| JRN-147 | Performance pacing | 60 steps a second, at most 2 catch-up steps a frame. | src/windowed.rs:35 | Slow frames slow the game, not skip it. |
| JRN-148 | Sound volume and silence | Volume applies to the whole mix. World sound stops at the title and on world swaps, ambience on pause. | src/windowed.rs:157, src/windowed.rs:278, src/windowed.rs:212 | No sound leaks into the title. |
| JRN-149 | Reduced audio | `GUNFIGHT_REDUCED_AUDIO=1` drops ringing and body sounds. Environment only, no menu option. | crates/sound/src/lib.rs:112 | Consider a menu option. |
| JRN-150 | Domestic openings | reference: not shipped. The house, shelter, cells, ward, night shift, bus, bakery and farmhouse openings are documented only. | docs/ten-days-out.md:59, crates/sim/src/campaign/scenarios.rs:208 | Do not build from the doc. Build bases, or decide otherwise. |
| JRN-151 | Death replay | reference: not shipped. A last-3-seconds review is only a research idea. | docs/arcade-roadmap.md:130 | None. |
| JRN-152 | Open mezzanine storeys | reference: not shipped. Storeys are separate worlds swapped at stairs. | docs/arcade-roadmap.md:129, src/play/days.rs:79 | None. |
| JRN-153 | Dive or fast drop into cover | reference: not shipped. Only a roadmap suggestion. | docs/arcade-roadmap.md:120, src/bindings.rs:77 | None. |
| JRN-154 | Learned movement | reference: not shipped. | docs/arcade-roadmap.md:131 | None. |
| JRN-155 | Music | reference: not shipped. The docs index mentions music and replay proposals. The roadmap itself rules out a forced soundtrack. | docs/README.md:5, docs/arcade-roadmap.md:31 | None. |
| JRN-156 | Separate ambience volume | reference: not shipped. One volume only. | docs/arcade-roadmap.md:112, src/kept.rs:12 | None. |

## Rules and numbers

Units: metres, seconds, hit points. 60 steps a second. A body has 100 hp. The player crawls at 20 hp or less (assets/data/people.ron:113).

### Journey search laws

- Seeds: the itinerary generator is seeded by mixing the journey seed with a fixed salt. Each day's own seed mixes the journey seed with the day number (crates/sim/src/campaign/mod.rs:276, crates/sim/src/campaign/mod.rs:373). The generator is xorshift64 over a SplitMix-style mix. Matching old seeds bit for bit is only needed if old seeds must give old roads.
- Order of draws: way out (4 equally likely), bearing (4), then days 1 to 10 (crates/sim/src/campaign/mod.rs:277).
- For each day: keep scenarios open to this way out, shuffle them, shuffle each one's asks, try each in turn, go deeper, back up on failure (crates/sim/src/campaign/mod.rs:287).
- A day may follow only if all hold (crates/sim/src/campaign/mod.rs:319):
  - At most one transit pass in a journey.
  - At most two buildings of storeys.
  - Days 4 to 9 never repeat the previous day's goal. Days 3 to 4 and 9 to 10 are exempt.
  - The exact list of sites is not the same as the day before.
- A finished road must hold at least one clear and one eliminate (crates/sim/src/campaign/mod.rs:290). Recover and reach are guaranteed by days 3 and 10.
- Shapes: row and abreast leave straight on. Elbow leaves to the left, or to the right if mirrored (crates/sim/src/map/layout.rs:150, crates/sim/src/campaign/mod.rs:180).
- Mirror: even chance, except an elbow entered while already across the bearing must turn back onto it (crates/sim/src/campaign/mod.rs:348).
- Card limits checked by the old tests: title 12 letters, place 34, brief 110. A brief never names a compass way, a day or another journey's way out (crates/sim/src/campaign/mod.rs:387).

### Head counts and kit tier

The cap is set by day (crates/sim/src/campaign/mod.rs:238). `(s)` is per storey of a building. Tier is added to the site's own gear tier.

| Day | Garrison cap | Column cap | Garrison with pass | Column with pass | Tier added |
|---|---|---|---|---|---|
| 1 | 16 | 8 | - | - | 0.00 |
| 2 | 12 | 6 | - | - | 0.05 |
| 3 | 10, 4 (s) | 5, 2 (s) | - | - | 0.10 |
| 4 | 8, 4 (s) | 4, 2 (s) | - | - | 0.15 |
| 5 | 7, 3 (s) | 4, 2 (s) | 3, 2 (s) | 2 | 0.21 |
| 6 | 6 | 3 | 2 | 2 | 0.27 |
| 7 | 5 | 3 | 2 | 2 | 0.33 |
| 8 | 4, 2 (s) | 2 | 2 | 2 | 0.39 |
| 9 | 3 | 2 | 2 | 2 | 0.45 |
| 10 | 1 | 1 | 1 | 1 | 0.60 |

- Formula for days 1 to 9: max(2, road(cap) - road(pass ? 4 : 0)). `road(n)` is n, or n/2 rounded up on the Column (crates/sim/src/campaign/stage.rs:299).
- The pass cannot be held before day 5, since it is first offered on day 4. The pass column for buildings applies to the street storey only (src/play/days.rs:788).
- Split over sites: each site takes the remaining people divided by the remaining sites, rounded up, while keeping one back for every later site (crates/sim/src/bots/place.rs:65). On day 10 the one person is on the last site.
- The theme's own hostile range is drawn but not used on a journey (crates/sim/src/bots/place.rs:64, crates/sim/src/bots/place.rs:70).
- Placement: reachable open ground, unseen from the arrival, 1.2 m apart. At least 8 m from the arrival, or 6.5 to 8 m if places run short (crates/sim/src/bots/place.rs:82, crates/sim/src/bots/place.rs:92). Fewer than the cap may fit. A site with nobody causes a rebuild.

### Building a day

- Up to 8 tries, then an error (crates/sim/src/campaign/stage.rs:222). Open ground lays 4 candidate plans and keeps the best score (crates/sim/src/campaign/stage.rs:250).
- Score rewards entries (3.5 each to 5), spread of standing places (to 6), patrol beats (0.8 each to 6), low cover (0.65 each to 18), tall walls (0.25 each to 28), low to tall ratio (4 times, ratio to 1.5), breakable pieces (0.9 each to 20), doorways (1.4 each to 12), zones (0.8 each to 16), props (0.2 each to 36) (crates/sim/src/map/layout.rs:518).
- Row length limit on a journey is 260 m, 134 m in quick play (crates/sim/src/campaign/stage.rs:238, assets/data/gunfight.ron:16). Gap between sites 8 m. Start 3 m from the field's edge, behind a 4 m wall 1.5 m ahead (crates/sim/src/map/layout.rs:127, crates/sim/src/map/layout.rs:342, assets/data/gunfight.ron:21).
- Approaches: a two-turn track 3.2 m wide, asphalt 45% else gravel. Up to 2 earth banks 0.85 m high, then up to 5 props on the first leg and 4 on later ones (crates/sim/src/map/layout.rs:379, crates/sim/src/map/layout.rs:448).
- Way out: walkable ground nearest the exit side, starting 2.5 m in. On an elbow it lines up with the last site (crates/sim/src/campaign/stage.rs:723).
- Item: the free standing place in the last site farthest from the arrival (crates/sim/src/campaign/stage.rs:372). Search area is that whole site, or the whole last storey (crates/sim/src/campaign/stage.rs:181).
- Free places for loot: walkable, over 6 m from the arrival, over 1 m from people, 2 m apart (crates/sim/src/campaign/stage.rs:357).

### Buildings

| Building | Half length, north, south | Bays | Storeys | Way | Fit: way, last | Last storey |
|---|---|---|---|---|---|---|
| Carver (crates/sim/src/campaign/scenarios.rs:143) | 23, 10, 10 | 4 | 3 | up | flats, wards | CLINIC |
| Infirmary (crates/sim/src/campaign/scenarios.rs:152) | 27, 10, 7 | 5 | 2 | up | wards, wards | DISPENSARY |
| Laboratory (crates/sim/src/campaign/scenarios.rs:161) | 18.5, 10, 10 | 3 | 3 | up | offices, wards | LABORATORY |
| Cold store (crates/sim/src/campaign/scenarios.rs:170) | 20, 10, 6.5 | 3 | 2 or 3 | down | stores, stores | COLD STORE |
| Tower (crates/sim/src/campaign/scenarios.rs:179) | 18.5, 9.5, 9.5 | 3 | 3 | up | offices, offices | PASS OFFICE |
| Car park (crates/sim/src/campaign/scenarios.rs:188) | 25, 7, 10 | 4 | 2 | down | stores, offices | CONTROL ROOM |
| Pit (crates/sim/src/campaign/scenarios.rs:197) | 29, 7, 7 | 5 | 2 or 3 | down | stores, offices | PAY OFFICE |

- Corridor half width 1.3. Stairwell 4 long, half depth 3. Door 1.0. Rooms behind the front ones only at depth 8.5 or more. Threshold 1.3 each side. Body room 0.4 (crates/sim/src/campaign/block.rs:96, crates/sim/src/campaign/block.rs:127).
- Wards have one bay fewer, never under 2 (crates/sim/src/campaign/block.rs:416). Inner doors: missing with chance 0.2 + 0.2 per storey, else 25% broken, else hinged (crates/sim/src/campaign/block.rs:352).
- Guards come from the fit: flats use `home`, offices and wards `office`, stores `cells` (crates/sim/src/campaign/block.rs:50).
- A prop in a threshold slides up to 6 m in 0.25 m steps to a free place, or is left out (crates/sim/src/campaign/block.rs:255).
- Ward and office partitions have glass from 1.05 to 2.05 m (crates/sim/src/campaign/block.rs:187).

### Terms carried between days

Order on leaving a day (src/play/days.rs:833):

1. Count left and down on all storeys. Down means dead or incapacitated only (src/play/days.rs:232).
2. On day 10 or in practice: log, show the end card, stop.
3. Build the next ground with the road and the pass.
4. Carry the body and kit over. Then apply the night.
5. Set pursuit from those left, or 0 if the post was saved or the next day is 10.
6. Write the card. Reset storey, answer and field post. Keep posts saved and lost, pass, road, log.

Carried for the journey: body, items, jacket pass, saved posts, lost posts, road, clock, log.

### Pursuit and answer

- Pursuit = road(min(3, left / 3 rounded up)) (crates/sim/src/campaign/stage.rs:787).
- Checked every 20 steps. Needs more than 40 s of the day, on all storeys together, and more than 30 m (src/play/days.rs:969, src/play/days.rs:981).
- Buildings: no pursuit during the day. Answer = road(min(3, standing / 2 rounded up + pursuit)) (crates/sim/src/campaign/stage.rs:781). Pursuit was already road-adjusted, so the Column halves it twice.
- Arrivals and the answer use the first archetype listed for `home`, the militia (crates/sim/src/campaign/stage.rs:811, assets/data/gunfight.ron:172). They try 400 random points 14 to 26 m off (crates/sim/src/bots/place.rs:303). In a building this is round the player, not at the door itself.

### Night and rest

- Night: cost = 4 per open wound. Result is not below min(21, current hp) (crates/sim/src/campaign/stage.rs:923). At 21 hp or less it costs nothing.
- Night trauma recovery by care: untreated 0.05, stable 0.10, treated 0.30. Shock pool falls 8 if no loss (crates/sim/src/body/injury.rs:84).
- Rest: needs a medkit with 40% packing. A full kit gives 2 rests. Adds up to 30 hp, treats the worst untreated injury, takes 12 off the shock pool (crates/sim/src/campaign/stage.rs:28, crates/sim/src/campaign/stage.rs:865, crates/sim/src/body/injury.rs:77). Allowed at full hp if an injury or shock remains (crates/sim/src/campaign/stage.rs:879).

### Field posts and endings

- State: untouched, calling (end step), reached or lost. Reset to untouched each new day (src/play/days.rs:59, src/play/days.rs:884).
- F6 checks in order: at the post and untouched, may leave, clinic payment. Then the call starts and all hostiles here are sent (src/play/days.rs:188).
- F6 needs the fight to have full input: no kit screen, map or page (src/play/days.rs:694).
- Endings, first match wins, read at the final exit (src/play/days.rs:205):
  1. CONVOY: 3 or more posts saved.
  2. CUT OFF: any post lost.
  3. EVACUATED: hp below half.
  4. ALONE.
- So lost posts do not matter once three are saved. Skipping all posts gives ALONE or EVACUATED.

### Loot numbers

- Day 1: up to 4 guns at 1.6 to 7 m from the start, topped up to 14 from other places. Classes cycle carbine, rifle, battle, SMG, shotgun, DMR, LMG, pistol, military or police only (crates/sim/src/campaign/stage.rs:385, crates/sim/src/campaign/stage.rs:599).
- Day 1 finds, in this order while places last: heavy carrier, heavy helmet, large pack, heavy rig, trauma kit, tourniquet, frag, smoke, ear protection, red dot, 5.56 suppressor, vertical grip (crates/sim/src/campaign/stage.rs:636).
- Garrison days 2 to 9, each storey: one carbine-class gun and one trauma kit (crates/sim/src/campaign/stage.rs:406).
- Days 2 to 10, each storey: 1 worn item and 1 medical item. Day 3, 6, 9: a medkit too. Days 3, 5, 7, 9: one tactical item (crates/sim/src/campaign/stage.rs:632).
  - Worn, days 2 to 4: light helmet, soft vest, small pack, light rig, light carrier.
  - Worn, days 5 to 10: heavy helmet, heavy carrier, large pack, heavy rig, light carrier.
  - Medical: medkit, bandage, tourniquet, trauma kit.
  - Tactical: smoke, ear protection, 9 mm or .45 suppressor, red dot, holo, vertical grip, 5.56 compensator.
- Start kit: one gun (pistol 3, shotgun 1.2, revolver 0.8, SMG 0.6 by weight), 3 or 4 spare feeds, rig, pack, 2 or 3 medical items (assets/data/kits.ron:153).
- Recovery items are one cell each. Masses: insulin 0.9, antibiotics 0.7, filter 1.1, radio 1.4, pass 0.02 kg (assets/data/items/salvage.ron:126, assets/data/items/salvage.ron:203).
- Furniture contents (crates/sim/src/campaign/furnishings.rs:82): filing cabinet dressings, wardrobe clothes and bags, lockers work gear and light attachments, crate tools, bags and rifle attachments. 1 or 2 items each.

### Sky

| Country | Seed even | Seed odd |
|---|---|---|
| Home | first light: 0.30, 0.10 | a grey dawn: 0.36, 0.80 |
| City | a grey noon: 0.90, 0.95 | late afternoon: 0.68, 0.15 |
| Country | a clear morning: 0.90, 0.05 | autumn haze: 0.80, 0.50 |
| Industry | overcast and cold: 0.75, 1.00 | a low sun: 0.42, 0.10 |
| Landing | dusk: 0.36, 0.05 | the last of the light: 0.32, 0.60 |

Values are daylight, cloud (crates/sim/src/campaign/mod.rs:208). Buildings: up 0.50, 0 on the way. Down 0.42, 0.90. Last storey 0.95, 1.0 (crates/sim/src/campaign/mod.rs:200).

### Card details

- Roomy layout at 700x420 or more: margins 12% wide, 9% high. Text takes 56% of the width. Picture box starts at 60% across, 30% wide, 66% high (src/play/days.rs:1458, src/play/days.rs:1938, src/play/days.rs:1951).
- Falls back to plain if the story would not fit (src/play/days.rs:1941).
- Middle order: message, road note (first card), consequence lines, brief, field post offer, echoes. Cut from the end (src/play/days.rs:1878).
- Consequence lines in order: post result, who was left, pass effect, story callback (src/play/days.rs:876). Echoes: undressed wounds, state callback.
- Story precedence: recovered item carried, pass in jacket, pass in kit, day 10 tally, day 6 half-way tally, crossed without downing anyone, eliminated with others left (src/play/days.rs:398).
- Counts are words to twelve, then figures (src/play/days.rs:300).
- Search kinds: house, fields, block, office, market, warehouse, compound, yard, causeway (src/play/days.rs:1904).
- Way strip marks: at most 6 single marks per past day (src/play/days.rs:1716).

### Journey HUD lines

| Place | State | Says |
|---|---|---|
| Top right | always | COLUMN (if so), DAY n/10, title, STOREY a/b, clock m:ss |
| Top left | clear, unmet | order, n LEFT (this ground) |
| Top left | recover, item on another storey | order, STAIRS UP or DOWN, bearing, metres |
| Top left | other unmet | order only |
| Top left | met | DONE, YOU HAVE IT or the order. Then WAY OUT or STAIRS with bearing and metres |
| Top left | met, above or below the street, not answered | adds UP TO n or NOBODY AT THE STREET DOOR |
| Door prompt | exit open | LEAVE, n LEFT STANDING, wounds and cost |
| Door prompt | exit shut | NOT YET and the order |
| Post | within 9 m in sight | FIELD POST, then the F6 offer within 2 m, then HOLD POST with seconds |

Evidence: src/play/days.rs:1032, src/play/days.rs:1048, src/play/days.rs:1070, src/play/days.rs:1173. Bearings are 8-way with north at +y (src/hud.rs:291). Notices last 2 to 5 s: most 4, post and arrivals 5, exit refusals 2 (src/play/days.rs:586).

### General HUD

- Grid 2 px, margin 8 cells, line 18 px at scale 1 (crates/draw/src/layout_ui.rs:5, crates/draw/src/layout_ui.rs:38).
- HP red below 40. SHOCK shown above 15%. Bleeding gives hp per second and the worst part (src/hud.rs:467).
- Gun line: name, mode, SUPP, BIPOD (crouched and still), LASER, spare MAGS or LOOSE, TORCH, EAR PRO, throw key. Warnings: NOT CHAMBERED, FOULED below 0.7 condition (src/hud.rs:508).
- Figure reaches full red at 40 damage in a part (src/hud.rs:411). Crosshair gap 2 to 44 cells (src/hud.rs:66).
- Vignette starts above 5% shock (src/hud.rs:74).
- Quick play line: room a/b, left, down, clock, seed. Outbreak: date, life, zombies left (src/hud.rs:617).

### Camera

- World is 32 px per metre times a whole number 1 to 6. The opening one is nearest to 40 logical px per metre, so 1 at scale 1 (src/camera.rs:15, src/camera.rs:42). Outbreak opens one notch closer (src/play.rs:867).
- Lead eases at rate 10 per second. Per pixel it grows from 0.45 screen px near the middle to 0.9/32 m at an edge (src/camera.rs:22, src/camera.rs:69).
- Enemy fire is allowed only inside the shown view less a 1.5 m margin (crates/sim/src/bots/mod.rs:81, assets/data/minds.ron:113).

### Saves

| | Journey | Outbreak world |
|---|---|---|
| Slots | 1 (`worlds/road.save`) | any number, current plus previous |
| When | F5 only | auto, P, death, travel, close |
| Write | temp file, flush, rename | temp, re-read, verify, rename |
| Backup | none | previous generation |
| Limits | 128 MiB file, 512 MiB expanded per world | same |

Evidence: src/store.rs:280, src/store.rs:293, src/store.rs:674, crates/sim/src/checkpoint.rs:64. Data folder is `$XDG_DATA_HOME/gunfight`, else `~/.local/share/gunfight`.

A journey save is refused for (src/store.rs:320, src/play/days.rs:133, crates/sim/src/checkpoint.rs:198): bad length or checksum, too large, other format number (2), other world format (`GFWRLD06`), any change in the content data files, no such day, storey count or current storey mismatch, wrong ground seed, clock running backwards, goal mismatch, pursuit on day 10, extra or missing storeys, any impossible world state (missing owners, circular containers, non-finite places). Storage locked by another copy is also refused (src/store.rs:444).

Saved: seed, road, practice, day, storey, stage, card and its lines, log, clocks, answer, jacket pass, pursuit, post state and tallies, plus every visited storey's world (src/play/days.rs:66, src/play/days.rs:127). The itinerary is rebuilt from the seed (src/play/days.rs:114).

Profile file: seen_card, best_s, volume (0 to 1), steady, scale (0 auto to 4), contrast. Bad values become defaults (src/kept.rs:72).

### Sandbox

| Option | Values | Meaning |
|---|---|---|
| preset | Practice, Defender, Treatment, Tracking | resets all but the seed |
| building | home, office, cqb, warehouse | one site of that theme |
| weather | Clear, Rain, Fog | rain 0.9, fog 0.95. Cloud 0 when clear, else 0.8. No snow |
| light | Noon, Dusk, Night | 12:00 at 1.0, 18:00 at 0.35, 23:00 at 0 with all lamps dead |
| seed | 0 to 4294967295 | typed or rolled |
| loadout | operator, defender, survivor | defender always has a pistol |
| ammo | Full, Loaded, Empty | Loaded removes spares. Empty also empties guns |
| injury | Healthy, Arm, Leg, Torso, Critical | a 35-damage pistol hit to right forearm, left thigh, torso, left thigh |
| enemies | 0 to 4 | too many for the place is an error |
| enemy kit | guard, rifleman, heavy, militia, breacher | archetype and tactics |

Evidence: src/title/sandbox.rs:74, src/play/sandbox.rs:60, src/play/sandbox.rs:124, src/play/sandbox.rs:150. Critical also drops hp to 16 and adds that loss to shock (src/play/sandbox.rs:143). The wound ignores armour (src/play/sandbox.rs:138).

| Preset | Building | Weather | Light | Loadout | Ammo | Injury | Enemies |
|---|---|---|---|---|---|---|---|
| Practice | home | Clear | Noon | operator | Full | Healthy | 1 guard |
| Defender | home | Rain | Noon | defender | Full | Arm | 1 guard |
| Treatment | cqb | Clear | Noon | operator | Full | Leg | 1 heavy |
| Tracking | office | Clear | Night | operator | Full | Healthy | 1 militia |

Evidence: src/title/sandbox.rs:60. Treatment: the first enemy is alert, has just lost sight, and suppresses for 1.0 s (src/play/sandbox.rs:85). Tracking: the first enemy has a leg wound and patrols to the standing place farthest from the door (src/play/sandbox.rs:102, crates/sim/src/map/sandbox.rs:66). Six layouts are tried (crates/sim/src/map/sandbox.rs:39). Firing lanes tried: 6, 4, 3.2 m in 8 directions (crates/sim/src/map/sandbox.rs:120). Extra enemies stand over 4 m from the player and 1.2 m apart (crates/sim/src/map/sandbox.rs:134).

### Title pages

- Smallest picture 400x240. Largest UI scale is min(width/400, height/240), 1 to 4 (src/title.rs:67, src/title.rs:72).
- Names to 24 letters, seeds to 10 digits. A seed over the 32-bit limit is refused with a message (src/title.rs:60, src/title.rs:64).
- Pages: main, sandbox, kit and opposition, quick play, settings, new world, load world, controls, confirm (src/title.rs:122).
- Suggested world name follows the seed until typed over: 16 first words by 12 second words (src/title.rs:76, src/title.rs:426).
- Volume stops at its ends under the arrows. Other values wrap (src/title.rs:463).
- An error stays until the next key or click (src/title.rs:356).
- Load page columns: name, age, day, vacant or occupied, seed, recovery mark (src/store.rs:563).

### Keys that differ on a journey

| Key | On a day card | In the journey fight | Elsewhere |
|---|---|---|---|
| Enter, Space | begin | Space vaults | menu choose |
| F, left click | begin | interact, fire | same as fight |
| C | change road (first card) | crouch | crouch |
| H | rest | put away held item | put away |
| M | title | paper map | title on pages |
| F1 | journey controls | journey controls | full card |
| F5, F9 | save, load | save, load | nothing |
| F6 | nothing | field post | nothing |
| J, K, L | nothing | nothing | drink, eat, sleep |
| Q | quit | lean left | quit on pages |
| R | nothing | reload | again on end pages |
| N, Enter | - | - | end card: new journey |
| I | nothing | field journal | field journal |

Evidence: src/play/days.rs:593, src/bindings.rs:133, src/play/session.rs:242.

### Close contact

- Swing: contact at 40% of its time. Reach 1.05 m plus item size to 0.45. Target within a cone of cosine 0.55 (crates/sim/src/brawl.rs:14, crates/sim/src/brawl.rs:20, crates/sim/src/brawl.rs:52).
- Damage is 20 times strength. Swing strength 0.9 + 0.55 heft, throw 1.0 + 0.45 heft. Heft is the square root of mass, at most 1.4 (crates/sim/src/brawl.rs:68, crates/sim/src/brawl.rs:172, crates/sim/src/brawl.rs:232).
- Throw: leaves the hand at 0.12 s, speed distance / 0.55 clamped to 4 to 12 m/s, hits within 0.42 m, once (crates/sim/src/brawl.rs:15, crates/sim/src/brawl.rs:195, crates/sim/src/brawl.rs:230).

### Outbreak travel

- Exits: one district leads to a two-district block, two or three to a four-district town, four to a new one-district region (crates/sim/src/map/travel.rs:33).
- Detour hours: 0 if clear, else 6 plus half the zombies left, rounded up (crates/sim/src/map/travel.rs:54).

### Scenario table

82 scenarios. Lines refer to `crates/sim/src/campaign/scenarios.rs`. Each ask also has one original sentence of briefing. Write new ones: say what is there and why it matters, never what the player did.

| Day | Title | Place | Ground (sites in order, or building) | Shapes | Asks | Toward | Line |
|---|---|---|---|---|---|---|---|
| 1 | Garrison (wakes in a room) | Fort Halstead military base | base then base | row, elbow | reach the far side | any | 209 |
| 1 | Armoury (wakes in a room) | Redstone ordnance base | base then base | row, elbow | reach the perimeter road; eliminate the armoury officer | any | 212 |
| 1 | Parade (wakes in a room) | Alder Cross military base | base then base | row, elbow | reach the main gate; eliminate the duty sergeant | any | 216 |
| 1 | Airbase (wakes in a room) | Stane Field military base | base then base | row, elbow | reach the perimeter fence; eliminate the flight officer | any | 220 |
| 1 | Motor pool (wakes in a room) | Kestrel military base | base then base | row, elbow | reach the service road; eliminate the motor captain | any | 224 |
| 1 | Ordnance | Northgate military base | base then base | row, elbow, abreast | reach the outer gate; eliminate the depot major | any | 228 |
| 1 | Command (wakes in a room) | Chalk Hill military base | base then base | row, elbow | reach the ridge track; eliminate the base commander | any | 232 |
| 1 | Stockade (wakes in a room) | Wickham military base | base then base | row, elbow, abreast | reach the tree line | any | 236 |
| 2 | Crossing | The Ferrier district | cqb then market then office | row, elbow | reach the far side | any | 243 |
| 2 | Bridge | Saltgate bridge | bridge then market or terrace | row, elbow | reach the far bank; eliminate the bridge captain | any | 246 |
| 2 | Checkpoint | The Harrow Road checkpoint | roadblock then cells or cqb | row, elbow, abreast | reach the open road; eliminate the examiner | any | 250 |
| 2 | Arcades | The Exchange arcades | market then market then ruin or office | row, elbow | reach the glass doors | any | 254 |
| 2 | Sidings | Cutler's sidings | railyard then terrace or works | row, elbow, abreast | reach the far fence; eliminate the yardmaster | any | 257 |
| 2 | Old Town | Old Town, Marten Street | ruin then ruin then terrace or market | row, elbow | reach the ring road | any | 261 |
| 2 | Precinct | The civic precinct | office then ward or cells | row, elbow, abreast | reach the park gates; eliminate the recruiter | any | 264 |
| 2 | Towpath | The canal at Weir End | bridge then ruin or shelter then terrace | row, elbow | reach the last lock | any | 268 |
| 3 | Medicine | Carver Block | Carver (building) | - | recover insulin | any | 275 |
| 3 | Cold store | The meat market cellars | Cold Store (building) | - | recover insulin | any | 278 |
| 3 | Wards | Saint Agnes infirmary | Infirmary (building) | - | recover antibiotics | any | 281 |
| 3 | Set | The college laboratories | Laboratory (building) | - | recover radio | any | 284 |
| 3 | Pharmacy | Bellwether's pharmacy | market then ward | row, elbow, abreast | recover antibiotics; recover insulin | any | 287 |
| 3 | Aid | The aid convoy, Mill Hill | roadblock then camp or shelter | row, elbow, abreast | recover filter; recover antibiotics | any | 291 |
| 3 | Waterworks | Saltern waterworks | works then bridge or marsh | row, elbow, abreast | recover filter | any | 295 |
| 3 | Surgery | The surgery at Marsh End | terrace or shelter then farmhouse | row, elbow, abreast | recover insulin; recover antibiotics | any | 298 |
| 3 | Listeners | The listening post, Cope Hill | woods then cells or compound | row, elbow, abreast | recover radio | any | 302 |
| 4 | Market | Corn Hall market | market then cqb or ruin | row, elbow, abreast | clear; eliminate the toll keeper | any | 309 |
| 4 | Yard | The drill yard | cqb then cqb | row, elbow, abreast | clear; recover pass | any | 313 |
| 4 | Tower | The Meridian building | Tower (building) | - | recover pass | any | 317 |
| 4 | Headquarters | Police headquarters, Union Square | office then cells | row, elbow, abreast | clear; eliminate the inspector | any | 320 |
| 4 | Press | The Courier print works | works then market or office | row, elbow, abreast | eliminate the printer; recover pass | any | 324 |
| 4 | Tram sheds | The tram sheds, Albion Road | railyard then cqb or shelter | row, elbow, abreast | clear; reach Albion Road | any | 328 |
| 4 | Close | The cathedral close | ruin then ruin or farmhouse | row, elbow, abreast | reach the gatehouse; eliminate the deacon | any | 332 |
| 5 | Paper | District offices, Ferrier Street | office then office | row, elbow, abreast | recover pass; eliminate the registrar | any | 340 |
| 5 | Flyover | The Orbital flyover | bridge then roadblock | row, elbow, abreast | reach the slip road; eliminate the spotter | any | 344 |
| 5 | Estate | The Larkhill estate | terrace then terrace or shelter | row, elbow, abreast | clear; eliminate the landlord | any | 348 |
| 5 | School | Larch Road school | ward or office then cqb or shelter | row, elbow, abreast | clear; recover pass | any | 352 |
| 5 | Car park | The Ringway car park | Car Park (building) | - | recover pass | any | 356 |
| 5 | Garage | Number 9 bus garage | works then roadblock | row, elbow, abreast | clear; eliminate the dispatcher | any | 359 |
| 5 | Stadium | The Vale Park stadium | market then camp | row, elbow, abreast | reach the turnstiles; eliminate the commissioner | any | 363 |
| 6 | Open ground | The Harrow fields | open then open | row, elbow, abreast | reach the far gate; eliminate the watcher | any | 371 |
| 6 | Farm | Sedge farm | open then home or farmhouse | row, elbow, abreast | clear; recover pass | any | 375 |
| 6 | Woods | Hag Wood | woods then woods | row, elbow, abreast | reach the edge of the wood; eliminate the trapper | any | 379 |
| 6 | Causeway | The flood causeway | marsh or open then bridge | row, elbow, abreast | reach dry land; clear | any | 383 |
| 6 | Orchard | Pell orchard | woods then farmhouse | row, elbow, abreast | eliminate the steward; clear | any | 387 |
| 6 | Deserters | The deserters' camp, Long Barrow | open or woods then camp | row, elbow, abreast | clear; eliminate the corporal | any | 391 |
| 6 | Priory | Wenlow priory | ruin then open or marsh | row, elbow, abreast | reach the valley road; eliminate the preacher | any | 395 |
| 7 | Camp | The quarry camp | open or quarry then compound | row, elbow, abreast | eliminate the quartermaster; reach the track | any | 403 |
| 7 | Moor | The relay station, Black Moor | open then compound or cells | row, elbow, abreast | clear; recover pass | any | 407 |
| 7 | Marsh | Gannet marsh | marsh then marsh | row, elbow, abreast | reach firm ground; eliminate the wildfowler | any | 411 |
| 7 | Lodge | The shooting lodge, Ardle | woods then farmhouse or home | row, elbow, abreast | eliminate the gamekeeper; recover pass | any | 415 |
| 7 | Village | Nether Combe | terrace then open or farmhouse | row, elbow, abreast | clear; reach the top of the lane | any | 419 |
| 7 | Pit | Blackstone quarry | quarry then quarry or works | row, elbow, abreast | clear; eliminate the blaster | any | 423 |
| 7 | Airfield | The gliding club, Marl Down | open then warehouse | row, elbow, abreast | reach the perimeter road; recover pass | any | 427 |
| 8 | Depot | The rail depot | warehouse then warehouse | row, elbow, abreast | recover pass; clear | any | 435 |
| 8 | Station | Number 2 pumping station | compound then warehouse or works | row, elbow, abreast | eliminate the foreman; clear | any | 439 |
| 8 | Timber | Holm timber yard | woods then railyard | row, elbow, abreast | clear; reach the log road | any | 443 |
| 8 | Power | Thornley power station | works then compound | row, elbow, abreast | eliminate the engineer; reach the cooling ponds | any | 447 |
| 8 | Refinery | The Calder refinery | works then works | row, elbow, abreast | clear; eliminate the chemist | any | 451 |
| 8 | Containers | The inland port | railyard then railyard | row, elbow, abreast | reach the main gate; recover pass | any | 455 |
| 8 | Pithead | Number 4 pit | Pit (building) | - | recover pass | any | 459 |
| 9 | Works | The cement works | warehouse or works then office | row, elbow, abreast | reach the river road; recover pass | river | 466 |
| 9 | Locks | The Gorse lock gates | bridge then compound | row, elbow, abreast | eliminate the lock keeper; clear | river | 470 |
| 9 | Boatyard | Ferris boatyard | works then marsh | row, elbow, abreast | clear; eliminate the chandler | river | 474 |
| 9 | Marshalling | The marshalling yard | railyard then railyard | row, elbow, abreast | clear; eliminate the controller | rail | 478 |
| 9 | Signals | Hallam signal works | warehouse then cells or cqb | row, elbow, abreast | eliminate the signalman; recover pass | rail | 482 |
| 9 | Viaduct | The Crane viaduct | bridge then railyard | row, elbow, abreast | reach the junction road; clear | rail | 486 |
| 9 | Weighbridge | The customs weighbridge | roadblock then warehouse | row, elbow, abreast | clear; recover pass | road | 490 |
| 9 | Barracks | The frontier barracks | camp then cells or cqb | row, elbow, abreast | eliminate the provost; clear | road | 494 |
| 9 | Truck stop | The Ridge truck stop | market then roadblock | row, elbow, abreast | reach the frontier road; eliminate the fixer | road | 498 |
| 9 | Fuel farm | The aviation fuel farm | works then open or compound | row, elbow, abreast | clear; eliminate the bowser driver | air | 502 |
| 9 | Radar | The radar huts, Stane Ridge | quarry then compound | row, elbow, abreast | clear; recover pass | air | 506 |
| 9 | Foundry | The Anvil Lane foundry | works then works or warehouse | row, elbow, abreast | eliminate the armourer; clear | any | 510 |
| 9 | Freight | The freight sheds, Dock Road | railyard then warehouse | row, elbow, abreast | clear; eliminate the tallyman | any | 514 |
| 10 | The landing | Tannery reach | open then warehouse then compound | row, elbow | reach the boat | river | 522 |
| 10 | Last lock | Gorse basin | marsh then works then compound or camp | row, elbow | reach the boat | river | 525 |
| 10 | Fish quay | The fish quay, Staithe | market then railyard then bridge or compound | row, elbow | reach the boat | river | 528 |
| 10 | Last train | Hallam junction | railyard then warehouse then camp or compound | row, elbow | reach the train | rail | 531 |
| 10 | The halt | Black Moor halt | open or quarry then compound then railyard | row, elbow | reach the train | rail | 534 |
| 10 | Frontier | The Kite Pass frontier post | roadblock then compound then bridge or roadblock | row, elbow | reach the convoy | road | 537 |
| 10 | Depot road | The relief depot, Ridge End | quarry or woods then camp then warehouse | row, elbow | reach the convoy | road | 540 |
| 10 | Airstrip | Cold Harbour airstrip | open then warehouse then camp or compound | row, elbow | reach the plane | air | 543 |
| 10 | Racecourse | Highmoor racecourse | market then compound then open | row, elbow | reach the plane | air | 546 |

## Contradictions

Docs are `docs/ten-days-out.md` unless said. Code wins.

1. **Openings.** The guide lists a house, shelter, cells, ward and others for day 1 (docs/ten-days-out.md:59). All 8 openings are military bases (crates/sim/src/campaign/scenarios.rs:207). Comments and tests in the code still speak of the house.
2. **Difficulty curve.** The guide never says numbers fall. Code drops the cap from 16 to 1 while gear tier rises (crates/sim/src/campaign/mod.rs:234).
3. **Column rule per site.** The guide and code comments say each site's own number is halved (docs/ten-days-out.md:26, crates/sim/src/campaign/mod.rs:43). On a journey the site number is never used. Only the day's cap is halved (crates/sim/src/bots/place.rs:65).
4. **Column and gear.** One paragraph says nothing but people changes and no gear differs (docs/ten-days-out.md:26). A later one says supply posts are stripped (docs/ten-days-out.md:72). Code strips days 2 to 9 only. Day 1's armoury is full on both roads (crates/sim/src/campaign/stage.rs:385, crates/sim/src/campaign/stage.rs:406).
5. **Column minimum.** "No ground has fewer than two" (docs/ten-days-out.md:26). Day 10 has one (crates/sim/src/campaign/stage.rs:299). The guide itself calls it a duel.
6. **One life.** "Die and the journey is over" (docs/ten-days-out.md:3). F9 works on the death page and the slot is never removed (src/play/days.rs:615).
7. **One sitting.** The title says one sitting (src/title.rs:698). F5 and F9 exist.
8. **Surviving exits.** "The way out opens the moment the objective is met" (docs/ten-days-out.md:51). On clear days late pursuers shut it again (crates/sim/src/campaign/stage.rs:128, crates/sim/src/campaign/stage.rs:825).
9. **Pass scope.** The guide says it reduces opposition before the duel (docs/ten-days-out.md:77). It does so only on street storeys (src/play/days.rs:788). A code comment says it thins the last day (crates/sim/src/campaign/scenarios.rs:48). It does not (src/play/days.rs:863).
10. **Clinic days.** The guide does not say which posts are clinics. Code: days 3, 5, 7, 9 (src/play/days.rs:195).
11. **Endings.** The guide implies failed signals and condition combine (docs/ten-days-out.md:74). Code uses strict precedence, and three saved posts override any loss (src/play/days.rs:205).
12. **Answer place.** The guide says they are at the street door (docs/ten-days-out.md:76). They appear 14 to 26 m from the player, out of sight, and any without a place are dropped (crates/sim/src/bots/place.rs:294).
13. **Rest.** The guide gives 30 hp only (docs/ten-days-out.md:82). It also treats one injury and eases shock (crates/sim/src/campaign/stage.rs:884).
14. **Night cost.** "Never your last" (docs/ten-days-out.md:81). The real floor is 21 hp (crates/sim/src/campaign/stage.rs:924).
15. **Kit at the start.** "Sidearm or shotgun" (docs/ten-days-out.md:86). SMGs are also drawn (assets/data/kits.ron:157).
16. **Later loot.** "Later days leave heavier armour" (docs/ten-days-out.md:86). True from day 5, but day 1 already lays out the heaviest set (crates/sim/src/campaign/stage.rs:636).
17. **No map.** The guide says no map dots (docs/ten-days-out.md:20). True of the HUD. The paper map still opens with M (src/play.rs:309).
18. **Sandbox memory.** "Settings are reusable in the session" (docs/ten-days-out.md:42). They return only through M from a running sandbox. A new title page starts from Practice (src/title.rs:249, src/play.rs:557).
19. **Status keys.** The guide's list omits route, practice, at_px, under, refused, pocket, slots and armour (docs/ten-days-out.md:93, src/play/days.rs:1286, src/play/days.rs:1323, src/play/days.rs:1374).
20. **Roadmap paths.** It places the sim under `engine/gunfight` (docs/arcade-roadmap.md:46). In this tree it is `games/gunfight/crates`.
21. **Roadmap audit table.** It lists the 60-step retry lock and full renderer rebuilds as current (docs/arcade-roadmap.md:51). Both are fixed (src/play.rs:485, src/windowed.rs:281).
22. **Roadmap checkpoint warning.** It says saves skip fixtures and turn needs on (docs/arcade-roadmap.md:67). Fixtures are saved and checked (crates/sim/src/checkpoint.rs:295). Journey loads turn needs off again (src/store.rs:340).
23. **Broken links.** The roadmap and docs index link `campaign-status.md`, and the index links `execution-prompt.md` (docs/arcade-roadmap.md:3, docs/README.md:9). Neither is in the tree.
24. **Unverified claims.** Roadmap frame times, test counts and sound levels were not measured in this audit (docs/arcade-roadmap.md:23).

## Decisions the rewrite should make on purpose

- Whether F9 after death stays.
- Whether the title offers the journey slot.
- Whether late pursuers may reopen a finished clear day.
- Whether the pass should thin every storey.
- Whether title, quit and restart should warn about unsaved progress.

## Scope of this audit

Read by source only. Nothing was built or run. The listed files were read in full. Borrowed numbers were read in part from the bots, run, travel, injury, bindings, sound and data files. Atlas drawing, needs, residents, sound mixing and weapon rules belong to other areas.
