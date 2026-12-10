'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

// Evaluate the real campaign logic with an isolated DOM/storage; no WebGL is required.
const source = fs.readFileSync(path.join(__dirname, '../../main/resources/static/game.js'), 'utf8');
const sceneStart = source.indexOf('// Three.js scene');
assert.ok(sceneStart > 0, 'campaign logic boundary must exist');
const logic = source.slice(0, sceneStart).replace(/^import .*;\s*$/gm, '');
function campaign(saved) {
  const nodes = new Map();
  function element(id) {
    if (!nodes.has(id)) {
      const child = {textContent: ''};
      nodes.set(id, {textContent:'', innerHTML:'', style:{}, disabled:false, hidden:false,
        classList:{toggle(){}, add(){}, remove(){}}, querySelector(){return child;}, addEventListener(){}});
    }
    return nodes.get(id);
  }
  const storage = new Map();
  if (saved) storage.set('sin-seduction-campaign-v3', JSON.stringify(saved));
  const context = vm.createContext({document:{getElementById:element, querySelectorAll(){return []}},
    localStorage:{getItem:k=>storage.get(k) ?? null, setItem:(k,v)=>storage.set(k,v)},
    window:{dispatchEvent(){}}, CustomEvent:class {constructor(type, init){this.type=type;this.detail=init.detail;}},
    setTimeout(){return 1}, clearTimeout(){}, console});
  vm.runInContext(logic, context);
  vm.runInContext('function animateAttack(){} function animateCapture(){} function updateShipAppearance(){} function updatePlanetLabels(){}', context);
  return {run:code=>vm.runInContext(code,context), element, storage};
}

test('full energy permits a free cycle, even with zero credits, and advances production', () => {
  const c = campaign(); c.run('state.credits=0;state.energy=state.maxEnergy;render()');
  assert.equal(c.element('cycle-button').disabled, false);
  assert.match(c.element('cycle-button').textContent, /CERRAR CICLO/);
  c.run('nextCycle()');
  assert.equal(c.run('state.cycle'), 2); assert.equal(c.run('state.energy'), 8);
  assert.ok(c.run('state.credits') > 0); assert.ok(c.run('state.civResearch') > 0);
  assert.equal(JSON.parse(c.storage.get('sin-seduction-campaign-v3')).cycle, 2);
});

test('full energy and available credits still advances rather than charging for a useless refill', () => {
  const c = campaign(); c.run('state.credits=500;state.energy=state.maxEnergy;render()');
  assert.equal(c.element('cycle-button').disabled, false);
  assert.match(c.element('cycle-button').textContent, /CERRAR CICLO/);
  c.run('nextCycle()');
  assert.equal(c.run('state.cycle'), 2); assert.equal(c.run('state.energy'), 8);
  assert.ok(c.run('state.credits') > 500, 'cycle production adds credits');
});

test('real campaign operations: scouting reveals target and infiltration damages it and spends energy', () => {
  const c = campaign(); c.run("state.selected='mercury';state.energy=8;render();operation('scout')");
  assert.equal(c.run('state.worlds.mercury.scouted'), true);
  assert.equal(c.run('state.energy'), 7);
  const defense = c.run('state.worlds.mercury.defense');
  c.run("operation('infiltrate')");
  assert.equal(c.run('state.worlds.mercury.defense'), defense - 13);
  assert.equal(c.run('state.energy'), 6);
  assert.ok(c.run('state.xp') >= 38);
});

test('world selection changes active target and renders its civilization controls', () => {
  const c = campaign(); c.run("selectWorld('earth',false)");
  assert.equal(c.run('state.selected'), 'earth');
  assert.match(c.element('planet-name').textContent, /Tierra/);
  assert.equal(c.element('operation-buttons').hidden, true);
});

test('a partial-energy affordable recharge remains distinct from a free full-energy cycle', () => {
  const c = campaign(); c.run('state.credits=500;state.energy=2;render()');
  assert.equal(c.element('cycle-button').disabled, false);
  assert.match(c.element('cycle-button').textContent, /RECARGAR/);
  c.run('nextCycle()');
  assert.equal(c.run('state.cycle'), 1); assert.equal(c.run('state.energy'), 5);
  assert.equal(c.run('state.credits'), 405);
});

