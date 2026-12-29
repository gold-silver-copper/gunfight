# Things, living world and presentation: behaviour spec

Source: `gameta-open` at commit `52f93a6f9c395de9d02e087e12bff4951cae7b32`, folder `games/gunfight`. Read only through git. Paths below are relative to that folder. Nothing was compiled or run, so every claim is from reading.

Words used here:
- **Quick play**: a thrown-away fight. **Outbreak**: a town with infected, either kept or quick. **Ten Days**: the default ten-map journey. **Sandbox**: a set-up fight.
- **reference: not shipped** marks something documented, or present in code, that a player cannot reach.
- A step is 1/60 s. A game hour is 3600 steps.

Rows: 362, of which 15 are marked not shipped.

## Behaviour table

### Items: identity and place

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-001 | One place per item | Every item is in exactly one place: ground, container cell, worn, hands, mounted on a parent, fed into a gun, or a map fixture. Moving it removes it from the old place. | `crates/sim/src/items/mod.rs:113` | Random move sequences never duplicate or lose an item id. |
| THG-002 | Nested ownership | Whoever holds the root item carries everything inside, mounted or fed below it. | `crates/sim/src/items/mod.rs:208` | Drop a full pack: all contents leave the carrier's load together. |
| THG-003 | Item instance state | An instance keeps rounds in order, heap count, gauze percent, portions eaten, wear, selector position, burst left, fuse and map marks. | `crates/sim/src/items/mod.rs:27` | Drop and re-take a half-used item: every value is unchanged. |
| THG-004 | Provision mass falls with use | A bottle or food package weighs its empty mass plus the share of contents left. | `crates/sim/src/items/mod.rs:76` | 1.06 kg bottle with 2 of 4 portions weighs 0.56 kg. |
| THG-005 | Short names | Narrow labels use the data's short name, else whole words before the first comma up to 14 letters, else a 14-letter cut. | `crates/sim/src/content/items.rs:159` | No slot label exceeds 14 characters. |
| THG-006 | Load slows movement | Pace is multiplied by sqrt(78 / (78 + carried kg)). Carried mass counts everything on the person with rounds. The needs pace factor multiplies it. | `crates/sim/src/items/ops.rs:987` | 22 kg carried gives 0.883 of base speed. |
| THG-007 | Body armour adds load | Load sums every carried item, plates and vests included, despite a comment that says otherwise. | `crates/sim/src/items/ops.rs:973` | Putting on a 3.4 kg plate lowers pace. |

### Items: reach and pick-up

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-008 | Reach radius | A person reaches ground items, containers lying there, bodies and cupboards within 1.5 m on the plane. | `crates/sim/src/items/ops.rs:28` | Item at 1.51 m is not listed and moves fail "out of reach". |
| THG-009 | Reach blocked by matter | A straight ray from chest height (0.9 m) must be clear. Glass blocks hands although eyes pass it. The target's own body is ignored. | `crates/sim/src/items/ops.rs:290` | Item behind a thin wall at 0.6 m cannot be taken; after walking round it can. |
| THG-010 | Bodies can be looted | Dead, down or surrendered bodies in reach expose their hands and worn kit. Active or escaped people never do. | `crates/sim/src/items/ops.rs:301` | Standing enemy beside the player shows no kit panel. |
| THG-011 | Lit grenades cannot be taken | A lit grenade is left out of reach lists and any move says "it is about to go off". | `crates/sim/src/items/ops.rs:213` | Thrown live grenade cannot be picked up. |
| THG-012 | Flying tossed item locked | An item in flight after a toss cannot be taken until it lands or hits. | `crates/sim/src/items/ops.rs:336` | Take attempt mid-flight returns out of reach. |
| THG-013 | Pick-up target | F picks the ground item in reach nearest the cursor point. | `crates/sim/src/items/ops.rs:244` | Two items in reach: moving the cursor switches the prompt. |
| THG-014 | Pick-up destination | F stows: a gun goes to the first free sling; wearable gear is put on if nothing clashes; else the first container room. With no room at all it goes into empty hands. | `crates/sim/src/tasks/mod.rs:420` | Full kit and empty hands: F leaves the item in the hands. |
| THG-015 | Armbands are pocketed | A picked-up armband goes to a pocket. It is worn only by an explicit move. | `crates/sim/src/items/ops.rs:691` | F on a red band does not change the arm. |
| THG-016 | Pick-up auto-binds quick keys | A newly carried medical or grenade kind takes the first free quick key, or one whose kind has run out. Already bound kinds are not bound twice. | `crates/sim/src/items/ops.rs:804` | Pick up a bandage with key 6 free: key 6 selects it. |
| THG-017 | Pick-up prompt | Low centre text names the item under F. When refused it adds the reason and the kit key. | `src/hud.rs:665` | Full kit shows "NO ROOM FOR IT" and Tab. |
| THG-018 | Cupboard and body prompts | With no loose item in reach the prompt offers Tab to search the first cupboard, or in the outbreak the first body with kit left. | `src/hud.rs:706` | Empty body shows no prompt. |

### Inventory screen

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-019 | Opens live | Tab opens three panels over the running game. Walking still works. Aim, trigger, vault and treatment holds are off. | `src/play.rs:424` | Enemies keep moving while the screen is open. |
| THG-020 | Three panels | Left: own kit. Middle: gun and parts. Right: cupboards in reach, floor, then one body. Widths 37, 26, 37 percent. | `crates/draw/src/inventory.rs:391` | Panels laid out at 1280x800 without overlap. |
| THG-021 | Drag by picture | Left press takes the item under the pointer. Release over a place asks the move. Release elsewhere puts it back. | `crates/draw/src/inventory.rs:227` | Release over blank panel changes nothing. |
| THG-022 | Rotate while dragging | R turns the dragged footprint a quarter. | `crates/draw/src/inventory.rs:247` | 4x2 gun fits a 2x4 space only after R. |
| THG-023 | Verdict before release | The landing place is lit green or red, with the action or the refusal reason in words. | `crates/draw/src/inventory.rs:340` | Hovering a wrong pouch shows the reason before release. |
| THG-024 | Click versus drag | Pointer travel under 6 px is a click. Clicking a gun shows its parts. | `crates/draw/src/inventory.rs:52` | 5 px jitter on a gun opens its parts and moves nothing. |
| THG-025 | Quick move | Right click takes a foreign item into the kit, or lets an own item fall. | `crates/draw/src/inventory.rs:261` | Right click on own bandage drops it at the feet. |
| THG-026 | Unload hovered item | X over a magazine or gun moves its rounds out as loose heaps. | `crates/draw/src/inventory.rs:273` | 30-round magazine becomes heaps up to the stack size. |
| THG-027 | Split hovered heap | Z splits half a heap into the kit. | `crates/draw/src/inventory.rs:273` | Heap of 7 becomes 4 and 3. |
| THG-028 | Moves queue | Several asked moves run one after another as the hands free up. Closing the screen drops those not begun. | `crates/draw/src/inventory.rs:219` | Ask three moves then Tab: at most the current one completes. |
| THG-029 | Escape order | Esc first cancels a drag, then closes the screen. | `crates/draw/src/inventory.rs:210` | Two presses needed while dragging. |
| THG-030 | Refusal text lasts | A refusal stays on screen 180 steps (3 s). | `crates/draw/src/inventory.rs:54` | Text gone after 3 s. |
| THG-031 | Panel scrolling | A panel taller than the screen scrolls by wheel, three text lines a notch, with a bar. Other wheel use zooms the camera. | `crates/draw/src/inventory.rs:442` | Wheel over a short panel is not consumed. |
| THG-032 | Item pictures | Items with a profile are drawn from its rectangles in their colours. Others are a coloured box with the name. Counts show on heaps and magazines. | `crates/draw/src/inventory.rs:932` | Magazine tile shows rounds left. |
| THG-033 | Hover description | Name, count, rounds of capacity, mass, and hits taken by worn armour. | `crates/draw/src/inventory.rs:1034` | Plate hit twice reads "2 HITS TAKEN". |
| THG-034 | Hover mass is full mass | The hover line multiplies definition mass by count. It ignores used portions and loaded rounds. | `crates/draw/src/inventory.rs:1048` | Empty bottle still reads 1.06 KG in the reference. |
| THG-035 | Gun panel stats | Barrel cm, recoil percent (gas share only), length cm, or a red warning that a required part is missing. | `crates/draw/src/inventory.rs:873` | Remove the bolt group: "WILL NOT FIRE" appears. |
| THG-036 | Held gun's sling named | The sling a held gun came from is labelled "held". A drop there says "kept for the gun in your hands". | `crates/draw/src/inventory.rs:650` | Label returns to "sling 1" once the gun is dropped. |
| THG-037 | Put-on area | Dropping on worn names or the "drop here to put on" strip dresses the item. | `crates/draw/src/inventory.rs:729` | Helmet dragged there is worn if no clash. |
| THG-038 | One body at a time | Only the first reachable body that still holds something is shown. | `crates/draw/src/inventory.rs:623` | Strip body A: body B appears. |

### Inventory moves and refusals

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-039 | Refusal: gone | "it is not there" when item or target vanished. | `crates/sim/src/items/ops.rs:105` | Stale id returns this and changes nothing. |
| THG-040 | Refusal: busy hands | Moves that touch the hands are refused during a task. Moves of tied or palmed items, items being eaten, and any move while not on the feet are refused as busy. | `crates/sim/src/items/ops.rs:362` | Move during reload from pouch to pouch passes; to hands fails. |
| THG-041 | Refusal: hands full | Hands take one item. | `crates/sim/src/items/ops.rs:417` | Second item to hands fails. |
| THG-042 | Refusal: container into itself | A container cannot enter itself or its own contents. | `crates/sim/src/items/ops.rs:397` | Pack into its own pocket fails. |
| THG-043 | Refusal: compartment kind | A compartment with a kind list takes only those kinds. | `crates/sim/src/items/ops.rs:1080` | Bandage into a magazine pouch fails. |
| THG-044 | Refusal: does not fit | Footprint must lie inside the grid clear of others. | `crates/sim/src/items/ops.rs:1093` | Overlap by one cell fails. |
| THG-045 | Refusal: full | Automatic placement with no room says "no room for it". | `crates/sim/src/items/ops.rs:663` | Into a full pack fails. |
| THG-046 | Refusal: taken | Occupied sling, socket or feed is not swapped. | `crates/sim/src/items/ops.rs:561` | Drop a magazine on a loaded gun's feed fails. |
| THG-047 | Refusal: clothing clash | Worn items clash when they share a body region and are on the same layer, or are both rigid. | `crates/sim/src/content/items.rs:603` | Second helmet refused; vest under a carrier allowed. |
| THG-048 | Refusal: not worn there | Only guns sling. Bands go only round limbs they cover. Items with no worn data cannot be put on. | `crates/sim/src/items/ops.rs:558` | Bottle on a sling fails. |
| THG-049 | Refusal: wrong interface | A part mounts only on a socket with its tag. Plates only in plate slots. | `crates/sim/src/items/ops.rs:713` | 5.56 suppressor on a 9 mm thread fails. |
| THG-050 | Refusal: wrong cartridge | Barrels and muzzle parts bound to a cartridge refuse other guns. | `crates/sim/src/items/ops.rs:724` | 7.62 suppressor on a 5.56 gun fails. |
| THG-051 | Refusal: excluded or required | A part may exclude or require another. Only the 5.56 short barrel and 5.56 suppressor exclude each other in the data. No part requires another. | `crates/sim/src/items/ops.rs:746` | Fit both in either order: second fails. |
| THG-052 | Refusal: still needed | A part another part requires cannot leave. No shipped part triggers it. | `crates/sim/src/items/ops.rs:476` | Synthetic data test only. |
| THG-053 | Refusal: wrong feed | A magazine needs the gun's family and cartridge. | `crates/sim/src/weapon/mod.rs:343` | .300 magazine in a 5.56 gun of the same family fails. |
| THG-054 | Refusal: same, empty, whole | Moving to the same place, unloading nothing, or splitting one item each has its own text. | `crates/sim/src/items/ops.rs:125` | Each returns its text without a task. |
| THG-055 | Failed moves are free | A refused move costs no time and changes nothing. A move is planned again when the hand arrives. | `crates/sim/src/tasks/mod.rs:580` | Item taken by another during the 0.7 s: nothing moves. |
| THG-056 | Placement order | Automatic placement first tries compartments made for the kind, then general ones, in worn order, rows first, unrotated before rotated. | `crates/sim/src/items/mod.rs:245` | Grenade goes to a grenade pouch before a pocket. |
| THG-057 | Heaping | Loose rounds join a heap of the same kind only if the whole moving heap fits under the stack limit. | `crates/sim/src/items/ops.rs:641` | 40 onto 30 with stack 60 makes a second heap. |
| THG-058 | Drop is physical | A dropped item leaves the hands 0.4 m ahead at 0.9 m height and falls as a body. | `crates/sim/src/items/ops.rs:861` | Drop over a table edge: it lands on the table. |
| THG-059 | Dropped gun shape | Loose guns fall with their mounted parts and magazine as one shape with the assembled mass. | `crates/sim/src/items/model.rs:222` | Suppressed gun on the floor shows the suppressor. |

### Hand tasks

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-060 | One task at a time | Hands do one task. A new act replaces the waiting ones; the running one finishes. | `crates/sim/src/tasks/mod.rs:318` | Press 2 then 3 during a reload: only 3 follows. |
| THG-061 | Tasks interrupted | Being hit or going down stops the task, empties the queue, and drops what the support hand holds. | `crates/sim/src/tasks/mod.rs:260` | Hit mid-reload: the magazine in hand falls. |
| THG-062 | Weapon keys | 1 to 3 draw that sling's gun, putting away what is held first. Pressing the held gun's key does nothing. | `crates/sim/src/tasks/mod.rs:385` | Draw time 0.4 s plus 0.5 s. |
| THG-063 | Quick keys | 4 to 0 draw the first unspent item of the bound kind. | `crates/sim/src/tasks/mod.rs:392` | Key 4 with two bandages takes one. |
| THG-064 | Put away | H slings a gun to its slot. Other items go where they fit, else to the ground. | `crates/sim/src/tasks/mod.rs:770` | Full kit: held bottle drops at the feet. |
| THG-065 | Tactical reload | Old magazine out at 20 percent, pouch at 55, fresh home at 85, done at 100. Old one is kept. | `crates/sim/src/tasks/mod.rs:599` | Interrupt at 50 percent: gun is empty of magazine. |
| THG-066 | Emergency reload | Shift+R drops the old magazine free and is faster. | `crates/sim/src/tasks/mod.rs:613` | Old magazine lies on the floor. |
| THG-067 | Fullest magazine first | Reload picks the stowed fitting magazine with most rounds. Empty ones are ignored. | `crates/sim/src/tasks/mod.rs:692` | 5, 30, 12 rounds: 30 is chosen. |
| THG-068 | Reload without spares | With no loaded spare, R presses loose rounds one at a time into the seated magazine or the gun. | `crates/sim/src/tasks/mod.rs:331` | Magazine count rises by one per interval. |
| THG-069 | Loading stops on trigger | Pulling the trigger while loading single rounds stops loading. | `crates/sim/src/tasks/mod.rs:288` | Fire mid-load shoots. |
| THG-070 | Arm wounds slow handling | Reload, rack and round loading take up to 1.75 times as long with full arm injury. | `crates/sim/src/tasks/mod.rs:498` | Hand hit lengthens the reload. |
| THG-071 | Task words | The readout names the task: reload, emergency reload, loading, rack, selector, draw, put away, treating, move, pick up, drop, unload, split, kick, throw, melee. | `crates/sim/src/tasks/mod.rs:179` | Each task shows its word and a 10-step bar. |
| THG-072 | Gun lowers for tasks | The held gun dips during reload, racking and loading, and goes fully down for treatment and item moves. | `crates/sim/src/tasks/pose.rs:55` | Revolver load lowers more than a tube load. |
| THG-073 | Hand poses | The support hand visibly goes to pouch, well, breech, belt cover, pump or bolt by action type, and reaches toward looted items. | `crates/sim/src/tasks/pose.rs:233` | Belt reload shows the cover step. |
| THG-074 | Door hand | The support hand touches a leaf swinging within 0.8 m ahead faster than 0.4 rad/s. | `crates/sim/src/tasks/pose.rs:114` | Walk through a swinging door: hand on leaf. |
| THG-075 | Toss held item | T throws whatever is held after 0.12 s at 4 to 12 m/s by cursor distance. It can stagger one person. It does not arm a grenade. | `crates/sim/src/brawl.rs:187` | Tossed frag does not explode. |

### Medical use

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-076 | Hold to treat | With a medical item in hand, holding any quick key treats. Release stops. | `crates/sim/src/tasks/treat.rs:60` | Release at half time leaves the wound open. |
| THG-077 | Dressing | Each completed use stops the worst open wound. | `crates/sim/src/tasks/treat.rs:131` | Two wounds need two uses. |
| THG-078 | Haemostatic | As a dressing, and it also stabilises the injury there. | `crates/sim/src/tasks/treat.rs:147` | Injury state changes after use. |
| THG-079 | Tourniquet | One 4 s use stops every wound on the worst bleeding limb and stays tied there. It never works on head or torso. | `crates/sim/src/tasks/treat.rs:103` | Torso wound only: tourniquet refuses to start. |
| THG-080 | Tourniquet cannot be reused | A tied tourniquet cannot be moved by the inventory. | `crates/sim/src/items/ops.rs:375` | Move attempt says hands are busy. |
| THG-081 | Medkit order | Stops bleeding first. With no bleeding, each further use treats one injured part. | `crates/sim/src/tasks/treat.rs:150` | HP itself does not rise. |
| THG-082 | Supplies run down | Each use costs three seconds of the item's percent per second. At zero the item is gone. | `crates/sim/src/tasks/treat.rs:112` | Bandage gives exactly 3 full uses plus one last at 0.001 percent. |
| THG-083 | Auto return to gun | After a used item is released it is put away and the last gun is drawn. | `crates/sim/src/tasks/treat.rs:67` | Gun is back in hand without a key. |
| THG-084 | Bots treat too | A bot bleeding over 0.3 hp/s with no threat uses a supply that helps, else rearms. | `crates/sim/src/tasks/mod.rs:794` | Bot with only a tourniquet and a torso wound keeps its gun. |

