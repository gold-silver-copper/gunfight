# Combat parity spec

Source: `gameta-open` at `52f93a6f9c395de9d02e087e12bff4951cae7b32`, folder `games/gunfight`. Everything was read through git. Nothing was run.
Evidence paths are relative to `games/gunfight`, except paths starting `physics/`, which are relative to the repo root.
Units: m, s, kg, J, rad, hp. z is up. One step is 1/60 s. One world voxel is 1/32 m (3.125 cm).
"Derived" marks a value I calculated from the cited code and data. It was not observed in the running game.
`reference: not shipped` marks something documented, or present in data, that play cannot reach.

## 1. Feature table

### Movement and body

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-001 | Three paces | Creep 1.3, walk 3.0, run 6.0 m/s, before load and stance. Walk input longer than 1 is clamped to 1. | assets/data/people.ron:118; crates/sim/src/body/walk.rs:62-68,516,531 | Unloaded person on flat ground settles at each speed within 1% |
| CMB-002 | Fast start and stop | Full pace is reached in 0.1 s. A run stops as quickly as it starts. | assets/data/people.ron:117-118; crates/sim/src/body/walk.rs:538-549 | 0 to 6 m/s and back takes at most 7 steps each way |
| CMB-003 | Turning | Body turns to the aim at 10 rad/s, or 2.2 rad/s while crawling. Movement direction is independent of facing. | crates/sim/src/body/walk.rs:28,450-454 | A half turn takes about 0.31 s upright, 1.43 s crawling |
| CMB-004 | Wall collision | A circle of radius 0.24 is kept out of still matter between 0.35 and 1.65 m high. It slides on slants and rounds corners. | crates/sim/src/body/walk.rs:29-37,248-269 | Walk at 45 degrees into a wall: slides, never overlaps |
| CMB-005 | Low steps ignored | Matter lower than 0.35 is walked over. There is no height change. | crates/sim/src/body/walk.rs:29-33 | A 0.30 kerb does not stop a walker; 0.40 does |
| CMB-006 | Rescue from inside matter | A body embedded in matter is pushed to the nearest free spot at 2 m/s, searching 0.5, 2 then 6 m. | crates/sim/src/body/walk.rs:38-41,306-323 | Spawn in a wall: free soon, no teleport |
| CMB-007 | People pass through people | Standing people are not physics bodies. Only still matter and doors interact with them. | crates/sim/src/body/mod.rs:30-35 | Two walkers cross without blocking |
| CMB-008 | Sprint wind | Wind runs 1 to 0 in 12 s of sprint and refills in 20 s. It drains only when running above 0.5 m/s. | assets/data/people.ron:114-116; crates/sim/src/body/walk.rs:490-497 | Healthy sprint empties at 12.0 s; rest refills in 20 s |
| CMB-009 | Exhausted sprint flickers | At zero wind the pace alternates run and walk each step while run is held. Derived mean is 5.5 m/s unloaded, not 3.0. | crates/sim/src/body/walk.rs:491-501 | Decide deliberately. Parity: about 5.5. Likely intent: 3.0 until some wind returns |
| CMB-010 | Lung and shock cost wind | Exertion is `1 + 2*lung + shock`. Drain is multiplied by it, recovery divided by it. | crates/sim/src/body/walk.rs:492-497 | Full lung injury sprints 4 s and refills in 60 s |
| CMB-011 | Encumbrance | Pace is multiplied by `sqrt(78/(78+load_kg))` and by the needs factor. Load counts everything carried, however nested, and loaded rounds. | crates/sim/src/items/ops.rs:970-991; crates/sim/src/needs.rs:153-155 | 20 kg load gives 0.892 of base speed |
| CMB-012 | Load does not slow hands or turning | Only pace, plus stumble on injured legs, reads load. Old parity promised slower hands and turning. | crates/sim/src/items/ops.rs:987; crates/sim/src/tasks/mod.rs:431-503; docs/parity.md:35 | `reference: not shipped`. Heavy pack leaves reload time unchanged |
| CMB-013 | Crouch | Toggle. Hips drop 0.38 at 2.6 m/s. Speed falls smoothly to 0.6 of pace. | crates/sim/src/body/walk.rs:42-45,484-503; assets/data/people.ron:21; src/input.rs:87-92 | Fully crouched in 0.15 s; walk becomes 1.8 m/s |
| CMB-014 | Voluntary prone | The stance exists, but the player's key toggles only stand and crouch. Prone is forced by crawling. | crates/sim/src/intent.rs:43-49; src/input.rs:87-92; crates/sim/src/body/walk.rs:477-478 | `reference: not shipped`. No prone key |
| CMB-015 | Lean | Held left or right. Shoulders move up to 0.32 sideways in 0.25 s, feet stay. | crates/sim/src/body/moves.rs:29-36,76-91 | Full lean shifts head and gun; release returns upright |
| CMB-016 | Lean blocked by wall | A lean stops where a 0.2 radius at 1.1 to 1.75 m high would touch matter. Returning is never blocked. | crates/sim/src/body/moves.rs:33-36,82-90 | Lean into an adjacent wall yields no lean |
| CMB-017 | Lean exposes and sees | Sight, muzzle and hit zones all follow the leaned pose. | crates/sim/src/body/moves.rs:3-8 | Lean past a corner: both sides can see and hit the head |
| CMB-018 | Vault | Needs walk input over 0.3, low cover starting within 0.7, and torso room within a further 1.4. Takes 0.7 s. | crates/sim/src/body/moves.rs:37-47,95-123; crates/sim/src/body/walk.rs:461-476 | 0.9 wall is crossed in 0.7 s; a 1.2 wall refuses |
| CMB-019 | Vault path | Smooth across, half-sine up, clears the top by 0.06. Footsteps sound at take-off and landing. The gun dips and returns. | crates/sim/src/body/moves.rs:59-73,127-144; crates/sim/src/tasks/pose.rs:55-61 | Feet peak at top plus 0.06 at the midpoint |
| CMB-020 | Vault refused when hurt | Crawling, or a leg at 0.7 impairment or worse, cannot vault. | crates/sim/src/body/walk.rs:461-471; crates/sim/src/body/health.rs:74-77 | Lame person walks into the wall and stays |
| CMB-021 | Footsteps from distance | One step per half stride. Step length is `0.55 + 0.08*speed`. | crates/sim/src/body/rig.rs:288-296; crates/sim/src/body/walk.rs:552-563 | 10 m of walking gives about 13 steps; running fewer |
| CMB-022 | Limp | Injured legs dip on their own half stride, slowing and swerving the body. Load and running worsen the stumble. | crates/sim/src/body/walk.rs:403-409,524-529 | One bad leg gives alternating slow and fast half strides |
| CMB-023 | Lame cannot run | Leg impairment of 0.7 or more turns run into walk. | crates/sim/src/body/walk.rs:479-480; crates/sim/src/body/injury.rs:126-132 | 24 hp to one shin prevents running until treated |
| CMB-024 | Hit slows | A hit halves pace for 0.3 s. | assets/data/people.ron:120-122; crates/sim/src/body/walk.rs:504-508 | Speed target halves for 18 steps |
| CMB-025 | Crouched under fire | Crouching lowers all hit zones and eyes, so low cover hides them. There is no separate dodge or accuracy modifier for shooters. | crates/sim/src/body/walk.rs:666-681; crates/sim/src/sight/mod.rs:266-274 | Crouch behind 0.9 wall: standing shooter at range cannot see |

### Guns

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-030 | Hands gate firing | A gun fires only when its holder is up and has no hand task running or queued. | crates/sim/src/weapon/mod.rs:257-259; crates/sim/src/tasks/mod.rs:234-240 | Trigger during reload fires nothing |
| CMB-031 | Click fires this step | A tap shorter than a step still fires. The player's shot uses the pose of this step, not the last one. | src/input.rs:96-97; crates/sim/src/weapon/mod.rs:510-517 | Click after a fast aim change goes to the new aim |
| CMB-032 | Player semi repeats when held | Held trigger repeats semi guns at the mechanical rate for the player. Bots need a new pull for each shot. | crates/sim/src/weapon/mod.rs:275-281,846-969 | Player hold empties a pistol; bot hold fires once |
| CMB-033 | Burst | One pull fires the gun's burst count (3 in all data). Releasing clears the remainder. | crates/sim/src/weapon/mod.rs:270-281,300-307 | Release after round one stops the burst |
| CMB-034 | Automatic | Fires while held, no faster than the cycle rounded up to whole steps. | crates/sim/src/weapon/mod.rs:279-284,533-534 | 0.085 s gun fires every 6 steps |
| CMB-035 | Fire mode key | Cycles the gun's own modes in 0.35 s. | crates/sim/src/tasks/mod.rs:340,568-573; assets/data/tasks.ron:25-26 | Selector wraps; one-mode gun stays |
| CMB-036 | Dry fire | One click per pull on an empty or uncocked gun. Holding past empty stays silent. | crates/sim/src/weapon/mod.rs:285-299 | One click event per fresh pull |
| CMB-037 | Incomplete gun | A gun missing a required part does not fire. It makes no click. | crates/sim/src/weapon/mod.rs:141-145,195-198,282-284 | Remove barrel: no shot, no click |
| CMB-038 | Chamber plus magazine | The chambered round is separate. A shot feeds the next from the magazine. | crates/sim/src/weapon/mod.rs:523,551-553,597-608 | 30 magazine with one chambered gives 31 shots |
| CMB-039 | Pump guns | Player's pump auto-racks (0.55 s) after each shot if rounds remain. A hit during it leaves the gun uncocked until racked by key. | crates/sim/src/weapon/mod.rs:541-550; crates/sim/src/tasks/mod.rs:308-315 | Hit mid-rack: no fire until X |
| CMB-040 | Bolt guns | Fire leaves the action open. The player must press X each time. There is no automatic working. | crates/sim/src/weapon/mod.rs:541-550; crates/sim/src/content/items.rs:533-538 | Second click dry fires until X |
| CMB-041 | Self-loading hand-loaded guns | Revolver, tube semi and break guns fire again without racking. Break fires barrel by barrel. | crates/sim/src/content/items.rs:523-538 | Double barrel fires twice, 0.2 s apart |
| CMB-042 | Open bolt | Named in data but handled exactly like a closed bolt with a chambered round. | crates/sim/src/content/items.rs:515-519; crates/sim/src/weapon/mod.rs:541-553 | `reference: not shipped` as a distinct action |
| CMB-043 | Rack by hand | 0.55 s. Racking a cocked gun ejects its live round to the floor and chambers the next. | crates/sim/src/weapon/mod.rs:366-392; assets/data/tasks.ron:16 | Total loaded falls by one; one loose round appears |
| CMB-044 | Fouling | Wear rises by one per discharge and saturates at 60. It slows cycling by up to 60% and triples the spread circle. | crates/sim/src/weapon/mod.rs:350-364,531-536 | After 60 shots cycle is 1.6x and MOA 3x |
| CMB-045 | Servicing | Racking an already cocked gun clears all wear and takes up to 2 s longer. Working an uncocked action never cleans. | crates/sim/src/weapon/mod.rs:360-376; crates/sim/src/tasks/mod.rs:455 | 60-wear rack takes 2.55 s and resets wear |
| CMB-046 | Stoppages | There is no jam, misfire or random failure. Dirty guns never stop. | crates/sim/src/weapon/mod.rs:350-358; crates/sim/src/intent.rs:56-57; docs/parity.md:70 | `reference: not shipped`. Thousands of shots, no jam |
| CMB-047 | Muzzle velocity from barrel | Longer barrels raise speed along a saturating curve. Barrel parts add to the gun's own barrel. | crates/sim/src/content/ballistics.rs:175-182; crates/sim/src/weapon/mod.rs:161-168,610-620 | M4 with 14.5 in barrel gives about 922 m/s |
| CMB-048 | Precision circle | Each shot scatters normally in both axes. The gun's MOA is the 90% circle diameter. | crates/sim/src/content/ballistics.rs:81-92; crates/sim/src/weapon/mod.rs:562-568 | 10,000 shots: 90% inside the stated circle |
| CMB-049 | Shot shells | Nine pellets, each with its own scatter and damage. | crates/sim/src/weapon/mod.rs:560-583; assets/data/items/ammunition.ron:21 | One buck shell creates nine rounds |
| CMB-050 | Sway | Bore wanders on smooth waves. Moving, handguns, low wind and wounds increase it. Crouching and parts reduce it. | crates/sim/src/body/walk.rs:333-401; assets/data/people.ron:123-125 | See formula; compare standing, crouched, moving |
| CMB-051 | Recoil spring | A shot adds climb, random side and rearward velocity. A damped spring returns the gun in about 0.15 s. | crates/sim/src/weapon/hold.rs:52-108; assets/data/people.ron:126-137 | Peak and return time match the formula |
| CMB-052 | Recoil control | Crouch, foregrip, bipod reduce kick. Moving, low hp, open wounds and arm injury increase it. | crates/sim/src/weapon/hold.rs:90-107 | Each factor matches the table alone |
| CMB-053 | Bipod | Works only crouched (hips dropped over 0.15) and slower than 0.2 m/s. No surface is needed. | crates/sim/src/body/walk.rs:387-389; crates/sim/src/weapon/hold.rs:98-102 | Crouch in the open still gets the bonus |
| CMB-054 | Attachments affect handling | Optics, grips, lasers, suppressors and compensators change sway, recoil, noise and flash. | crates/sim/src/weapon/mod.rs:161-232 | Mount and remove: stats change and return |
| CMB-055 | Gun kept out of walls | A held gun is drawn back up to 35% of its length, then swung down in 0.2 rad steps up to seven times. Doors count too. | crates/sim/src/weapon/hold.rs:29-36,196-212,273-289 | Face a wall at 0.3: muzzle never inside matter |
| CMB-056 | Gun lowered when aim is close | For the player only, aiming within 2.0 to 0.75 of the body relaxes the gun. Holding fire raises it. | crates/sim/src/weapon/hold.rs:145-152,256-270 | Cursor at the feet: gun drops; click fires normally |
| CMB-057 | Aim height | The cursor picks a body part's height when over a person. Otherwise the shot is level at muzzle height. | src/play.rs:416-418; crates/sim/src/intent.rs:17-20; crates/sim/src/body/rig.rs:188-204 | Cursor on a crawler tilts the shot down |
| CMB-058 | Tracers | Rounds of tracer loads burn by place in the magazine: each fifth. | crates/sim/src/weapon/mod.rs:537-540,576-578 | Every fifth round of a 5.56 ball feed is a tracer |
| CMB-059 | Aim down sights, zoom lens | Optics only reduce sway. The magnifier has no effect code. | crates/sim/src/weapon/mod.rs:180-182; docs/parity.md:66,69 | `reference: not shipped` |
| CMB-060 | Low ready toggle, blind fire, hand swap | No bindings or intent fields exist. | crates/sim/src/intent.rs:10-33; docs/parity.md:63-65 | `reference: not shipped` |
| CMB-061 | Handgun or long gun | A stockless gun under 0.45 long is held out and uses handgun sway and recoil. Others are shouldered. | crates/sim/src/weapon/mod.rs:81-83,216-220 | Sawn-off and pistol pose and kick differ |
| CMB-062 | Weapons in slots | Slots 1 to 3 draw in 0.5 s and sling in 0.4 s. What is held is put away first. | crates/sim/src/tasks/mod.rs:383-409,471-483; assets/data/tasks.ron:6-11 | Swapping two guns takes 0.9 s |