test('insufficient credits with partial energy permits recovery; zero hull can also recover', () => {
  for (const scenario of ['state.energy=1;state.hull=100', 'state.energy=8;state.hull=0']) {
    const c=campaign(); c.run(`state.credits=0;${scenario};render()`);
    assert.equal(c.element('cycle-button').disabled,false);
    assert.match(c.element('cycle-button').textContent,/CERRAR CICLO/);
    c.run('nextCycle()'); assert.equal(c.run('state.cycle'),2);
    assert.equal(c.run('state.energy'),8); assert.ok(c.run('state.hull')>0);
  }
});

test('normal recharge costs credits and does not advance cycle', () => {
  const c=campaign(); c.run('state.credits=200;state.energy=2;render()');
  assert.match(c.element('cycle-button').textContent,/RECARGAR/);
  c.run('nextCycle()'); assert.equal(c.run('state.energy'),5);
  assert.equal(c.run('state.credits'),105); assert.equal(c.run('state.cycle'),1);
  c.run('state.energy=8;state.credits=0;render()'); assert.equal(c.element('cycle-button').disabled,false);
  assert.match(c.element('cycle-button').textContent,/CERRAR CICLO/);
});

test('damage preview matches actual damage with arsenal technology', () => {
  for (const [action, expected, expression] of [['infiltrate',15,/Sabotaje −15/], ['assault',30,/Daño 30/]]) {
    const c=campaign(); c.run("state.selected='venus';state.worlds.mercury.owner='player';state.worlds.venus.scouted=true;state.technologies.arsenal=1;render()");
    assert.match(c.element(action==='infiltrate'?'op-infiltrate':'op-assault').querySelector('small').textContent,expression);
    c.run(`operation('${action}')`); assert.equal(c.run('34-state.worlds.venus.defense'),expected);
  }
});

test('research spending persists and older saves receive default levels', () => {
  const c=campaign({civResearch:50}); assert.equal(c.run('state.technologies.arsenal'),0);
  c.run("researchTechnology('arsenal')"); assert.equal(c.run('state.technologies.arsenal'),1);
  assert.equal(c.run('state.civResearch'),5);
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3')); assert.equal(saved.technologies.arsenal,1);
  const reloaded=campaign(saved); assert.equal(reloaded.run('state.technologies.arsenal'),1);
  assert.equal(reloaded.run('state.civResearch'),5);
  reloaded.run("researchTechnology('arsenal')"); assert.equal(reloaded.run('state.technologies.arsenal'),1);
});


test('legacy campaigns migrate additively into the shipyard without changing progress', () => {
  const c=campaign({cycle:9,credits:321,xp:245,worlds:{mercury:{defense:7,owner:'player',scouted:true}},log:[{message:'keep'}]});
  assert.equal(c.run('state.cycle'),9); assert.equal(c.run('state.credits'),321);
  assert.equal(c.run('state.worlds.mercury.defense'),7); assert.equal(c.run('state.worlds.mercury.owner'),'player');
  assert.equal(c.run('state.ships.interceptor'),0); assert.equal(c.run('state.shipyardLevel'),1);
  c.run('save()'); const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.cycle,9); assert.equal(saved.xp,245); assert.deepEqual(saved.ships,{interceptor:0,frigate:0,battleship:0});
});

test('shipyard purchase charges credits and food, holds supply capacity, and completes by cycles', () => {
  const c=campaign(); c.run("state.selected='earth';state.credits=500;state.civFood=50;render();buildShip('interceptor')");
  assert.equal(c.run('state.credits'),380); assert.equal(c.run('state.civFood'),42);
  assert.equal(c.run('state.shipyardQueue.length'),1); assert.equal(c.run('state.shipyardQueue[0].remaining'),2);
  c.run('nextCycle()'); assert.equal(c.run('state.ships.interceptor'),0); assert.equal(c.run('state.shipyardQueue[0].remaining'),1);
  c.run('nextCycle()'); assert.equal(c.run('state.ships.interceptor'),1); assert.equal(c.run('state.shipyardQueue.length'),0);
  assert.equal(c.run('fleetStrikeBonus()'),4); assert.equal(c.run('fleetCapacity()'),8);
});