### Attachments

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-085 | Part stat merge | Barrel length, mass, length and tip length add. Recoil factors multiply. | `crates/sim/src/weapon/mod.rs:112` | Long barrel 0.1 + 0.4 gives 50 cm. |
| THG-086 | Missing required part | A gun with an empty required socket never fires and shows a warning. | `crates/sim/src/weapon/mod.rs:143` | Take out the barrel: trigger does nothing. |
| THG-087 | Optics steady aim only | A sighted optic multiplies sway by 0.86, or 0.74 above 1.5x. There is no zoom. | `crates/sim/src/weapon/mod.rs:180` | Camera is unchanged with a 4x scope. |
| THG-088 | Grips | Vertical and angled grips: sway 0.90, recoil climb 0.86. | `crates/sim/src/weapon/mod.rs:184` | Two identical rifles differ by these factors. |
| THG-089 | Laser | Sway 0.88, a red dot at the crosshair, and a LASER tag. | `crates/sim/src/weapon/mod.rs:188` | Dot appears at the aim point. |
| THG-090 | Bipod | Only while crouched and nearly still: sway 0.68 and recoil 0.60, with a BIPOD tag. | `crates/sim/src/weapon/hold.rs:98` | Standing gives no bonus. |
| THG-091 | Compensator | Recoil factor from data, +3 dB report, flash 1.25. | `crates/sim/src/weapon/mod.rs:171` | Larger flash and louder shot. |
| THG-092 | Flash hider | Flash 0.45. | `crates/sim/src/weapon/mod.rs:177` | AK flash shrinks. |
| THG-093 | Suppressor | No muzzle flash, cough sound, at least 26 dB quieter to listeners, no ear ringing. | `crates/sim/src/hearing/mod.rs:553` | Enemies at 60 m behind walls do not react. |
| THG-094 | Inert parts | Weapon light, 3x magnifier, folding stock states and strobe have data but no effect beyond mass and shape. | `assets/data/items/attachments.ron:398` | reference: not shipped. |
| THG-095 | Attachments on models | Suppressors, optics and foregrips show on the held gun when they have a model. | `crates/draw/src/people.rs:109` | Fitted dot is visible in hand. |

### Loot and loadouts

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-096 | Kit draw | A loadout is drawn from its kit by seed: tier in range plus site bonus, gun class by weight, tags, clothes, armour, carried goods. | `crates/sim/src/loadout/mod.rs:167` | Same seed and kit give identical items. |
| THG-097 | Tier ceiling | Nothing above the tier is drawn, unless nothing is low enough; then the lowest tier is used. | `crates/sim/src/loadout/mod.rs:251` | Tier 1 kit never has a tier 3 gun. |
| THG-098 | Ammunition draw | Ball and buck weigh 3, slug and hollow 1, armour-piercing and subsonic 0.5. One load per gun. | `crates/sim/src/loadout/mod.rs:418` | 10,000 draws match within noise. |
| THG-099 | Magazine draw | Drums are 0.3 as likely. All spares match the seated magazine. | `crates/sim/src/loadout/mod.rs:602` | Spare feeds share one definition. |
| THG-100 | Attachment draw | Open sockets fill with chance tier x 0.22 clamped 0.05 to 0.85. Default optional parts 80 percent. | `crates/sim/src/loadout/mod.rs:622` | Tier 3 open socket fills about 66 percent if a part exists. |
| THG-101 | Drawn optics are scopes only | Parts that offer sockets are never drawn, which rules out red dot, holographic, pistol plate, offset mount and AK adapter. Only the 4x scope (tier 3.2) can be drawn. | `crates/sim/src/loadout/mod.rs:669` | Issued guns never carry a red dot in the reference. |
| THG-102 | Smoke never issued | Kits never draw smoke grenades. | `crates/sim/src/loadout/mod.rs:239` | No enemy or starting kit has smoke. |
| THG-103 | Matching trousers | Trousers prefer the top's pattern, the last word of its id. | `crates/sim/src/loadout/mod.rs:321` | Woodland shirt comes with woodland trousers when tagged. |
| THG-104 | Side armbands | Each side wears one seed-chosen colour and limb choice: player blue or white, hostile red or yellow. Each person wears it by kit chance. | `crates/sim/src/loadout/mod.rs:380` | One map never mixes red and yellow hostiles. |
| THG-105 | Hostiles start on automatic | A hostile's selector starts at automatic when the gun has it. | `crates/sim/src/loadout/mod.rs:553` | Looted hostile rifle is on AUTO. |
| THG-106 | Drops from bodies | A fallen person's items stay on the body and can be taken. The held gun falls. | `crates/sim/src/items/ops.rs:223` | All issued gear is recoverable. |
| THG-107 | Journey cupboards | Ten Days sites hold cupboards: filing cabinet, wardrobe, locker, crate, each with 1 or 2 fixed-list goods, filled once. | `crates/sim/src/campaign/furnishings.rs:141` | Leave and return by stairs: contents unchanged. |
| THG-108 | Broken cupboards spill | A cupboard with fewer than 6 solid voxels left drops its contents once and disappears. | `crates/sim/src/matter/mod.rs:989` | Blow up a crate: goods on the floor, no duplicates. |
| THG-109 | Journey floor finds | Day 1 lays 12 fixed items plus armed guns with spares. Later days lay gear, medical, and tactical items on odd days from 3. | `crates/sim/src/campaign/stage.rs:632` | Day 1 always offers a red dot and smoke. |
| THG-110 | Street finds | Each outbreak street has 19 dealt finds over 21 floor points, by its business. | `crates/sim/src/map/mod.rs:153` | Count per street: 5 water, 5 cans, 3 batteries, 2 dressings, 2 phones, 1 gear item, 1 club. |
| THG-111 | Business signature goods | Grocer: water at front, beans at back. Clinic: dressing and trauma kit. Depot: battery and large pack. Exchange: battery and full phone. | `crates/sim/src/map/mod.rs:181` | Clinic back room always has the trauma kit. |
| THG-112 | Second gun scattered | The outbreak start removes the sidearm and one spare feed from the player and lays them in unused rooms. | `crates/sim/src/map/mod.rs:248` | New world: player has one gun; the pistol is somewhere in town. |
| THG-113 | Clubs | Bat and wrecking bar are held and swung. They have no special damage beyond mass and reach. | `crates/sim/src/brawl.rs:20` | Bar hits harder than empty hands. |
| THG-114 | Batteries and phones have no use | D-cells do nothing. Phones only hold messages. | `crates/sim/src/content/items.rs:207` | No action accepts a battery. |

### Needs

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-115 | Needs run in quick and outbreak play only | Hunger, thirst and fatigue grow in quick fights, sandbox and outbreak. They are off in Ten Days, where J, K and L do nothing. | `crates/sim/src/campaign/stage.rs:294` | One hour in a journey adds no need. |
| THG-116 | Calendar rate | One game hour is 3600 steps, one real minute. A day is 24 minutes. | `crates/sim/src/needs.rs:18` | 86,400 steps advance one day. |
| THG-117 | Exertion | Moving over 0.5 m/s costs a quarter more. Running doubles all need growth. | `crates/sim/src/needs.rs:545` | Run one minute: thirst up two hours. |
| THG-118 | Thirst cue | Appears at 8 h, clears under 6 h. "Very thirsty" at 20 h. "Dehydrated" at 24 h. | `crates/sim/src/needs.rs:100` | Hysteresis: 7 h after a cue still warns. |
| THG-119 | Hunger cue | "Hungry" at 6 h since eating, clears under 4 h. "Low energy" at 24 h of energy debt, "Starving" at 72 h. | `crates/sim/src/needs.rs:117` | Eating clears hunger at once but not all energy debt. |
| THG-120 | Tired cue | "Tired" at 15 h, clears under 12 h. "Exhausted" at 24 h. | `crates/sim/src/needs.rs:104` | Cue text matches at each threshold. |
| THG-121 | No meters | Needs show only as text lines when they matter, with what is carried or near. | `crates/sim/src/needs.rs:609` | Fresh character shows no needs text. |
| THG-122 | Slower when depleted | Combined severity up to 2 cuts pace by 22 percent each and slows wind recovery. | `crates/sim/src/needs.rs:153` | 24 h thirst alone: pace 0.78. |
| THG-123 | Depletion hurts | At full thirst or energy debt, 1 hp is lost every 600 steps. | `crates/sim/src/needs.rs:567` | 10 s at maximum thirst costs 1 hp. |
| THG-124 | Drink | J drinks a portion: 4 h of thirst, 90 steps. | `crates/sim/src/needs.rs:413` | Thirst 8 h becomes 4 h. |
| THG-125 | Eat | K eats a portion: hunger to zero, energy debt down 6 h (trail mix) or 3 h (beans), 180 steps. | `crates/sim/src/needs.rs:183` | Portion count drops by one at the end only. |
| THG-126 | Quick meals in the outbreak | Drinking and eating take at most 45 steps there. | `crates/sim/src/needs.rs:67` | 0.75 s to drink. |
| THG-127 | Which package | Orchard fruit, then carried before floor, then the package with fewest portions. | `crates/sim/src/needs.rs:341` | Opened bottle is finished first. |
| THG-128 | Floor supplies usable | Food and water within 1.5 m and in sight can be used without picking up. Never another person's kit. | `crates/sim/src/needs.rs:285` | Bottle on the floor works; behind glass or wall it does not. |
| THG-129 | Meal reserves the package | The package, and any bag holding it, cannot be moved until done. | `crates/sim/src/needs.rs:258` | Drop the pack while drinking: refused. |
| THG-130 | Interruptions | Moving, leaning, vaulting, trigger, hand tasks or a hit stop it with a reason and cost nothing. | `crates/sim/src/needs.rs:371` | Step mid-meal: portion kept. |
| THG-131 | Repeat cancels | The same key again cancels. Another need key is refused. | `crates/sim/src/needs.rs:413` | "Cancelled" shown. |
| THG-132 | Refusals | "No water in reach", "No food in reach", "Already hydrated", "Already full", "Stand still", "Hands busy". | `crates/sim/src/needs.rs:427` | Each condition gives its text. |
| THG-133 | Empty packages stay | An empty bottle, bag or can keeps its place and mass. | `crates/sim/src/needs.rs:497` | Bottle remains in its cell at 0.06 kg. |
| THG-134 | Sleep | L sleeps up to 8 h anywhere, no bed needed. Fatigue falls two per step. | `crates/sim/src/needs.rs:157` | 16 h of fatigue clears in 8 h. |
| THG-135 | Sleep refusals | Not while bleeding, very thirsty, two days short of food, or with someone moving over 0.5 m/s within 3 m. | `crates/sim/src/needs.rs:392` | "Movement nearby" with a walker at 2 m. |
| THG-136 | Sleep wakes | Any interruption or urgent need wakes the sleeper with a reason. | `crates/sim/src/needs.rs:479` | Thirst reaching 20 h ends sleep. |
| THG-137 | Sleep runs fast | While asleep up to 120 steps run per frame within 6 ms, all ordinary steps. | `src/windowed.rs:211` | Same world state as unaccelerated sleep. |
| THG-138 | Bots eat and rest | Other people act on their cues once a second while still. The infected have no needs. | `crates/sim/src/needs.rs:571` | Hungry guard beside food eats. |
| THG-139 | Starting supplies | Quick and sandbox characters get one bottle and one trail mix. Outbreak arrivals get none. | `crates/sim/src/map/mod.rs:84` | New world: zero portions carried. |

### Living town

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-140 | Town sizes | A world is 1, 2 or 4 streets. Each street has 6 homes and a business. | `crates/sim/src/map/street.rs:41` | Places are 7, 14 or 28. |
| THG-141 | Street plan | Road, pavements, creek, footpath cut, service lane, public court, side bridge, barricades and an earth bank, 92 x 60 m per street. | `crates/sim/src/map/street.rs:1133` | Every gate and supply point is walkable from the start. |
| THG-142 | Four businesses | Grocer, clinic, depot, exchange are dealt without repeat by seed. | `crates/sim/src/map/street.rs:87` | Four-street town has all four. |
| THG-143 | Public court per business | Ration stalls, overflow ward beds, freight yard, missing-persons desks. | `crates/sim/src/map/street.rs:1004` | Court type matches the business. |
| THG-144 | Homes differ by address | Brick or timber, fence, hedge or open lot, four yard types, garage or cottage, and four ways of being left. | `crates/sim/src/map/street.rs:268` | Two of every six homes have no garage. |
| THG-145 | Left state is physical | Packed: car and crate out. Boarded: boarded windows. Forced: broken doors and panes. Tidy: whole. | `crates/sim/src/map/street.rs:686` | Description on the map matches the building. |
| THG-146 | Household story | Every address has a surname, trade and leaving story that matches its yard. | `crates/sim/src/map/street.rs:376` | No surname repeats in one street. |
| THG-147 | Street names | Six names. Streets in one town have different names. | `crates/sim/src/map/street.rs:536` | Four-street town shows four names. |
| THG-148 | Road surfaces | Later streets vary asphalt or gravel road and concrete or gravel pavement. | `crates/sim/src/map/street.rs:187` | Footstep sound differs by street. |
| THG-149 | Infected are former residents | Each has a name, trade and matching shirt from its house. | `crates/sim/src/residents.rs:87` | Shirt equals the household's. |
| THG-150 | Infected count | 5, 6 or 7 for 1, 2 or 4 streets. No respawn. | `crates/sim/src/residents.rs:118` | Count only falls. |
| THG-151 | Arrival noise | One infected stands about 9.5 m from the start and charges the arrival sound. | `crates/sim/src/residents.rs:263` | It runs at the start point, not at a moved player. |
| THG-152 | Infected sight | They see living people within 36 m by the shared sight rule and chase. | `crates/sim/src/residents.rs:478` | Break sight: they go to the last seen place. |
| THG-153 | Infected hearing | They go to the loudest sound over background for 15 s. Their own pack's noise is ignored. A sighting outranks sound for 1 s. | `crates/sim/src/residents.rs:423` | Shot three houses away draws them. |
| THG-154 | Torch lures | In light under 0.55 a torch patch 5.5 m ahead, within 16 m and in view, draws them to the patch. | `crates/sim/src/residents.rs:521` | Shine past a corner: they come to the light. |
| THG-155 | Infected attack | Touch within 0.86 m with no matter between: 12 hp, flinch, shove, every 84 steps. | `crates/sim/src/residents.rs:489` | Each touch takes 12 hp; the player crawls at 20 hp after seven. |
| THG-156 | Search | Near a stale trace each checks a different of 8 directions, changing every 2 s. | `crates/sim/src/residents.rs:547` | Two searchers face different ways. |
| THG-157 | Patrol | Without a trace they drift between home and pavement every half game hour at 54 percent gait. | `crates/sim/src/residents.rs:593` | Movement continues while unseen. |
| THG-158 | Pack spacing | On an open approach a runner steps round the one ahead. | `crates/sim/src/residents.rs:760` | Six chasers do not form one line. |
| THG-159 | Stuck recovery | No progress for 120 steps blocks the route and sidesteps. | `crates/sim/src/residents.rs:575` | Runner against a crate frees itself. |
| THG-160 | Infected can be looted | Downed infected wear shirt, black jeans and boots. | `crates/sim/src/residents.rs:278` | Clothes are takeable. |
| THG-161 | Armed looters | One armed looter per business plus one in the first street, worker or guard type, patrolling. | `crates/sim/src/residents.rs:297` | 2, 3 or 5 looters by size. |
| THG-162 | Infected attack everyone | Infected treat every upright non-infected person as prey, looters included. | `crates/sim/src/residents.rs:810` | Looter is attacked with the player absent. |
| THG-163 | Nearby person text | Code words a warning for close infected (11 m, urgent under 3 m) and visible looters (18 m). No screen calls it. | `crates/sim/src/residents.rs:890` | reference: not shipped. |
| THG-164 | City clear | The top line counts infected left and says "CITY CLEAR" at zero. Looters do not count. | `src/hud.rs:617` | Kill all infected with looters alive: city clear. |
| THG-165 | New life after death | A kept world accepts a new arrival at another road end with a fresh kit. The world does not reset. | `crates/sim/src/map/mod.rs:376` | Old body and loot remain. |
| THG-166 | Trading neighbour | A living neighbour who greets, promises, trades 1 water for a food bag and keeps watch exists in code. Only tests create one. | `crates/sim/src/residents.rs:1043` | reference: not shipped. |

### Home and utilities

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-167 | Movable furniture | Stool and bed that can be pushed 0.5 m and rested on. Nothing in the game places them or binds the keys. | `crates/sim/src/home.rs:274` | reference: not shipped. |
| THG-168 | Rain tap | Tank of 16 servings refills bottles, refilled by rain. Never installed in new maps. | `crates/sim/src/utilities.rs:546` | reference: not shipped. |
| THG-169 | Seed bed | Plant, water and harvest a crop. Never installed. | `crates/sim/src/utilities.rs:570` | reference: not shipped. |
| THG-170 | Solar fridge | Slows spoilage within 1.15 m while charged. Never installed. | `crates/sim/src/utilities.rs:586` | reference: not shipped. |
| THG-171 | Lantern Orchard | A roadside fruit stall with pump or cooler policy, live drawing and neighbour visits. Never installed, and hidden in outbreaks. | `crates/sim/src/utilities/orchard.rs:99` | reference: not shipped. |
| THG-172 | Food spoilage | Carried or lying food ages every 600 steps. Mild weather: 5 days. Over 25 C: half as fast again. At zero it empties. | `crates/sim/src/utilities.rs:347` | Trail mix issued on day 1 is empty by day 6. |
| THG-173 | Sealed cans keep | Unopened beans never age. Opening starts the 5 days. | `crates/sim/src/utilities.rs:377` | Can lasts a year unopened. |
| THG-174 | Spoilage warning not shown | "Food spoiling soon" and "Food spoiled" texts are stored but no screen reads them. | `crates/sim/src/utilities.rs:327` | reference: not shipped. |
| THG-175 | Static home furniture | Homes, offices and shops have fixed props: beds, sofas, desks, fridges and so on. They block, stop rounds by material and break. They cannot be used. | `crates/sim/src/map/plot.rs:626` | Fridge prop does nothing on interact. |

### Maps, phones and journal

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-176 | Paper map issued | Every arrival gets one unmarked map, in the kit or at the feet. | `crates/sim/src/atlas.rs:162` | One map per new life, all modes. |
| THG-177 | Map opens live | M unfolds the first readable sheet over the running world. Mouse is captured, walking works. | `src/atlas.rs:288` | Clicks never fire the gun. |
| THG-178 | Map needs the sheet | Readable only when carried or within 1.5 m in sight, and on the feet. It folds itself when lost. | `crates/sim/src/atlas.rs:190` | Drop it and walk 2 m: it closes. |
| THG-179 | Reading order | A floor phone, then carried paper, carried phone, then floor paper. | `crates/sim/src/atlas.rs:210` | Standing on a phone: M shows its texts. |
| THG-180 | What is printed | Standing ground, blocked areas, numbered addresses, scale bar, north, own position, exit. Never other people or items. | `src/atlas.rs:416` | Enemy position is not on the map. |
| THG-181 | Pencil marks | Cross, ring, danger, unsure. Left click marks, right click erases within 12 px. 48 per sheet. Each keeps its date. | `crates/sim/src/atlas.rs:259` | 49th mark is refused with text. |
| THG-182 | Marks stay on the sheet | Marks belong to that sheet and go to whoever holds it. Crossing to a new town clears them. | `crates/sim/src/map/travel.rs:137` | Old sheet in a new life still shows them. |
| THG-183 | Address details | Hover or key row shows the household story. The list scrolls by wheel. | `src/atlas.rs:397` | Full text appears for the lit number. |
| THG-184 | Phone messages | Low, half and full phones hold up to 2, 3, 4 last texts, each naming an address and a kind of goods. | `crates/sim/src/map/messages.rs:83` | First text points at the next phone. |
| THG-185 | Phone pins are history | Pins do not follow items after looting. | `crates/sim/src/map/messages.rs:1` | Loot the pack: the text still names the house. |
| THG-186 | Phone trail | Phones chain west to east and loop, so every phone leads to another. | `crates/sim/src/map/messages.rs:86` | Following first texts visits all phones. |
| THG-187 | Field journal | I shows date and weather, condition, needs, portions carried, and up to 6 newest map marks. World is held. | `crates/sim/src/journal.rs:64` | "No complaints" when healthy. |
| THG-188 | People met page | Journal page for neighbour deals. | `crates/sim/src/journal.rs:86` | reference: not shipped. |