### Reload and hand tasks

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-070 | Tactical reload | 2.2 s. Old magazine out at 20%, swapped at the pouch at 55%, fresh home at 85%. Old one is kept. | crates/sim/src/tasks/mod.rs:34-35,595-660; assets/data/tasks.ron:12-15 | Total carried rounds unchanged |
| CMB-071 | Emergency reload | 1.6 s. Old magazine drops to the floor with its rounds. | crates/sim/src/tasks/mod.rs:610-616; assets/data/tasks.ron:15 | Magazine lies on the floor and can be picked up |
| CMB-072 | Fullest magazine chosen | The fullest stowed magazine that fits family and cartridge is used. Empty ones are never chosen. | crates/sim/src/tasks/mod.rs:690-697; crates/sim/src/weapon/mod.rs:342-348 | With 5, 20, 12 rounds, takes 20 |
| CMB-073 | Belt and drum | Belt takes 6.5 s in either mode. Drum adds 1.2 s. | crates/sim/src/tasks/mod.rs:436-454; assets/data/tasks.ron:17-20 | Emergency belt still 6.5 s |
| CMB-074 | Empty chamber fed | Seating a magazine on an empty chamber feeds and closes the bolt, inside the same reload time. | crates/sim/src/tasks/mod.rs:636-653; crates/sim/src/weapon/mod.rs:402-410 | Dry reload ends ready to fire |
| CMB-075 | Loose rounds | One round at a time, 0.4 to 0.65 s by gun (or the seated magazine's own time), repeating until full or out. The trigger stops loading. | crates/sim/src/tasks/mod.rs:286-293,456-469,554-561,715-738 | Click after two shells fires immediately |
| CMB-076 | Topping up the seated magazine | If no fitting spare magazine has rounds, loose rounds go into the seated magazine through the gun. | crates/sim/src/tasks/mod.rs:329-336,740-752 | R with loose rounds only fills the seated magazine |
| CMB-077 | Hit interrupts hands | Any hit, even one armour stopped, cancels the task and queue. The magazine in the support hand falls. | crates/sim/src/tasks/mod.rs:257-271 | Hit at 40% of reload: magazine on floor, gun not refilled |
| CMB-078 | Arm injury slows guns | Reload, rack and round loading take up to 1.75 times as long. Treatment and slot changes do not. | crates/sim/src/tasks/mod.rs:498-502 | Arms at 1.0: 2.2 s becomes 3.85 s |
| CMB-079 | One task at a time | A new act replaces the queue, but the current task finishes. Repeating the same act does nothing. | crates/sim/src/tasks/mod.rs:360-381 | R then 2: reload ends, then swaps |
| CMB-080 | Moving while working | Reload, treat and draw do not slow the legs. Only a kick does. | crates/sim/src/body/walk.rs:509-537 | Sprint reload keeps full speed |
| CMB-081 | Down drops everything in hand | Falling drops the held item and the palm item. | crates/sim/src/tasks/mod.rs:260-275; crates/sim/src/ragdoll/mod.rs:144-154 | Killed reloader leaves gun and magazine |

### Kick, melee and tossing

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-090 | Kick timing | 0.8 s, contact at 45%. Kicker keeps 20% pace and cannot fire. | assets/data/people.ron:143-163; crates/sim/src/body/kick.rs:1-20; crates/sim/src/tasks/mod.rs:662-670 | Contact on step 22 |
| CMB-091 | Kick reach and target | First person part or matter within 0.85 plus sole 0.07 along facing, at 0.55 high. Tries 1.0 high if that material breaks more easily. | crates/sim/src/body/kick.rs:199-253 | Boards over a brick sill are struck at 1.0 |
| CMB-092 | Kick on a person | No damage. Aim thrown up to 0.25 rad for 0.6 s, hands stopped, shoved at 2 m/s fading. | crates/sim/src/body/kick.rs:117-128; assets/data/people.ron:151-161 | hp unchanged; reload cancelled; moves about 0.6 |
| CMB-093 | Kick on a fallen body | Pushes that ragdoll part with 84 N s. | crates/sim/src/body/kick.rs:129-135 | Body visibly moves |
| CMB-094 | Kick on matter | 294 J shared over voxels under the sole. If each gets under 20% of its limit, nothing is stored. | crates/sim/src/body/kick.rs:143-170 | Breaks drywall and glass; never wears down brick |
| CMB-095 | Melee swing | 0.42 s, contact at 40%. Reach 1.05 plus up to 0.45 for a long item. | crates/sim/src/brawl.rs:13-29,164-176; crates/sim/src/tasks/mod.rs:491,528-534 | Works with empty hands and any item |
| CMB-096 | Melee damage | 20 hp times strength. Strength is `0.9 + 0.55*min(sqrt(kg),1.4)`. Ignores zone, armour and player mercy. Opens no wound. | crates/sim/src/brawl.rs:68-105,164-173 | Bare hands 18 hp; 1 kg item 29 hp; no bleeding |
| CMB-097 | Melee arc and cover | Target must be within about 57 degrees of aim, at swing height, with no matter between. Glass blocks it. | crates/sim/src/brawl.rs:31-66 | Cannot hit through a window or wall |
| CMB-098 | Melee on matter | With no person hit, the swing breaks weak matter and drives doors. | crates/sim/src/brawl.rs:107-162 | Bat shatters a pane |
| CMB-099 | Item not consumed | Melee uses no durability. | crates/sim/src/brawl.rs:329-350 | Bat unchanged after 100 swings |
| CMB-100 | Toss held item | T throws whatever is held: release at 0.12 s, 4 to 12 m/s by aim distance. | crates/sim/src/brawl.rs:187-209; crates/sim/src/tasks/mod.rs:346 | Aim at 5 gives 9.1 m/s |
| CMB-101 | Tossed item hits once | The first person within 0.42 takes 20 to 32.6 hp and a shove. The item bounces back. Below 2 m/s it is harmless. | crates/sim/src/brawl.rs:211-240 | One hit event per toss |
| CMB-102 | Tossed gun | Leaves its slot, keeps its magazine, can be picked up. Another weapon can be drawn at once. | crates/sim/src/brawl.rs:413-444; crates/sim/src/tasks/mod.rs:371-378 | Throw rifle, press 2: sidearm starts drawing |
| CMB-103 | Tossed grenade is inert | T on a grenade throws it unlit. Fire throws it lit. | crates/sim/src/tasks/mod.rs:294-303,346; crates/sim/src/intent.rs:71-72 | T: no explosion |
| CMB-104 | Punch | Replaced by the shove and swing. | docs/parity.md:72; crates/sim/src/brawl.rs:18-23 | `reference: not shipped` as its own move |

### Grenades and explosions

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-110 | Wind-up | Trigger pulls the pin and starts a wind-up of 0.3 s to 0.5 s by throw strength. Aim is read at release. | crates/sim/src/tasks/mod.rs:294-303,493-496; assets/data/tasks.ron:21-24 | Close lob releases sooner than a long throw |
| CMB-111 | Arc | Leaves 0.4 ahead and 1.5 up, at 0.61 rad, with speed to reach the aim, at most 17 m/s. | crates/sim/src/weapon/throw.rs:29-34,46-56 | Speed matches formula; limit about 28 plus drop |
| CMB-112 | Overshoot | Range formula ignores the 1.5 release height, so open-ground landings go past the aim. | crates/sim/src/weapon/throw.rs:50-55 | Parity: overshoots. Or solve exactly, and say so |
| CMB-113 | Fuse starts at release | Holding or winding does not burn it. There is no cooking. | crates/sim/src/weapon/throw.rs:98-103 | Frag explodes 3.5 s after release |
| CMB-114 | Hit during wind-up | Cancels the throw. The grenade stays in hand, unlit. | crates/sim/src/tasks/mod.rs:257-271,584-585 | No live grenade at the feet |
| CMB-115 | Rolling and resting | A loose body of its casing. All surfaces have zero restitution. Concrete adds rolling resistance. | crates/sim/src/weapon/throw.rs:80-97; crates/sim/src/content/materials.rs:186-195 | Slides and rolls, no lively bounce |
| CMB-116 | Fragments | Mott mass split, Gurney speed, evenly over a full sphere, at most 800. | crates/sim/src/weapon/throw.rs:541-590; assets/data/items/grenades.ron:49-60 | Same count, speed and mass totals as table |
| CMB-117 | Fragment damage | 0.06 hp per joule, pistol threat, no exit through a body. Zones and armour apply. | crates/sim/src/rounds/mod.rs:88-97; assets/data/people.ron:141 | Crowd at 3 takes several small hits; vest helps |
| CMB-118 | Fragment queue | Only 96 rounds fly per step. Later fragments, and shots fired meanwhile, hang until earlier ones end. | crates/sim/src/rounds/mod.rs:641-700 | Do not copy blindly: no visible frozen bullets |
| CMB-119 | Frag has no direct blast damage | People are hurt only by fragments. Blast shoves them. | crates/sim/src/weapon/throw.rs:527-540 | Person in fragment shadow takes 0 hp |
| CMB-120 | Blast shove | Up to 4.5 m/s within 4.5, fading to the edge. Solid non-glass walls shield. Corpses and loose items fly. | crates/sim/src/weapon/throw.rs:372-435; crates/sim/src/world.rs:337-359 | Behind concrete: no shove |
| CMB-121 | Blast breaches walls | Within 1.95, up to 5600 J on each of 24 directions at waist height. | crates/sim/src/weapon/throw.rs:133-215,530 | Frag against drywall or thin wood opens a hole |
| CMB-122 | Blast glass | Panes within 5.2 shatter unless a solid wall shields them. Frames survive. | crates/sim/src/weapon/throw.rs:217-330,531 | Exposed pane goes, shielded pane stays |
| CMB-123 | Blast lamps | Unshielded lamps within 4.5 break. | crates/sim/src/weapon/throw.rs:532; crates/sim/src/world.rs:361-408 | Room darkens after a frag |
| CMB-124 | Blast doors | Within 3.2 a leaf is torn off. To 5.5 it slams open. Walls shield. | crates/sim/src/doors/mod.rs:248-333; crates/sim/src/weapon/throw.rs:533 | Two doors at 1.2 and 4.7 behave differently |
| CMB-125 | Scorch and soot | Ground mark 1.65 and soot on walls to 2.2. Marks persist, at most 32. | crates/sim/src/weapon/throw.rs:332-370,528-529; crates/sim/src/world.rs:458-476 | Mark remains after leaving and returning |
| CMB-126 | Smoke grenade | 2 s fuse. Cloud of radius 3.4 lasting 28 s, and no damage. | crates/sim/src/weapon/throw.rs:520-526; assets/data/items/grenades.ron:112-120 | No blast, no scorch |
| CMB-127 | Smoke blocks sight | Blocks from about 0.45 s to 26.4 s, within 85% of its current radius, at any height. Under 1.1 both see. | crates/sim/src/world.rs:563-583; crates/sim/src/sight/mod.rs:284-310 | Same result for player and bots |
| CMB-128 | Rounds pass smoke | Smoke has no matter. | crates/sim/src/world.rs:554-561; assets/data/items/grenades.ron:69 | Shot through smoke hits normally |
| CMB-129 | Smoke cap | Eight clouds. A ninth removes the oldest. | crates/sim/src/world.rs:441-456 | Ninth cloud evicts the first |
| CMB-130 | Fuel explosions | Breaking 6 or more diesel or petrol voxels at one place explodes with radius 3.6. | crates/sim/src/matter/mod.rs:516-560; assets/data/materials.ron:343-351 | Rifle rounds into a car's tank explode it |
| CMB-131 | Fuel blast hurts directly | `78*(1-d/r)^2` hp to the torso with clear sight, pistol threat, so vests stop it. | crates/sim/src/weapon/throw.rs:454-496 | At 1.0 from centre about 41 hp unarmoured |
| CMB-132 | Fuel chain | A fuel blast ignites fuel within 85% of its radius, two generations deep. A frag ignites fuel within 3.2. | crates/sim/src/weapon/throw.rs:440-503,535-537; crates/sim/src/matter/mod.rs:930-981 | Drums 2 apart chain; one 8 away survives |
| CMB-133 | Fuel used once | Fuel within 0.68 is removed on ignition. A 6 s smoke cloud follows. | crates/sim/src/matter/mod.rs:887-928; crates/sim/src/weapon/throw.rs:447 | Same drum never explodes twice |
| CMB-134 | People do not shield others from fuel blasts | Damage test ignores other standing people, since they are not matter. | crates/sim/src/weapon/throw.rs:466-470; crates/sim/src/body/mod.rs:30-35 | Person behind a person is still hurt |
| CMB-135 | Blast lung model | Data for chest-wall injury exists but nothing reads it. | assets/data/ballistics.ron:54-72; crates/sim/src/content/ballistics.rs:49-55 | `reference: not shipped` |
| CMB-136 | Underhand throw, mini thrown further | One overhand arc. Grenade mass does not change range. | crates/sim/src/weapon/throw.rs:46-56; assets/data/items/grenades.ron:126; docs/parity.md:71 | `reference: not shipped` |

### Rounds, penetration and matter

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-140 | Flight | Drag and gravity in closed form each step. Up to 8 course changes per step. Gone after 3 s, under 2 J, or below z -1. | crates/sim/src/rounds/mod.rs:100-112,658-696; assets/data/ballistics.ron:80-82 | 5.56 at 100 m: speed and drop match formula |
| CMB-141 | Penetration | Each contiguous run of one material costs energy by strength and drag. Through if energy exceeds the cost. | crates/sim/src/content/ballistics.rs:101-121,184-217; crates/sim/src/rounds/mod.rs:205-248 | Match the thickness table within 5% |
| CMB-142 | Slowed rounds hurt less | Damage scales with the square root of remaining energy share. It never exceeds muzzle damage. | crates/sim/src/rounds/mod.rs:587-590 | Half energy gives 71% damage |
| CMB-143 | Exit deflection | Yaw up to 0.35 rad times the energy share lost. Pitch is unchanged. | crates/sim/src/rounds/mod.rs:401-407; assets/data/ballistics.ron:47-48 | Thin wall: almost straight |
| CMB-144 | Ricochet | Only when the round cannot go through, and only at grazing angles set by both hardnesses. | crates/sim/src/content/ballistics.rs:201-216; crates/sim/src/rounds/mod.rs:486-493 | 9 mm at 78 degrees on concrete bounces; at 0 it stops |
| CMB-145 | Ricochets are dangerous | A bounced round keeps its damage rule and can hit its target again. The shooter is always immune to own rounds. | crates/sim/src/rounds/mod.rs:464-480,544-558 | Bounce into a bystander wounds; never the shooter |
| CMB-146 | Exit spall | 800 J or more through dense brittle matter, or metal, throws two 1.2 g fragments. | crates/sim/src/rounds/mod.rs:408-456 | 7.62 through thin brick adds two fragments |
| CMB-147 | Armour spall | Plates throw no fragments. | crates/sim/src/rounds/mod.rs:620-622; docs/parity.md:60 | `reference: not shipped` |
| CMB-148 | Energy accumulates | Each voxel remembers energy taken over all hits and vanishes at its limit. | crates/sim/src/matter/mod.rs:1-13,286-316 | Repeated pistol hits eventually hole brick |
| CMB-149 | Energy spreads | Stored energy spreads within the material's spall distance by a cubic falloff. | crates/sim/src/matter/mod.rs:1049-1108 | Centre voxel gets most; edge gets none |
| CMB-150 | Craters | Materials with crater width break wider, more at the exit than entry. Bigger, softer bullets crater wider. | crates/sim/src/matter/mod.rs:1249-1337; crates/sim/src/rounds/mod.rs:314-320 | Slug hole wider than 5.56 AP hole |
| CMB-151 | Visible cracking | A voxel shows cracks at 20% of its limit and deep cracks at 60%. | crates/sim/src/matter/mod.rs:65-69,302-311 | Damage is visible before the hole |
| CMB-152 | Bullet mark | A stopped round leaves a dark mark even when no voxel breaks. | crates/sim/src/rounds/mod.rs:372-382 | Steel hit shows a mark |
| CMB-153 | Unsupported matter falls | Pieces cut from the bottom layer become physics bodies. | physics/voxphys/voxphys/src/crush.rs:193-219; physics/voxphys/voxphys/src/give.rs:88-115 | Cut a post: the top falls |
| CMB-154 | Overhang collapse | A full-depth breach wide enough brings down the wall above it, up to 960 voxels a step. | crates/sim/src/matter/mod.rs:563-885 | 1.5 brick doorway-wide breach drops its lintel |
| CMB-155 | Openings are safe | Existing doors and windows do not trigger collapse. Breaking glass never drops the lintel. | crates/sim/src/matter/mod.rs:436-456,728-752 | Shoot out a window: lintel complete |
| CMB-156 | Steel does not slump | Ductile metal and soft matter never collapse by overhang. | crates/sim/src/matter/mod.rs:671-678 | Holed sheet wall keeps its top |
| CMB-157 | Debris is temporary | Chunks under 5 voxels vanish. At most 24 chunks. Gone when settled after 1.5 s, or after 6 s. | crates/sim/src/world.rs:506-551 | No debris pile blocks the way later |
| CMB-158 | Rubble marks | Flat marks by material type persist, at most 96. They crunch underfoot. | crates/sim/src/world.rs:478-504; crates/sim/src/matter/mod.rs:520-541 | Red brick rubble differs from plaster |
| CMB-159 | Work spreads over steps | Heavy damage is processed in order under a budget and carried over. | crates/sim/src/matter/mod.rs:232-270 | Frag never drops damage, only delays it |
| CMB-160 | Furniture spills | A searchable cabinet with under 6 voxels left spills its contents on the floor once. | crates/sim/src/matter/mod.rs:983-1047 | Item count unchanged after destruction |
| CMB-161 | Lamps can be shot | A round passing within 0.28 of a lamp breaks it. | crates/sim/src/world.rs:293-335 | Light goes out, glass falls below |
| CMB-162 | Broken glass floor | Patches of 0.95 radius, at most 64. Loud to walk on. | crates/sim/src/world.rs:410-438 | Step is 14 dB louder |
| CMB-163 | Corpses do not stop rounds | The dead are ignored by rounds and their ragdolls are skipped. The down are still hit. | crates/sim/src/rounds/mod.rs:544-558,650-657 | Shoot over a body: round passes |
| CMB-164 | Damage opens the world | A breach updates sight, bullets, sound and paths together, within a step or two. | crates/sim/src/rounds/mod.rs:921-944; crates/sim/src/nav/mod.rs:392-422 | One blast changes all four |

### Hit zones, armour, wounds and treatment

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-170 | Fifteen capsules | Rounds hit the posed parts. Gaps between arms, legs and body are real misses. | assets/data/people.ron:25-37; crates/sim/src/body/rig.rs:206-261 | Shot between the legs misses |
| CMB-171 | Zone damage | Head 2.5, torso 1, pelvis 0.9, arm 0.5, hand and foot 0.35, leg 0.6. | assets/data/people.ron:38-48 | 5.56 torso is 34 hp, leg 20.4 |
| CMB-172 | Player mercy | The player takes 70% of round damage, after armour and zone. | assets/data/people.ron:113; crates/sim/src/body/health.rs:195-200 | 5.56 torso on the player is 23.8 hp |
| CMB-173 | One headshot may not kill | Bare-head 5.56 does 85 hp. A hostile crawls at 15 hp. 7.62x51 kills. | assets/data/people.ron:41,67,70; crates/sim/src/body/health.rs:289-300 | Hostile survives 5.56 headshot at 100 hp |
| CMB-174 | Armour order | Helmet and mask for the head. Plate then soft vest for the torso. Pelvis gets soft only. Limbs get nothing. | crates/sim/src/body/health.rs:110-158 | Leg hit ignores all armour |
| CMB-175 | Armour stop | If the threat is within its class and it has hits left, only its blunt share passes and nothing penetrates. | crates/sim/src/body/health.rs:168-186; assets/data/people.ron:87-110 | C2 plate turns 34 into 6.8 hp, no bleed |
| CMB-176 | Armour wear | Every round that meets a piece costs one hit, even one it cannot stop. Then it only trims damage. | crates/sim/src/body/health.rs:178-185 | Flak vest stops three pistol hits; the fourth goes through at 90% |
| CMB-177 | Threat ladder | Pistol, magnum, rifle, heavy, piercing. Load shifts it: AP and slug up one, hollow down one. | crates/sim/src/content/people.rs:73-99; assets/data/people.ron:79-86 | 5.56 AP beats a plate that stops ball |
| CMB-178 | Facing | Front or back pieces cover by hit direction. Side-facing pieces and side plates count for every direction. | crates/sim/src/body/health.rs:117-153 | Back shot misses the front plate |
| CMB-179 | Bleeding opens | Each penetrating hit adds `damage * zone rate`, capped at 2.5 hp/s per wound. Wounds add up. | crates/sim/src/body/health.rs:209-218; assets/data/people.ron:40-48,113 | 34 torso bleeds 0.51 hp/s |
| CMB-180 | Bleeding never clots | An open wound bleeds until dressed or death. | crates/sim/src/body/health.rs:276-283 | Untreated small wound finally kills |
| CMB-181 | Crawl | At 20 hp or less the person crawls: prone, creep, no vault, still shoots and treats. | crates/sim/src/body/health.rs:69-72,287-300; crates/sim/src/body/walk.rs:477-478,517-523 | Player at 20 hp can fire and dress |
| CMB-182 | Crawl motion | Alternating arm pulls with stalls. Speed falls with hp. | crates/sim/src/body/walk.rs:325-331,517-523 | Speed oscillates; 0.2 to 1.0 travelled in 3 s |
| CMB-183 | Standing up again | Once all bleeding stops, a crawler regains 2 hp/s to 21 and stands. | crates/sim/src/body/health.rs:293-297 | From 10 hp: up after about 5.5 s |
| CMB-184 | Down | Hostiles collapse for good at 2 hp or less. The player never does: crawls until death. | crates/sim/src/body/health.rs:287-300 | Hostile at 1.9 hp ragdolls; player at 1 hp crawls |
| CMB-185 | Down bleeds out | At least 0.6 hp/s with no recovery. | crates/sim/src/body/health.rs:276-280; assets/data/people.ron:111-113 | Down hostile dies within about 3.4 s |
| CMB-186 | Cause of death | "Hit" if struck in the same step, else "blood". | crates/sim/src/body/health.rs:301-306 | Bleed-out reports blood |
| CMB-187 | Limb injury | A limb part's severity grows by `damage/24` to 1, penetrating or not. | crates/sim/src/body/injury.rs:36-48 | 12 hp to a forearm gives 0.5 |
| CMB-188 | Lung injury | Only penetrating torso hits over 12 hp: `(damage-12)/30`. | crates/sim/src/body/injury.rs:38-43 | 34 hp gives 0.73; stopped round gives 0 |
| CMB-189 | Arm effects | More sway, more recoil, slower gun handling. All arm and hand parts sum to 1. | crates/sim/src/body/walk.rs:398-400; crates/sim/src/weapon/hold.rs:103; crates/sim/src/tasks/mod.rs:498-502 | Compare healthy and hurt |
| CMB-190 | Shock | Tracks hp lost to bleeding, up to 30. Worse at low hp. Fades 0.45 hp/s once bleeding stops. | crates/sim/src/body/injury.rs:50-60,138-142; crates/sim/src/body/health.rs:280-286 | Blunt damage alone gives no shock |
| CMB-191 | Dressing | One wound per 1 s. Stops bleeding only. Leaves function unchanged. | crates/sim/src/tasks/treat.rs:78-153; assets/data/items/medical.ron:39-45 | Leg still at full impairment |
| CMB-192 | Hemostatic | As a dressing, and also stabilises that part to 80% impairment. | crates/sim/src/tasks/treat.rs:142-149; crates/sim/src/body/injury.rs:20-28 | Impairment 1.0 becomes 0.8 |
| CMB-193 | Tourniquet | Limbs only. 4 s. Stops and stabilises every wound of the limb. Stays tied on. | crates/sim/src/tasks/treat.rs:32-44,102-141; assets/data/items/medical.ron:140-142 | Two leg wounds stop at once; useless on torso |
| CMB-194 | Medkit | Stops wounds first, worst first. Then treats injuries, one per use, to 50% impairment. Never restores hp in a fight. | crates/sim/src/tasks/treat.rs:32-44,142-152; crates/sim/src/body/injury.rs:70-74 | hp constant; leg 1.0 becomes 0.5 |
| CMB-195 | Hold to treat | Key held works, release stops. Partial time is lost. After use, item is put away and the gun returns. | crates/sim/src/tasks/treat.rs:57-101; src/input.rs:100-102 | Release at 0.9 s: nothing used |
| CMB-196 | Supplies run out | Each use costs 3 s of the item's rate. See the uses table. | crates/sim/src/tasks/treat.rs:112-126 | Pressure dressing gives 4 uses, not 3 |
| CMB-197 | Re-injury | A new hit on a treated part makes it untreated again. | crates/sim/src/body/injury.rs:44-47 | Treated leg shot again loses its relief |
| CMB-198 | Flinch | Aim thrown randomly up to 0.05 rad per axis for 0.3 s. | assets/data/people.ron:120-122; crates/sim/src/body/health.rs:219-223 | Aim error appears and ends |
| CMB-199 | Blood trail | Bleeding people leave floor drops, faster when moving or bleeding hard. Crawlers leave a continuous smear. | crates/sim/src/body/health.rs:307-392 | Trail continuous for a crawler, stops when dressed |
| CMB-200 | Splatter | A wound sprays the floor and first surface behind, doors included. | crates/sim/src/body/health.rs:227-259 | Blood lands on the leaf, not beyond it |
| CMB-201 | Organs, blood volume, knockdown and rising | Old features, replaced by the simple rules above. | docs/parity.md:102-107; crates/sim/src/body/health.rs:1-4 | `reference: not shipped` |
| CMB-202 | Through bodies | Rifle rounds keep a share of energy and can hit the next person. Most pistol rounds stop. | crates/sim/src/rounds/mod.rs:629-638; assets/data/people.ron:53-75 | 7.62x51 hits two in line; 9 mm one |
| CMB-203 | Ragdoll | On death or down, the body falls with its speed plus six times the round's momentum. | crates/sim/src/ragdoll/mod.rs:144-224; assets/data/people.ron:138-142 | Falls away from the shot |
| CMB-204 | Ragdoll limit | At most 12 moving. The oldest freezes in place. | crates/sim/src/ragdoll/mod.rs:273-311 | Thirteenth freezes the first |
| CMB-205 | Fallen bodies vs living | Living people walk through corpses. | crates/sim/src/body/mod.rs:30-35 | No blocking by bodies |

### Sight, light and weather

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-210 | One sight rule | Player and bots use the same view: 12 all round and a 60 degree half-angle cone. | assets/data/senses.ron:8-36; crates/sim/src/sight/mod.rs:1-11,181-216 | Swap roles: same answer |
| CMB-211 | Soft edge | Visibility fades over 0.12 rad of distance, at least 1.2. | crates/sim/src/sight/mod.rs:133-166; assets/data/senses.ron:17-27 | Target fades, no hard cut |
| CMB-212 | Head turns further | Eyes follow the aim up to 1.2 rad from the body. | crates/sim/src/sight/mod.rs:184-197; assets/data/senses.ron:28-29 | Look turns before the body finishes |
| CMB-213 | Six points | Seen share is the mean of head, torso, forearms and shins. Hidden points add nothing. | crates/sim/src/sight/mod.rs:266-346 | Head over a wall gives about 1/6 |
| CMB-214 | Glass is transparent | Clear matter never blocks sight. It does block rounds partly, and melee fully. | crates/sim/src/sight/mod.rs:246-264; crates/sim/src/brawl.rs:57-62 | See through a window |
| CMB-215 | Daylight range | Range is `170 * light^0.75`, at most 200, at least 5. Indoors light is 18% of daylight. | crates/sim/src/sight/mod.rs:200-214; assets/data/senses.ron:30-35 | Outdoor noon 170; indoor noon 47 |
| CMB-216 | Darkness | At zero daylight, range is 5 and the all-round circle 2.4. | crates/sim/src/sight/mod.rs:209-214 | Dark room hides a person at 8 |
| CMB-217 | Lamps help the viewer | A viewer within 5 of a live lamp in clear line gets range 54.6. Light on the target is not tested. | crates/sim/src/sight/mod.rs:204-209 | Parity: standing under a lamp does not expose you beyond that |
| CMB-218 | Torch | Raises range to at least 19 over the whole cone. Needs no item. Uses no power. | crates/sim/src/sight/mod.rs:209-213; crates/sim/src/tasks/mod.rs:347-353 | Z works on any person, empty hands too |
| CMB-219 | Torch gives you away | A carrier is noticed 1.45 times faster, or 1.15 times if facing away. Its beam patch can alert bots round corners. | crates/sim/src/bots/think.rs:746-799 | Beam on a wall in view starts a search |
| CMB-220 | Fog | Range is divided by `1 + 14*fog` outside. Indoors fog counts 35%. A torch does not beat it. | crates/sim/src/sight/mod.rs:211-214 | Fog 1: 11.3 outside |
| CMB-221 | Natural fog | Generated weather always has fog 0. Only scenarios set it. | crates/sim/src/calendar.rs:89-116 | `reference: not shipped` for natural weather |
| CMB-222 | Rain | Raises outdoor noise by up to 10 dB, indoor by 2.2. No sight effect. | crates/sim/src/hearing/mod.rs:592-601 | Rain hides a walk but not a sprint |
| CMB-223 | Snow | Quietens steps by 4 dB outdoors above 0.25. No sight effect. | crates/sim/src/hearing/mod.rs:83-85,120-127 | Snow step quieter than tarmac |
| CMB-224 | Cloud | No effect on sight or hearing. | crates/sim/src/sight/mod.rs:200-214; crates/sim/src/calendar.rs:89-116 | Overcast equals clear at the same hour |

### Hearing

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-230 | One hearing rule | Minus 6 dB per doubling past 1 m, minus air loss, minus wall loss. Heard above 30 dB. | crates/sim/src/hearing/mod.rs:567-609; assets/data/senses.ron:37-61 | Table of levels by distance |
| CMB-231 | Walls muffle by mass | Total mass per area along the line counts as one wall. Door leaves count where they now stand. | crates/sim/src/hearing/mod.rs:273-298,491-524 | Opening a door lowers loss |
| CMB-232 | Sound bends once | Personal sounds may go round an edge 1.0 to either side at the midpoint for 7.5 dB. Impacts may not. | crates/sim/src/hearing/mod.rs:433-489,574-585 | Nearby doorway makes a hidden speaker louder |
| CMB-233 | Footstep loudness | 45 dB at 1.4 m/s, plus 20 dB per tenfold speed, plus surface. | crates/sim/src/hearing/mod.rs:44-48,111-132 | Creep 44.4, walk 51.6, run 57.6 dB |
| CMB-234 | Surfaces | Glass +14, rubble and gravel +6, metal +4, wood +2, hard 0, soft and snow -4. | crates/sim/src/hearing/mod.rs:70-127 | Same walker on each floor |
| CMB-235 | Crawling is quiet | Contact speed is capped at 0.8 m/s. | crates/sim/src/hearing/mod.rs:128-131 | At most 40.1 dB on hard floor |
| CMB-236 | Gunshots | Level comes from propellant energy not given to the bullet. 1 kJ is 164.4 dB. | crates/sim/src/hearing/mod.rs:526-565; assets/data/senses.ron:42-47 | Unsuppressed 5.56 about 170 dB |
| CMB-237 | Suppressor | At least 26 dB quieter, even if data says 20. In open air it is still heard across any map. | crates/sim/src/hearing/mod.rs:553-564 | Difference 26 dB; bot at 100 still hears it |
| CMB-238 | Subsonic loads | Muzzle energy is reduced to 55%, about 2.6 dB. | crates/sim/src/hearing/mod.rs:560-563 | Quieter than ball, not silent |
| CMB-239 | Impacts are loud | A strike is loud as its energy released: 500 J is 161 dB. | crates/sim/src/hearing/mod.rs:141 | Bot hears a round land behind it |
| CMB-240 | Fixed sounds | See the table in section 2. | crates/sim/src/hearing/mod.rs:135-222 | Each event has its level |
| CMB-241 | Direction error | Up to twice 0.035 rad ahead, rising to twice 0.35 behind. | assets/data/minds.ron:39-43; crates/sim/src/bots/mod.rs:280-285 | Sounds behind are placed less well |

### Doors

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-250 | Hinged leaves | Wood leaf 2.0 high, 0.045 thick, or 0.07 heavy. Double doors have two. Broken ones none. | crates/sim/src/doors/mod.rs:26-46,86-150 | Swings both ways to about 87 degrees |
| CMB-251 | Pushed by walking | Walkers push leaves with no key. The leaf edge moves 1.3 times walker speed. | crates/sim/src/doors/mod.rs:383-401 | Walk through a shut door without stopping |
| CMB-252 | Use key | F within 1.1 swings a shut leaf away, or shuts one open over 0.3 rad. 64 dB. | crates/sim/src/doors/mod.rs:363-381 | F twice opens then shuts |
| CMB-253 | Push noise | Over 0.75 m/s into a nearly shut leaf creaks. Over 2.2 slams. So a plain walk slams and a straight creep creaks. | crates/sim/src/doors/mod.rs:386-401 | Straight on: 3.0 slams, 1.3 creaks, under 0.75 is silent |
| CMB-254 | Kicked doors | Swing at 6 rad/s and slam, 84 dB, heard as a breach. | crates/sim/src/doors/mod.rs:167-186; crates/sim/src/hearing/mod.rs:165-168 | Bots within 20 react |
| CMB-255 | Leaf stops on a person | A swinging leaf stops against a standing body. | crates/sim/src/doors/mod.rs:402-412 | Never passes through |
| CMB-256 | Doors block sight and sound | A shut leaf hides, and rounds lose energy in it. Paths ignore doors. | crates/sim/src/doors/mod.rs:1-9 | Bots walk through doors |
| CMB-257 | Doors come off | Losing 70 voxels, or 12% of the leaf, snaps it off. Two close shotgun blasts do it. | crates/sim/src/doors/mod.rs:188-246 | One pistol hole leaves it hung |
| CMB-258 | Locks | None exist. | STATUS.md:53; crates/sim/src/doors/mod.rs:86-150 | `reference: not shipped` |

### Bots: senses and plans

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-260 | Same rules | Bots write the same intent and use the same body, guns, sight, hearing and wounds. | crates/sim/src/bots/mod.rs:1-6; crates/sim/src/intent.rs:1-5 | No bot-only damage or vision |
| CMB-261 | Thinking rate | 15 Hz, a quarter of bots each step. | crates/sim/src/bots/think.rs:27-30,1654-1657 | Reaction never faster than 4 steps |
| CMB-262 | Noticing | Whole body takes 0.75 s, or 0.35 s when expecting. Part, distance and light slow or speed it. | assets/data/minds.ron:4-26; crates/sim/src/bots/mind.rs:315-370; crates/sim/src/bots/think.rs:783-811 | Shoulder at a corner takes far longer |
| CMB-263 | Bot view edge | Hostiles only notice inside the view. The autoplay mind is told where the next room is. | crates/sim/src/bots/think.rs:777-782,1290-1300 | Player behind at 14 is unseen |
| CMB-264 | Memory | News fades after 25 s. Seen dead or down people are dropped. | assets/data/minds.ron:27-28; crates/sim/src/bots/mind.rs:295-313,372-375 | Bot stops searching for a seen corpse |
| CMB-265 | Heard contact | Unknown sound creates a contact, or updates one near enough. A far one stays "unseen". | crates/sim/src/bots/mind.rs:386-418; crates/sim/src/bots/think.rs:36-47 | Footsteps pull a search to a wrong nearby place |
| CMB-266 | Alert | A heard sound of 80 dB or more at source, a breach or near miss alerts for 35 s. | crates/sim/src/bots/mod.rs:223-226; assets/data/minds.ron:81 | Alert bot notices in 0.35 s |
| CMB-267 | Far fights ignored | Unseen news over 25 away does not move a bot. | crates/sim/src/bots/think.rs:1378-1385; assets/data/minds.ron:68-71 | Next building stays on guard |
| CMB-268 | Postures | Guard holds facing a point, ambush holds still, patrol creeps between points, free wanders within 10. | crates/sim/src/bots/think.rs:511-572; assets/data/minds.ron:33-38 | Each idle pattern visible |
| CMB-269 | Fight range | Closes inside engage range, then holds near ideal range, side-stepping, backing off under 75%. | crates/sim/src/bots/think.rs:228-291; assets/data/minds.ron:49-51; assets/data/gunfight.ron:715-726 | Rifleman settles near 16 with a rifle |
| CMB-270 | Search | Goes to the believed place. From over 12 comes from the side by up to 6. Then looks round for 5 s. | crates/sim/src/bots/think.rs:347-396; assets/data/minds.ron:52-57 | Bot approaches off-axis |
| CMB-271 | Fall back | With no usable gun, shaken, pinned or treating, it retreats to cover or 12 away. | crates/sim/src/bots/think.rs:398-432,1376-1377 | Dry bot runs to cover |
| CMB-272 | Cover | Finds low cover, corners or shelter by walking distance, not sharing within 1.5 of a teammate. | crates/sim/src/bots/think.rs:140-190; crates/sim/src/nav/mod.rs:615-766 | Two bots pick different spots |
| CMB-273 | Peeking | Crouches behind low cover and pops up when ready. Leans out at corners on the open side. | crates/sim/src/bots/think.rs:1462-1530 | Fires only when up or leaning |
| CMB-274 | First shot delay | 0.5 s after noticing. 1.5 s if caught idle. | assets/data/minds.ron:15-23; crates/sim/src/bots/think.rs:996-1007 | Unaware guard needs about 2.25 s in total |
| CMB-275 | Aim improves | Error starts large and keeps 60% per shot. A wound or 2 s without the foe resets it. | assets/data/minds.ron:114-122; crates/sim/src/bots/think.rs:1008-1016,1085-1105 | Fourth shot much tighter than first |
| CMB-276 | Aims at the torso | Never seeks heads. Misses to one side by half to all of the error. | crates/sim/src/bots/think.rs:1092-1105; crates/sim/src/bots/mind.rs:259-265 | Head hits are accidental |
| CMB-277 | Holds fire for friends | No shot if a living teammate is within 0.4 of the line. | crates/sim/src/bots/think.rs:658-698; assets/data/minds.ron:62-65 | Friend steps in: firing stops |
| CMB-278 | Goes round | Seen but blocked for 1.5 s, it takes the walking route. | crates/sim/src/bots/think.rs:223-256,1028-1037 | Bot leaves the window for the door |
| CMB-279 | Wallbang | Fires 0.4 s bursts at a foe seen within 2.5 s if real ballistics say it can pass up to two layers. | crates/sim/src/bots/think.rs:1040-1082; crates/sim/src/rounds/mod.rs:124-203 | Shoots through drywall, not concrete |
| CMB-280 | Shaken | A new wound stops its fight for 1 to 3 s by type. It also breaks a hold if the shooter is unseen. | crates/sim/src/bots/think.rs:1310-1337; assets/data/archetypes.ron:11-19 | Guard hit through a wall comes looking |
| CMB-281 | Breaks a hold | After 6 to 16 s of alert without sight, holders start hunting. | crates/sim/src/bots/think.rs:1354-1361; assets/data/archetypes.ron:11-19 | Marksman moves after 16 s |
| CMB-282 | Opens and kicks doors | Pushes or uses doors when stuck. In a fight or search it kicks them. | crates/sim/src/bots/think.rs:304-340,1113-1121,1539-1548 | Rusher kicks a shut door |
| CMB-283 | Kicks close foes | Within 0.9 when its gun cannot fire. | crates/sim/src/bots/think.rs:1122-1128; assets/data/minds.ron:72-74 | Reload next to a bot gets you kicked |
| CMB-284 | Manages its gun | Racks, reloads dry at once, tops up under a third when safe, draws a second gun when dry. | crates/sim/src/tasks/mod.rs:788-832; crates/sim/src/bots/think.rs:637-656; crates/sim/src/weapon/mod.rs:428-441 | Dry rifle leads to pistol |
| CMB-285 | Treats itself | Out of sight and bleeding over 0.3 hp/s, uses its own supplies, then rearms. | crates/sim/src/tasks/treat.rs:18-19; crates/sim/src/tasks/mod.rs:799-817; crates/sim/src/bots/think.rs:1339-1341 | Stock falls and gun returns |
| CMB-286 | Vaults and unsticks | Vaults low cover on its route. If slow for 0.8 s it backs off for 0.5 s and tries the other side. | crates/sim/src/bots/think.rs:821-846,1458-1461; assets/data/minds.ron:60-67 | No bot stuck over 5 s |
| CMB-287 | Uses breaches | A new opening invalidates old failed routes at its next thought. | crates/sim/src/bots/think.rs:64-82; crates/sim/src/bots/mod.rs:238-248 | Blow a wall: bots come through |
| CMB-288 | Follows blood | Sees fresh, lit, unobstructed drops within 6, up to 25 s old, for 8 s each. It may be misled. | crates/sim/src/bots/trail.rs:1-102; crates/sim/src/bots/think.rs:1415-1437 | Dark, old or hidden blood is ignored |
| CMB-289 | Uses torches | In dim light or near a broken lamp, fighting or searching bots switch on. Ambushers and unseen flankers stay dark. | crates/sim/src/bots/think.rs:1580-1594 | Shoot a lamp: a torch appears |

### Bots: teamwork, pressure and surrender

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-300 | Callouts are sound | 88 dB shouts reach teammates and player by the hearing rule. One per 4.5 s; urgent ones after 2.5 s. | crates/sim/src/bots/think.rs:192-221; assets/data/minds.ron:78-84; crates/sim/src/event.rs:91-98 | Player hears them, muffled by walls |
| CMB-301 | Callout kinds | Spotted, under fire, flanking, reloading, man down, frag out. | crates/sim/src/event.rs:11-21; crates/sim/src/bots/think.rs:1248-1414,1568-1570 | Each occurs in its situation |
| CMB-302 | Callout shares direction, not position | Listener places a contact about 7 from the caller toward the threat, with hearing error. | crates/sim/src/bots/mod.rs:249-279 | Teammate searches a plausible wrong spot |
| CMB-303 | Help breaks a hold | "Man down" and "under fire" within 18 release teammates from posts. | crates/sim/src/bots/mod.rs:253-259 | Guard leaves post |
| CMB-304 | Flanker role | Bias 0.55 or more always flanks. Over 0.25 may flank if two are active and none is. Avoids lines seen by the threat. | crates/sim/src/bots/think.rs:103-138,1386-1404; crates/sim/src/nav/mod.rs:774-867 | Flank route is less exposed |
| CMB-305 | Reload shout is narrow | Fires only when a dry armed bot newly falls back, not at each reload. | crates/sim/src/bots/think.rs:1405-1414 | Tactical reload is silent |
| CMB-306 | Suppression | An enemy round passing within 2.7 of the head in clear line adds 0.9 s, at most 2.8 s. | crates/sim/src/bots/mod.rs:213-237; crates/sim/src/rounds/mod.rs:495-542 | Three passes give 2.7 s |
| CMB-307 | Pinned behaviour | Crouches, does not lean or fire, drops its cover choice and falls back. | crates/sim/src/bots/think.rs:1372-1377,1482-1485,1602 | No shots while pinned |
| CMB-308 | Player is not suppressed | Near misses only sound to the player. | crates/sim/src/bots/mod.rs:200-237; crates/sim/src/event.rs:105-111 | No aim penalty on player |
| CMB-309 | Nerve | 1 to 0. Falls under pressure, faster alone or after losses. Recovers 0.14 per s. | crates/sim/src/bots/think.rs:1154-1194 | See formula |
| CMB-310 | Panic | Pinned with nerve under 0.65, or broken or dry with nowhere to go. | crates/sim/src/bots/think.rs:1194-1205 | Isolated pinned guard panics |
| CMB-311 | Flight | Broken or fully dry, and alone or after a loss, with a clear 10 lane out of the room: runs. | crates/sim/src/bots/think.rs:1141-1198 | Runs only with an open lane |
| CMB-312 | Escape | At the lane's end, unseen and unfollowed, it counts as escaped. Else finds another lane or surrenders. | crates/sim/src/bots/think.rs:1160-1182 | Not removed while on camera |
| CMB-313 | Surrender | Cornered within 6, not shaken, and dry, or hurt with a dead friend: drops its gun and crouches for good. | crates/sim/src/bots/think.rs:1195-1202,1213-1231 | Gun lies on the floor; never fights again |
| CMB-314 | Wounded ambush | Out of sight and crawling, or hurt and alert, it crawls to shelter and waits with its gun ready. | crates/sim/src/bots/think.rs:434-465,1206-1207 | Pursuer is shot at the doorway |
| CMB-315 | Frag use | At an unseen known foe 10 to 25 away, news under 6 s, no friend within 15, arc landing within 3. | crates/sim/src/bots/think.rs:848-889,938-967; assets/data/minds.ron:86-98 | Bot flushes cover; not in close rooms |
| CMB-316 | Smoke use | Retreating, or crossing an open lane of 7 to 20, at 30% or 45% of the way. | crates/sim/src/bots/think.rs:891-936 | Smoke lands between them |
| CMB-317 | Flees grenades | Live frags within 7.5 make it shout and run for 1.6 s or duck behind cover. | crates/sim/src/bots/think.rs:467-509,1259-1289 | Ends further away |
| CMB-318 | Fairness | A hostile fires only if on the player's camera less 1.5 and the player's eyes see over 8% of it. Checked every step. | crates/sim/src/bots/mod.rs:79-112; crates/sim/src/bots/think.rs:1705-1721; assets/data/minds.ron:106-113 | No shot ever from fog or off screen |
| CMB-319 | Fairness and zoom | In the ten-day mode, zooming in or panning does not disable enemies. The opening view always counts. | src/play.rs:402-414 | Zoomed-in player is still shot at |
| CMB-320 | Unfair bots advance | Seen but not allowed to fire, it closes in instead. | crates/sim/src/bots/think.rs:1441-1449 | Fogged hostile walks into view, then fires |
| CMB-321 | Archetypes differ by data | Nine hostile types differ in kit, pace, courage time, skill and biases. | assets/data/archetypes.ron:11-19 | Table in section 2 |
| CMB-322 | Placement | Never visible from the start, always reachable, at least 1.2 apart. Cover types get cover spots. | crates/sim/src/bots/place.rs:23-26,82-160,204-215 | Many seeds: none visible at start |

### The fight as a run

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| CMB-330 | Room clear | All its hostiles dead, down, surrendered or escaped. Armed crawlers still count. | crates/sim/src/run/mod.rs:124-167; crates/sim/src/bots/mod.rs:55-77 | Surrender of the last clears the room |
| CMB-331 | Rooms in order | Nearest first. A later room cannot clear before earlier ones. Clear is permanent. | crates/sim/src/run/mod.rs:97-101,160-168 | Kill room 2 first: line still says 1 |
| CMB-332 | Win and lose | Win when all rooms clear. Lose on player death. Death wins ties. | crates/sim/src/run/mod.rs:169-182 | Kill last enemy while dying: lost |
| CMB-333 | Death report | Keeps last attacker, their held gun and distance. | crates/sim/src/run/mod.rs:55-63,137-159 | Names gun and range |
| CMB-334 | Clock | Counts steps, so pause stops it. | crates/sim/src/run/mod.rs:200-210 | Paused time adds nothing |

## 2. Rules and numbers

### Step order

One step runs in this order (crates/sim/src/world.rs:137-177,611-649):

1. Clear events and expired smoke.
2. Think: residents, then bots. Then release any trigger the fairness rule forbids.
3. Hands: utilities, needs, hand tasks, walking, doors.
4. Weapons: triggers, then grenade fuses.
5. Rounds: at most 96.
6. Damage: at most the work budget. Every 12 steps old debris is removed.
7. Pose: recoil springs, then rigs and held guns.
8. Physics: 6 substeps, 2 relax passes.
9. Ragdoll: bleeding, crawl, down, death, new ragdolls, read rigs back.
10. Derive: walking grid follows changed matter.
11. Hearing: every sound goes to residents and bots.
12. Judge rooms, win and loss. Then the step count rises.

Consequences: a shot is fired before hits land. Bots hear at the end of a step and act on a later thought. A hit cancels hands on the next step.

### Movement

- Goal velocity = direction * pace * load * crouch * flinch * kick + shove (crates/sim/src/body/walk.rs:531-537).
- Acceleration = `max(goal, current, 3.0) / 0.1` m/s². A crawler under 0.9 m/s uses 3.2 (crates/sim/src/body/walk.rs:538-549).
- Crouch factor = `1 - 0.4*min(drop/0.38, 1)`. Prone drop is 0.62 and uses the same 0.6.
- Kick factor 0.2. Flinch factor 0.5.
- Shove decays at 2.0/0.6 = 3.33 m/s².
- Limp: `dip = max(sin stride,0)*left + min(sin stride,0)*right`. Forward factor = `max(0.15, 1 - 0.55|dip| - 0.35*stumble)`. Sideways = `0.2*stumble` toward the good leg. `stumble = dip^4 * (1 - load factor + 0.5 if sprinting)`.
- Crawl pull: `arm = sin(4.1t + 0.35 sin 2.7t)`, `pull = arm*|arm|^3`. Forward factor = `0.025 + |pull|*(0.42 + 0.48*hp/20)`, sideways 0.48*pull, times creep pace.
- Needs factor = `1 - 0.22*severity`. Needs belong to another spec.
- Rig: hip 0.92, shoulder 1.44, head centre 1.63, eyes about 1.65. Lateral hips 0.1, shoulders 0.19 (assets/data/people.ron:9-37).
- Capsules (radius, middle length): head 0.11/0.04, torso 0.16/0.08, pelvis 0.14/0, upper arm 0.05/0.2, forearm 0.045/0.18, hand 0.045/0, thigh 0.08/0.28, shin 0.06/0.31, foot 0.05/0.15.

### Sway

Amplitude in rad (crates/sim/src/body/walk.rs:347-401):

`A = 0.004 * (1 + 0.9*speed) * crouch 0.6 * handgun 1.6 * parts * bipod 0.68`

`total = A*(1 + 0.45*hurt + 0.25*(1-wind)) + crawl tremor + arms*(0.018 + 0.025*heft) + shock*0.012`

- `hurt = clamp(1.15*(1-hp/100) + 0.16*open wounds, 0, 1)`.
- Crawl tremor = `0.035 + 0.06*min(speed,1)`.
- Heft: pistol, revolver, SMG 0.15; carbine, rifle 0.55; the rest 1.0.
- Each axis is two sine waves, base rate 1.3 rad/s, divided by 1.5, with a phase per person.

### Recoil

- Gun recoil speed `V = muzzle speed * (bullet mass * pellets + charge * gas share * muzzle factor) / gun mass` (crates/sim/src/weapon/mod.rs:584-588).
- `control = crouch 0.76 * (1 + 0.12*min(speed,3.5)) * hurt * grip * bipod 0.60 * (1 + 0.65*arms)`.
- `hurt = 1 + 0.16*clamp(hp loss below 65 + 0.25*open wounds, 0, 1)`.
- Climb velocity += `1.9*V*control*(0.55 if handgun)`. Side += climb * 0.5 * random -1..1. Back += `2.0*V*crouch*bipod`.
- Spring stiffness 720 1/s², damping ratio 0.8. Derived V for 5.56 in a 4.3 kg gun: 1.49 m/s.

### Attachments

| Part | Sway | Climb | Other |
|---|---|---|---|
| Optic over 1.5x | 0.74 | | |
| Optic up to 1.5x | 0.86 | | |
| Grip, not bipod | 0.90 | 0.86 | |
| Laser | 0.88 | | visible dot |
| Bipod | 0.68 crouched still | 0.60 crouched still | |
| Compensator | | gas factor 0.75 or 0.80 | +3 dB, flash 1.25 |
| Flash hider | | gas factor 0.94 | flash 0.45 |
| Suppressor | | gas factor 0.85 to 0.90 | at least -26 dB |

Total sway factor is held in 0.55..1, grip factor 0.65..1, flash 0.25..1.5 (crates/sim/src/weapon/mod.rs:158-232; assets/data/items/attachments.ron).

### Gun state machine

State: chambered rounds, cocked, trigger reset, burst left, ready step, mode, wear.

1. Trigger up: reset true, burst 0.
2. Trigger down and allowed by mode, parts complete, ready step passed.
3. No round or not cocked: click once if this is a new pull.
4. Otherwise fire: remove the round, reset false, wear +1, set ready step.
5. Pump and bolt become uncocked. Everything else feeds from the magazine.

`g = min(wear/60, 1)`. Interval = base * `(1 + 0.6g²)`, rounded up to steps. MOA = base * `(1 + 2g²)`. Service adds `2g` s.

Actions in data: 50 closed bolt, 5 open bolt belt, 5 bolt, 5 revolver, 3 pump, 2 break, 1 tube semi. Per-gun numbers are in assets/data/items/weapons.ron and belong to the item spec.
Spread runs from 0.8 MOA (best bolt) to 80 MOA (sawn-off). One shotgun breaks the pattern: `grouse_pump` is 4 MOA, the other six are 35 to 80.

### Hand task times

| Task | Time (s) |
|---|---|
| Draw gun / sling gun | 0.5 / 0.4 |
| Take item / stow item | 0.9 / 0.8 |
| Reload / emergency | 2.2 / 1.6 |
| Belt / extra for drum | 6.5 / +1.2 |
| Rack | 0.55, + up to 2 service |
| Loose round | gun 0.4 to 0.65, or the seated magazine's own |
| Fire mode | 0.35 |
| Move item / pick up | 0.7 / 1.0 |
| Kick / melee / toss | 0.8 / 0.42 / 0.67 |
| Grenade wind-up | 0.3 + 0.2 * launch speed/17 |

Sources: assets/data/tasks.ron:5-32; crates/sim/src/tasks/mod.rs:430-503; crates/sim/src/brawl.rs:13-16. Arms multiply reload, rack and loose round by `1 + 0.75*arms`.

### Throwing and grenades

- `speed = min(17, sqrt(9.80665 * max(reach,1) / sin(1.22)))`. Reach is from the hand. Bots and player share it.
- Fuse is rounded up to steps from release.
- Fragments: `wall = casing mass / (density * 4 pi r²)`, `mu = (B * wall^(5/6) * inside^(1/3) * (1 + wall/inside))²`, `N = casing / (2 mu)`, `speed = gurney / sqrt(casing/fill + 0.6)`, mass at quantile p is `mu * ln(1/p)²`.
- When N exceeds 800, only 800 are thrown. Total fragment mass falls with it.

Derived values:

| Grenade | Fuse | Ideal N | Thrown | Speed m/s | Mean hp | Median hp |
|---|---|---|---|---|---|---|
| Frag | 3.5 | 2836 | 800 | 2153 | 8.8 | 2.1 |
| Mini | 3.0 | 2165 | 800 | 2064 | 5.9 | 1.4 |
| Egg | 4.0 | 1400 | 800 | 1493 | 10.5 | 2.5 |
| Stick | 5.0 | 2563 | 800 | 1690 | 4.0 | 1.0 |
| Smoke | 2.0 | 0 | 0 | | | |

Hp is before zone, armour, drag and player mercy.

| Effect | Frag | Fuel drum (r = 3.6) |
|---|---|---|
| Direct damage | none | 78*(1-d/r)², ignored under 4 |
| Shove | 4.5 m/s to 4.5 | same to r+1.0 |
| Wall breach | 5600 J to 1.95 | 7200 J to 2.45 |
| Glass | 5.2 | 5.2 |
| Lamps | 4.5 | 4.8 |
| Doors | torn 3.2, slam 5.5 | torn 3.2, slam 5.0 |
| Smoke | none | radius 2.8, 6 s |
| Ground mark | 1.65 | 2.16 |

Wall breach: 24 rays at 0.95 and 1.15 high, at most 36 deposits, energy `peak*(1-d/r)²`, ignored under 80 J. All frag kinds share these blast numbers. Charge mass changes only loudness.

Smoke: radius = `R*(0.28 + 0.72*sqrt(min(age/2.4,1)))`. Density = `0.68*min(age/1.4,1)*min((life-age)/5,1)`. Blocks at 0.22 or more within 85% of the radius. Burn time is limited to 12..28 s.

### Flight and penetration

- Air drag `k = 1.225*Cd*A/(2m)`. Cd: pointed 0.25, round nose 0.40, ball 0.47, slug 0.55, fragment 0.9.
- After t: speed = `v/(1+kvt)`, distance = `ln(1+kvt)/k`, plus gravity.
- Muzzle speed = `sqrt(2*propellant*0.35*(1-exp(-barrel/0.15))/mass)`. Propellant is per pellet.
- Matter: face `F = A*(1 + 2.5*deformability)`, force `f = strength*F`, drag `c = density*Cm*F/m`. Cm: pointed 1.3, round nose 0.75, ball 0.5, slug 0.75, fragment 1.0.
- Energy to pass L: `f/c*(exp(cL)-1)`. Energy left: `(E+f/c)*exp(-cL) - f/c`.
- L is the slanted path times voxel fill. Same material touching counts as one run.
- Ricochet: `h = sqrt(hardness matter * hardness jacket)`, incidence from normal over `90°*(1 - 0.45h)`. Restitution `0.85h`. Friction `0.6*(1-hardness)`.
- A ricochet damages only one or two entry voxels and at 45% crater width.
- A round through a person restarts 0.2 past the entry point.

Derived thickness just passed at the muzzle, square on, in cm:

| Round | drywall | wood | brick | block | concrete | sand | mild steel | glass |
|---|---|---|---|---|---|---|---|---|
| 9 mm ball, 369 m/s | 13.1 | 19.0 | 6.0 | 6.6 | 1.6 | 6.0 | 0.4 | 1.8 |
| 5.56 ball, 922 | 23.2 | 33.1 | 9.5 | 11.7 | 4.2 | 10.4 | 1.1 | 4.5 |
| 5.56 AP, 922 | 41.3 | 58.8 | 16.9 | 20.8 | 7.5 | 18.5 | 1.9 | 8.0 |
| 7.62x39 ball, 715 | 26.3 | 37.6 | 11.0 | 13.3 | 4.5 | 11.8 | 1.1 | 4.8 |
| 7.62x51 ball, 849 | 27.8 | 39.6 | 11.4 | 14.0 | 5.0 | 12.4 | 1.3 | 5.3 |
| 12 ga pellet, 390 | 6.9 | 10.0 | 3.2 | 3.5 | 0.8 | 3.2 | 0.2 | 0.9 |
| 12 ga slug, 460 | 8.0 | 11.5 | 3.5 | 4.0 | 1.0 | 3.6 | 0.2 | 1.2 |

These agree with docs/ballistics-against-the-world.md:21-35 where both list a round.

Exit spall: two 1.2 g fragments at 145 to 240 m/s, capped at 55% of the round's speed, dropped at 65 or less. Under 2.1 hp each.

### Knock-out and collapse

- Voxel limit = `knock_j * fill * (voxel size * 32)³`.
- Energy in a run is shared over crossed voxels by path. Each share spreads with weight `(1 - distance/spall)³`.
- Calibre scale = `clamp(sqrt(max(calibre/0.0057, 0.5)) * (0.96 + 0.24*deformability), 1, 1.38)`. Crater is multiplied by it. Spall by `0.94 + 0.06*scale`, at most 0.16.
- Crater width at E = crater_m * cbrt(E/100) * s. s = 0.38 entry and 1.15 exit when passing through, 0.58 when stopped.
- Crater volume = `pi*w³/24`, given to nearby voxels as a share of their limits.
- Work budget 100,000 voxel-spreads per step.
- Overhang rule (crates/sim/src/matter/mod.rs:640-803): needs intact matter within 6 voxels above the hole, at least 3 voxels tall, wall no thicker than 10 voxels, and a hole through the full depth.
- Breach width needed: 1 voxel if the wall is 1 or 2 thick and the gap at least 3 high, else 2 for such thin walls. Thicker: 3 for bend strength up to 0.6 MPa, 4 up to 1.2, else 5. Search is limited to 15 wide.
- The two lips also lose 2 to 9 voxels as a jagged edge.
- Debris physics: soft step contacts, zero bounce, pair friction or geometric mean (physics/voxphys/docs/engine.md:269-354).
- Debris leaves moving bodies of real voxel mass. Contact crushing exists in the engine, but the game never applies it (no call to it in games/gunfight).
- Ragdoll: 78 kg shared by capsule volume, 14 ball joints, swing 1.0, twist 0.4, damping 6 per s, voxels of 1/16 m.

Break families (crates/sim/src/event.rs:149-172): glass if clear; metal if stiffness is 100 GPa or more; plaster if brittle under 1200 kg/m³; masonry if brittle; wood if up to 900 kg/m³ and stiffness at least 200 MPa; else soft.

### Damage by cartridge

| Cartridge | hp | Threat | Through body |
|---|---|---|---|
| .22 / .380 / .38 | 11 / 17 / 19 | pistol | 0 |
| 9x19 | 22 | pistol | 0 |
| .40 / .45 | 25 / 28 | pistol | 0.05 |
| 10mm / .357 | 30 / 30 | magnum | 0.10 |
| .44 | 42 | magnum | 0.25 |
| 5.7x28 / 4.6x30 | 18 / 17 | rifle | 0.20 |
| 5.45x39 | 31 | rifle | 0.35 |
| 5.56x45 / 7.62x35 | 34 / 37 | rifle | 0.40 |
| 7.62x39 | 38 | rifle | 0.45 |
| 7.62x51 / 7.62x54 | 48 / 49 | heavy | 0.50 |
| .338 | 66 | heavy | 0.65 |
| 12 ga / 20 ga pellet | 9 / 7 | pistol | 0 |

Loads (damage, threat step, through): ball 1, 0, 1. AP 0.9, +1, 1.3. Hollow 1.25, -1, 0.5. Subsonic 0.85, 0, 0.8. Slug 7.0, +1, 1. Buck 1, 0, 1. (assets/data/people.ron:49-86)

Bleed per hp of damage: head 0.02, torso and pelvis 0.015, arm 0.01, leg 0.012, hand and foot 0.008.

### Armour classes

| Class | Stops | Hits | Blunt share | Share if beaten |
|---|---|---|---|---|
| soft_flak | pistol | 3 | 0.30 | 0.90 |
| soft_iia | pistol | 6 | 0.12 | 0.85 |
| soft_iiia | magnum | 8 | 0.10 | 0.80 |
| plate_c2 | rifle | 3 | 0.20 | 0.75 |
| plate_steel | heavy | 9 | 0.30 | 0.70 |
| plate_c3 | heavy | 4 | 0.15 | 0.70 |
| plate_c4 | piercing | 3 | 0.10 | 0.60 |
| helmet_bump | pistol | 1 | 0.50 | 0.95 |
| helmet_old | pistol | 2 | 0.40 | 0.90 |
| helmet_iiia | magnum | 3 | 0.25 | 0.85 |
| helmet_rifle | rifle | 2 | 0.40 | 0.80 |
| mask_light | pistol | 1 | 0.50 | 0.95 |
| mask_iiia | magnum | 2 | 0.40 | 0.90 |

A beaten or worn piece passes the reduced damage on to the next piece. Threat is not reduced by armour or by walls.

### Life states

| State | Enter | Can do | Leave |
|---|---|---|---|
| Up | hp over 20 | everything | hp 20 or less |
| Crawling | hp 20 or less; hostile must have over 2 | crawl, shoot, treat | not bleeding: +2 hp/s to 21 |
| Down | hostile at 2 or less; any person with no mind at 20 or less | nothing; ragdoll | death only |
| Dead | hp 0 | nothing | never |

- Injury impairment = severity * care. Care: untreated 1.0, stable 0.8, treated 0.5.
- Arms sum six parts, each leg sums three, all capped at 1.
- Shock = `min(1, lost/(12 + 0.45*hp))`, lost capped at 30.
- Between days: severity falls 0.05, 0.1 or 0.3 by care. Rest treats one injury and removes 12 lost blood (crates/sim/src/body/injury.rs:76-98).
- Floor drop interval in steps: moving and bleeding 2.5 or more 4; moving 7; still and heavy 10; still 20.

### Treatment uses

| Item | Time | Cost per use | Uses |
|---|---|---|---|
| Pressure dressing | 1.0 | 33.333% | 4 (0.001% remains after three) |
| Gauze roll | 1.2 | 27% | 4 |
| Field dressing | 1.0 | 36% | 3 |
| Hemostatic dressing | 1.0 | 37.5% | 3 |
| Haemostatic gauze | 1.5 | 75% | 2 |
| Medkit | 1.0 | 30% | 4 |
| Trauma kit | 1.2 | 24% | 5 |
| Tourniquet | 4.0 | whole | 1 |

An item works while anything above zero remains. So the last use is always a full one (crates/sim/src/tasks/treat.rs:112-126).

### Sight numbers

`view circle = min(12, 0.48*unaided range, 0.48*fog horizon)`. Fog horizon = `170/(1 + 14*fog)`. Final range = `min(horizon, max(unaided, 19 with torch))`.

| Case | Range | All round |
|---|---|---|
| Clear day outside | 170 | 12 |
| Clear day inside | 47 | 12 |
| Dark, near a lamp | 54.6 | 12 |
| Dark | 5 | 2.4 |
| Dark with torch | 19 | 2.4 |
| Full fog outside | 11.3 | 5.4 |

"Inside" means matter within 4 above the eyes. Edge softness is `max(1.2, 0.12*distance)`. Under 2% nothing shows.

### Hearing numbers

`level = source - 20*log10(max(d,1)) - 0.0028*d - wall`. `wall = max(0, 20*log10(500 * kg/m²) - 47)`.
Noise floor = `30 + 10*rain` outside, `30 + 2.2*rain` under a roof.

| Source at 1 m | dB |
|---|---|
| Kick on matter / body | 105 / 85 |
| Callout | 88 |
| Door slam / swing | 84 / 64 |
| Fuel blast | 118 |
| Smoke pop | 76 |
| Near miss supersonic / slower | 98 / 76 |
| Ricochet | 80 to 92 |
| Bolt / pin / magazine | 56 / 52 / 50 |
| Dry fire / round in, dressing, tourniquet / selector | 48 / 44 / 38 |
| Body falls dead | 48 |
| Break: glass, metal, masonry, wood, plaster, soft | 84, 78, 76, 74, 70, 62 + 10*log10(voxels), kept in 60..108 |
| Shot, strike, grenade | 164.4 + 10*log10(kJ) |

Derived open-field range on a dry day: creep 5, walk 12, run 24, run on glass about 120, callout 650. In full rain: creep under 2, walk 4, run 8.
Derived wall loss: 20 cm concrete 61 dB, 19 cm brick 58, 6 cm wood 37.

A breach sound is a door slam, a blast, or 4 or more non-soft voxels breaking.

### Doors

- Swing limit 1.52 rad each way. Hinge drag 25 N m s/rad.
- Hand swing 2.5 rad/s. Kick 6.0. Blast slam 7.0.
- Walk push counts within 0.305 of the leaf. Rate = `into speed * 1.3 / distance from hinge`.
- A 1.0 door leaf is about 4096 voxels by construction, so the 70-voxel rule (1.7%) decides, not 12%. Derived from crates/sim/src/body/model.rs:12-24 and crates/sim/src/doors/mod.rs:101-107.

### Bot numbers

- Notice gain per second = `share * min(1, stands/0.082) * torch / notice time`. `stands` is about 1.82/distance. It fades as fast when hidden.
- A noticed contact stays seen while any part shows.
- Aim error at distance d: `first = 0.035 + 0.055*clamp((d-5)/15,0,1)`, `error = (0.03 + (first-0.03)*poor)*(1 + 0.1*target speed)*skill`. `poor` starts at 1 and is multiplied by 0.6 per shot. Vertical error is up to 0.4 of it.
- Between shots: `refire * class factor`.
- Sound match radius: `2*error angle*distance + 1.0 + age*1.4`.
- Suppressive fire: chance per second is about 2.5 times the archetype value. Uses fixed `poor` 0.85.
- Frag chance 0.33 per s, at most one per 15 s. Smoke 0.46 per s, sharing the same timer.
- A drawn frag is thrown only if the target is 10 or more away. Smoke 2 or more.
- Cover search: walking radius `8.5*(0.55 + 0.55*bias)`, or 10.6 in retreat, at most 360 cells. Score = `0.75*walk + kind + range`. Kinds in a fight: corner -2.6, low -2.4, shelter +1.5. In retreat: shelter -3.0, corner -2.2, low -1.5.
- Marksmen drop cover when the threat is within 55% of ideal range.

| Class | Engage | Ideal | Hold trigger s | Refire factor |
|---|---|---|---|---|
| Pistol | 12 | 6 | 0 | 1.0 |
| Revolver | 12 | 6 | 0 | 1.2 |
| SMG | 16 | 8 | 0.25 | 1.1 |
| Carbine | 26 | 13 | 0 | 1.0 |
| Rifle | 30 | 16 | 0 | 1.0 |
| Battle | 32 | 18 | 0 | 1.2 |
| DMR | 38 | 24 | 0 | 1.4 |
| Bolt | 40 | 28 | 0 | 1.0 |
| Shotgun | 11 | 5 | 0 | 1.3 |
| LMG | 28 | 15 | 0.5 | 1.6 |

| Archetype | Pace | Shaken s | Skill | Refire s | Cover | Flank | Suppress | Hold break s |
|---|---|---|---|---|---|---|---|---|
| rifleman | walk | 2.0 | 1.0 | 0.55 | 0.75 | 0.45 | 0.45 | 10 |
| pistol_rusher | run | 2.0 | 1.0 | 0.55 | 0.30 | 0.85 | 0.15 | 6 |
| heavy | walk | 1.0 | 0.9 | 0.60 | 0.80 | 0.15 | 0.75 | 12 |
| militia | walk | 2.5 | 1.2 | 0.70 | 0.65 | 0.35 | 0.25 | 11 |
| guard | walk | 2.5 | 1.1 | 0.60 | 0.70 | 0.30 | 0.30 | 9 |
| worker | walk | 3.0 | 1.3 | 0.80 | 0.85 | 0.15 | 0.10 | 12 |
| breacher | run | 1.5 | 1.0 | 0.65 | 0.35 | 0.90 | 0.35 | 6 |
| smg_rusher | run | 1.5 | 1.0 | 0.50 | 0.40 | 0.85 | 0.40 | 6.5 |
| marksman (holds) | creep | 2.5 | 0.8 | 0.90 | 0.95 | 0.10 | 0.20 | 16 |

Lower skill is better. `operator` is the headless test player and is never placed as an enemy.

### Bot decision order

1. Grenade flight overrides everything for 1.6 s.
2. Flight to an exit.
3. Crawling or ambush: crawl to shelter.
4. Follow blood, if nothing better is known.
5. Fight, search, look around, fall back or idle.

Plan choice (crates/sim/src/bots/mind.rs:446-466): helpless with a known foe falls back; seeing fights; known searches; nothing idles.

Reactions, checked in order each thought (crates/sim/src/bots/think.rs:1156-1211):

1. In flight: continue, escape, re-route or surrender.
2. Dry or broken, and isolated or bereaved, with a known foe: flight if there is an exit, surrender if cornered, else panic.
3. Pinned and nerve under 0.65: panic.
4. Unseen and crawling, or under 50 hp and bereaved or alert: ambush.
5. Otherwise normal.

- Nerve loss per s while pinned or shaken: 0.17, +0.10 isolated, +0.28 bereaved. Broken is under 0.22 while pinned or bereaved.
- Isolated: no friend seen within 3 s and 12 m. Bereaved: 12 s after seeing a friend's body.
- Exit lanes are 10 long, straight away or turned 0.7 or 1.25 rad, ending over 1 outside the room.
- Nerve affects only hostiles.

### Walking grid

Cells of 0.5. Open up to 0.30 high, low up to 1.05, blocked above. Matter over 2.0 is ignored. Padding 0.25. Straight cost 10, diagonal 14, entering low cover 5 times. Corners are never cut past blocked cells. A search opens at most 12,000 cells, 16,000 for all bots per step. Flank searches open 900 (crates/sim/src/nav/mod.rs:24-62,549-583,770-792; assets/data/minds.ron:99-105).

### What the tests promise

| Test | Promise | Evidence |
|---|---|---|
| i1 | Arm injury lengthens reload and raises recoil on real sites | tests/acceptance.rs:54-114 |
| i2 | Two bad legs: under 78% distance, visible swerve, no vault; same for bots | tests/acceptance.rs:116-245 |
| i3, i5 | Medkit eases lungs. Dressing, hemostatic, tourniquet, medkit differ. Looted medicine binds to a key | tests/acceptance.rs:247-346 |
| e1, e4 | Bots treat, ambush, panic, surrender, drop guns, return fire while crawling, flee | tests/acceptance.rs:348-548 |
| e3 | Close passes suppress, distant ones do not, pressure ends | tests/acceptance.rs:550-596 |
| e5 | Blood tracking needs light, freshness and line of sight | tests/acceptance.rs:598-716 |
| e6 | Retreat keeps wounds and ammo. Armed guard shoots, dry one breaks | tests/acceptance.rs:718-812 |
| d1, d2, d3, d6 | Doors pass rifle rounds with loss, walls stop pistols, marks persist, blast opens everything | tests/acceptance.rs:814-988 |
| a1 | Dark hides at 8; a torch reveals within 0.75 s | tests/acceptance.rs:990-1039 |
| a5, x1 | Run louder than walk louder than creep. Interrupted treatment never sticks | tests/acceptance.rs:1041-1122 |
| d1 second | Furniture and doors reduce damage to a person behind | tests/acceptance.rs:1124-1261 |
| c2 | 24 shots foul a gun; service takes longer, ejects a round, cleans | tests/acceptance.rs:1263-1377 |
| breach | Pistol makes a local hole that survives saving. Frag removes the door | tests/breach.rs:11-83 |
| guard | Leg-shot guard waits in ambush. Ammo decides shot or surrender. Only blood draws a search | tests/guard.rs:68-182 |
| smoke | Headless game stays finite. Critical wound kills untreated, not treated | tests/smoke.rs:3-92 |

## 3. Materials

- Knock J is per full voxel of 3.125 cm. Thin sheets scale by fill.
- Strength is in MJ/m³. All block sight except glass.
- Support is how an overhang behaves above a breach. "n" means it falls when the breach is n voxels wide in walls over 2 thick. "holds" means it never slumps. "n/a" means not built into walls, or not a structure.
- Any material still falls if cut free completely.
- Source rows: assets/data/materials.ron:143-539. Support is derived from crates/sim/src/matter/mod.rs:671-783.

### Built into the world

| Material | Density | Strength | Hardness | Knock J | Spall / crater m | Brittle | Family | Support |
|---|---|---|---|---|---|---|---|---|
| concrete | 2400 | 300 | 0.55 | 240 | 0.095 / 0.09 | yes | masonry | 5 |
| brick | 1900 | 55 | 0.45 | 145 | 0.10 / 0.105 | yes | masonry | 3 |
| block | 1400 | 55 | 0.40 | 105 | 0.11 / 0.11 | yes | masonry | 3 |
| dry stone | 2200 | 90 | 0.60 | 195 | 0.10 / 0.095 | yes | masonry | 4 |
| drywall | 700 | 28 | 0.05 | 8 | 0.095 / 0.11 | yes | plaster | 5; thin 1 or 2 |
| wood | 500 | 19 | 0.15 | 16 | 0.085 / 0.09 | no | wood | 5; thin 1 or 2 |
| plywood | 600 | 19 | 0.20 | 18 | 0.085 / 0.085 | no | wood | 5; thin 1 or 2 |
| glass (clear) | 2500 | 250 | 0.70 | 8 | 0.095 / 0.14 | yes | glass | holds |
| mild steel | 7800 | 1400 | 0.60 | 95 | 0.045 / 0 | no | metal | holds |
| armour steel | 7800 | 5000 | 0.90 | 43750 | 0.02 / 0 | no | metal | holds |
| cast iron | 7150 | 1400 | 0.65 | 2000 | 0.02 / 0.03 | yes | metal | 5 |
| tile | 2100 | 150 | 0.65 | 200 | 0.04 / 0.04 | yes | masonry | floor |
| asphalt | 2400 | 300 | 0.55 | 54 | 0.10 / 0.045 | yes | masonry | floor |
| sand | 1600 | 60 | 0 | 60 | 0.11 / 0.02 | no | soft | holds |
| gravel, earth, turf, mud | 1600 | 60 | 0 | 60 | 0.11 / 0.02 | no | soft | floor |
| parquet | 650 | 19 | 0.20 | 40 | 0.04 / 0 | no | wood | floor |
| carpet | 400 | 8 | 0.05 | 40 | 0.04 / 0 | no | wood | floor |
| linoleum | 1200 | 20 | 0.10 | 40 | 0.04 / 0 | no | soft | floor |
| hedge | 160 | 2.5 | 0 | 22 | 0.085 / 0 | no | soft | holds |
| hay | 140 | 2 | 0 | 28 | 0.085 / 0 | no | soft | holds |
| upholstery | 80 | 1 | 0 | 22 | 0.08 / 0 | no | soft | holds |
| cardboard | 180 | 4 | 0 | 12 | 0.08 / 0 | no | soft | holds |
| cloth | 500 | 5 | 0 | 15 | 0.02 / 0 | no | wood | n/a |
| plastic | 950 | 40 | 0.20 | 24 | 0.075 / 0 | no | soft | holds |
| tyre rubber | 1150 | 110 | 0.05 | 30 | 0.02 / 0 | no | soft | holds |
| diesel | 840 | 0.1 | 0 | 60 | 0.08 / 0 | no | soft | explodes |
| petrol | 745 | 0.1 | 0 | 60 | 0.08 / 0 | no | soft | explodes |
| water | 1000 | 0.1 | 0 | none | 0 / 0 | no | soft | n/a |
| air (box filler) | 1.2 | 0.000001 | 0 | none | 0 / 0 | no | soft | n/a |

Carpet and cloth fall in the wood family only because of the stiffness cut-off. That affects their sound and splinters.

### Bodies, coats and worn or carried parts

| Material | Density | Strength | Hardness | Knock J | Brittle | Role |
|---|---|---|---|---|---|---|
| muscle | 1090 | 0.1 | 0 | 140 | no | ragdoll matter and flesh strike sound |
| tissue, skin, scalp under hair, fat | 1000, 1109, 1109, 911 | 0.1 | 0 | 140 | no | unused by fight rules |
| bone, brain, spinal cord | 1908, 1045, 1075 | 0.1 | 0 | 140 | no | unused by fight rules |
| heart, lung, liver, intestine | 1081, 394, 1079, 1030 | 0.1 | 0 | 140 | no | unused by fight rules |
| aorta, vena cava, carotid, subclavian, iliac, femoral, brachial | 1050 | 0.1 | 0 | 140 | no | unused by fight rules |
| blood | 1050 | 0.1 | 0 | none | no | coat, trail evidence |
| soot | 1800 | 0.1 | 0 | none | no | coat, bullet mark |
| ceramic | 3200 | 8000 | 0.85 | 5900 | yes | plate |
| polyethylene | 970 | 4000 | 0.35 | 21900 | no | plate |
| aramid | 1440 | 1500 | 0.20 | 4850 | no | vest, helmet |
| glass-filled nylon | 1370 | 1000 | 0.30 | none | no | gun part |
| parkerized steel, blued steel | 7850 | 3700 | 0.80 | none | no | gun part |
| anodized aluminium | 2810 | 2800 | 0.50 | none | no | gun part |
| nylon fabric, nylon webbing | 1140 | 500 | 0.10 | none | no | gear |
| rubber | 1100 | 110 | 0.05 | none | no | gear |
| gauze | 300 | 20 | 0 | none | no | medical |
| brass | 8530 | 2000 | 0.50 | none | no | cases |
| gilding metal | 8800 | 1900 | 0.45 | none | no | jackets |

Worn armour never uses these ballistic values in a fight. Its class table decides. The material only selects the strike sound (crates/sim/src/rounds/mod.rs:606-619).

## 4. Contradictions

Code wins for parity. Items marked "decide" look unintended.

| Topic | Docs or comments say | Code does | Evidence |
|---|---|---|---|
| Out of wind (decide) | An empty sprint walks | Alternates run and walk each step, about 5.5 m/s | crates/sim/src/body/walk.rs:490-501; docs/parity.md:34 |
| Door noise (decide) | Creep silent, walk creaks, run slams | Creep 1.3 is over the 0.75 creak limit. Walk 3.0 is over the 2.2 slam limit. The test uses 0.5 and 1.3 | crates/sim/src/doors/mod.rs:383-401,489-507 |
| Door strength (decide) | About 16% loss, or two shotgun blasts | 70 voxels, about 1.7% of a normal leaf; 12% rarely matters | crates/sim/src/doors/mod.rs:188-190,214-217 |
| Frozen rounds (decide) | Rounds past 96 wait for the next step | They wait until earlier ones die, which can take many steps. New shots queue behind | crates/sim/src/rounds/mod.rs:641-700 |
| Pressure dressing uses | A third a second, so three uses | 11.111% times 3 leaves 0.001%, giving a fourth | assets/data/items/medical.ron:43-45; crates/sim/src/tasks/treat.rs:112-126 |
| Who crawls | At 20 hp the player crawls, others fall | Hostiles crawl too, down to 2 hp | assets/data/people.ron:111; crates/sim/src/body/health.rs:287-300; STATUS.md:37-38 |
| 5.56 to the head | Downs in one | Leaves a hostile crawling at 15 hp | assets/data/people.ron:49-52; crates/sim/src/body/health.rs:289-300 |
| Room clear | Dead, or down and unable to rise | Also surrendered and escaped | docs/design.md:28-30; crates/sim/src/run/mod.rs:124-127 |
| Smoke grenade | No smoke until the air exists | Makes a sight-blocking cloud | crates/sim/src/weapon/throw.rs:11-12,520-526 |
| Blast push | Not played yet | Shoves people, bodies and items | crates/sim/src/weapon/throw.rs:12,372-435 |
| Smoke time | Data burns 70 s | Limited to 28 s | assets/data/items/grenades.ron:116-120; crates/sim/src/weapon/throw.rs:521 |
| Fragment count | Some 2,600; comments mention 400 | Formula gives 2836, thrown 800 | assets/data/items/grenades.ron:57-59; crates/sim/src/matter/mod.rs:279; crates/sim/src/weapon/throw.rs:35-37 |
| Grenade bounces | Flies, bounces and rolls | All restitution is zero | crates/sim/src/weapon/throw.rs:4; crates/sim/src/content/materials.rs:186-195 |
| Mini grenade | Thrown further | Same arc and limit | assets/data/items/grenades.ron:126; crates/sim/src/weapon/throw.rs:46-56 |
| Flank penalty radius | 28 m | 24 m | crates/sim/src/nav/mod.rs:774-777,840 |
| Bot paces | Creep 1.4, run 5.5 | 1.3 and 6.0 | assets/data/archetypes.ron:3; assets/data/people.ron:118 |
| First-shot error at 15 | 0.09 rad, 1.3 off | 0.09 applies from 20; at 15 it is 0.072, about 1.1 off | assets/data/minds.ron:114-122; crates/sim/src/bots/data.rs:79-86 |
| Punch | Dropped, not brought back | A melee swing or shove exists and does 18 to 33 hp | docs/parity.md:72; crates/sim/src/brawl.rs:73-77 |
| Light on the target | A thing lit l is seen by its light | Only the viewer's place and nearby lamp are read | assets/data/senses.ron:30-35; crates/sim/src/sight/mod.rs:200-214 |
| Lights absent | Everything is lit as day until lights return. STATUS lists lights, weather and smoke as not yet | Daylight, lamps, torch, fog and smoke all work | assets/data/senses.ron:32-34; STATUS.md:49; crates/sim/src/sight/mod.rs:200-214 |
| Suppressor value | Data -20 dB | At least -26 dB | assets/data/items/attachments.ron:1277; crates/sim/src/hearing/mod.rs:553-559 |
| Callout range | 25 to 40 in the open | About 650 by the formula on a dry day | assets/data/senses.ron:58-60; crates/sim/src/hearing/mod.rs:567-609 |
| Crater shares | A third at entry, full at exit | 0.38 and 1.15, or 0.58 when stopped | crates/sim/src/matter/mod.rs:5-9,1249-1260 |
| Crack threshold | A quarter of the limit | 20%, deep at 60% | docs/parity.md:81; crates/sim/src/matter/mod.rs:65-69 |
| Brittle armour weakens | Broken ceramic keeps a third | `broken` is not read | assets/data/materials.ron:414-419; crates/sim/src/content/materials.rs:73-92 |
| Tyre grip, tissue perfusion wounds, blast injury | Data describes them | Grip and blast data are not read. Perfusion reaches the engine but no wound rule | assets/data/materials.ron:101-107,204-222; assets/data/ballistics.ron:54-72; crates/sim/src/content/materials.rs:73-92 |
| Rubble | Loose matter lands and becomes matter again | Debris is deleted within 6 s, marks remain | docs/parity.md:82; crates/sim/src/world.rs:506-551 |
| Wound record | Torn voxels are the only wounds | Zones, hp and a wound list | docs/parity.md:102-103; crates/sim/src/body/health.rs:1-4 |
| Archetypes | Six, with shield bearer and gun position | Nine others; neither exists | docs/parity.md:119; assets/data/archetypes.ron:11-19 |
| Weapon tasks | Load slows hands and turning | It does not | docs/parity.md:35; crates/sim/src/tasks/mod.rs:431-503 |
| Reloading callout | Named as if tied to reloads | Only when a dry bot starts falling back | crates/sim/src/event.rs:18; crates/sim/src/bots/think.rs:1405-1414 |
| Pump guns after dry reload | X needed, easy to miss | Still true for pump and bolt. Normal pump shots now rack themselves | STATUS.md:61; crates/sim/src/weapon/mod.rs:541-550 |
| Clearing stoppages | Rack clears one | None exist | crates/sim/src/intent.rs:56-57; crates/sim/src/weapon/mod.rs:350-358 |
| Age of STATUS | Dated 2026-11-08, yet lists a December mode | Treat STATUS as stale | STATUS.md:3-5,21-23 |