test('shipyard rejects unresearched craft and insufficient resources without partial charges', () => {
  const c=campaign(); c.run("state.selected='earth';state.credits=900;state.civFood=100;render();buildShip('frigate')");
  assert.equal(c.run('state.credits'),900); assert.equal(c.run('state.civFood'),100); assert.equal(c.run('state.shipyardQueue.length'),0);
  c.run("state.technologies.arsenal=1;state.civFood=0;buildShip('frigate')");
  assert.equal(c.run('state.credits'),900); assert.equal(c.run('state.shipyardQueue.length'),0);
});

test('fleet inventory contributes a bounded force bonus to assault output', () => {
  const c=campaign(); c.run('state.ships.interceptor=10;state.ships.frigate=3;state.ships.battleship=2');
  assert.equal(c.run('fleetStrikeBonus()'),40); assert.equal(c.run('fleetEscortProtection()'),3);
  assert.equal(c.run('assaultDamage()'),18+8+40);
});

test('operational groups allocate only owned reserve ships and persist selectable assignments', () => {
  const c=campaign({cycle:4,credits:250,ships:{interceptor:2,frigate:1,battleship:0},fleets:[{id:'command',name:'Flota de mando',ships:{interceptor:0,frigate:0,battleship:0},status:'ready',engagedCycle:0}],selectedFleetId:'command'});
  assert.equal(c.run("createFleet('Vanguardia & Alfa')"),true);
  assert.equal(c.element('fleet-list').innerHTML.includes('Vanguardia &amp; Alfa'),true);
  assert.equal(c.element('fleet-list').innerHTML.includes('Vanguardia &amp;amp; Alfa'),false);
  const id=c.run('state.selectedFleetId');
  assert.equal(c.run(`assignShip('${id}','interceptor',1)`),true);
  assert.equal(c.run(`assignShip('${id}','frigate',1)`),true);
  assert.equal(c.run(`assignShip('${id}','interceptor',1)`),true);
  assert.equal(c.run(`assignShip('${id}','interceptor',1)`),false,'cannot assign more than inventory');
  assert.equal(c.run('selectedFleetStrikeBonus()'),18);
  assert.equal(c.run('selectedFleetEscort()'),1);
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.cycle,4); assert.equal(saved.fleets[1].name,'Vanguardia & Alfa'); assert.equal(saved.fleets[1].ships.interceptor,2);
  assert.equal(saved.fleets[1].ships.frigate,1);
  const reloaded=campaign(saved);
  assert.equal(reloaded.run('state.cycle'),4);
  assert.equal(reloaded.run('selectedFleetStrikeBonus()'),18);
  assert.equal(reloaded.run('state.credits'),250);
});

test('resolved assault uses the selected assigned fleet, records real result, and persists operation history', () => {
  const c=campaign({cycle:3,energy:8,ships:{interceptor:2,frigate:0,battleship:0},selected:'mercury',worlds:{mercury:{defense:24,owner:'enemy',scouted:true}},fleets:[
    {id:'command',name:'Flota de mando',ships:{interceptor:0,frigate:0,battleship:0},status:'ready',engagedCycle:0},
    {id:'spear',name:'Vanguardia',ships:{interceptor:1,frigate:0,battleship:0},status:'ready',engagedCycle:0}],selectedFleetId:'spear'});
  c.run("operation('assault')");
  assert.equal(c.run('state.worlds.mercury.owner'),'player');
  assert.equal(c.run('state.worlds.mercury.defense'),0);
  assert.equal(c.run('state.battleHistory.length'),1);
  assert.equal(c.run('state.battleHistory[0].action'),'assault');
  assert.equal(c.run('state.battleHistory[0].beforeDefense'),24);
  assert.equal(c.run('state.battleHistory[0].afterDefense'),0);
  assert.equal(c.run('state.battleHistory[0].owner'),'player');
  assert.equal(c.run('state.battleHistory[0].fleetId'),'spear');
  assert.equal(c.run("state.fleets.find(f=>f.id==='spear').status"),'engaged');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.worlds.mercury.owner,'player');
  const reloaded=campaign(saved);
  assert.equal(reloaded.run('state.battleHistory.length'),1);
  assert.equal(reloaded.run('state.battleHistory[0].afterDefense'),0);
  assert.equal(reloaded.run("state.fleets.find(f=>f.id==='spear').status"),'engaged');
});