### Travel

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-189 | Exit marker | The open road is opposite this life's entrance. HUD shows a compass bearing and metres. | `crates/sim/src/map/travel.rs:44` | Bearing uses 8 directions. |
| THG-190 | Two-press departure | Within 2.5 m, F asks and F again within 4 s leaves. No return. | `src/play/travel.rs:10` | Single press never leaves. |
| THG-191 | Destinations | One street leads to a two-street block, 2 or 3 to a four-street town, 4 to a new one-street region. | `crates/sim/src/map/travel.rs:33` | Loop 1, 2, 4, 1. |
| THG-192 | Detour | With infected left the trip costs 6 h plus half their number rounded up. Zero when clear. | `crates/sim/src/map/travel.rs:52` | 5 left: 9 h. |
| THG-193 | Detour cost | Thirst, energy and fatigue advance by the hours, capped an hour short of new lethal levels. | `crates/sim/src/needs.rs:171` | Arrival never starts in health loss it did not have. |
| THG-194 | Route quote | Shows destination, hours, arrival time, expected feelings and packed portions. | `src/hud.rs:269` | Quoted cues equal cues on arrival. |
| THG-195 | What travels | Health, wounds, wind, look, everything carried and key bindings. Ground items do not. | `crates/sim/src/map/travel.rs:100` | Caches are left behind. |
| THG-196 | Travel refusals | Not at the road, mid-task, eating, or carrying a lit item. | `crates/sim/src/map/travel.rs:80` | "Finish your action before leaving". |
| THG-197 | Saved around travel | The departure is saved, then the arrival. A failed save keeps the live world. | `src/play/travel.rs:38` | Reload after a crossing gives the new town. |
| THG-198 | Exit only in outbreaks | No exit exists in quick fights, sandbox or after the run ended. | `crates/sim/src/map/travel.rs:45` | Quick fight shows no EXIT. |

### Calendar and weather

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-199 | Clock start | Step 0 is day 1, 08:00. | `crates/sim/src/calendar.rs:11` | "Day 1 08:00". |
| THG-200 | Seasons | 12 days each: spring, summer, autumn, winter. 48-day year. | `crates/sim/src/calendar.rs:30` | Day 13 is summer. |
| THG-201 | Daylight | 9 to 15 h of sun by season with an hour of twilight each end. | `crates/sim/src/calendar.rs:95` | Midsummer noon 1.0, midnight 0. |
| THG-202 | Weather fronts | Moisture is blended between 4-hour points by seed. Cloud builds before rain. | `crates/sim/src/calendar.rs:80` | No jump between adjacent minutes. |
| THG-203 | Rain or snow | Precipitation becomes snow as air falls from 2 to 0 C. | `crates/sim/src/calendar.rs:105` | Never both at full. |
| THG-204 | Temperature | 11 C mean, 15 C seasonal swing, up to 6 C daily swing, warmest at 15:00. | `crates/sim/src/calendar.rs:102` | Only spoilage reads it. |
| THG-205 | Natural fog never happens | Sampled fog is always zero. Fog comes only from sandbox or dark Ten Days maps. | `crates/sim/src/calendar.rs:107` | "Fog" never appears in the outbreak. |
| THG-206 | Sky words | Fog, Snow, Rain, Cloudy or Clear plus the season. | `crates/sim/src/calendar.rs:58` | Text matches the values. |
| THG-207 | Journey sky | Ten Days fixes daylight, cloud and warmth per day. Heavy cloud rains 0.7. Light under 0.5 adds 0.45 mist. Storeys are dry. | `src/play/days.rs:560` | Grey noon rains; dusk is misty. |
| THG-208 | Sandbox sky | Clear, rain 0.9 or fog 0.95, at 12:00, 18:00 or 23:00. Night kills all lamps. | `src/play/sandbox.rs:60` | Night sandbox has no lit lamp. |
| THG-209 | Weather changes sight | Low light and fog shorten view range and the near circle for everyone. Indoors light is 18 percent of outside. | `crates/sim/src/sight/mod.rs:200` | Fog 0.95 outdoors: range divided by 14.3. |
| THG-210 | Weather changes hearing | Rain adds up to 10 dB of background outdoors, 22 percent of that inside. | `crates/sim/src/hearing/mod.rs:593` | Footsteps carry less in rain. |
| THG-211 | No exposure | Rain, cold and wet clothes have no effect on the body. | `crates/sim/src/calendar.rs:128` | reference: not shipped (documented in world-design). |

### Site generators

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-212 | Open country | Hedges with gaps, ditches between banks, stone walls, trees, hay, wrecks, a barn. | `crates/sim/src/map/sites/open.rs:22` | At least 2 reachable entries and 2 spots. |
| THG-213 | Kill house | L-shaped block of small rooms, courtyard breach side, extra doors, concrete pillars in big rooms. | `crates/sim/src/map/sites/kill_house.rs:14` | Wings joined by two doors. |
| THG-214 | Office | L-shaped floor: lobby, corridor, glass or drywall rooms, cubicles, columns, plaza. | `crates/sim/src/map/sites/office.rs:23` | Cubicle rows broken every third place. |
| THG-215 | Home | Fenced garden, houses with living room, kitchen, hall, bath, two bedrooms, optional garage. | `crates/sim/src/map/sites/home.rs:18` | Every room has a door to the hall. |
| THG-216 | Warehouse | Rack aisles with a cross aisle, loading bays, lorries, corner office. | `crates/sim/src/map/sites/warehouse.rs:26` | Bays are open entries. |
| THG-217 | Compound | Stepped wall with gate, side door, rear door and a weak wooden patch; huts, sandbags. | `crates/sim/src/map/sites/compound.rs:19` | Wooden patch can be kicked through. |
| THG-218 | Market | Street of stalls and cars, shop rows, back alleys, cross cuts. | `crates/sim/src/map/sites/market.rs:16` | Most shops have a back door. |
| THG-219 | Goods yard | Rows of wagons and containers with staggered gaps and a cabin. | `crates/sim/src/map/sites/yard.rs:17` | Used only by Ten Days. |
| THG-220 | Causeway | Deck between parapets with breaks, posts, hulks and lower flats. | `crates/sim/src/map/sites/causeway.rs:19` | Used only by Ten Days. |
| THG-221 | Layout safety | Rooms are furnished with 1.3 m kept clear before doorways. A site needs 2 entries and 2 reachable spots or is laid again. | `crates/sim/src/map/plot.rs:743` | Fuzz seeds: no sealed room with a spot. |
| THG-222 | Room clusters | Offices get desk, chair and cabinet; living rooms sofa and table; kitchens table and chairs; stores pallet, crate and barrel. | `crates/sim/src/map/plot.rs:626` | Chairs face the table. |

### Rendering: light and sight

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-223 | Palette look | Everything is drawn in 48 fixed colours: 7 ramps of 6 plus 6 accents. | `assets/data/native/voxels.ron:14` | No other base colour appears before lighting. |
| THG-224 | Seen world | A face shows its colour in its light when it is in the eyes' line, inside the view, lit enough for its distance, and through smoke and haze above 2 percent. | `assets/shaders/bricks/pixel.wesl:81` | Matches what bots can see. |
| THG-225 | Unseen world dimmed | Out of sight the building is drawn dark, cool and flat. Moving things, doors, blood and lights are not shown there. | `assets/shaders/bricks/look.wesl:52` | Enemy behind a wall is invisible. |
| THG-226 | Wall edge in the dark | The top edge of unseen walls is slightly lighter. | `assets/shaders/bricks/fog.wesl:18` | Rooms remain readable. |
| THG-227 | Hidden behind a body | World hidden only by a person keeps half its seen look. The people there stay hidden. | `assets/shaders/bricks/sight.wesl:153` | Shadow behind a body is lighter than behind a wall. |
| THG-228 | Sight is 3D | Sight passes under tables, through holes, over low walls and through glass, in 12 height bands. | `assets/shaders/bricks/sight.wesl:38` | Shoot a hole: a sight line opens. |
| THG-229 | Perspective lean | Walls lean outward from a camera 60 m above the player. | `assets/shaders/bricks/camera.wesl:1` | Wall sides visible away from the centre. |
| THG-230 | Whole-pixel upscale | The picture is enlarged by a whole number with no smoothing. | `crates/draw/src/upscale.wgsl:28` | Pixels are square at every scale. |
| THG-231 | Sun shadows | One ray per face toward the sun. Holes let light in. | `assets/shaders/bricks/light.wesl:153` | Shot hole throws a lit spot. |
| THG-232 | Sky occlusion | Interiors get less sky light, baked from the walls and rebaked on damage. | `assets/shaders/bricks/light.wesl:292` | Room is darker than the yard. |
| THG-233 | Bright light roll-off | Light over white brightens less and less, up to 2.5 times. | `assets/shaders/bricks/look.wesl:19` | Lamp spot is bright, not white. |
| THG-234 | Glossy faces | Glass, steel and sheet metal show highlights and sky. | `assets/shaders/bricks/reflect.wesl:32` | Car roof glints under a lamp. |
| THG-235 | People lit flat | A person and what it holds take top light and no moving shadow on themselves. | `assets/shaders/bricks/shade.wesl:25` | Figure reads clean at any facing. |
| THG-236 | Day grade | The final picture is tinted by daylight, cloud and season warmth. Night is blue at about 0.56 to 0.83. | `crates/draw/src/bricks.rs:87` | Midnight is still readable. |
| THG-237 | Twilight warmth | Sunrise and sunset add red under clear sky. | `crates/draw/src/bricks.rs:90` | Clear 05:30 is redder than cloudy. |
| THG-238 | Turf by season | Greener in spring, ochre in autumn, pale under frost. | `crates/draw/src/bricks.rs:98` | Same tile differs by season. |
| THG-239 | Haze | Heavy rain, overcast dusk and fog add grey-blue haze. | `crates/draw/src/bricks.rs:125` | Distant walls pale in fog. |
| THG-240 | Torch | Z gives each user a forward cone. Player 0.44 rad and warm, hostile 0.34 rad and cool. Brighter in the dark. | `crates/draw/src/bricks.rs:1438` | Rear is not lit. |
| THG-241 | Torch needs no item | Any upright person can use it with any or no gun. | `crates/sim/src/tasks/mod.rs:347` | Works with empty hands. |
| THG-242 | Lamps | Overhead lamps light rooms and doorways: warm, cool or red beacon. At least 4.2 m apart. | `crates/sim/src/world.rs:210` | Clinic lamps are cool in the outbreak. |
| THG-243 | Lamp behaviour | A quarter of cool lamps dip briefly. Beacons breathe. Warm is steady. | `crates/draw/src/bricks.rs:1523` | Beacon varies between 0.72 and 1.06. |
| THG-244 | Lamps break | A round within 0.28 m or a blast in range with clear line puts a lamp out with glass on the floor. | `crates/sim/src/world.rs:295` | Room goes dark, glass crunches. |
| THG-245 | Light budget | At most 32 lights a frame, 16 lamps and torches, 6 torches. Player effects first. | `crates/draw/src/bricks.rs:1431` | Player's flash is never dropped. |

### Rendering: effects

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-246 | Muzzle flash | Cone and star lasting 4 steps. 0.75 for pistols and SMGs, 1.35 for shotgun, battle, bolt and revolver, 1.05 others. | `crates/draw/src/effects.rs:297` | None when suppressed. |
| THG-247 | Flash lights the room | Flashes, tracers, blasts and ricochets are real lights with shadows. | `crates/draw/src/effects.rs:807` | Dark room lights up per shot. |
| THG-248 | Tracers | Tracer rounds draw a 0.03 s burning streak. Others a 0.004 s pale trail. Fragments none. | `crates/draw/src/effects.rs:965` | Every fifth ball round glows where the data says. |
| THG-249 | Ejected cases | Self-loaders throw brass right and back on firing, manual guns on cycling, red hulls for shotguns. Revolvers none. One bounce. Not items. | `crates/draw/src/effects.rs:322` | Pump ejects on the rack, not the shot. |
| THG-250 | Gunsmoke | A small lit wisp at the muzzle, larger for heavy guns and shotguns. | `crates/draw/src/effects.rs:337` | Wisp fades within 1.2 s. |
| THG-251 | Sparks | Hard matter (hardness 0.6 and over) throws sparks for 12 steps. | `crates/draw/src/effects.rs:1178` | Steel sparks, wood does not. |
| THG-252 | Dust puff | Softer still matter puffs in its own colour for 30 steps. | `crates/draw/src/effects.rs:1199` | Brick puff is red. |
| THG-253 | Tile chips | Tile throws flat glazed chips that settle. | `crates/draw/src/effects.rs:1232` | Chips stop on the floor. |
| THG-254 | Ricochet streak | 8 hot sparks along the new path for 16 steps. | `crates/draw/src/effects.rs:1096` | Direction matches the bounce. |
| THG-255 | Glass break | Bright shards that glint and settle. | `crates/draw/src/effects.rs:1263` | 44 steps. |
| THG-256 | Plaster break | Pale plume plus falling chunks and a hanging cloud from 4 voxels. | `crates/draw/src/effects.rs:1284` | Cloud dims sight on screen only. |
| THG-257 | Timber break | Long splinters, light dust from 8 voxels. | `crates/draw/src/effects.rs:1309` | 38 steps. |
| THG-258 | Masonry break | Heavy rubble with mortar dust and a cloud from 4 voxels. | `crates/draw/src/effects.rs:1325` | 36 steps. |
| THG-259 | Metal and soft break | Metal sparks. Soft matter puffs. | `crates/draw/src/effects.rs:1262` | Per material family. |
| THG-260 | Blood spray | 55 drops and a short mist, at most 2 wounds a step. | `crates/draw/src/effects.rs:1215` | Drops land at floor height. |
| THG-261 | Blast | Fireball, ember ring and a 2.5 m cloud for about 4 s. Fuel blasts slightly larger. | `crates/draw/src/effects.rs:1119` | Fireball ends in 11 steps. |
| THG-262 | Effect budgets | Per kind limits: 12 flashes, 20 strikes, 16 breaks, 8 bloods, 20 cases, 48 streaks, 8 clouds. Oldest ambient goes first. | `crates/draw/src/effects.rs:35` | Frag blast does not hide the player's flash. |
| THG-263 | Smoke grenade cloud | 3.4 m radius, grows over 2.4 s, lasts 28 s, fades in the last 5 s. Blocks sight for all. Bullets pass. | `crates/sim/src/world.rs:563` | Bot loses the target inside. |
| THG-264 | Smoke is lit | Smoke and haze catch sun shafts, lamps, torches and flashes, and drift. | `assets/shaders/bricks/air.wesl:125` | Torch beam visible in smoke. |
| THG-265 | Cosmetic clouds | Muzzle, dust and blast clouds dim only the player's picture. Bots ignore them. Fuel blasts also leave real smoke (2.8 m, 6 s). | `crates/draw/src/effects.rs:571` | Bot still sees through plaster dust. |
| THG-266 | Smoke picture limits | Smoke grid covers at most 8 x 8 blocks of 2 m. Real smoke has priority over cosmetic. | `crates/draw/src/effects.rs:591` | Distant wisp never clips grenade smoke. |

### Rendering: marks and ground

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-267 | Blood on matter | Landed drops stain ground and walls until the end. Fresh pools gleam. | `crates/draw/src/marks.rs:101` | Stain remains after 10 minutes. |
| THG-268 | Cracks | A voxel past a quarter of its limit is one step darker, deep cracks two. | `assets/shaders/bricks/tones.wesl:76` | Repeated hits darken then break. |
| THG-269 | Scorch | Blasts leave soot rings, 32 at most. | `crates/draw/src/marks.rs:155` | 33rd removes the first. |
| THG-270 | Glass litter | Broken glass leaves glints, 64 patches at most. Loud underfoot. | `crates/sim/src/world.rs:410` | Step sound is glass. |
| THG-271 | Rubble litter | Stone, plaster, timber or brick bits under broken walls, 96 at most. Gravel sound. | `crates/sim/src/world.rs:479` | Colour matches the wall. |
| THG-272 | Debris limits | Chunks under 5 voxels vanish. 24 loose chunks at most. Removed when settled after 1.5 s or at 6 s. | `crates/sim/src/world.rs:509` | Loose chunks do not accumulate. |
| THG-273 | Ground recipes | Turf, earth, gravel, mud, concrete and asphalt have their own fixed patterns. | `assets/data/native/voxels.ron:27` | Pattern does not swim with the camera. |
| THG-274 | Wet ground | Over 0.25 rain darkens ground a step. Puddles gleam on hard outdoor ground. | `assets/shaders/bricks/pixel.wesl:159` | Indoors stays dry. |
| THG-275 | Rain and snow fall | Slanted streaks or slower flecks over outdoor ground only. | `assets/shaders/bricks/pixel.wesl:278` | None over floors. |
| THG-276 | Snow cover | Snow lies in patches growing with snowfall. Blood shows through. | `assets/shaders/bricks/pixel.wesl:312` | Cover vanishes with the snowfall value. |
| THG-277 | Evacuation paint | Outbreak roads carry worn gold bars, crossings, EVAC and a lane number, chevrons, centre dashes and litter. | `crates/draw/src/streetscape.rs:94` | Only in outbreaks. |
| THG-278 | Business mosaics | Tiled emblem before each shop: cross, apple, crate, handset. | `crates/draw/src/streetscape.rs:203` | Emblem matches the business. |
| THG-279 | Orchard stall art | Animated stall with lamps, gauge, fruit and flies. | `crates/draw/src/orchard.rs:125` | reference: not shipped. |

