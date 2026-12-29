// What each of the ten days may be. A row is one scenario:
//   title | place, as a card heads it | place, inside a sentence | ground |
//   shapes | asks
// A ground is sites joined by ">" (each one of the kinds split by "/"), or
// "@building". An ask is a goal, what is wanted, and the line said before it,
// split by ";", asks by "##". {out} is the journey's own way out.

const DAY = [
  `Garrison*|Fort Halstead military base|Fort Halstead|base>base|re|reach;the far side;The gates are chained and the armoury is not. Take what fits and get through.
Armoury*|Redstone ordnance base|Redstone ordnance base|base>base|re|reach;the perimeter road;Every rack in Redstone is unlocked, and every hut has someone counting them.##eliminate;the armoury officer;One officer holds the keys and the order to shoot. He keeps to the back yard.
Parade*|Alder Cross military base|Alder Cross base|base>base|re|reach;the main gate;The siren has not stopped for an hour. The main gate is across the square.##eliminate;the duty sergeant;The sergeant is calling the squads out by number. Yours has been crossed off.
Airbase*|Stane Field military base|Stane Field base|base>base|re|reach;the perimeter fence;Nothing has taken off since midnight, and the hangars are full of soldiers.##eliminate;the flight officer;The flight officer shut the field. He sits in the far bunker with the only map.
Motor pool*|Kestrel military base|Kestrel base|base>base|re|reach;the service road;The lorries have no fuel and the lanes between them have too many rifles.##eliminate;the motor captain;The motor captain sends out the patrols. No captain, no patrols.
Ordnance|Northgate military base|Northgate base|base>base|rea|reach;the outer gate;Crates to the roof, and people who would rather burn them than share.##eliminate;the depot major;The major has the back compound, a radio, and nobody left to report to.
Command*|Chalk Hill military base|Chalk Hill base|base>base|re|reach;the ridge track;The ridge is the only high ground without a sentry on it. Yet.##eliminate;the base commander;The commander gave the order this morning. He has dug in since.
Stockade*|Wickham military base|Wickham base|base>base|rea|reach;the tree line;The cells were opened from the inside. The trees are two walls away.`,
  `Crossing|The Ferrier district|the Ferrier district|cqb>market>office|re|reach;the far side;Three blocks still have roofs. Past them the shooting is somebody else's.
Bridge|Saltgate bridge|Saltgate bridge|bridge>market/terrace|re|reach;the far bank;The other bridges are in the river. This one has a queue and a gun on it.##eliminate;the bridge captain;The captain decides who crosses by looking at their shoes.
Checkpoint|The Harrow Road checkpoint|the Harrow Road checkpoint|roadblock>cells/cqb|rea|reach;the open road;The barrier is down for cars. Nobody has said what it means for people.##eliminate;the examiner;He reads each name aloud, then a door shuts.
Arcades|The Exchange arcades|the Exchange arcades|market>market>ruin/office|re|reach;the glass doors;Shops on both sides, a glass roof above, and most of it underfoot.
Sidings|Cutler's sidings|Cutler's sidings|railyard>terrace/works|rea|reach;the far fence;Between the wagons nobody can see far. That goes for both sides.##eliminate;the yardmaster;The yardmaster lets out wagons by the night and keeps the padlocks.
Old Town|Old Town, Marten Street|Marten Street|ruin>ruin>terrace/market|re|reach;the ring road;The shells took the upper floors. What is left is doorways, and people in them.
Precinct|The civic precinct|the civic precinct|office>ward/cells|rea|reach;the park gates;The lights are on in the precinct, so somebody is paying for them.##eliminate;the recruiter;He signs people up in the far building. No one has been turned away, or seen again.
Towpath|The canal at Weir End|the canal at Weir End|bridge>ruin/shelter>terrace|re|reach;the last lock;The towpath goes under every road they are watching. Someone else noticed.`,
  `Medicine|Carver Block|Carver Block|@carver|r|recover;insulin;A clinic was made of the top floor. One fridge up there is still humming.
Cold store|The meat market cellars|the meat market cellars|@coldstore|r|recover;insulin;The cellars never lost power. What is kept cold there now is not meat.
Wards|Saint Agnes infirmary|Saint Agnes|@infirmary|r|recover;antibiotics;The wards are empty. The dispensary upstairs was locked before anyone left.
Set|The college laboratories|the college laboratories|@laboratory|r|recover;radio;A voice was sending from the top floor each night at nine. Last night it did not.
Pharmacy|Bellwether's pharmacy|Bellwether's pharmacy|market>ward|rea|recover;antibiotics;The shelves went in the first week. The stockroom has a door behind a poster.##recover;insulin;A car battery keeps one fridge going. Somebody walks in to change it.
Aid|The aid convoy, Mill Hill|the aid convoy on Mill Hill|roadblock>camp/shelter|rea|recover;filter;The convoy was carrying clean water for a town. It got as far as the hill.##recover;antibiotics;The last lorry had a red cross on it. They unloaded that one first.
Waterworks|Saltern waterworks|the waterworks|works>bridge/marsh|rea|recover;filter;Every well on the way is foul. The crews here kept their own filters.
Surgery|The surgery at Marsh End|the surgery at Marsh End|terrace/shelter>farmhouse|rea|recover;insulin;The vet had insulin for dogs. It works the same if you count carefully.##recover;antibiotics;The vet's stock is meant for cattle. Nobody left will argue about the dose.
Listeners|The listening post, Cope Hill|the post on Cope Hill|woods>cells/compound|rea|recover;radio;The mast on the hill still turns. There is a spare set under it.`,
  `Market|Corn Hall market|Corn Hall market|market>cqb/ruin|rea|clear;;The stalls sell nothing now. The people behind them stop everyone who passes.##eliminate;the toll keeper;One man sets the price of the street, and it went up this morning.
Yard|The drill yard|the drill yard|cqb>cqb|rea|clear;;They built plywood rooms to practise in. Now they live in them.##recover;pass;A pass for {out} went into the yard and its owner did not come out.
Tower|The Meridian building|the Meridian building|@tower|r|recover;pass;Papers for {out} were signed on the top floor. One is still in the tray.
Headquarters|Police headquarters, Union Square|police headquarters|office>cells|rea|clear;;The garrison took the building and left the cells as they found them.##eliminate;the inspector;The police went home. The inspector had nowhere better to be.
Press|The Courier print works|the Courier print works|works>market/office|rea|eliminate;the printer;He prints the wanted posters. The one on the press has no beard yet, but it is close.##recover;pass;Passes for {out} were printed here, and one proof came out perfect.
Tram sheds|The tram sheds, Albion Road|the tram sheds|railyard>cqb/shelter|rea|clear;;One lit road runs through the sheds. Everyone armed has moved in beside it.##reach;Albion Road;Four streets long under one roof. It beats walking round in the open.
Close|The cathedral close|the cathedral close|ruin>ruin/farmhouse|rea|reach;the gatehouse;The wall round the close has a hole on each side. Go in by one, out by the other.##eliminate;the deacon;The bell rings whenever a stranger is on the road. The deacon has the rope.`,
  `Paper|District offices, Ferrier Street|the district offices|office>office|rea|recover;pass;Passes for {out} were stamped at these desks. One has no name on it.##eliminate;the registrar;The registrar kept a list of who lived where. He still finds it useful.
Flyover|The Orbital flyover|the flyover|bridge>roadblock|rea|reach;the slip road;It goes over the whole mess, and everyone below can see who is on it.##eliminate;the spotter;Nothing gets shot at up there until the spotter has lifted a hand.
Estate|The Larkhill estate|the Larkhill estate|terrace>terrace/shelter|rea|clear;;All the curtains are drawn. Some of them move.##eliminate;the landlord;He collects from every door on the estate. He is not after money.
School|Larch Road school|Larch Road school|ward/office>cqb/shelter|rea|clear;;There are bunks in the classrooms and a rifle on every coat hook.##recover;pass;Families waited here for {out}. One envelope was never collected.
Car park|The Ringway car park|the Ringway car park|@carpark|r|recover;pass;Whoever sells places on {out} does it from the control room, two levels down.
Garage|Number 9 bus garage|the bus garage|works>roadblock|rea|clear;;The garage sits across the last road out, and its doors open for no one.##eliminate;the dispatcher;Every patrol waits for a word from the dispatcher. Take away the word.
Stadium|The Vale Park stadium|the stadium|market>camp|rea|reach;the turnstiles;They counted people into the ground. The turnstiles only turn one way.##eliminate;the commissioner;There is a hut on the centre spot with a lamp that never goes out.`,
  `Open ground|The Harrow fields|the Harrow fields|open>open|rea|reach;the far gate;Two fields and not much to hide behind. The gate is on the far side.##eliminate;the watcher;Somebody out here keeps a tally of travellers on a fence post.
Farm|Sedge farm|Sedge farm|open>home/farmhouse|rea|clear;;There is one lane and the farm is on it. The smoke is from the kitchen.##recover;pass;The farmer drove for {out} until last week. His pass hangs by the door.
Woods|Hag Wood|Hag Wood|woods>woods|rea|reach;the edge of the wood;The road has eyes at both ends. The wood has them in the middle.##eliminate;the trapper;His wires are at ankle height, and he sits where he can hear them.
Causeway|The flood causeway|the flood causeway|marsh/open>bridge|rea|reach;dry land;The valley is a lake now, with one strip of road above it.##clear;;Men stand on the only dry road, and the water on both sides is deep.
Orchard|Pell orchard|Pell orchard|woods>farmhouse|rea|eliminate;the steward;The steward has pickers and a rifle, and the pickers never leave.##clear;;Shots have come from the apple rows for three days.
Deserters|The deserters' camp, Long Barrow|the camp at Long Barrow|open/woods>camp|rea|clear;;They walked out on the garrison and took its rifles. The road runs past their fires.##eliminate;the corporal;They voted for a corporal, and the farms nearby began to burn.
Priory|Wenlow priory|Wenlow priory|ruin>open/marsh|rea|reach;the valley road;The priory fell down four hundred years ago. It is still the best wall for miles.##eliminate;the preacher;He preaches at dusk with the door barred. The congregation is armed.`,
  `Camp|The quarry camp|the quarry camp|open/quarry>compound|rea|eliminate;the quartermaster;Food, boots, rounds: all of it is in one man's book.##reach;the track;The track goes right along the camp's wall. Go quietly along with it.
Moor|The relay station, Black Moor|the relay station|open>compound/cells|rea|clear;;The relay tells the garrison who is out on the moor. It has just seen you.##recover;pass;The crew kept passes for {out} in case they had to run. One did not run.
Marsh|Gannet marsh|Gannet marsh|marsh>marsh|rea|reach;firm ground;No walls out here. There is a ditch every so often, and you will want them.##eliminate;the wildfowler;He knows where the ground holds, and waits where it does.
Lodge|The shooting lodge, Ardle|the lodge at Ardle|woods>farmhouse/home|rea|eliminate;the gamekeeper;The season is open again at Ardle. Guests get two minutes.##recover;pass;An officer packed for {out} and left his papers on the bed.
Village|Nether Combe|Nether Combe|terrace>open/farmhouse|rea|clear;;Three houses, one lane, and none of the people who used to live here.##reach;the top of the lane;The lane climbs between lit windows. All of them face it.
Pit|Blackstone quarry|Blackstone quarry|quarry>quarry/works|rea|clear;;The quarry is the way through the hill, and it has been dug in twice.##eliminate;the blaster;He has shut two roads with one box of charges. There is half a box left.
Airfield|The gliding club, Marl Down|the gliding club|open>warehouse|rea|reach;the perimeter road;Mown grass in every direction, and a hangar looking over all of it.##recover;pass;Officials flew from here in spring. One pass for {out} is still in the hangar.`,
  `Depot|The rail depot|the rail depot|warehouse>warehouse|rea|recover;pass;Train crews carried papers for {out}. The depot office kept copies.##clear;;Two sheds face each other over the line, and nobody crosses it for fun.
Station|Number 2 pumping station|the pumping station|compound>warehouse/works|rea|eliminate;the foreman;The foreman sells the water by the cup, and the road with it.##clear;;The wall round the pumps is good. So are the people on it.
Timber|Holm timber yard|the timber yard|woods>railyard|rea|clear;;The saws run all night. It is not for the timber.##reach;the log road;The stacks make long straight lanes. Long straight lanes suit rifles.
Power|Thornley power station|the power station|works>compound|rea|eliminate;the engineer;He keeps one thing running, and that is the searchlights.##reach;the cooling ponds;The only lit place for miles, and the way on runs through the middle.
Refinery|The Calder refinery|the refinery|works>works|rea|clear;;The garrison's lorries all fill up here, and it is guarded like it.##eliminate;the chemist;What he makes now is not fuel, and he tests it on whoever is brought in.
Containers|The inland port|the inland port|railyard>railyard|rea|reach;the main gate;Streets of steel boxes. Some have curtains, some have bolts outside.##recover;pass;The port checked papers for {out} and forgot to hand one back.
Pithead|Number 4 pit|the pit|@pit|r|recover;pass;They are paid underground, in tins and passes. A place on {out} is top rate.`,
  `Works<river|The cement works|the cement works|warehouse/works>office|rea|reach;the river road;Everything here is grey, the men too. The river road starts behind them.##recover;pass;The works office signed for {out}. The drawer is still locked.
Locks<river|The Gorse lock gates|the lock gates|bridge>compound|rea|eliminate;the lock keeper;Not even {out} moves until the lock keeper turns the wheel.##clear;;The gates are the only way over the cut. They have been counting on it.
Boatyard<river|Ferris boatyard|the boatyard|works>marsh|rea|clear;;They burned every hull but one, and they are standing round that one.##eliminate;the chandler;He sells rope, and the names of anyone who asks about {out}.
Marshalling<rail|The marshalling yard|the marshalling yard|railyard>railyard|rea|clear;;No wheel turns on this line until the yard says so.##eliminate;the controller;He chooses what is coupled to {out}. He is thinking of adding guns.
Signals<rail|Hallam signal works|the signal works|warehouse>cells/cqb|rea|eliminate;the signalman;One lever holds {out} outside the junction until morning. He has it.##recover;pass;They checked the crews' papers for {out}, and held on to one.
Viaduct<rail|The Crane viaduct|the viaduct|bridge>railyard|rea|reach;the junction road;Eleven arches with a low wall each side. The line on it goes where you are going.##clear;;The far end has been held for a month, and they have used the time well.
Weighbridge<road|The customs weighbridge|the weighbridge|roadblock>warehouse|rea|clear;;Everything bound for the border is weighed here, and gets lighter.##recover;pass;A pass for {out} was taken as evidence. The shed is full of evidence.
Barracks<road|The frontier barracks|the frontier barracks|camp>cells/cqb|rea|eliminate;the provost;The provost goes through {out} himself, seat by seat, with a torch.##clear;;Half the beds are empty. The other half sleep in their boots.
Truck stop<road|The Ridge truck stop|the truck stop|market>roadblock|rea|reach;the frontier road;The drivers of {out} ate here. The road past the pumps is the one they took.##eliminate;the fixer;He sells seats on {out} that do not exist, then makes sure no one complains.
Fuel farm<air|The aviation fuel farm|the fuel farm|works>open/compound|rea|clear;;The tanks are half full, and without them {out} is a shed with wings.##eliminate;the bowser driver;He fills {out}, unless someone pays him not to. Someone has.
Radar<air|The radar huts, Stane Ridge|the radar huts|quarry>compound|rea|clear;;While that dish turns, nobody lands in secret.##recover;pass;The crew were promised seats on {out}. One of them left his in the hut.
Foundry|The Anvil Lane foundry|the foundry|works>works/warehouse|rea|eliminate;the armourer;He mends the rifles of the dead and sends them down the road ahead of you.##clear;;The furnace is lit, and nobody has gone home since it was.
Freight|The freight sheds, Dock Road|the freight sheds|railyard>warehouse|rea|clear;;Past the sheds there is no more cover. They have worked that out.##eliminate;the tallyman;He counts heads for the people holding {out}, and he is good at it.`,
  `The landing<river|Tannery reach|Tannery reach|open>warehouse>compound|re|reach;the boat;One boat, one plank, past the tannery. One other person knows the time.
Last lock<river|Gorse basin|Gorse basin|marsh>works>compound/camp|re|reach;the boat;A coal barge with its engine turning over. It has room for one more.
Fish quay<river|The fish quay, Staithe|the fish quay|market>railyard>bridge/compound|re|reach;the boat;One trawler has fuel. Somebody on the quay has seen it too.
Last train<rail|Hallam junction|Hallam junction|railyard>warehouse>camp/compound|re|reach;the train;It goes at dark, without lights and without a whistle.
The halt<rail|Black Moor halt|Black Moor halt|open/quarry>compound>railyard|re|reach;the train;The train slows at the halt. It will not stop.
Frontier<road|The Kite Pass frontier post|the frontier post|roadblock>compound>bridge/roadblock|re|reach;the convoy;Engines are running on the other side of the barrier. On this side there is one rifle.
Depot road<road|The relief depot, Ridge End|the relief depot|quarry/woods>camp>warehouse|re|reach;the convoy;The relief lorries carry people now. One of the guards wants his seat back.
Airstrip<air|Cold Harbour airstrip|the airstrip|open>warehouse>camp/compound|re|reach;the plane;One engine is turning. The second will wake whoever is still here.
Racecourse<air|Highmoor racecourse|the racecourse|market>compound>open|re|reach;the plane;The straight is just long enough, if the plane is light and nobody shoots at it.`,
];