test('legacy campaign migration assigns existing ships and preserves progress without inventing battle history', () => {
  const c=campaign({cycle:12,credits:876,xp:340,ships:{interceptor:3,frigate:1,battleship:0},worlds:{mercury:{defense:5,owner:'player',scouted:true}},log:[{message:'keep legacy'}]});
  assert.equal(c.run('state.cycle'),12); assert.equal(c.run('state.credits'),876);
  assert.equal(c.run('state.worlds.mercury.owner'),'player');
  assert.equal(c.run('state.fleets.length'),1);
  assert.equal(c.run('state.fleets[0].ships.interceptor'),3);
  assert.equal(c.run('state.fleets[0].ships.frigate'),1);
  assert.equal(c.run('state.battleHistory.length'),0);
  c.run('save()');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.xp,340); assert.equal(saved.cycle,12); assert.deepEqual(saved.battleHistory,[]);
});

test('legacy colony saves migrate new infrastructure levels without losing campaign progress', () => {
  const c=campaign({cycle:14,credits:287,xp:415,worlds:{mars:{defense:3,owner:'player',scouted:true}},colonies:{mars:{economy:2,science:1,influence:0}}});
  assert.equal(c.run('state.cycle'),14); assert.equal(c.run('state.credits'),287);
  assert.deepEqual(JSON.parse(JSON.stringify(c.run('state.colonies.mars'))),{economy:2,science:1,influence:0,power:0,supply:0});
  c.run('save()');
  const reloaded=campaign(JSON.parse(c.storage.get('sin-seduction-campaign-v3')));
  assert.equal(reloaded.run('state.cycle'),14); assert.equal(reloaded.run('state.credits'),287);
  assert.equal(reloaded.run('state.colonies.mars.economy'),2); assert.equal(reloaded.run('state.colonies.mars.power'),0);
});

test('fusion plants power ship production and logistics depots increase supplies and fleet tonnage', () => {
  const c=campaign({worlds:{mars:{defense:3,owner:'player',scouted:true}}});
  c.run("state.selected='mars';state.colonyFocus='power';state.credits=500;buildColony()");
  assert.equal(c.run('state.colonies.mars.power'),1); assert.equal(c.run('shipyardPower()'),4);
  c.run("state.colonyFocus='supply';buildColony()");
  assert.equal(c.run('state.colonies.mars.supply'),1); assert.equal(c.run('fleetCapacity()'),12);
  c.run("state.selected='earth';state.shipyardQueue=[{id:9,type:'battleship',total:2,remaining:2}];state.energy=state.maxEnergy;nextCycle()");
  assert.equal(c.run('state.shipyardQueue[0].remaining'),1,'the powered dock advances its queued battleship');
  assert.ok(c.run('state.civFood')>=12,'the logistics depot adds COM to the shared shipyard reserve');
  assert.match(c.element('shipyard-power').textContent,/4 ⚡ POR CICLO/);
  c.run('nextCycle()'); assert.equal(c.run('state.ships.battleship'),1);
});

test('shipyard power shortages pause high-demand orders, then resume after an additive colony upgrade', () => {
  const c=campaign({worlds:{mars:{defense:3,owner:'player',scouted:true}},shipyardQueue:[{id:1,type:'battleship',total:1,remaining:1}]});
  c.run('state.energy=state.maxEnergy;nextCycle()');
  assert.equal(c.run('state.ships.battleship'),0); assert.equal(c.run('state.shipyardQueue[0].remaining'),1);
  assert.match(c.run('state.log[0].message'),/esperan energía/);
  c.run("state.selected='mars';state.colonyFocus='power';state.credits=300;buildColony();state.selected='earth';state.energy=state.maxEnergy;nextCycle()");
  assert.equal(c.run('state.ships.battleship'),1); assert.equal(c.run('state.shipyardQueue.length'),0);
});

test('supply capacity is a hard fleet inventory limit and a depot unlocks the added tonnage', () => {
  const c=campaign({worlds:{mars:{defense:3,owner:'player',scouted:true}},ships:{interceptor:9,frigate:0,battleship:0}});
  c.run("state.selected='earth';state.credits=600;state.civFood=50;buildShip('interceptor')");
  assert.equal(c.run('fleetTonnage()'),10);
  assert.equal(c.run("buildShip('interceptor')"),false,'an order may not exceed available tonnage');
  c.run("state.selected='mars';state.colonyFocus='supply';state.credits=600;buildColony();state.selected='earth';buildShip('interceptor')");
  assert.equal(c.run('fleetTonnage()'),11);
  assert.equal(c.run('fleetCapacity()'),12);
});