### Rendering: people and items

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-280 | Authored figures | People are voxel models per body part posed by the rig, with worn models on top. | `crates/draw/src/people.rs:191` | Head, torso, limbs move apart. |
| THG-281 | Clothes show | Cloth colours map to top, sleeves, legs, boots, gloves, with camouflage blotches and checks. Outer layers win. | `crates/draw/src/people.rs:131` | Taking a jacket off reveals the shirt. |
| THG-282 | Gear shows | Helmets, masks, carriers, vests, rigs and packs change model or colour. | `crates/draw/src/people.rs:176` | Dropping the pack removes it. |
| THG-283 | Armband shows | Band in its colour round the right limb. | `crates/draw/src/people.rs:234` | Left and right differ. |
| THG-284 | Skin and hair | Drawn per person from 5 skins and 4 hair tones in the looks file. | `assets/models/looks.ron:32` | Same person keeps its look. |
| THG-285 | Appearance table | 9 skins, 9 hair colours and 7 hair styles load from data but nothing draws them. | `assets/data/appearance.ron:8` | reference: not shipped. |
| THG-286 | Outbreak player colours | Player gets white headgear tone, blue sleeves and pack. | `crates/draw/src/people.rs:256` | Player is findable in a crowd. |
| THG-287 | Infected look | Pale green skin and red crown. | `crates/draw/src/people.rs:25` | Readable from above over any shirt. |
| THG-288 | Items on the floor | Drawn from their shape in item colours, parts in their own. | `crates/sim/src/items/model.rs:187` | Loose AK shows its magazine. |
| THG-289 | Muzzle fits reality | The gun model is stretched so its muzzle matches the assembled length. | `crates/draw/src/models.rs:276` | Flash starts at the drawn muzzle. |
| THG-290 | Named target outline | Ten Days named target has a thin red inner edge only where seen. | `assets/shaders/bricks/pixel.wesl:408` | No outline behind walls. |

### Sound: mix rules

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-291 | All sound synthesised | No audio files. Every clip is computed at start. | `crates/sound/src/bank.rs:283` | Works offline with no asset fetch. |
| THG-292 | Distance | Full level to 2 m, then 6 dB less per doubling. | `crates/sound/src/lib.rs:834` | 8 m is 12 dB down. |
| THG-293 | Walls muffle | Level loss capped at 16 dB, and a low-pass falls with wall mass. | `crates/sound/src/lib.rs:843` | Concrete leaves a thump. |
| THG-294 | Air dulls distance | Low-pass 19 kHz near to about 3.6 kHz at 30 m, never under 2.2 kHz. | `crates/sound/src/lib.rs:841` | Far shot is duller. |
| THG-295 | Round corners | A nearby opening within 1 m of the midpoint carries sound with 7.5 dB loss and shifts its apparent direction. | `crates/sim/src/hearing/mod.rs:441` | Sound comes from the doorway. |
| THG-296 | Stereo and ear delay | Pan by left-right offset, up to 0.62 ms ear delay, the far ear stays about 20 dB down. | `crates/sound/src/engine.rs:167` | Turning the body does not swap pan. |
| THG-297 | Speed of sound | Arrival delay at 343 m/s, capped 0.45 s. | `crates/sound/src/lib.rs:849` | Flash before bang at 100 m. |
| THG-298 | Own sounds | Own actions are centred, unfiltered and immediate. | `crates/sound/src/lib.rs:819` | No delay on own shot. |
| THG-299 | Room echo | 8 wall probes and an overhead check, 10 times a second, set early echoes and reverb. | `crates/sim/src/hearing/mod.rs:303` | Tile corridor rings, carpet does not. |
| THG-300 | Outdoor slapback | Gunfire and blasts echo at 168 and 236 ms under open sky. | `crates/sound/src/engine.rs:314` | Absent indoors. |
| THG-301 | Source room colour | A shot fired indoors keeps its room even heard outside. | `crates/sound/src/lib.rs:692` | More echo from inside a hall. |
| THG-302 | Voice limit | 48 voices. A louder or more important sound replaces the weakest. | `crates/sound/src/engine.rs:652` | Shrapnel never cuts the blast. |
| THG-303 | Per-step limits | 4 strikes, 3 breaks, 3 ricochets a step. Biggest and nearest breaks win. | `crates/sound/src/lib.rs:46` | Frag does not flood. |
| THG-304 | Ducking | Nearby fire and blasts lower ambience by up to 55 percent, back in 0.14 s. | `crates/sound/src/engine.rs:806` | Rain dips on a shot. |
| THG-305 | Soft limit | Output passes a soft clipper. | `crates/sound/src/engine.rs:830` | No hard clipping in a firefight. |
| THG-306 | Listener needed | With no living player sound goes quiet. Pause and cards fade the ambience. | `crates/sound/src/lib.rs:157` | Title is silent. |
| THG-307 | Volume | One master volume. | `crates/sound/src/lib.rs:127` | 0 is silent. |
| THG-308 | Reduced audio | GUNFIGHT_REDUCED_AUDIO=1 removes ringing, muffling, pulse and breath. The text cue stays. | `crates/sound/src/lib.rs:112` | "MUFFLED" still shown. |
| THG-309 | Ear ringing | Unsuppressed fire within 5.5 m or a blast within 9 m adds a dose. Clears within 2.5 s. | `crates/sound/src/lib.rs:215` | Indoors doses are larger. |
| THG-310 | Muffled hearing | Ringing or blood loss low-passes up to 72 percent of the mix. | `crates/sound/src/engine.rs:810` | Dry path keeps 28 percent. |
| THG-311 | Ear protection | Worn ear protection stops ringing from shots, quarters it from blasts, and cuts loud impulses to 0.68. Footsteps are unchanged. | `crates/sound/src/lib.rs:922` | "EAR PRO" tag shown. |
| THG-312 | Variation | Repeated sounds cycle variants with small pitch changes. | `crates/sound/src/bank.rs:275` | Two shots in a row differ. |
| THG-313 | Gun voice by cartridge | Pitch and level follow charge energy and barrel length. | `crates/sound/src/lib.rs:737` | .22 is higher and quieter than 9 mm. |
| THG-314 | Facing the muzzle | Shots toward the listener are louder and brighter. | `crates/sound/src/lib.rs:396` | 0.82 to 1.10 gain. |

### Sound: distinct sounds

| ID | Feature | Behaviour that can be tested | Evidence | Acceptance check for the rewrite |
|---|---|---|---|---|
| THG-315 | Shot reports | 9 families by class, 6 variants each. Marksman rifles share the battle rifle's. | `crates/sound/src/bank.rs:299` | Class recognisable blind. |
| THG-316 | Suppressed reports | 2 families: pistol-size and rifle-size, 6 variants. Subsonic ones quieter still. | `crates/sound/src/bank.rs:308` | Bolt noise audible. |
| THG-317 | Explosion | Near and far versions, switching at 16 m, with falling debris. | `crates/sound/src/bank.rs:310` | Far one has no crack. |
| THG-318 | Fuel blast | Same clip pitched down to 0.80, longer echo. | `crates/sound/src/lib.rs:451` | Deeper than a frag. |
| THG-319 | Smoke pop | Pop then hiss. | `crates/sound/src/bank.rs:312` | 1.35 s. |
| THG-320 | Bullet on metal | Ringing ping, 3 variants. | `crates/sound/src/bank.rs:313` | Barrel pings. |
| THG-321 | Bullet on glass | Bright tick, 3 variants. | `crates/sound/src/bank.rs:314` | Distinct from break. |
| THG-322 | Bullet on wood | Dull knock, 3 variants. | `crates/sound/src/bank.rs:315` | Door hit. |
| THG-323 | Bullet on stone or plaster | Chip and grit, 3 variants. | `crates/sound/src/bank.rs:316` | Wall hit. |
| THG-324 | Bullet on soft matter | Low thud, also used for kicks. | `crates/sound/src/bank.rs:317` | Earth hit. |
| THG-325 | Flesh hit | Short blunt tick, once per step for own hits. | `crates/sound/src/bank.rs:318` | Heard on own hits at any range. |
| THG-326 | Player hurt | Heavy low blow, ducks ambience. | `crates/sound/src/bank.rs:319` | Distinct from armour. |
| THG-327 | Plate hit | Hard ring with body thump. | `crates/sound/src/bank.rs:320` | Ceramic, steel, polyethylene. |
| THG-328 | Vest hit | Dense fabric punch. | `crates/sound/src/bank.rs:321` | Aramid. |
| THG-329 | Body fall | Two-stage thud 22 steps after death within 28 m. | `crates/sound/src/bank.rs:322` | Follows each death. |
| THG-330 | Crawl drag | Cloth scrape instead of steps when crawling. | `crates/sound/src/bank.rs:323` | Collapsed player drags. |
| THG-331 | Footsteps | Hard, wood, soft, gravel, metal, glass, snow, 3 variants each. Level by speed. | `crates/sound/src/bank.rs:324` | Surface under the foot decides. |
| THG-332 | Inaudible steps skipped | Others' steps below the listening threshold are not played. | `crates/sound/src/lib.rs:537` | Creeping on grass at 15 m is silent. |
| THG-333 | Magazine out and in | Two separate clacks. | `crates/sound/src/bank.rs:331` | At 20 and 85 percent of the reload. |
| THG-334 | Round or shell in | Separate clicks for rounds and shotgun shells. | `crates/sound/src/bank.rs:333` | One per round. |
| THG-335 | Action worked | Generic bolt, pump, bolt rifle, pistol slide and revolver cylinder. | `crates/sound/src/bank.rs:335` | Five distinct sounds. |
| THG-336 | Selector and torch | Small click, shared by fire mode, torch and toss. | `crates/sound/src/bank.rs:340` | Z clicks. |
| THG-337 | Dry fire | Hammer click, once per pull. | `crates/sound/src/bank.rs:341` | Empty gun clicks. |
| THG-338 | Pin pull | Three small metal notes. | `crates/sound/src/bank.rs:342` | Before a live throw. |
| THG-339 | Bandage | Cloth tear and wrap, at start and end of each use. | `crates/sound/src/bank.rs:343` | Two per treatment. |
| THG-340 | Tourniquet | Strap and latch. | `crates/sound/src/bank.rs:344` | Heard twice. |
| THG-341 | Door open and slam | Creak or bang. | `crates/sound/src/bank.rs:345` | Running through slams. |
| THG-342 | Shouts | Three wordless barks: alert, urgent, low, 2 voices each. | `crates/sound/src/bank.rs:347` | Reload shout is low. |
| THG-343 | Glass break | Shatter with tinkle, 3 variants. | `crates/sound/src/bank.rs:350` | Window. |
| THG-344 | Wood break | Snap and splinters, 3 variants. | `crates/sound/src/bank.rs:351` | Door panel. |
| THG-345 | Plaster break | Hollow pop and crumble, 3 variants. | `crates/sound/src/bank.rs:352` | Drywall. |
| THG-346 | Masonry break | Crack and tumbling chunks, 3 variants. | `crates/sound/src/bank.rs:353` | Brick wall. |
| THG-347 | Metal break | Clang and shear. | `crates/sound/src/bank.rs:354` | Sheet steel. |
| THG-348 | Soft break | Dull crumble. | `crates/sound/src/bank.rs:355` | Hay, cloth. |
| THG-349 | Supersonic crack | Sharp snap beside the ear, 3 variants, at 343 m/s and over. | `crates/sound/src/bank.rs:356` | Panned hard. |
| THG-350 | Subsonic whiz | Soft whoosh below that speed. | `crates/sound/src/bank.rs:357` | Subsonic near miss. |
| THG-351 | Ricochet | Tumbling whine, 3 variants. | `crates/sound/src/bank.rs:358` | Pitch by speed. |
| THG-352 | Case on floor | Brass on hard or soft ground, or a plastic hull, 18 to 32 steps later, within 14 m. | `crates/sound/src/bank.rs:359` | Soft on turf. |
| THG-353 | Empty and low magazine | Own bolt-lock clack after the last round. A tick at 3 or fewer left in magazines of 8 or more. | `crates/sound/src/lib.rs:360` | Player only. |
| THG-354 | Rain bed | Hiss and drops. Duller and 22 percent under a roof. | `crates/sound/src/engine.rs:493` | Follows rain value. |
| THG-355 | Wind bed | Gusting low noise outdoors, more with cloud. | `crates/sound/src/engine.rs:495` | None fully enclosed. |
| THG-356 | Room tone | Low hum in enclosed places. | `crates/sound/src/engine.rs:497` | Follows enclosure. |
| THG-357 | Lamp hum | 120 Hz buzz within 7.5 m of a live cool lamp. | `crates/sound/src/lib.rs:191` | Stops when shot out. |
| THG-358 | Heartbeat | Double beat, faster with blood loss. | `crates/sound/src/engine.rs:509` | Silent when healthy. |
| THG-359 | Laboured breath | Gasp and exhale, faster with lung injury. | `crates/sound/src/engine.rs:522` | After a chest wound. |
| THG-360 | Tinnitus | 3880 Hz tone with ringing. | `crates/sound/src/engine.rs:537` | Fades with recovery. |
| THG-361 | No music | There is no score or menu music. | `crates/sound/src/lib.rs:1` | reference: not shipped (sparse music documented). |
| THG-362 | Appliance sounds | A fridge falling silent and similar cues are only documented. | `crates/sound/src/engine.rs:85` | reference: not shipped. |

## Rules and numbers

Steps are 1/60 s. Distances are metres on the plane unless said. "h" in needs, food and weather is a game hour: 3600 steps.

### Reach, hands and tasks
- Reach 1.5. Ray origin 0.9 up. Ground target 0.06 up, standing body target 0.25 up, fallen body target its torso. Cupboard target 0.04 outside its nearest face (`crates/sim/src/items/ops.rs:28`, `:290`, `:301`, `:319`).
- Slots: 3 weapon, 7 quick. Keys 1 to 3 and 4 to 9, 0. Issue order for quick keys: medical kinds, then grenades (`crates/sim/src/tasks/mod.rs:101`, `:210`).
- Times in seconds (`assets/data/tasks.ron`): draw 0.5, sling 0.4, take item 0.9, put item away 0.8, selector 0.35, move item 0.7, pick up from floor 1.0, reload 2.2, emergency 1.6, rack 0.55, belt reload 6.5, drum adds 1.2, throw wind-up 0.3 to 0.5 by strength, melee 0.42, toss 0.67 with release at 0.12, kick 0.8 with contact at 45 percent.
- Belt reload is 6.5 for both reload kinds.
- Single round: magazine 0.45 for all 56 magazines, gun's own value for internal feeds.
- Reload, rack and round loading time x (1 + 0.75 x arm injury 0..1).
- Rack on a cocked gun adds 2.0 x fouling and cleans it. It ejects the live round to the ground. Fouling = shots since service / 60, capped at 1. Fire interval x (1 + 0.6 f^2). Spread x (1 + 2 f^2) (`crates/sim/src/weapon/mod.rs:351`, `:362`).
- Reload state machine: idle -> out (0.20) -> at pouch (0.55) -> home (0.85) -> hand back (1.00) -> idle. No fresh magazine at 0.55: the old one is reseated and the task ends. A hit or fall at any point ends it and drops the magazine in hand.
- Task state machine: queue replaced by each new act. Running task ends, then the next starts. Toss is the exception: once the item has left the hand any new act may cut the follow-through.
- Toss speed = cursor distance / 0.55, clamped 4 to 12 m/s, plus 0.85 up. Contact radius 0.42 until slower than 2 m/s. Strength 1.0 + 0.45 x heft. Melee reach 1.05 + up to 0.45 by item size, strength 0.9 + 0.55 x heft, heft = min(1.4, sqrt(kg)). Damage 20 x strength, shove 2 x strength m/s (`crates/sim/src/brawl.rs:20`, `:68`, `:164`).

### Inventory
- Compartment choice order: compartments that name the kind, then unrestricted ones. Within each: containers in worn order, compartments in order, cells row by row, unrotated then rotated.
- Clash rule: regions overlap and (same layer or both rigid). Layers inside out: skin, normal, strapped, outer, belt, band.
- Grenade weight, wear and marks stay with instances. Only ammunition stacks (30 to 60).
- Panel cell 10 grid units (20 px). Click tolerance 6 px. Refusal text 180 steps.
- Loose item start: 0.4 ahead, 0.9 high. Body parked in advance for issued guns only as an optimisation. Skip it in the rewrite.

### Treatment
- Uses before empty = percent left / (3 x percent per second). Bandage 33.333 a use, so a fourth use is possible on the last 0.001 percent.
- Target: worst open wound by bleed rate. Tourniquet: worst on a limb. Medkit with no open wound: next injured part.
- State: idle -> held and wound exists -> clock to use time -> apply -> repeat while held -> release -> put away -> last gun.