export const WAYS = { river: 'the boat', rail: 'the train', road: 'the convoy', air: 'the plane' };
export const THINGS = {
  insulin: { name: 'the insulin', item: 'journey.insulin' }, antibiotics: { name: 'the antibiotics', item: 'journey.antibiotics' },
  filter: { name: 'the water filter', item: 'journey.filter' }, radio: { name: 'the field radio', item: 'journey.radio' },
  pass: { name: 'the transit pass', item: 'journey.pass' },
};

/** Buildings gone through storey by storey. Depths north and south of the corridor. */
export const BUILDINGS = {
  carver: { half: 23, north: 10, south: 10, bays: 4, storeys: [3, 3], down: false, fit: ['flats', 'wards'], last: 'CLINIC', light: ['evening through the stairwells', 'the clinic\'s lamps'] },
  infirmary: { half: 27, north: 10, south: 7, bays: 5, storeys: [2, 2], down: false, fit: ['wards', 'wards'], last: 'DISPENSARY', light: ['daylight through dust sheets', 'the dispensary\'s lamps'] },
  laboratory: { half: 18.5, north: 10, south: 10, bays: 3, storeys: [3, 3], down: false, fit: ['offices', 'wards'], last: 'LABORATORY', light: ['evening through the blinds', 'the laboratory\'s lamps'] },
  coldstore: { half: 20, north: 10, south: 6.5, bays: 3, storeys: [2, 3], down: true, fit: ['stores', 'stores'], last: 'COLD STORE', light: ['bulkhead lamps on the stairs', 'the cold store\'s lamps'] },
  tower: { half: 18.5, north: 9.5, south: 9.5, bays: 3, storeys: [3, 3], down: false, fit: ['offices', 'offices'], last: 'PASS OFFICE', light: ['grey light through the blinds', 'a lamp left on upstairs'] },
  carpark: { half: 25, north: 7, south: 10, bays: 4, storeys: [2, 2], down: true, fit: ['stores', 'offices'], last: 'CONTROL ROOM', light: ['emergency lamps', 'the control room\'s lamps'] },
  pit: { half: 29, north: 7, south: 7, bays: 5, storeys: [2, 3], down: true, fit: ['stores', 'offices'], last: 'PAY OFFICE', light: ['lamps along the gallery', 'the pay office\'s lamp'] },
};

const SHAPES = { r: 'row', e: 'elbow', a: 'abreast' };
const REGIONS = ['home', 'city', 'city', 'city', 'city', 'country', 'country', 'industry', 'industry', 'landing'];

export const POOLS = DAY.map((text, n) => text.split('\n').map((line) => {
  const [head, place, said, ground, shapes, asks] = line.split('|');
  const [title, toward] = head.replace('*', '').split('<');
  const building = ground.startsWith('@') ? ground.slice(1) : null;
  return {
    title, place, said, toward: toward ?? null, wakes: head.includes('*'), region: building ? 'block' : REGIONS[n], building,
    sites: building ? null : ground.split('>').map((s) => s.split('/')), shapes: [...shapes].map((s) => SHAPES[s]),
    asks: asks.split('##').map((a) => {
      const [goal, what, brief] = a.split(';');
      return { goal, what: goal === 'recover' ? THINGS[what].name : what, thing: goal === 'recover' ? what : null, brief };
    }),
  };
}));