### Attachments
- Sway factor: product of optic 0.86 (0.74 over 1.5x), grip 0.90, laser 0.88, clamped 0.55 to 1. Grip recoil product 0.86 each, clamped 0.65 to 1. Flash factor product, clamped 0.25 to 1.5.
- Bipod: crouch drop over 0.15 and speed under 0.2. Sway 0.68, recoil 0.60. Crouch alone 0.76 recoil and 0.6 sway.
- Suppressed report: energy scaled by min(-26 dB, data's -20 dB). Subsonic loads x 0.55 more energy cut.
- A gun of length under 0.45 with no stock is a handgun: sway x 1.6, recoil x 0.55.

### Loadout draw
- Tier = random(kit low, kit high) + site bonus. Pool = items at or under max(tier, lowest tier in pool).
- Clothes: top always, trousers always (pattern match first), boots always, gloves 50 percent, hat by kit.
- Armour draws in order rig, soft, carrier, pack, helmet, mask, each by kit chance and the kit's clothing tags. All plate slots get the same plate.
- Attachment weights: optic 3, grip and muzzle 1, others 0.5. Depth limit 3. Part must need nothing and offer no sockets.
- Default spare feeds 1 to 3. Player and defender kits override.
- Kits (tier; guns; chances rig/pack/soft/carrier/helmet/mask/hat/armband; medical, grenades, spares):
  - `kit.operator` (Player): 2-3.2; Carbine 4/Rifle 2/Battle 0.7/Smg 1/Shotgun 0.6/Dmr 0.4 [mil] then Pistol 3/Revolver 0.5 [mil,police] at 0.9; clothes mil; 1/0.8/0.5/0.8/0.9/0.1/0.3/1; 2-3, 1-2, 3-4
  - `kit.defender` (Player): 1-2; Pistol 1; clothes civ; 1/1/0/0/0/0/0/0; 2-3, 0, 2-2
  - `kit.rifleman` (Hostile): 1-2.8; Rifle 3/Carbine 3/Battle 1/Dmr 0.3 [mil] then Pistol 3 at 0.25; clothes mil; 0.9/0.2/0.2/0.3/0.4/0/0.4/0.9; 0-1, 0-1, default
  - `kit.militia` (Hostile): 0-1.5; Rifle 3/Bolt 2/Shotgun 2/Carbine 1/Revolver 1 [old,civ] then Pistol 2/Revolver 1 [old,civ] at 0.2; clothes civ,old; 0.85/0.2/0.1/0/0/0/0.3/0.7; 0-1, 0-1, default
  - `kit.pistol_rusher` (Hostile): 0.5-2; Pistol 3/Smg 1.5/Revolver 1 [civ,police,old]; clothes civ,old; 0.85/0/0.2/0/0/0/0.3/0.5; 0-1, 0, default
  - `kit.guard` (Hostile): 0.8-1.8; Pistol 4/Shotgun 0.7/Revolver 0.5 [police]; clothes police,office; 0.7/0/0.8/0/0/0/0.2/0; 0-1, 0, default
  - `kit.worker` (Hostile): 0-1.2; Shotgun 3/Pistol 1/Revolver 1 [civ,old]; clothes work; 0.85/0/0/0/0/0/0.5/0.3; 0-1, 0, default
  - `kit.breacher` (Hostile): 1.5-3; Shotgun 4/Smg 1 [mil,police]; clothes mil,police; 0.9/0/0.3/0.5/0.6/0.25/0/0.9; 0-1, 0-2, default
  - `kit.smg_rusher` (Hostile): 1-2.8; Smg 5/Carbine 1 [mil,police]; clothes mil,police; 0.9/0/0.3/0/0.3/0/0.4/0.6; 0-1, 0-1, default
  - `kit.heavy` (Hostile): 2.2-3.6; Lmg 3/Battle 1.5/Rifle 1 [mil] then Pistol 1 at 0.3; clothes mil; 1/0.7/0/1/0.9/0.2/0/0.9; 1-2, 0-1, default
  - `kit.marksman` (Hostile): 1.8-3.6; Dmr 3/Bolt 3 [mil,civ,old] then Pistol 2/Smg 1 at 0.4; clothes mil,camo; 0.8/0/0.2/0.2/0.2/0/0.6/0.5; 0-1, 0, default
  - `kit.survivor` (Player): 1-2; Pistol 3/Shotgun 1.2/Revolver 0.8/Smg 0.6 [mil,police,civ,old]; clothes civ,mil; 1/1/0/0/0/0/0.3/1; 2-3, 0, 3-4
- Bot range table by class (engage m, keep m, burst s, refire factor): pistol 12, 6, 0, 1.0; revolver 12, 6, 0, 1.2; SMG 16, 8, 0.25, 1.1; carbine 26, 13, 0, 1.0; rifle 30, 16, 0, 1.0; battle 32, 18, 0, 1.2; marksman 38, 24, 0, 1.4; bolt 40, 28, 0, 1.0; shotgun 11, 5, 0, 1.3; machine gun 28, 15, 0.5, 1.6 (`assets/data/gunfight.ron:715`).
- Armband limb weights: player left 2, right 1, both 2. Hostile left 2, right 1, both 1.

### Loot
- Street deal, 21 points in 7 places x 3 rooms. Fixed points: front, rear, one western kitchen (places 1 or 4), one eastern bedroom (not for Exchange). Rest shuffled by street seed. Gear is one of large pack, trauma kit, light helmet.
- Cupboards: 1 or 2 distinct goods from the list. Filing (medical cabinet): bandage, gauze roll, haemostatic, field dressing, tourniquet. Wardrobe (locker): hoodie, cargo trousers, hiking boots, sling bag, day bag. Lockers: duty belt, work gloves, ear protection, light rig, light helmet, smoke, 9 mm and .45 suppressors, red dot, laser, angled grip. Crate: tool belt, work gloves, bandage, ear protection, duffel, smoke, 5.56 suppressor and compensator, AK flash hider, holographic sight, vertical grip, bipod.
- Journey day 1 floor: heavy carrier, heavy helmet, large pack, heavy rig, trauma kit, tourniquet, frag, smoke, ear protection, red dot, 5.56 suppressor, vertical grip. Armed guns cycle carbine, rifle, battle, SMG, shotgun, marksman, machine gun, pistol at tier 3.2, each with two spare magazines or up to two loads.
- Later days: 1 gear (early list to day 4, late after), 1 medical, a medkit every third day, 1 tactical item on odd days from 3.

### Needs
- Per step cost 1, +1 while running, or +1 every fourth step while moving over 0.5 m/s. Caps: thirst, hunger, fatigue 24 h, energy 72 h.
- Severity = ramp(thirst 10..24 h) + ramp(energy 24..72 h) + ramp(fatigue 15..24 h), max 2. Pace = 1 - 0.22 x severity. Wind recovery loses 40 percent x severity.
- Damage 1 hp each 600 steps while thirst = 24 h or energy = 72 h.
- Activity state: none -> active(kind, item, total, left) -> finished, cancelled, interrupted or supply gone. Notice lasts 180 steps.
- Urgent = thirst 20 h or energy 48 h. Sleep total 28,800 steps, pays 2 fatigue per step while thirst, hunger and energy still grow.
- Detour of h hours: add h to all debts. Thirst capped at max(old, 23 h), energy at max(old, 71 h).

### Infected
- Count = min(4 + streets, 7). Think every 6 steps, staggered. Gait 0.72 to 0.98 of full intent, run pace unless within 0.85 of a corner or searching. Patrol gait x 0.54.
- State per infected: contact (0.86) > chase sighting (trace 16 s) > follow trace or sound (15 s) > search (within 3.5 of trace, 3 m offsets) > patrol.
- Hit 12 hp, flinch 0.14 s, shove 1.4 m/s, next after 84 steps. Sight cap 36. Torch splash 5.5 ahead, 16 range, daylight under 0.55.
- Route: re-plan at most every 36 steps, blocked 300 steps after 120 without 0.28 progress. In chase the block is shortened to 60 with a sidestep.
- Start place: on the pavement if household packed or by coin, else in the house.

### Food life
- Pulse every 600 steps. Life 2880 units for ordinary food. Loss 4, or 6 over 25 C, or 1 when chilled (never in shipped maps).
- Unshipped figures if ever wanted: tap 16 servings holding 12 at start, gaining up to 0.2 serving a pulse. Bed needs 48 lit pulses and 1 water per 30, ripe for 144 pulses, dormant in winter. Garden food life 36 h. Fridge battery 60 pulses. Orchard fruit 42 pulses, 3 bags, 12 h life, cistern 96.

### Calendar
- Seasonal phase = 2 pi x (date - 6) / 48. Warmth = sin, green = cos. Half day = 6 + 1.5 x warmth hours around noon. Daylight = smoothstep(half day + 0.5 - |hour - 12|).
- Moisture = blend of 4 h points + 0.12 x green^2. Cloud = smooth((m - 0.25) / 0.5). Precipitation = smooth((m - 0.68) / 0.32).
- Temperature = 11 + 15 x warmth + cos((hour - 15) x 2 pi / 24) x (6 - 3 x cloud) - 2 x precipitation. Snow share = smooth((2 - T) / 2).
- Journey skies (daylight, cloud, warmth, green): first light .30 .10 .3 .4; grey dawn .36 .80 -.2 .1; grey noon .90 .95 -.1 -.3; late afternoon .68 .15 .5 -.2; clear morning .90 .05 .4 .8; autumn haze .80 .50 0 -.9; overcast and cold .75 1.0 -.7 -.5; low sun .42 .10 .2 -.4; dusk .36 .05 .4 -.3; last of the light .32 .60 -.2 -.2. Building storeys .5 0 .8 0 going up, .42 .9 .1 .1 going down, last storey .95 1.0 -.6 0.

### Town and maps
- Street field half size 46 x 30. Road half width 3, lot front 4.5, back 24.5, lot width 20. Business lot x 28 to 44. Cross street x 22 to 28. Creek y 25.4 to 28.8. Wall height 2.4, low walls 0.9, doors 2.1, bank 1.8.
- Towns: 1 = one street, 2 = two in a row, 4 = two rows of two, crossing by a bridge. Tries: 4 per street, 10 per lot.
- Infected first runner at arrival + 9.5 east. Exit opposite the entrance. Arrival entrance alternates by life number.
- Two thirds of homes have a 13 to 15.5 wide house with garage. Others 9.6 to 11.6 wide. Doors 1.0 wide, double 1.9. Windows 1.6 unless the theme says otherwise.
- Map survey step 2, margin 4. Marks 48 a sheet. Erase radius 12 px.
- Themes: 22. Seven are drawn in quick play by weight: open 1.2, kill house 1.0, office 1.0, home 1.0, warehouse 1.0, compound 0.8, market 0.8. Fifteen have weight 0 and serve named or journey maps: woods, marsh, quarry, roadblock, terrace, farmhouse, cells, ruin, ward, shelter, works, base, camp, railyard, bridge.
- Site size range m, hostiles, gear bonus: open 40x28 to 50x36, 3-5, +0.2; kill house 22x15 to 30x20, 3-4, +0.1; office 30x20 to 40x26, 3-4, -0.2; home 36x20 to 44x26, 3-5, -0.3; warehouse 38x24 to 48x32, 4-6, +0.5; compound 30x26 to 38x32, 3-4, +0.3; market 40x22 to 50x26, 3-5, 0. Quick map: 2 or 3 sites, 8 apart, 16 hostiles at most.

### Drawing
- 32 voxels a metre. Camera 60 high. White 1.0, adaptation power 0.5, shoulder 1.5, knee 0.8. Sun direction fixed at (-0.62, -0.78), shadow 0.42 per metre of height, sun 1.0, sky 0.35.
- Time of day does not move the sun. It only grades the final colours and changes sight range.
- Unseen: lightness mapped to 0.20 to 0.36, chroma at most 0.03, blue shift 0.02, wall edge +0.02, behind a body 0.5.
- Torch intensity player 9.5, hostile 6.5, x (1 + 0.85 x darkness). Lamp (1.05 + 1.55 x darkness) x own 0.92 to 1.05. Beam soft to 1.65 of its angle.
- Haze per metre = min(0.015, heavy rain 0.012 + dusk 0.008) + 0.055 x fog.
- Smoke cloud density 0.68, ramp 1.4 s, radius from 28 percent to full in 2.4 s. 8 clouds at most.
- Effect lives in steps: flash 4, spark 12, ricochet 16, blast 11, puff 30, masonry 36, timber 38, case 38, blood 40, glass 44, plaster 48. Clouds: muzzle 46 to 72, timber 90, plaster and masonry 165, blast 250, fuel 280.

### Sound
- Gain = share x 0.85 x sqrt 2 x min(1, 2 / d) x 10^(-min(wall dB, 16) / 20). Low-pass = min(19000 / (1 + 0.14 d) floored 2200, 18000 x 10^(-wall dB / 14) floored 240).
- Wall dB by mass law: max(0, 20 log10(kg per m2 x 500) - 47). Bend loss 7.5, tried only when direct loss is over 6 and distance 0.6 to 22.
- Shares: shot 1.0 (compensated 1.14), suppressed 0.52, suppressed subsonic 0.36, blast 1.9, far 2.0, fuel 2.0 and 2.1, smoke 0.82, strike 0.34 to 0.48, break up to 1.18, step 0.09 to 0.48, handling 0.48, shout 0.45, slam 0.85, door 0.42, crack 0.95, whiz 0.58, body fall 0.56, own hit tick 0.58, hurt 0.88, plate 0.72 to 0.78, vest 0.62 to 0.80, case 0.18, hull 0.24.
- Ring dose: shot (1 - d / 5.5) x (0.16 + 0.32 x enclosure), blast (1 - d / 9) x 0.90, both x wall transmission. Decay 1 / 2.5 per second.
- Listening levels at 1 m, dB: walk step 45 at 1.4 m/s with +20 log10(speed ratio); surface glass +14, gravel +6, metal +4, wood +2, hard 0, soft and snow -4. Shout 88, slam 84, door 64, kick bang 105, body kick 85, smoke pop 76, fuel blast 118, crack 98, whiz 76, bolt 56, pin 52, magazine 50, dry fire 48, death 48, round or bandage 44, selector 38. Shot 164.4 + 10 log10(kJ released). Background 30.
- Reverb decay outdoors 0.40 to 0.68, indoors 0.55 to 1.80 by surface and enclosure.

## Catalogue

Source: `assets/data/items/*.ron`, parsed. Sizes in grid cells are length x width. Tier 0 is junk, 4 is best.

### Counts

Total item definitions: **372**, all ids unique.

By file: weapons 71, ammunition 41, magazines 56, attachments 33, armor 34, containers 25, medical 8, grenades 5, utility 1, clothing 77, armbands 4, provisions 2, atlas 1, domestic 2, salvage 12.

By kind: Weapon 71, Clothing 66, Magazine 56, Ammo 41, Container 40, Armor 34, Attachment 33, Salvage 11, Medical 8, Grenade 5, Provision 3, Furniture 2, HearingProtection 1, Map 1.

By inventory category (what pouches test): Clothing 81, Weapon 71, Magazine 56, Ammunition 41, Attachment 33, Utility 16, Rig 12, Insert 10, Helmet 8, Backpack 8, Medical 8, Carrier 6, Soft 6, Container 5, Grenade 5, Mask 4, Furniture 2.

Guns by class: Pistol 12, Carbine 9, Smg 9, Rifle 8, Shotgun 7, Lmg 6, Dmr 5, Revolver 5, Bolt 5, Battle 5.

Guns by action: ClosedBoltDetachable 50, OpenBoltBelt 5, Revolver 5, BoltInternal 5, PumpTube 3, Break 2, SemiTube 1.

Guns by cartridge: 5.56x45 12, 7.62x51 11, 9x19 11, 12ga 6, 7.62x39 4, 5.45x39 4, 7.62x54 4, .45 3, .357 2, 5.7x28 2, .44 2, .338 2, .380 1, .22 1, .40 1, 10mm 1, .38 1, 4.6x30 1, 7.62x35 1, 20ga 1.

Other: props 42, kits 12, map themes 22, model files 45 (44 models and `looks.ron`), looks 10 plus a base, sound families 63, rendered clips 158, continuous sound beds 7.

### Guns (71)

Rpm is 60 / interval from data. The simulation rounds each interval up to whole steps, so real rpm = 3600 / steps. Hand-worked guns are also limited by racking. Capacity lists fitting magazines, or the internal load. Barrel and mass include default fitted parts where the gun has them. MOA is the 90 percent circle. All `Semi` entries repeat while the player holds the trigger.

| Id | Name | Class | Calibre | Action | Modes | Rpm data / real | Feed | Capacity | Mass kg | Barrel cm | Length cm | MOA | Tier | Tags | Sockets |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| vireo9 | Vireo 9 | Pistol | 9x19 | self-loader | Semi | 273 / 257 | vireo9 box | 15 | 0.90 | 11 | 20 | 3.5 | 1 | police,civ,mil | thread_9, pistol_plate |
| wren9 | Wren 9 Compact | Pistol | 9x19 | self-loader | Semi | 273 / 257 | wren9 box | 12 | 0.70 | 9 | 18 | 4 | 0.5 | civ,police | thread_9 |
| finch380 | Finch .380 | Pistol | .380 | self-loader | Semi | 450 / 450 | finch380 box | 7 | 0.45 | 9 | 16 | 8 | 0.2 | civ,old | none |
| titmouse22 | Titmouse .22 | Pistol | .22 | self-loader | Semi | 400 / 400 | titmouse22 box | 10 | 0.80 | 12 | 22 | 6 | 0 | civ | none |
| kite45 | Kite .45 | Pistol | .45 | self-loader | Semi | 400 / 400 | kite45 box | 8 | 1.10 | 13 | 22 | 5 | 0.6 | old,mil | none |
| bunting45 | Bunting .45C | Pistol | .45 | self-loader | Semi | 400 / 400 | bunting45 box | 10 | 0.88 | 11 | 19 | 5.5 | 1.8 | police,civ | thread_45, rail_top |
| merlin57 | Merlin 5.7 | Pistol | 5.7x28 | self-loader | Semi | 400 / 400 | merlin57 box | 20 | 0.74 | 12 | 21 | 4.5 | 2.8 | mil,police | rail_top |
| shrike9 | Shrike 9 | Pistol | 9x19 | self-loader | Semi | 400 / 400 | shrike9 box | 17/33 | 0.85 | 11 | 20 | 3.8 | 2.6 | mil,police | thread_9, rail_top |
| thrush9 | Thrush 9 | Pistol | 9x19 | self-loader | Semi | 400 / 400 | thrush9 box | 17 | 0.71 | 11 | 19 | 4.5 | 1.2 | police,civ | rail_top |
| robin9 | Robin 9 | Pistol | 9x19 | self-loader | Semi | 380 / 360 | robin9 box | 13 | 0.95 | 12 | 20 | 6 | 0.1 | old,civ | none |
| jay40 | Jay .40 | Pistol | .40 | self-loader | Semi | 400 / 400 | jay40 box | 15 | 0.76 | 11 | 19 | 5 | 1.4 | police | rail_top |
| harrier10 | Harrier 10 | Pistol | 10mm | self-loader | Semi | 370 / 360 | harrier10 box | 15 | 0.95 | 13 | 20 | 4.8 | 2.2 | civ,police | rail_top |
| magpie357 | Magpie .357 | Revolver | .357 | revolver | Semi | 188 / 180 | internal | 6 | 1.10 | 10 | 24 | 3 | 1.2 | civ,police | none |
| rook38 | Rook .38 | Revolver | .38 | revolver | Semi | 200 / 200 | internal | 5 | 0.65 | 5 | 17 | 7 | 0.1 | old,civ | none |
| crow357 | Crow .357 Snub | Revolver | .357 | revolver | Semi | 200 / 200 | internal | 6 | 0.85 | 6 | 19 | 6.5 | 0.8 | civ,police | none |
| raven44 | Raven .44 | Revolver | .44 | revolver | Semi | 180 / 180 | internal | 6 | 1.25 | 16 | 31 | 4.5 | 2 | civ | none |
| buzzard44 | Buzzard .44 Long | Revolver | .44 | revolver | Semi | 180 / 180 | internal | 6 | 1.50 | 20 | 39 | 4 | 2.5 | civ | none |
| skylark9 | Skylark 9 | Smg | 9x19 | self-loader | Semi/Auto | 1000 / 900 | skylark9 box+drum | 30/50 | 2.90 | 22 | 46 | 5 | 1.8 | mil,police | thread_9, rail_top, rail_side, rail_side, stock_smg |
| swift9 | Swift 9 | Smg | 9x19 | self-loader | Semi/Burst/Auto (3) | 1091 / 900 | skylark9 box+drum | 30/50 | 2.10 | 13 | 33 | 6 | 1.4 | police,mil | thread_9, rail_top |
| grackle9 | Grackle 9 | Smg | 9x19 | open bolt | Auto | 550 / 514 | grackle9 box | 32 | 3.60 | 25 | 64 | 8 | 0.5 | old,mil | thread_9 |
| vesper45 | Vesper .45 | Smg | .45 | self-loader | Semi/Auto | 600 / 600 | vesper45 box | 25 | 3.40 | 20 | 68 | 6 | 1.8 | mil,police | thread_45, rail_top, rail_bottom |
| starling9 | Starling 9 | Smg | 9x19 | self-loader | Semi/Auto | 1101 / 900 | starling9 box | 20/32 | 1.60 | 13 | 31 | 9 | 1.4 | police,mil | rail_top |
| pip9 | Pip 9 | Smg | 9x19 | self-loader | Semi/Burst/Auto (3) | 800 / 720 | pip9 box | 30 | 2.50 | 20 | 52 | 5 | 2.4 | mil,police | thread_9, rail_top, rail_bottom |
| lark46 | Lark 4.6 | Smg | 4.6x30 | self-loader | Semi/Auto | 949 / 900 | lark46 box | 40 | 1.90 | 18 | 48 | 4.5 | 3 | mil | rail_top, rail_bottom |
| hobby57 | Hobby 5.7 | Smg | 5.7x28 | self-loader | Semi/Auto | 900 / 720 | hobby57 box | 50 | 2.80 | 26 | 50 | 4 | 3.2 | mil | rail_top |
| nightjar9 | Nightjar 9 SD | Smg | 9x19 | self-loader | Semi/Auto | 700 / 600 | skylark9 box+drum | 30/50 | 3.10 | 19 | 75 | 5 | 2.8 | mil | rail_top, rail_bottom |
| maple_m4 | Maple M4 | Carbine | 5.56x45 | self-loader | Semi/Auto | 706 / 600 | stanag556 box+drum | 20/30/40/60 | 4.58 | 37 | 63 | 2 | 1.8 | mil,police | barrel_556*, bcg_556*, handguard_556, stock_ar, rail_top, thread_556 |
| tern556 | Tern 5.56 | Carbine | 5.56x45 | self-loader | Semi/Auto | 800 / 720 | stanag556 box+drum | 20/30/40/60 | 3.10 | 37 | 82 | 4 | 1.8 | mil,police | thread_556, rail_top, rail_bottom |
| wigeon545 | Wigeon 5.45 | Carbine | 5.45x39 | self-loader | Semi/Auto | 700 / 600 | wigeon545 box | 30/45 | 3.20 | 31 | 83 | 5 | 1.2 | mil,old | none |
| ibis556 | Ibis 5.56 Bullpup | Carbine | 5.56x45 | self-loader | Semi/Auto | 750 / 720 | stanag556 box+drum | 20/30/40/60 | 3.60 | 42 | 68 | 3.5 | 3.2 | mil | thread_556, rail_top, rail_bottom |
| plover300 | Plover .300 | Carbine | 7.62x35 | self-loader | Semi/Auto | 750 / 720 | stanag556 box | 30 | 3.00 | 26 | 76 | 4 | 2.8 | mil | rail_top, rail_bottom |
| curlew | Curlew 7.62 Short | Carbine | 7.62x39 | self-loader | Semi/Auto | 700 / 600 | kestrel762 box | 30/40 | 3.10 | 25 | 71 | 6.5 | 0.8 | old,mil | none |
| mallard556 | Mallard 5.56 | Carbine | 5.56x45 | self-loader | Semi | 500 / 450 | stanag556 box+drum | 20/30/40/60 | 3.10 | 41 | 86 | 3 | 1 | civ,police | thread_556, rail_top |
| dunlin545 | Dunlin 5.45 | Carbine | 5.45x39 | self-loader | Semi/Auto | 700 / 600 | wigeon545 box | 30/45 | 2.90 | 20 | 68 | 7 | 0.9 | mil,old | none |
| teal | Teal SBR | Carbine | 5.56x45 | self-loader | Semi/Burst/Auto (3) | 850 / 720 | stanag556 box+drum | 20/30/40/60 | 2.80 | 26 | 66 | 5 | 2.6 | mil,police | thread_556, rail_top, rail_bottom |
| kestrel_ak | Kestrel AK | Rifle | 7.62x39 | self-loader | Semi/Auto | 600 / 600 | kestrel762 box | 30/40 | 4.46 | 42 | 65 | 3.5 | 1 | mil,old | bolt_ak*, handguard_ak, stock_ak, ak_side, thread_762_ak |
| maple_c7 | Maple C7 | Rifle | 5.56x45 | self-loader | Semi/Burst (3) | 800 / 720 | stanag556 box+drum | 20/30/40/60 | 4.27 | 37 | 60 | 2 | 2 | mil | barrel_556*, bcg_556*, handguard_556, stock_ar, rail_top, thread_556 |
| goshawk556 | Goshawk 5.56 | Rifle | 5.56x45 | self-loader | Semi/Auto | 750 / 720 | stanag556 box+drum | 20/30/40/60 | 3.60 | 46 | 92 | 2.5 | 3.2 | mil | thread_556, rail_top, rail_bottom |
| sandpiper | Sandpiper 5.45 | Rifle | 5.45x39 | self-loader | Semi/Auto | 650 / 600 | wigeon545 box | 30/45 | 3.40 | 42 | 94 | 4 | 1 | old,mil | none |
| kittiwake | Kittiwake 7.62 | Rifle | 7.62x39 | self-loader | Semi/Auto | 620 / 600 | kestrel762 box | 30/40 | 3.80 | 42 | 88 | 5 | 0.6 | old,mil | none |
| cormorant | Cormorant 5.56 Bullpup | Rifle | 5.56x45 | self-loader | Semi/Auto | 700 / 600 | stanag556 box+drum | 20/30/40/60 | 4.00 | 51 | 78 | 2.8 | 3.5 | mil | thread_556, rail_top, rail_bottom |
| petrel | Petrel 5.56 | Rifle | 5.56x45 | self-loader | Semi/Burst (3) | 700 / 600 | stanag556 box+drum | 20/30/40/60 | 3.40 | 51 | 100 | 2.6 | 1.5 | old,mil | thread_556, rail_top |
| widgeon_rifle | Shoveler 5.56 | Rifle | 5.56x45 | self-loader | Semi/Auto | 650 / 600 | stanag556 box+drum | 20/30/40/60 | 3.90 | 45 | 94 | 3.4 | 2.2 | mil,old | thread_556, rail_top, rail_bottom |
| bittern | Bittern 7.62 | Battle | 7.62x51 | self-loader | Semi/Auto | 650 / 600 | bittern762 box | 20/30 | 4.30 | 53 | 109 | 3 | 1.6 | old,mil | thread_762, rail_top |
| egret | Egret 7.62 | Battle | 7.62x51 | self-loader | Semi/Auto | 600 / 600 | egret762 box | 20 | 4.40 | 45 | 102 | 3.2 | 2.2 | mil,old | thread_762, rail_top, rail_bottom |
| stork | Stork 7.62 Bullpup | Battle | 7.62x51 | self-loader | Semi/Auto | 550 / 514 | crane762 box | 20 | 5.10 | 48 | 81 | 3 | 3.4 | mil | thread_762, rail_top |
| spoonbill | Spoonbill 7.62x54 | Battle | 7.62x54 | self-loader | Semi | 500 / 450 | spoonbill54 box | 10 | 3.90 | 62 | 114 | 3.5 | 0.8 | old | none |
| crane762 | Crane 7.62 | Battle | 7.62x51 | self-loader | Semi/Auto | 625 / 600 | crane762 box | 20 | 3.90 | 46 | 97 | 2.5 | 3.2 | mil | thread_762, rail_top, rail_bottom |
| heron_dmr | Heron 7.62 | Dmr | 7.62x51 | self-loader | Semi | 133 / 133 | heron762 box | 10/20 | 4.30 | 51 | 102 | 1 | 2.6 | mil | rail_top, rail_bottom, thread_762 |
| harpy | Harpy 7.62 | Dmr | 7.62x51 | self-loader | Semi | 350 / 327 | heron762 box | 10/20 | 5.10 | 56 | 112 | 1.2 | 3.2 | mil | thread_762, rail_top, rail_bottom |
| saker | Saker 7.62x54 | Dmr | 7.62x54 | self-loader | Semi | 330 / 327 | saker54 box | 10 | 4.30 | 62 | 122 | 1.6 | 1.8 | old,mil | rail_top |
| falcon | Falcon 5.56 | Dmr | 5.56x45 | self-loader | Semi | 400 / 400 | stanag556 box+drum | 20/30/40/60 | 4.00 | 50 | 102 | 1.3 | 2.6 | mil,police | thread_556, rail_top, rail_bottom |
| lanner | Lanner .338 | Dmr | .338 | self-loader | Semi | 300 / 300 | lanner338 box | 10 | 6.60 | 66 | 124 | 1 | 3.8 | mil | thread_762, rail_top |
| osprey_bolt | Osprey 7.62 | Bolt | 7.62x51 | bolt | Semi | 300 / 300 | internal | 5 | 4.10 | 61 | 107 | 1 | 1.4 | mil,civ | rail_top, thread_762 |
| lugger | Lugger .308 | Bolt | 7.62x51 | bolt | Semi | 60 / 60 | internal | 5 | 3.60 | 56 | 110 | 1.2 | 0.8 | civ | rail_top |
| shikra | Shikra .338 | Bolt | .338 | bolt | Semi | 50 / 50 | internal | 5 | 6.20 | 69 | 124 | 0.8 | 3.6 | mil | thread_762, rail_top |
| kingfisher | Kingfisher .30 | Bolt | 7.62x51 | bolt | Semi | 60 / 60 | internal | 4 | 3.30 | 56 | 108 | 1.6 | 0.3 | old,civ | none |
| hoopoe | Hoopoe 7.62x54 | Bolt | 7.62x54 | bolt | Semi | 50 / 50 | internal | 5 | 4.00 | 73 | 123 | 2.4 | 0.1 | old | none |
| grouse_pump | Grouse 12 | Shotgun | 12ga | pump | Semi | 80 / 80 | internal | 6 | 3.60 | 47 | 97 | 4 | 1 | police,civ | rail_top |
| ptarmigan | Ptarmigan 12 | Shotgun | 12ga | pump | Semi | 70 / 69 | internal | 8 | 3.40 | 51 | 99 | 40 | 1.2 | police,civ | rail_top |
| grebe | Grebe 12 Auto | Shotgun | 12ga | self-loader, tube | Semi | 280 / 277 | internal | 7 | 3.40 | 47 | 100 | 40 | 2.6 | mil | rail_top |
| quail | Quail 12 Sawn-off | Shotgun | 12ga | break | Semi | 300 / 300 | internal | 2 | 2.20 | 30 | 50 | 80 | 0.1 | old | none |
| coot | Coot 12 Double | Shotgun | 12ga | break | Semi | 300 / 300 | internal | 2 | 3.30 | 70 | 110 | 36 | 0.2 | old,civ | none |
| partridge20 | Partridge 20 | Shotgun | 20ga | pump | Semi | 70 / 69 | internal | 5 | 2.80 | 55 | 100 | 36 | 0.6 | civ | none |
| snipe12 | Snipe 12 Mag | Shotgun | 12ga | self-loader | Semi/Auto | 300 / 300 | snipe12 box+drum | 10/20 | 4.30 | 47 | 96 | 35 | 3 | mil | rail_top |
| condor_lmg | Condor 7.62 | Lmg | 7.62x51 | open bolt | Auto | 667 / 600 | belt762 belt | 50/100/200 | 9.70 | 50 | 96 | 3 | 2.8 | mil | barrel_lmg*, rail_top, thread_762 |
| eagle556 | Eagle 5.56 Belt | Lmg | 5.56x45 | open bolt | Auto | 800 / 720 | belt556 belt | 100/200 | 7.10 | 46 | 100 | 3.5 | 3.2 | mil | thread_556, rail_top, rail_bottom |
| vulture | Vulture 7.62 Drum | Lmg | 7.62x39 | self-loader | Semi/Auto | 600 / 600 | vulture762 drum | 75 | 4.90 | 59 | 104 | 4 | 1.4 | old | none |
| seahawk | Seahawk 7.62 GPMG | Lmg | 7.62x51 | open bolt | Auto | 650 / 600 | belt762 belt | 50/100/200 | 11.00 | 56 | 120 | 3 | 3.6 | mil | thread_762, rail_top, rail_bottom |
| merganser | Merganser 5.45 | Lmg | 5.45x39 | self-loader | Semi/Auto | 600 / 600 | wigeon545 box | 30/45 | 4.80 | 59 | 106 | 3.5 | 1.6 | old,mil | none |
| pelican | Pelican 7.62x54 Belt | Lmg | 7.62x54 | open bolt | Auto | 680 / 600 | belt54 belt | 100 | 7.50 | 65 | 117 | 3.2 | 2.6 | old,mil | rail_top |

`*` marks a required socket. Condor needs a barrel; Maple M4 and C7 need barrel and bolt carrier; Kestrel AK needs its bolt group. These come fitted. No gun is integrally suppressed in the data, although Nightjar 9 SD is named like one.

### Magazines (56)

Belt 6, Box 46, Drum 4. One round is pressed in 0.45 s for all. Boxes are 1x2 cells. Drums and belts are 2x2.

| Family | Calibre | Magazines: rounds kind, empty kg, tier |
|---|---|---|
| belt762 | 7.62x51 | 50 belt, 0.5, 2; 100 belt, 0.9, 2.4; 200 belt, 3, 3.2 |
| heron762 | 7.62x51 | 10 box, 0.18, 2.4; 20 box, 0.25, 2 |
| kestrel762 | 7.62x39 | 30 box, 0.34, 0.4; 30 box, 0.4, 0.6; 40 box, 0.5, 1.2 |
| stanag556 | 5.56x45 | 20 box, 0.11, 1; 20 box, 0.22, 0.5; 20 box, 0.26, 1.6; 30 box, 0.13, 0.8; 30 box, 0.27, 1; 30 box, 0.32, 2.4; 40 box, 0.42, 2.4; 60 drum, 0.95, 3 |
| skylark9 | 9x19 | 30 box, 0.16, 1; 30 box, 0.21, 2; 50 drum, 0.42, 2.8 |
| vireo9 | 9x19 | 15 box, 0.09, 0.4 |
| wren9 | 9x19 | 12 box, 0.08, 0.3 |
| finch380 | .380 | 7 box, 0.08, 0 |
| titmouse22 | .22 | 10 box, 0.06, 0 |
| kite45 | .45 | 8 box, 0.12, 0.4 |
| bunting45 | .45 | 10 box, 0.14, 1.5 |
| merlin57 | 5.7x28 | 20 box, 0.08, 2.6 |
| shrike9 | 9x19 | 17 box, 0.1, 1.4; 33 box, 0.18, 2.6 |
| thrush9 | 9x19 | 17 box, 0.1, 1 |
| robin9 | 9x19 | 13 box, 0.12, 0 |
| jay40 | .40 | 15 box, 0.12, 1 |
| harrier10 | 10mm | 15 box, 0.13, 2 |
| grackle9 | 9x19 | 32 box, 0.28, 0.6 |
| vesper45 | .45 | 25 box, 0.3, 1.6 |
| starling9 | 9x19 | 20 box, 0.16, 1.2; 32 box, 0.24, 2 |
| pip9 | 9x19 | 30 box, 0.2, 1.8 |
| lark46 | 4.6x30 | 40 box, 0.22, 2.8 |
| hobby57 | 5.7x28 | 50 box, 0.3, 3 |
| wigeon545 | 5.45x39 | 30 box, 0.27, 0.6; 45 box, 0.36, 1.4; 45 box, 0.38, 1.4 |
| stanag556 | 7.62x35 | 30 box, 0.3, 2.4 |
| bittern762 | 7.62x51 | 20 box, 0.34, 1.2; 30 box, 0.48, 2.2 |
| egret762 | 7.62x51 | 20 box, 0.3, 1.8 |
| crane762 | 7.62x51 | 20 box, 0.3, 2.8 |
| spoonbill54 | 7.62x54 | 10 box, 0.2, 0.6 |
| saker54 | 7.62x54 | 10 box, 0.24, 1 |
| lanner338 | .338 | 10 box, 0.3, 3.4 |
| snipe12 | 12ga | 10 box, 0.6, 2.8; 20 drum, 1.4, 3.2 |
| belt556 | 5.56x45 | 100 belt, 1.2, 2.8; 200 belt, 2.3, 3.2 |
| belt54 | 7.62x54 | 100 belt, 2.4, 2.2 |
| vulture762 | 7.62x39 | 75 drum, 2.1, 1.5 |

### Ammunition (41)

By load: Ball 18, Ap 9, Hollow 7, Subsonic 3, Buck 2, Slug 2. Damage is hp to the torso at the muzzle before armour: cartridge damage x load factor, per pellet for shot. Threat steps are pistol, magnum, rifle, heavy, piercing. Through is the energy share kept after a body.

| Id | Calibre | Load | Damage | Threat | Through | Bullet g | Energy J (charge) | Pellets | Tracer | Stack | Round g | Tier |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 12ga_buck | 12ga | Buck | 9.0 x 9 | pistol | 0.00 | 3.5 | 7160 | 9 | - | 30 | 40 | 0 |
| 12ga_slug | 12ga | Slug | 63.0 | magnum | 0.00 | 28.3 | 8950 | 1 | - | 30 | 40 | 1.2 |
| 357_fmj | .357 | Ball | 30.0 | magnum | 0.10 | 10.2 | 4220 | 1 | every 5th | 40 | 15 | 0.6 |
| 357_jhp | .357 | Hollow | 37.5 | pistol | 0.05 | 10.2 | 4220 | 1 | - | 40 | 15 | 1.2 |
| 556_ap | 5.56x45 | Ap | 30.6 | heavy | 0.52 | 4 | 5310 | 1 | - | 60 | 12 | 3 |
| 556_fmj | 5.56x45 | Ball | 34.0 | rifle | 0.40 | 4 | 5310 | 1 | every 5th | 60 | 12 | 0.5 |
| 762x39_fmj | 7.62x39 | Ball | 38.0 | rifle | 0.45 | 7.9 | 6160 | 1 | every 5th | 60 | 16 | 0 |
| 762x39_hp | 7.62x39 | Hollow | 47.5 | magnum | 0.23 | 7.9 | 6160 | 1 | - | 60 | 16 | 1.2 |
| 762x51_ap | 7.62x51 | Ap | 43.2 | piercing | 0.65 | 9.5 | 10120 | 1 | - | 40 | 24 | 3.2 |
| 762x51_fmj | 7.62x51 | Ball | 48.0 | heavy | 0.50 | 9.5 | 10120 | 1 | every 5th | 40 | 24 | 0.6 |
| 9x19_fmj | 9x19 | Ball | 22.0 | pistol | 0.00 | 8 | 2920 | 1 | every 5th | 50 | 12 | 0 |
| 9x19_jhp | 9x19 | Hollow | 27.5 | pistol | 0.00 | 8 | 2920 | 1 | - | 50 | 12 | 1 |
| 9x19_subsonic | 9x19 | Subsonic | 18.7 | pistol | 0.00 | 9.5 | 2480 | 1 | - | 50 | 14 | 1.8 |
| 22_rn | .22 | Ball | 11.0 | pistol | 0.00 | 2.6 | 735 | 1 | - | 60 | 10.7 | 0 |
| 380_fmj | .380 | Ball | 17.0 | pistol | 0.00 | 6.2 | 1651 | 1 | - | 60 | 14.4 | 0 |
| 38_fmj | .38 | Ball | 19.0 | pistol | 0.00 | 10.2 | 2183 | 1 | - | 60 | 18.5 | 0 |
| 38_jhp | .38 | Hollow | 23.8 | pistol | 0.00 | 9.5 | 2346 | 1 | - | 60 | 17.8 | 1 |
| 40_fmj | .40 | Ball | 25.0 | pistol | 0.05 | 11.7 | 3092 | 1 | - | 60 | 20 | 1 |
| 40_jhp | .40 | Hollow | 31.2 | pistol | 0.03 | 10.4 | 3225 | 1 | - | 60 | 18.7 | 1.4 |
| 45_fmj | .45 | Ball | 28.0 | pistol | 0.05 | 14.9 | 2482 | 1 | - | 60 | 23.2 | 0.4 |
| 45_jhp | .45 | Hollow | 35.0 | pistol | 0.03 | 12.3 | 2549 | 1 | - | 60 | 20.7 | 1.2 |
| 45_sub | .45 | Subsonic | 23.8 | pistol | 0.04 | 14.9 | 2295 | 1 | - | 60 | 23.2 | 2.2 |
| 10mm_fmj | 10mm | Ball | 30.0 | magnum | 0.10 | 11.7 | 4644 | 1 | - | 60 | 20.2 | 2 |
| 44_jhp | .44 | Hollow | 52.5 | pistol | 0.12 | 15.6 | 6219 | 1 | - | 60 | 24.9 | 1.5 |
| 44_fmj | .44 | Ball | 42.0 | magnum | 0.25 | 15.6 | 5926 | 1 | - | 60 | 24.9 | 1.2 |
| 57_fmj | 5.7x28 | Ball | 18.0 | rifle | 0.20 | 2 | 1779 | 1 | - | 60 | 10.7 | 2.8 |
| 57_ap | 5.7x28 | Ap | 16.2 | heavy | 0.26 | 2 | 1779 | 1 | - | 60 | 10.7 | 3.4 |
| 46_fmj | 4.6x30 | Ball | 17.0 | rifle | 0.20 | 2 | 2209 | 1 | - | 60 | 10.5 | 2.8 |
| 46_ap | 4.6x30 | Ap | 15.3 | heavy | 0.26 | 2 | 2209 | 1 | - | 60 | 10.5 | 3.4 |
| 545_fmj | 5.45x39 | Ball | 31.0 | rifle | 0.35 | 3.4 | 4014 | 1 | - | 60 | 12.9 | 0.5 |
| 545_ap | 5.45x39 | Ap | 27.9 | heavy | 0.45 | 3.5 | 4132 | 1 | - | 60 | 12.9 | 2.6 |
| 300_fmj | 7.62x35 | Ball | 37.0 | rifle | 0.40 | 8.1 | 5829 | 1 | - | 60 | 17.3 | 2.4 |
| 300_sub | 7.62x35 | Subsonic | 31.4 | rifle | 0.32 | 14.3 | 2420 | 1 | - | 60 | 22.7 | 2.8 |
| 762x54_fmj | 7.62x54 | Ball | 49.0 | heavy | 0.50 | 9.6 | 9372 | 1 | - | 60 | 20.7 | 0.4 |
| 762x54_ap | 7.62x54 | Ap | 44.1 | piercing | 0.65 | 10.4 | 9907 | 1 | - | 60 | 21.5 | 2.8 |
| 338_fmj | .338 | Ball | 66.0 | heavy | 0.65 | 16.2 | 19573 | 1 | - | 60 | 30 | 3 |
| 338_ap | .338 | Ap | 59.4 | piercing | 0.85 | 16.2 | 18936 | 1 | - | 60 | 30 | 3.8 |
| 20ga_buck | 20ga | Buck | 7.0 x 9 | pistol | 0.00 | 1.7 | 3544 | 9 | - | 60 | 24.7 | 0.3 |
| 20ga_slug | 20ga | Slug | 49.0 | magnum | 0.00 | 21 | 5362 | 1 | - | 60 | 30.4 | 0.8 |
| 762x39_ap | 7.62x39 | Ap | 34.2 | heavy | 0.59 | 7.4 | 5780 | 1 | - | 60 | 17 | 2.6 |
| 9x19_ap | 9x19 | Ap | 19.8 | magnum | 0.00 | 6.2 | 3366 | 1 | - | 60 | 14.6 | 2.6 |

Zone factors (damage, bleed per hp): head 2.5, 0.02, torso 1, 0.015, pelvis 0.9, 0.015, arm 0.5, 0.01, hand 0.35, 0.008, leg 0.6, 0.012, foot 0.35, 0.008.

### Armour (34)

Insert 10, Helmet 8, Carrier 6, Soft 6, Mask 4. Carriers protect only through plates. Blunt is the share that still hurts when stopped. Through is the share kept when not stopped.

| Class | Stops up to | Hits | Blunt | Through |
|---|---|---|---|---|
| soft_flak | pistol | 3 | 0.3 | 0.9 |
| soft_iia | pistol | 6 | 0.12 | 0.85 |
| soft_iiia | magnum | 8 | 0.1 | 0.8 |
| plate_c2 | rifle | 3 | 0.2 | 0.75 |
| plate_steel | heavy | 9 | 0.3 | 0.7 |
| plate_c3 | heavy | 4 | 0.15 | 0.7 |
| plate_c4 | piercing | 3 | 0.1 | 0.6 |
| helmet_bump | pistol | 1 | 0.5 | 0.95 |
| helmet_old | pistol | 2 | 0.4 | 0.9 |
| helmet_iiia | magnum | 3 | 0.25 | 0.85 |
| helmet_rifle | rifle | 2 | 0.4 | 0.8 |
| mask_light | pistol | 1 | 0.5 | 0.95 |
| mask_iiia | magnum | 2 | 0.4 | 0.9 |

| Id | Kind | Class | Slots or sides | Mass kg | Cells | Layer, rigid | Tier | Tags |
|---|---|---|---|---|---|---|---|---|
| carrier.heavy | Carrier | - | front, back, left, right | 1.5 | 3x3 | Outer, yes | 2.6 | mil |
| carrier.light | Carrier | - | front, back | 0.9 | 3x3 | Outer, yes | 1.6 | mil |
| helmet.heavy | Helmet | helmet_iiia | - | 2.4 | 2x2 | Outer, yes | 2.2 | mil |
| helmet.light | Helmet | helmet_iiia | - | 1.2 | 2x2 | Outer, yes | 1.2 | mil,police |
| insert.ceramic_c3 | Insert | plate_c3 | - | 2.1 | 2x2 | plate only | 2.6 | mil |
| insert.polymer_c2 | Insert | plate_c2 | - | 1.2 | 2x2 | plate only | 1.6 | mil,police |
| insert.steel_c3 | Insert | plate_steel | - | 3.4 | 2x2 | plate only | 1.8 | mil |
| soft.vest | Soft | soft_iiia | front, back, left, right | 2.6 | 3x3 | Normal, no | 1.2 | mil,police |
| insert.aramid_soft | Insert | soft_iiia | - | 0.9 | 2x2 | plate only | 0.8 | police,civ |
| soft.iia_concealable | Soft | soft_iia | front, back | 1.4 | 3x3 | Normal, no | 0.6 | police,civ |
| soft.patrol_iiia | Soft | soft_iiia | front, back | 2.4 | 3x3 | Normal, no | 1.6 | police,mil |
| soft.tactical_iiia | Soft | soft_iiia | front, back | 3 | 3x3 | Normal, no | 2 | mil |
| soft.flak | Soft | soft_flak | front, back | 3.6 | 3x3 | Normal, no | 0.3 | old,mil |
| carrier.recon | Carrier | - | front, back | 0.7 | 3x3 | Outer, yes | 2.4 | mil |
| carrier.lowvis | Carrier | - | front, back | 0.6 | 3x3 | Outer, yes | 2 | police,mil |
| carrier.modular | Carrier | - | front, back, left, right | 1.8 | 3x3 | Outer, yes | 3.2 | mil |
| insert.ceramic_c4 | Insert | plate_c4 | - | 3.1 | 2x2 | Outer, no | 3.6 | mil |
| insert.ceramic_c3_light | Insert | plate_c3 | - | 2.2 | 2x2 | Outer, no | 3 | mil |
| insert.steel_ar500 | Insert | plate_steel | - | 3.9 | 2x2 | Outer, no | 1.2 | mil,old |
| insert.composite_c3 | Insert | plate_c3 | - | 2.5 | 2x2 | Outer, no | 2.8 | mil |
| insert.poly_light | Insert | plate_c2 | - | 1 | 2x2 | Outer, no | 2 | mil |
| helmet.bump | Helmet | helmet_bump | - | 0.7 | 2x2 | Outer, yes | 0.6 | police,civ,mil |
| helmet.highcut | Helmet | helmet_iiia | - | 1.4 | 2x2 | Outer, yes | 2.6 | mil |
| helmet.steel_old | Helmet | helmet_old | - | 1.3 | 2x2 | Outer, yes | 0.2 | old,mil |
| helmet.polymer | Helmet | helmet_iiia | - | 1 | 2x2 | Outer, yes | 1.4 | police,mil |
| helmet.riot | Helmet | helmet_iiia | - | 1.8 | 2x2 | Outer, yes | 1.2 | police |
| mask.goggles | Mask | mask_light | front | 0.15 | 2x1 | Strapped, no | 0.6 | mil,police |
| mask.halfmask | Mask | mask_iiia | front | 0.5 | 2x1 | Strapped, no | 2 | mil |
| mask.fullmask | Mask | mask_iiia | front | 1.2 | 2x1 | Strapped, no | 3.2 | mil |
| mask.faceshield | Mask | mask_light | front | 0.7 | 2x1 | Strapped, no | 1 | police |
| helmet.heavy_mk2 | Helmet | helmet_rifle | - | 2.6 | 2x2 | Outer, yes | 3.4 | mil |
| soft.iiia_plus | Soft | soft_iiia | front, back | 3.8 | 3x3 | Normal, no | 2.4 | mil |
| insert.side_c3 | Insert | plate_c3 | - | 0.9 | 2x2 | Outer, no | 3 | mil |
| carrier.police | Carrier | - | front, back | 1.2 | 3x3 | Outer, yes | 1.8 | police |

### Containers (25, plus 15 garments with pockets)

Rig 12, Backpack 8, Loot 4, Case 1. Rigs sit on the belt layer, packs on the strapped layer, so one of each can be worn. No kind list means anything fits. Ammo can and weapons crate are never placed: reference: not shipped.

| Id | Kind | Compartments | Cells inside | Mass kg | Own cells | Tier | Tags |
|---|---|---|---|---|---|---|---|
| container.ammo_can | Case | cartridges 3x2 (ammunition) | 6 | 0.9 | 2x1 | 1 | - |
| container.cabinet | Loot | shelf 6x3 (medical/utility/container) | 18 | 12 | 4x3 | 1 | - |
| container.crate | Loot | contents 8x6 | 48 | 9 | 6x4 | 1 | - |
| container.locker | Loot | shelves 6x8 | 48 | 20 | 4x6 | 1 | - |
| container.weapons_crate | Loot | rack 12x6 (weapon/magazine/ammunition) | 72 | 14 | 8x4 | 1 | - |
| pack.large | Backpack | main 7x6; outer 4x2 | 50 | 1.6 | 4x4 | 1.6 | mil |
| pack.small | Backpack | main 5x5 | 25 | 0.8 | 3x3 | 0.8 | mil,civ |
| rig.heavy | Rig | mag pouch A 1x2 (magazine); mag pouch B 1x2 (magazine); mag pouch C 2x2 (magazine); utility 3x2 (medical/grenade/utility/ammunition); admin 2x1 | 16 | 1.1 | 3x3 | 2.2 | mil |
| rig.light | Rig | mag pouch A 1x2 (magazine); mag pouch B 1x2 (magazine); utility 2x2 (medical/grenade/utility/ammunition) | 8 | 0.6 | 3x2 | 1 | mil,old |
| rig.belt_kit | Rig | mag A 1x2 (magazine); mag B 1x2 (magazine); med 1x2 (medical/grenade/utility/ammunition) | 6 | 0.5 | 3x2 | 0.6 | mil,old |
| rig.duty_belt | Rig | mag 2x1 (magazine); utility 2x1 (medical/grenade/utility/ammunition) | 4 | 0.7 | 3x2 | 0.6 | police |
| rig.bandolier | Rig | loops 4x1 | 4 | 0.4 | 3x2 | 0.2 | old,civ |
| rig.chest_mini | Rig | mags 4x2 (magazine); admin 2x1 | 10 | 0.45 | 3x2 | 2 | mil |
| rig.vest_rig | Rig | mags 6x2 (magazine); utility 3x2 (medical/grenade/utility/ammunition); admin 2x1 | 20 | 1.3 | 3x2 | 2.4 | mil |
| rig.dropleg | Rig | mags 3x1 (magazine); utility 1x2 (medical/grenade/utility/ammunition) | 5 | 0.5 | 3x2 | 1.6 | mil,police |
| rig.grenadier | Rig | grenades 4x2 (grenade); mags 2x2 (magazine) | 12 | 0.9 | 3x2 | 2.8 | mil |
| rig.heavy_mg | Rig | belts 3x2 (magazine); utility 3x2 (medical/grenade/utility/ammunition) | 12 | 1.5 | 3x2 | 2.6 | mil |
| rig.fanny | Rig | pouch 2x2 | 4 | 0.25 | 3x2 | 0 | civ,old |
| rig.toolbelt | Rig | pouch 3x2 | 6 | 0.6 | 3x2 | 0 | work |
| pack.assault | Backpack | main 6x6 | 36 | 1.1 | 3x3 | 2.2 | mil |
| pack.day | Backpack | main 4x5 | 20 | 0.6 | 3x3 | 0.4 | civ |
| pack.sling | Backpack | main 3x4 | 12 | 0.5 | 3x3 | 0.8 | civ,police |
| pack.duffel | Backpack | main 7x4 | 28 | 1.2 | 3x3 | 0.8 | civ,old |
| pack.frame | Backpack | main 8x7 | 56 | 2.4 | 3x3 | 1.2 | mil,old |
| pack.courier | Backpack | main 4x3 | 12 | 0.5 | 3x3 | 0.2 | civ,work |

### Medical (8)

| Id | Treatment | Use s | Percent a use | Uses | Mass kg | Cells | Tier |
|---|---|---|---|---|---|---|---|
| med.bandage | Dressing | 1 | 33.333 | 4 | 0.06 | 1x1 | 1 |
| med.medkit | Medkit | 1 | 30 | 4 | 0.4 | 2x2 | 1 |
| med.tourniquet | Tourniquet | 4 | whole item | 1 | 0.09 | 1x1 | 1 |
| med.hemostatic | Hemostatic | 1 | 37.5 | 3 | 0.04 | 1x1 | 1 |
| med.gauze_roll | Dressing | 1.2 | 27 | 4 | 0.05 | 1x1 | 0 |
| med.field_dressing | Dressing | 1 | 36 | 3 | 0.15 | 1x1 | 1.2 |
| med.hemostat_gauze | Hemostatic | 1.5 | 75 | 2 | 0.1 | 1x1 | 2.8 |
| med.medkit_large | Medkit | 1.2 | 24 | 5 | 0.9 | 2x2 | 2.4 |

The `gauze_ml` figure is not used by play.

### Grenades (5)

| Id | Kind | Fuse s | TNT kg | Casing kg | Fragment driver m/s | Mass kg | Tier |
|---|---|---|---|---|---|---|---|
| grenade.frag | Frag | 3.5 | 0.25 | 0.18 | 2700 | 0.4 | 1.2 |
| grenade.smoke | Smoke | 2 | 0 | 0 | 0 | 0.45 | 1.5 |
| grenade.mini | Frag | 3 | 0.12 | 0.1 | 2700 | 0.25 | 2 |
| grenade.egg | Frag | 4 | 0.2 | 0.22 | 2200 | 0.4 | 0.3 |
| grenade.stick | Frag | 5 | 0.18 | 0.12 | 2000 | 0.6 | 0.1 |

Fragments: 0.06 hp per joule, at most 800 thrown. Throw arc 35 degrees, at most 17 m/s. Smoke lasts 28 s, radius 3.4 m.

### Attachments (33)

Muzzle 7, Optic 5, Barrel 4, Stock 4, Mount 3, Grip 3, Handguard 3, Part 2, Utility 2. Every part also adds its mass.

| Id | Category | Mounts on | Calibre | Play effect | Offers | Mass kg | Tier | Can a kit draw it |
|---|---|---|---|---|---|---|---|---|
| ak_rail_adapter | Mount | ak_side | any | none | rail_top | 0.18 | 1.4 | no |
| angled_grip | Grip | rail_bottom | any | sway 0.90, recoil 0.86 | - | 0.09 | 1.4 | yes |
| barrel_lmg | Barrel | barrel_lmg | 7.62x51 | barrel +40 cm | - | 1.9 | 1 | as default |
| bcg_556 | Part | bcg_556 | any | none | - | 0.32 | 1 | as default |
| bipod | Grip | rail_bottom | any | crouched and still: sway 0.68, recoil 0.60 | - | 0.38 | 1.4 | yes |
| bolt_ak | Part | bolt_ak | any | none | - | 0.38 | 1 | as default |
| compensator_556 | Muzzle | thread_556 | 5.56x45 | gas recoil 0.75; +3 dB, flash 1.25; tip +6 cm | - | 0.11 | 1.4 | yes |
| fixed_stock_ar | Stock | stock_ar | any | length +14 cm | - | 0.3 | 1 | yes |
| flash_hider_ak | Muzzle | thread_762_ak | 7.62x39 | gas recoil 0.94; flash 0.45; tip +6 cm | - | 0.12 | 1.4 | yes |
| flashlight | Utility | rail_side | any | none (inert) | - | 0.13 | 1.4 | yes |
| folding_stock_ak | Stock | stock_ak | any | length +23 cm | - | 0.36 | 1 | yes |
| folding_stock_ar | Stock | stock_ar | any | length +12 cm | - | 0.34 | 1 | yes |
| handguard_556_plain | Handguard | handguard_556 | any | none | - | 0.15 | 1 | as default |
| handguard_556_rail | Handguard | handguard_556 | any | none | rail_bottom, rail_side, rail_side, rail_side | 0.26 | 1 | as default |
| handguard_ak_rail | Handguard | handguard_ak | any | none | rail_bottom | 0.28 | 1 | as default |
| holo | Optic | rail_top | any | sway 0.86 | reflex_rear | 0.26 | 1.8 | no |
| laser | Utility | rail_side | any | sway 0.88, aim dot | - | 0.09 | 1.4 | yes |
| long_barrel_556 | Barrel | barrel_556 | 5.56x45 | barrel +40 cm; length +13 cm | - | 0.95 | 1 | yes |
| magnifier_3x | Optic | reflex_rear | any | none (inert) | - | 0.3 | 3.2 | no |
| micro_dot | Optic | micro_rail | any | sway 0.86 | - | 0.06 | 1.4 | no |
| pistol_plate | Mount | pistol_plate | any | none | micro_rail | 0.04 | 1.4 | no |
| offset_mount | Mount | rail_side | any | none | micro_rail | 0.05 | 1.4 | no |
| red_dot | Optic | rail_top | any | sway 0.86 | reflex_rear | 0.12 | 1.8 | no |
| scope_4x | Optic | rail_top | any | sway 0.74 | - | 0.52 | 3.2 | yes |
| short_barrel_556 | Barrel | barrel_556 | 5.56x45 | barrel +15 cm; length -12 cm; excludes suppressor_556 | - | 0.52 | 1 | yes |
| smg_stock | Stock | stock_smg | any | length +20 cm | - | 0.2 | 1 | yes |
| standard_barrel_556 | Barrel | barrel_556 | 5.56x45 | barrel +27 cm | - | 0.7 | 1 | as default |
| suppressor_556 | Muzzle | thread_556 | 5.56x45 | gas recoil 0.9; suppressed; tip +17 cm; excludes short_barrel_556 | - | 0.48 | 2.6 | yes |
| suppressor_762 | Muzzle | thread_762 | 7.62x51 | gas recoil 0.88; suppressed; tip +20 cm | - | 0.62 | 2.6 | yes |
| suppressor_9 | Muzzle | thread_9 | 9x19 | gas recoil 0.9; suppressed; tip +18 cm | - | 0.35 | 2.6 | yes |
| vertical_grip | Grip | rail_bottom | any | sway 0.90, recoil 0.86 | - | 0.11 | 1.4 | yes |
| suppressor_45 | Muzzle | thread_45 | .45 | gas recoil 0.85; suppressed; tip +16 cm | - | 0.3 | 2 | yes |
| compensator_762 | Muzzle | thread_762 | 7.62x51 | gas recoil 0.8; +3 dB, flash 1.25; tip +6 cm | - | 0.15 | 2 | yes |

Parts marked "no" come only from journey loot (red dot, holo) or never appear in play: magnifier, micro dot, pistol plate, offset mount, AK rail adapter.

### Clothing (77) and armbands (4)

By layer: Normal 52, Outer 13, Skin 8, Strapped 4. By pattern: Plain 30, Camouflage 21, Knit 7, Leather 7, Nylon 5, Check 4, Denim 3. Clothes give no protection. They matter for pockets, mass, looks and layer clashes.

| Covers | Layer | Pockets | Mass kg | Count | Items |
|---|---|---|---|---|---|
| arms and head | Strapped | none | 0.02 | 4 | armband_blue, armband_red, armband_yellow, armband_white |
| feet | Normal | none | 1.6 | 1 | combat_boots |
| feet | Normal | none | 1.3 | 1 | hiking_boots |
| feet | Normal | none | 0.8 | 1 | trainers |
| feet | Normal | none | 0.5 | 1 | dress_shoes |
| feet | Normal | none | 0.9 | 1 | work_boots |
| hands | Normal | none | 0.15 | 2 | combat_gloves, work_gloves_y |
| hands | Normal | none | 0.3 | 1 | work_gloves |
| hands | Skin | none | 0.05 | 1 | liner_gloves |
| head | Normal | none | 0.1 | 2 | cap, ball_cap |
| head | Normal | none | 0.4 | 1 | hardhat |
| head | Normal | none | 0.2 | 1 | shemagh |
| head | Outer | none | 0.12 | 1 | boonie |
| head | Skin | none | 0.08 | 1 | beanie |
| legs | Normal | front left 1x1; front right 1x1; back left 1x1; back right 1x1 | 0.8 | 1 | jeans |
| legs | Normal | front left 1x1; front right 1x1; left cargo 1x2; right cargo 1x2; back left 1x2 | 0.7 | 1 | cargo_trousers |
| legs | Normal | front left 1x1; front right 1x1; left thigh 1x2; right thigh 1x2 | 0.6 | 4 | combat_trousers_coyote, combat_trousers_woodland, combat_trousers_urban, combat_trousers_desert |
| legs | Normal | none | 0.6 | 8 | fatigues_woodland, fatigues_desert, fatigues_urban, fatigues_tiger (tier 1.2), fatigues_snow, fatigues_multi (tier 2), work_trousers, jeans_black |
| legs | Normal | none | 0.4 | 4 | suit_trousers, slacks_khaki, police_trousers, track_pants |
| legs | Normal | none | 0.5 | 1 | tactical_trousers_black |
| legs | Skin | none | 0.25 | 1 | long_johns |
| torso | Normal | none | 0.2 | 2 | polo_white, polo_navy |
| torso | Outer | none | 0.2 | 1 | hivis_vest |
| torso | Outer | none | 0.4 | 1 | vest_tan |
| torso | Skin | none | 0.15 | 4 | tshirt_olive, tshirt_black, tshirt_white, tshirt_coyote |
| torso, arms | Normal | left sleeve 1x1; right sleeve 1x1 | 0.4 | 1 | combat_shirt |
| torso, arms | Normal | chest 1x1 | 0.35 | 1 | flannel_shirt |
| torso, arms | Normal | none | 0.45 | 6 | combat_shirt_woodland, combat_shirt_desert, combat_shirt_urban, combat_shirt_tiger (tier 1.2), combat_shirt_snow, combat_shirt_multi (tier 2) |
| torso, arms | Normal | none | 0.4 | 4 | flannel_red, flannel_green, track_top, tactical_black |
| torso, arms | Normal | none | 0.3 | 3 | dress_shirt, police_shirt, shirt_stripes |
| torso, arms | Normal | none | 0.6 | 2 | black_hoodie, grey_hoodie |
| torso, arms | Outer | upper left 1x2; upper right 1x2; lower left 1x2; lower right 1x2 | 1.1 | 4 | field_jacket_coyote, field_jacket_woodland, field_jacket_urban, field_jacket_ranger |
| torso, arms | Outer | pouch 2x1 | 0.6 | 1 | hoodie |
| torso, arms | Outer | left 1x2; right 1x2 | 0.7 | 1 | softshell |
| torso, arms | Outer | left 1x1; right 1x1 | 0.4 | 1 | rain_jacket |
| torso, arms | Outer | none | 0.8 | 1 | suit_jacket |
| torso, arms | Outer | none | 0.9 | 1 | denim_jacket |
| torso, arms | Outer | none | 1.1 | 1 | leather_jacket |
| torso, arms | Skin | none | 0.25 | 1 | thermal_top |
| torso, arms, legs | Normal | none | 0.8 | 2 | coverall_orange, coverall_blue |

All are tier 1 unless shown. The four `clothing.armband_*` entries are leftovers no kit can draw: reference: not shipped. The live armbands are `armband.blue`, `armband.white`, `armband.red`, `armband.yellow`: 0.02 kg, 1x1, layer Band, arms only.

### Provisions (3), salvage (11), map (1), utility (1), furniture (2)

| Id | What it does | Mass kg | Cells |
|---|---|---|---|
| provision.water | water: 4 portions, 4 h each, 90 steps, empty 0.06 kg | 1.06 | 2x1 |
| provision.trail_mix | food: 4 portions, 6 h each, 180 steps, empty 0.02 kg | 0.42 | 1x1 |
| provision.canned | food: 2 portions, 3 h each, 180 steps, empty 0.06 kg | 0.46 | 1x1 |
| salvage.battery | nothing | 0.14 | 1x1 |
| salvage.phone.low | up to 2 old texts | 0.18 | 1x1 |
| salvage.phone.half | up to 3 old texts | 0.18 | 1x1 |
| salvage.phone.full | up to 4 old texts | 0.18 | 1x1 |
| salvage.bat | melee weight and reach | 1 | 4x1 |
| salvage.iron | melee weight and reach | 1.8 | 3x1 |
| campaign.insulin | journey objective item | 0.9 | 1x1 |
| campaign.antibiotics | journey objective item | 0.7 | 1x1 |
| campaign.filter | journey objective item | 1.1 | 1x1 |
| campaign.radio | journey objective item | 1.4 | 1x1 |
| campaign.pass | journey objective item | 0.02 | 1x1 |
| atlas.street_map | paper map with 48 marks | 0.06 | 1x1 |
| utility.ear_pro | worn on head, belt layer: no ringing from shots | 0.25 | 1x1 |
| furniture.stool | reference: not shipped | 4 | not carried |
| furniture.bed | reference: not shipped | 32 | not carried |

### Props (42)

Static cover and dressing. Rounds act on the material. Shell means hollow sheet. Tree and stall block a smaller footprint than they show.

| Prop | Size m | Height m | Main material | Notes |
|---|---|---|---|---|
| crate | 1 x 1 | 1 | wood | searchable in Ten Days, 20 mm boards |
| barrel | round 0.585 | 0.9 | mild steel | holds diesel, can blow up |
| drum | round 0.585 | 0.9 | mild steel | - |
| wreck | 4.5 x 1.8 | 1.5 | mild steel | burnt shell |
| barrier | 2 x 0.6 | 0.8 | concrete | - |
| tree | round 2.4 | 3.7 | wood | blocks 0.45 x 0.45 only |
| hay_bale | round 1.5 | 1.5 | hay | - |
| tractor | 3.2 x 1.8 | 2.3 | mild steel | - |
| desk | 1.4 x 0.7 | 0.76 | wood | - |
| chair | 0.5 x 0.5 | 0.95 | plastic | - |
| copier | 0.8 x 0.6 | 1.15 | plastic | - |
| plant | round 0.6 | 1.3 | hedge | - |
| reception | 2.4 x 0.8 | 1.1 | wood | - |
| meeting_table | 2.6 x 1.2 | 0.76 | wood | - |
| filing | 0.5 x 0.6 | 1.3 | mild steel | searchable in Ten Days |
| sofa | 2 x 0.9 | 0.85 | upholstery | - |
| armchair | 0.85 x 0.85 | 0.85 | upholstery | - |
| coffee_table | 1.1 x 0.6 | 0.42 | wood | - |
| tv_unit | 1.6 x 0.45 | 1.1 | wood | - |
| bookshelf | 1 x 0.35 | 1.9 | wood | - |
| dining_table | 1.6 x 0.9 | 0.76 | wood | - |
| counter | 2.2 x 0.6 | 0.92 | wood | - |
| fridge | 0.7 x 0.7 | 1.8 | plastic | - |
| stove | 0.6 x 0.6 | 0.92 | mild steel | - |
| bed | 2 x 1.5 | 0.6 | upholstery | - |
| single_bed | 2 x 0.9 | 0.6 | upholstery | - |
| wardrobe | 1.4 x 0.6 | 2 | wood | searchable in Ten Days |
| nightstand | 0.5 x 0.45 | 0.6 | wood | - |
| bathtub | 1.7 x 0.75 | 0.58 | plastic | - |
| toilet | 0.42 x 0.65 | 0.8 | plastic | - |
| sink | 0.55 x 0.45 | 0.88 | plastic | - |
| car | 4.3 x 1.8 | 1.5 | mild steel | petrol tank, engine block, glass |
| lorry | 6.4 x 2.3 | 2.6 | mild steel | diesel tank, engine block |
| forklift | 2.3 x 1.2 | 2.1 | plastic | - |
| rack | 2.4 x 0.9 | 2.5 | mild steel | cardboard boxes on shelves |
| pallet | 1.2 x 1 | 1.1 | wood | - |
| container | 6.1 x 2.44 | 2.5 | mild steel | - |
| stall | 2.8 x 2.2 | 2.5 | wood | blocks 2.4 x 0.9 only |
| shop_shelf | 1.6 x 0.45 | 1.7 | wood | - |
| shop_counter | 1.6 x 0.6 | 0.95 | wood | - |
| lockers | 1.2 x 0.5 | 1.9 | mild steel | searchable in Ten Days |
| bunk | 2 x 0.9 | 1.5 | upholstery | - |

### Models (44)

- Body parts 9: head, torso, pelvis, upper_arm, forearm, hand, thigh, shin, foot.
- Guns 14: pistol, revolver, smg, carbine, rifle, battle, dmr, bolt, bolt_scoped, shotgun, sawn_off, lmg, belt_lmg, bullpup.
- Gun parts 4: dot, scope, foregrip, suppressor.
- Head wear 10: cap, beanie, boonie, hardhat, helmet, helmet_highcut, helmet_riot, mask, goggles, faceshield.
- Torso wear 4: soft_vest, plate_carrier, rig, pack.
- Other 3: armband, grenade, medical.

Looks: militia, guard, worker, breacher, smg_rusher, marksman, operator, rifleman, pistol_rusher, heavy.

### Sounds (63 families, 158 clips, 7 beds)

| Group | Families | Clips |
|---|---|---|
| Shot reports | 9 | 54 |
| Suppressed reports | 2 | 12 |
| Blasts and smoke | 3 | 3 |
| Bullet strikes: metal, glass, wood, stone | 4 | 12 |
| Body and armour: thud, flesh, hurt, plate, vest, fall, drag | 7 | 7 |
| Footsteps: 7 surfaces | 7 | 21 |
| Handling: magazine out, in, round, shell, 5 actions, selector, dry fire, pin, bandage, tourniquet | 14 | 14 |
| Doors | 2 | 2 |
| Shouts | 3 | 6 |
| Breaks: glass, wood, plaster, masonry, metal, soft | 6 | 14 |
| Passing rounds: crack, whiz, ricochet | 3 | 7 |
| Cases: hard floor, soft floor, hull | 3 | 6 |

Beds: rain, wind, room tone, lamp hum, heartbeat, breath, ear ringing. Clip lengths run from 0.065 s (flesh tick) to 1.85 s (far blast). Shot lengths 0.18 to 0.40 s.

## Contradictions

| # | Document or comment says | Code does | Evidence |
|---|---|---|---|
| 1 | STATUS lists lights, weather and smoke as "not yet". | All three ship. | `STATUS.md:49`, `crates/draw/src/bricks.rs:1422`, `crates/sim/src/world.rs:442` |
| 2 | Throw notes say a smoke grenade makes no smoke, and the loadout notes say "no smoke yet". | Smoke works and blocks sight. Kits still skip it because of the old note. | `crates/sim/src/weapon/throw.rs:1`, `:520`, `crates/sim/src/loadout/mod.rs:225` |
| 3 | Smoke data burns 70 s. | Life is clamped to 28 s. | `assets/data/items/grenades.ron:120`, `crates/sim/src/weapon/throw.rs:521` |
| 4 | The design page fixes one starter kit. | The player's kit is random per seed. Ten Days uses a survivor kit. | `docs/design.md:52`, `assets/data/kits.ron:12` |
| 5 | The design page describes 3 to 5 rooms. | Quick play has 2 or 3 sites. | `docs/design.md:8`, `assets/data/gunfight.ron:14` |
| 6 | The design page says the screen never reddens at its edges, and STATUS says no screen effects. | Blood loss draws a dark red tunnel edge unless steady camera is on. | `docs/design.md:128`, `src/hud.rs:71` |
| 7 | Loadout notes call an optic the likeliest part. | Red dot and holographic sights offer a socket, so they are never drawn. Only a tier 3.2 scope can be. | `crates/sim/src/loadout/mod.rs:656`, `:670` |
| 8 | Optics carry magnification and field of view, and the parity list has aiming through sights. | No zoom or lens. Optics only steady aim. | `docs/parity.md:66`, `crates/sim/src/weapon/mod.rs:180` |
| 9 | Weapon light, magnifier, bipod toggle and folding stocks have controls and toggle times. | Those fields are never read. The torch is a free ability of every person. | `assets/data/items/attachments.ron:398`, `crates/sim/src/content/items.rs:458` |
| 10 | World design: same needs in every kind of play, warnings in short rounds too. | Quick play has them. The default Ten Days switches needs off. | `docs/world-design.md:22`, `docs/ten-days-out.md:89`, `crates/sim/src/campaign/stage.rs:294` |
| 11 | Residents' notes describe a neighbour with a routine and trades. | Never created outside tests. | `crates/sim/src/residents.rs:1185` |
| 12 | Home notes say to call furnishing once after the grid is built. | No caller. Beds and stools never appear. | `crates/sim/src/home.rs:269` |
| 13 | Utilities notes say called once after placement. | Only a save test calls it. The test says fresh maps never have one. | `src/store.rs:936`, `crates/sim/src/utilities.rs:216` |
| 14 | World design: rain wets clothes, cold matters, garden, power, vehicles. | None ship. Temperature only affects spoilage. | `docs/world-design.md:73`, `crates/sim/src/utilities.rs:391` |
| 15 | Load comment excludes armour from carried mass. | Nothing is excluded. | `crates/sim/src/items/ops.rs:970` |
| 16 | Description comment says it counts armour voxels knocked out. | It shows hits taken. | `crates/draw/src/inventory.rs:1032` |
| 17 | Hover mass is described as the item's mass. | It ignores portions eaten and rounds inside. | `crates/draw/src/inventory.rs:1048` |
| 18 | The grid file says rotation comes later. | Rotation ships. | `crates/sim/src/items/grid.rs:1` |
| 19 | Semi, burst and auto are offered as different fire modes. | For the player, semi repeats while the button is held. Bots release. | `crates/sim/src/weapon/mod.rs:277` |
| 20 | Rewrite contract lists 6 events. | There are 15. | `docs/rewrite-contract.md:42`, `crates/sim/src/event.rs:24` |
| 21 | The docs index sends readers to campaign-status and execution-prompt. | Neither file is in the pinned tree. | `docs/README.md:9` |
| 22 | One sight rule for all eyes. | Muzzle, dust and blast clouds dim only the player's view. | `assets/shaders/bricks/pixel.wesl:117`, `crates/draw/src/effects.rs:571` |
| 23 | STATUS says 71 guns, 34 armour pieces, 77 clothes, 20 rigs and packs. | Counts match. Four of the 77 are old armbands that no kit can draw. | `STATUS.md:31`, `assets/data/items/clothing.ron:1` |
| 24 | Senses notes say everything is lit as a clear day until lights return. | Daylight, lamps and torches already change sight. | `assets/data/senses.ron:30`, `crates/sim/src/sight/mod.rs:200` |
| 25 | Spoilage warnings are written for the player. | Their only reader is never called, so food empties without notice. | `crates/sim/src/utilities.rs:327`, `:436` |
