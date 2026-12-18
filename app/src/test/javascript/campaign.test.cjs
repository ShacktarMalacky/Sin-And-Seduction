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

test('research spending persists and older saves receive additive zero levels', () => {
  const c=campaign({civResearch:95,credits:321,cycle:7,xp:245}); assert.equal(c.run('state.technologies.arsenal'),0);
  assert.equal(c.run("researchTechnology('arsenal')"),false,'arsenal is gated by logistics I');
  assert.equal(c.run('state.civResearch'),95);
  c.run("researchTechnology('logistics');researchTechnology('arsenal')"); assert.equal(c.run('state.technologies.arsenal'),1);
  assert.equal(c.run('state.civResearch'),5);
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3')); assert.equal(saved.technologies.arsenal,1);assert.equal(saved.technologies.orbital,0);assert.equal(saved.technologies.command,0);assert.equal(saved.technologies.terraforming,0);
  assert.equal(saved.credits,321);assert.equal(saved.cycle,7);assert.equal(saved.xp,245);
  const reloaded=campaign(saved); assert.equal(reloaded.run('state.technologies.arsenal'),1);
  assert.equal(reloaded.run('state.technologies.orbital'),0);assert.equal(reloaded.run('state.credits'),321);assert.equal(reloaded.run('state.civResearch'),5);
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


test('research graph gates spending, applies branch rewards, and unlocks shipyard tiers and queue slots', () => {
  const c=campaign({civResearch:2000,credits:2000});
  assert.equal(c.run('technologyRequirementsMet(TECHNOLOGIES.find(t=>t.id==="arsenal"))'),false);
  assert.equal(c.run("researchTechnology('arsenal')"),false); assert.equal(c.run('state.civResearch'),2000);
  c.run("researchTechnology('logistics');researchTechnology('logistics');researchTechnology('arsenal');researchTechnology('repairs');researchTechnology('orbital')");
  assert.equal(c.run('state.technologies.orbital'),1);
  assert.equal(c.run('shipyardQueueCapacity()'),3,'orbital engineering adds a real production slot');
  c.run("state.selected='earth';upgradeShipyard()");
  assert.equal(c.run('state.shipyardLevel'),2,'orbital engineering unlocks yard tier II');
  assert.equal(c.run('shipyardQueueCapacity()'),4);
  assert.equal(c.run('state.credits'),1640,'the shipyard upgrade charges its actual credit cost');
  c.run("researchTechnology('logistics');researchTechnology('repairs');researchTechnology('orbital')");
  assert.equal(c.run('state.technologies.orbital'),2);
  c.run('upgradeShipyard()'); assert.equal(c.run('state.shipyardLevel'),3,'orbital engineering rank II unlocks tier III');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.technologies.orbital,2);assert.equal(saved.shipyardLevel,3);assert.equal(saved.civResearch,1205);
});

test('research requirements visibly show blocked predecessors and concrete next-rank labels', () => {
  const c=campaign({civResearch:500}); c.run('renderTechnologies()');
  assert.match(c.element('technology-list').innerHTML,/Arquitectura orbital/);
  assert.match(c.element('technology-list').innerHTML,/Rutas de abastecimiento NV 2/);
  assert.match(c.element('technology-list').innerHTML,/BLOQUEADA/);
  c.run("state.technologies.logistics=2;state.technologies.arsenal=1;state.technologies.repairs=1;renderTechnologies()");
  assert.match(c.element('technology-list').innerHTML,/INVESTIGAR · 110 INV/);
  assert.doesNotMatch(c.element('technology-list').innerHTML.match(/data-tech-node="orbital"[\s\S]*?<\/article>/)?.[0]||'',/BLOQUEADA/);
});

test('late campaign fronts require their real research branches and reopen immediately when met', () => {
  const c=campaign({worlds:{mars:{defense:0,owner:'player',scouted:true},jupiter:{defense:58,owner:'enemy',scouted:false}}});
  assert.equal(c.run("available(PLANETS.find(p=>p.id==='jupiter'))"),false,'Jupiter is gated by assault doctrine I');
  c.run('state.technologies.arsenal=1');
  assert.equal(c.run("available(PLANETS.find(p=>p.id==='jupiter'))"),true);
  c.run("state.worlds.jupiter.owner='player';state.technologies.logistics=1");
  assert.equal(c.run("available(PLANETS.find(p=>p.id==='saturn'))"),false,'Saturn requires supply routes II');
  c.run('state.technologies.logistics=2'); assert.equal(c.run("available(PLANETS.find(p=>p.id==='saturn'))"),true);
  c.run("state.worlds.saturn.owner='player';state.technologies.orbital=0");
  assert.equal(c.run("available(PLANETS.find(p=>p.id==='uranus'))"),false);
  c.run('state.technologies.orbital=1');assert.equal(c.run("available(PLANETS.find(p=>p.id==='uranus'))"),true);
  c.run("state.worlds.uranus.owner='player'");assert.equal(c.run("available(PLANETS.find(p=>p.id==='neptune'))"),false);
  c.run('state.technologies.command=1');assert.equal(c.run("available(PLANETS.find(p=>p.id==='neptune'))"),true);
});

test('legacy campaigns retain full control of already conquered worlds despite new route gates', () => {
  const c=campaign({selected:'neptune',worlds:{neptune:{defense:0,owner:'player',scouted:true}}});
  c.run('render()');
  assert.equal(c.run("available(PLANETS.find(p=>p.id==='neptune'))"),false,'new access research must still gate unowned fronts');
  assert.equal(c.element('target-state').textContent,'CONTROLADO');
  assert.equal(c.element('control-state').textContent,'BAJO TU CONTROL');
  assert.equal(c.element('defense-value').textContent,'0 / 88');
  assert.match(c.element('mission-text').textContent,/Toma el puesto exterior/);
});

test('task-force doctrine unlocks additional saved groups and boosts the selected fleet combat result', () => {
  const c=campaign({ships:{interceptor:1,frigate:0,battleship:0}});
  for(let i=2;i<=4;i++) assert.equal(c.run(`createFleet('Squadra ${i}')`),true);
  assert.equal(c.run('state.fleets.length'),4);assert.equal(c.run("createFleet('Fifth')"),false);
  c.run('state.technologies.command=1');
  assert.equal(c.run('maxFleetGroups()'),5);assert.equal(c.run("createFleet('Fifth')"),true);
  c.run("state.selectedFleetId='command';state.fleets[0].ships.interceptor=1");
  assert.equal(c.run('selectedFleetStrikeBonus()'),7,'rank I adds three tactical damage to a one-interceptor strike');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.fleets.length,5);assert.equal(campaign(saved).run('state.fleets.length'),5);
});


test('fleet maintenance is paid from produced COM each cycle and persists supplied status', () => {
  const c=campaign({ships:{interceptor:1,frigate:0,battleship:0},civFood:0,fleets:[{id:'command',name:'Flota de mando',ships:{interceptor:1,frigate:0,battleship:0},status:'ready',engagedCycle:0}]});
  assert.equal(c.run('fleetUpkeep(state.fleets[0])'),10);
  c.run('state.civilizations.earth.food=0;state.technologies.command=1;nextCycle()');
  assert.equal(c.run('state.fleets[0].supplied'),true);
  assert.equal(c.run('selectedFleetStrikeBonus()'),7);
  assert.equal(c.run('state.civFood'),62,'Earth generates 78 COM, consumes 6, and the interceptor upkeep is 10');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.fleets[0].supplied,true);assert.equal(campaign(saved).run('state.fleets[0].supplied'),true);
  assert.match(c.element('fleet-list').innerHTML,/MANTENIMIENTO 10 COM\/CICLO/);
});

test('maintenance shortfall rations a fleet without negative stock and removes tactical bonuses until resupplied', () => {
  const fleet={id:'command',name:'Flota de mando',ships:{interceptor:8,frigate:0,battleship:0},status:'ready',engagedCycle:0};
  const c=campaign({ships:{interceptor:8,frigate:0,battleship:0},civFood:0,fleets:[fleet]});
  c.run('state.civilizations.earth.food=0;state.technologies.command=1;nextCycle()');
  assert.equal(c.run('state.civFood'),72,'insufficient 80 COM is not partially spent');
  assert.equal(c.run('state.fleets[0].supplied'),false);
  assert.equal(c.run('selectedFleetStrikeBonus()'),0);
  assert.equal(c.run('selectedFleetEscort()'),0);
  assert.match(c.element('fleet-list').innerHTML,/SIN SUMINISTRO/);
  assert.match(c.element('event-log').innerHTML,/apoyo táctico suspendido/);
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(campaign(saved).run('state.fleets[0].supplied'),false);
  c.run('state.civFood=100;nextCycle()');
  assert.equal(c.run('state.fleets[0].supplied'),true,'the fleet automatically regains support when its upkeep is affordable');
  assert.equal(c.run('selectedFleetStrikeBonus()'),19);
});

test('older fleet saves migrate to supplied status without changing legacy resources or assignments', () => {
  const old={ships:{interceptor:2,frigate:0,battleship:0},fleets:[{id:'command',name:'Flota heredada',ships:{interceptor:2,frigate:0,battleship:0},status:'ready',engagedCycle:0}],civFood:37,credits:250,cycle:4};
  const c=campaign(old);
  assert.equal(c.run('state.fleets[0].supplied'),true);
  assert.equal(c.run('state.ships.interceptor'),2);
  assert.equal(c.run('state.civFood'),37);
  assert.equal(c.run('state.credits'),250);
  c.run('save()');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.cycle,4);assert.equal(saved.fleets[0].supplied,true);assert.equal(saved.ships.interceptor,2);
});

test('colony engineering expands actual construction capacity and multiplies recurring facility output', () => {
  const colony={economy:3,science:0,influence:0,power:0,supply:0};
  const c=campaign({credits:2000,civResearch:1000,energy:8,colonies:{mars:colony},worlds:{mars:{defense:0,owner:'player',scouted:true}}});
  c.run("state.colonies.mars={economy:3,science:3,influence:0,power:0,supply:0};state.selected='mars';state.colonyFocus='influence'");
  assert.equal(c.run('colonyBuildingCapacity()'),6);
  c.run('buildColony()');assert.equal(c.run('state.colonies.mars.influence'),0,'the unresearched capacity cap rejects building seven');
  c.run("state.technologies.logistics=1;state.technologies.repairs=1;state.technologies.terraforming=1");
  assert.equal(c.run('colonyBuildingCapacity()'),9);c.run('buildColony()');
  assert.equal(c.run('state.colonies.mars.influence'),1);assert.equal(c.run('colonyYieldMultiplier()'),1.15);
  c.run('state.technologies.terraforming=2;renderColonies()');
  assert.equal(c.run('colonyYieldMultiplier()'),1.3);
  assert.match(c.element('colony-status').textContent,/\+30% RENDIMIENTO/);
  assert.match(c.element('colony-summary').textContent,/\+175 ¢/,'rank II increases three mining installations from 135 to 175 credits per cycle');
  const before=c.run('state.credits');c.run('nextCycle()');
  assert.ok(c.run('state.credits')>=before+175,'the researched yield is actually paid on cycle close');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));assert.equal(saved.technologies.terraforming,2);assert.equal(saved.colonies.mars.influence,1);
});

test('sector reports trigger every third campaign cycle and present actionable, resource-gated decisions', () => {
  const c=campaign({cycle:2,energy:8,credits:200,civFood:10});
  assert.equal(c.run('state.sectorIncident'),null);
  c.run('nextCycle()');
  assert.equal(c.run('state.cycle'),3);
  assert.equal(c.run('state.sectorIncident.id'),'solar-flare');
  assert.equal(c.run('state.sectorIncident.expiresCycle'),5);
  assert.match(c.element('incident-card').innerHTML,/Erupción en la corona solar/);
  c.run('state.energy=0;state.credits=0;state.civFood=0;save();render()');
  assert.match(c.element('incident-card').innerHTML,/Vence tras el ciclo 5/);
  assert.match(c.element('incident-card').innerHTML,/data-incident-choice="shield" disabled/,'unaffordable response is disabled');
  assert.match(c.element('incident-card').innerHTML,/data-incident-choice="salvage"/);
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.deepEqual(saved.sectorIncident,{id:'solar-flare',triggeredCycle:3,expiresCycle:5});
  assert.equal(saved.credits,0,'test resources are clamped to their explicit pre-decision values');
});

test('sector choices charge exact costs, apply bounded consequences once, and persist the resolution', () => {
  const c=campaign({cycle:3,energy:2,credits:100,civFood:7,hull:70});
  assert.equal(c.run("resolveSectorIncident('shield')"),false,'no incident can be fabricated before its scheduled trigger');
  c.run('state.sectorIncident={id:"solar-flare",triggeredCycle:3,expiresCycle:5};save();render()');
  assert.equal(c.run("resolveSectorIncident('unknown')"),false);
  assert.equal(c.run("resolveSectorIncident('shield')"),true);
  assert.equal(c.run('state.credits'),55); assert.equal(c.run('state.energy'),0);
  assert.equal(c.run('state.civFood'),31); assert.equal(c.run('state.hull'),82);
  assert.equal(c.run('state.sectorIncident'),null);
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.incidentHistory[0].choiceId,'shield');
  const reloaded=campaign(saved);
  assert.equal(reloaded.run('state.credits'),55); assert.equal(reloaded.run('state.energy'),0);
  assert.equal(reloaded.run('state.incidentHistory.length'),1);
  assert.equal(reloaded.run("resolveSectorIncident('shield')"),false,'resolved choices cannot be paid twice');
});

test('legacy campaign migration adds incident state without resetting existing campaign progress', () => {
  const c=campaign({cycle:11,credits:321,xp:245,influence:17,worlds:{mercury:{defense:7,owner:'player',scouted:true}}});
  assert.equal(c.run('state.sectorIncident'),null);
  assert.deepEqual(JSON.parse(JSON.stringify(c.run('state.incidentHistory'))),[]);
  c.run('save()');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.cycle,11); assert.equal(saved.credits,321); assert.equal(saved.xp,245);
  assert.equal(saved.influence,17); assert.equal(saved.worlds.mercury.defense,7);
  assert.equal(saved.sectorIncident,null); assert.deepEqual(saved.incidentHistory,[]);
});

test('unanswered sector report applies its expiry penalty once, archives it, then schedules the next report', () => {
  const c=campaign({cycle:5,energy:8,hull:80,influence:30,sectorIncident:{id:'solar-flare',triggeredCycle:3,expiresCycle:5}});
  c.run('nextCycle()');
  assert.equal(c.run('state.cycle'),6);
  assert.equal(c.run('state.hull'),72,'cycle repair applies before the solar storm damages the hull');
  assert.equal(c.run('state.influence'),25,'ignored report reduces influence');
  assert.equal(c.run('state.incidentHistory[0].choiceId'),'expired');
  assert.equal(c.run('state.sectorIncident.id'),'refugee-convoy');
  assert.equal(c.run('state.incidentHistory.length'),1,'one expiration is recorded only once');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.sectorIncident.id,'refugee-convoy');
  const reloaded=campaign(saved);
  assert.equal(reloaded.run('state.incidentHistory.length'),1);
  assert.equal(reloaded.run('state.hull'),72);
});

test('frontier pact consumes both parties\' real costs, opens the next route, persists, and blocks combat without claiming ownership', () => {
  const c=campaign({cycle:2,credits:500,influence:50,energy:8,worlds:{mercury:{defense:24,owner:'enemy',scouted:true}},civilizations:{mercury:{influence:8}}});
  c.run("state.selected='mercury';render()");
  assert.equal(c.element('alliance-button').disabled,false,'a ready NPC council exposes a live negotiation');
  assert.equal(c.run('available(PLANETS.find(p=>p.id===\'venus\'))'),false,'the successor route is closed before the agreement');
  assert.equal(c.run('negotiateAlliance()'),true);
  assert.equal(c.run('state.credits'),362,'Mercury pact costs 138 credits');
  assert.equal(c.run('state.influence'),39,'Mercury pact costs 11 player influence');
  assert.equal(c.run('state.energy'),6);
  assert.equal(c.run('state.civilizations.mercury.influence'),4,'the NPC council contributes four influence');
  assert.equal(c.run('state.diplomaticPacts.mercury.signedCycle'),2);
  assert.equal(c.run('state.diplomaticPacts.mercury.expiresCycle'),6,'four complete production closes follow the signing cycle');
  assert.match(c.element('diplomacy-status').textContent,/4 cierre\(s\) productivo\(s\) restante\(s\)/);
  assert.equal(c.run('available(PLANETS.find(p=>p.id===\'venus\'))'),true,'a treaty grants an actual downstream route');
  assert.equal(c.run('state.worlds.mercury.owner'),'enemy','pacts do not counterfeit conquest or control');
  assert.equal(c.element('target-state').textContent,'PACTO');
  assert.equal(c.element('alliance-button').disabled,true);
  const defense=c.run('state.worlds.mercury.defense');
  c.run("operation('assault')");
  assert.equal(c.run('state.worlds.mercury.defense'),defense,'a protected ally cannot be attacked during the pact');
  assert.equal(c.run('state.energy'),6,'blocked combat does not spend energy');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  const reloaded=campaign(saved);
  assert.equal(reloaded.run('state.diplomaticPacts.mercury.expiresCycle'),6);
  assert.equal(reloaded.run('available(PLANETS.find(p=>p.id===\'venus\'))'),true);
  assert.equal(reloaded.run('state.credits'),362);
});

test('pact negotiations reject closed, unscouted, and unaffordable targets without partial charges', () => {
  const c=campaign({credits:1000,influence:100,energy:8,civilizations:{venus:{influence:100}},worlds:{venus:{defense:34,owner:'enemy',scouted:true}}});
  const before=c.run('JSON.stringify([state.credits,state.influence,state.energy,state.civilizations.venus.influence])');
  assert.equal(c.run("(state.selected='venus',negotiateAlliance())"),false,'a later front is inaccessible until its predecessor is owned or allied');
  assert.equal(c.run('JSON.stringify([state.credits,state.influence,state.energy,state.civilizations.venus.influence])'),before);
  c.run("state.selected='mercury';state.worlds.mercury.scouted=true;state.credits=0;state.influence=100;state.energy=8;state.civilizations.mercury.influence=8;render()");
  assert.equal(c.element('alliance-button').disabled,true,'insufficient credits disables negotiation in the interface');
  assert.equal(c.run('negotiateAlliance()'),false);
  assert.equal(c.run('state.influence'),100);assert.equal(c.run('state.energy'),8);assert.equal(c.run('state.civilizations.mercury.influence'),8);
});

test('active pacts share only a bounded portion of the NPC faction\'s actual cycle production', () => {
  const base={cycle:2,worlds:{mercury:{defense:24,owner:'enemy',scouted:true}}};
  const solo=campaign(base),treaty=campaign({...base,diplomaticPacts:{mercury:{signedCycle:1,expiresCycle:4}}});
  const output=treaty.run('civilizationOutput(CIVILIZATION_PROFILES.mercury,state.civilizations.mercury.population,state.civilizations.mercury)');
  const normal=solo.run('advanceCivilizations()'),trade=treaty.run('advanceCivilizations()');
  assert.equal(trade.credits-normal.credits,Math.floor(output.credits*.3),'30% of credit production is the treaty tariff');
  assert.equal(trade.food-normal.food,Math.min(Math.max(0,Math.floor(output.food*.3)),Math.max(0,treaty.run('state.civilizations.mercury.food')-Math.ceil(treaty.run('state.civilizations.mercury.population')/500))));
  assert.equal(trade.research-normal.research,Math.floor(output.research*.3));
  assert.equal(treaty.run("state.civilizations.mercury.decision"),'Intercambio de pacto');
  assert.match(treaty.run("state.civilizations.mercury.reasoning"),/30% de los excedentes/);
  assert.equal(treaty.run('state.worlds.mercury.defense'),24,'a negotiated faction does not receive hostile reinforcement');
});

test('legacy four-cycle pacts receive their missing settlement, then expire and close the bridge', () => {
  const c=campaign({cycle:4,energy:8,diplomaticPacts:{mercury:{signedCycle:1,expiresCycle:4}},worlds:{mercury:{defense:24,owner:'enemy',scouted:true}}});
  assert.equal(c.run('isPactActive(\'mercury\')'),true);
  assert.equal(c.run('state.diplomaticPacts.mercury.expiresCycle'),5,'legacy +3 expiration is migrated additively to preserve the promised fourth production close');
  c.run('nextCycle()');
  assert.equal(c.run('state.cycle'),5);
  assert.equal(c.run('isPactActive(\'mercury\')'),true,'the fourth settlement occurs before expiry');
  assert.equal(c.run('state.civilizations.mercury.decision'),'Intercambio de pacto');
  c.run('nextCycle()');
  assert.equal(c.run('state.cycle'),6);
  assert.equal(c.run('isPactActive(\'mercury\')'),false);
  assert.equal(c.run('state.diplomaticPacts.mercury'),undefined);
  assert.equal(c.run('available(PLANETS.find(p=>p.id===\'venus\'))'),false,'the successor route closes when its only treaty bridge expires');
  assert.equal(c.run('state.log.some(entry=>entry.message.includes("Pacto comercial vencido con Mercurio"))'),true,'expiry is recorded in the campaign log even when the cycle summary is newer');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.equal(saved.diplomaticPacts.mercury,undefined);
  assert.equal(campaign(saved).run('isPactActive(\'mercury\')'),false);
});

test('older campaign saves migrate campaign state and extend only an active legacy pact additively', () => {
  const c=campaign({cycle:18,credits:876,xp:340,influence:27,worlds:{mercury:{defense:5,owner:'player',scouted:true}},diplomaticPacts:{venus:{signedCycle:17,expiresCycle:20}},log:[{message:'legacy'}]});
  assert.deepEqual(JSON.parse(JSON.stringify(c.run('state.diplomaticPacts'))),{venus:{signedCycle:17,expiresCycle:21}});
  assert.equal(c.run('state.cycle'),18);assert.equal(c.run('state.credits'),876);assert.equal(c.run('state.xp'),340);
  assert.equal(c.run('state.influence'),27);assert.equal(c.run('state.worlds.mercury.owner'),'player');
  c.run('save()');
  const saved=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.deepEqual(JSON.parse(JSON.stringify(saved.diplomaticPacts)),{venus:{signedCycle:17,expiresCycle:21}});assert.equal(saved.cycle,18);assert.equal(saved.credits,876);
  assert.equal(campaign(saved).run('state.diplomaticPacts.venus.expiresCycle'),21,'persisted migration is idempotent and does not extend the same treaty repeatedly');
});


test('passive cycle influence completes its contract immediately and awards the persisted reward only once', () => {
  const c=campaign({cycle:1,energy:8,influence:19,contractProgress:{influence:19},colonies:{mars:{economy:0,science:0,influence:1,power:0,supply:0}},worlds:{mars:{defense:0,owner:'player',scouted:true}}});
  c.run('nextCycle()');
  assert.ok(c.run('state.influence')>=20,'civilization and colony income cross the contract threshold');
  assert.equal(c.run('state.contractProgress.influence'),c.run('state.influence'));
  assert.ok(c.run("state.contractClaims.includes('influence')"));
  assert.ok(c.run('state.credits')>=140,'the completed contract pays its 140-credit reward');
  const persisted=JSON.parse(c.storage.get('sin-seduction-campaign-v3'));
  assert.ok(persisted.contractClaims.includes('influence'));
  const claimedCredits=c.run('state.credits');
  c.run('nextCycle()');
  assert.equal(c.run('state.contractClaims.filter(id=>id===\'influence\').length'),1);
  assert.ok(c.run('state.credits')>claimedCredits,'normal cycle income continues without repeating the contract award');
});

test('selected fleet receives supply priority when the cycle stock cannot maintain every group', () => {
  const c=campaign({civFood:20,ships:{interceptor:1,frigate:1,battleship:0},fleets:[
    {id:'command',name:'Flota de mando',ships:{interceptor:1,frigate:0,battleship:0},status:'ready',engagedCycle:0},
    {id:'reserve',name:'Reserva pesada',ships:{interceptor:0,frigate:1,battleship:0},status:'ready',engagedCycle:0}
  ],selectedFleetId:'reserve'});
  c.run('state.civFood=20;advanceFleetSupply()');
  assert.equal(c.run("state.fleets.find(f=>f.id==='reserve').supplied"),true,'the selected frigate group receives its 20 COM upkeep first');
  assert.equal(c.run("state.fleets.find(f=>f.id==='command').supplied"),false,'the other group is rationed without a partial charge');
  assert.equal(c.run('state.civFood'),0);
});

test('a newly signed pact remains productive through four complete closes, then expires before the fifth', () => {
  const c=campaign({cycle:2,credits:500,influence:50,energy:8,worlds:{mercury:{defense:24,owner:'enemy',scouted:true}},civilizations:{mercury:{influence:8}}});
  c.run("state.selected='mercury';render()");
  assert.equal(c.run('negotiateAlliance()'),true);
  assert.equal(c.run('state.diplomaticPacts.mercury.expiresCycle'),6);
  let settlements=0;
  for(let i=0;i<4;i++){
    c.run('state.energy=state.maxEnergy;nextCycle()');
    assert.equal(c.run('isPactActive(\'mercury\')'),true,`pact remains active after production close ${i+1}`);
    assert.equal(c.run('state.civilizations.mercury.decision'),'Intercambio de pacto',`Mercury settles on close ${i+1}`);
    assert.match(c.run('state.civilizations.mercury.reasoning'),/exporta el 30%/);
    settlements++;
  }
  assert.equal(settlements,4);
  assert.equal(c.run('state.cycle'),6);
  c.run('state.energy=state.maxEnergy;nextCycle()');
  assert.equal(c.run('state.cycle'),7);
  assert.equal(c.run('isPactActive(\'mercury\')'),false);
  assert.equal(c.run('state.diplomaticPacts.mercury'),undefined);
  assert.equal(c.run("available(PLANETS.find(p=>p.id==='venus'))"),false,'the downstream route closes after the promised term');
});

test('campaign backups reject malformed data and accept a compatible full save', () => {
  const c = campaign();
  assert.equal(c.run('validateCampaignBackup(null)'), false);
  assert.equal(c.run("validateCampaignBackup({format:'wrong',version:1,campaign:{}})"), false);
  assert.equal(c.run("validateCampaignBackup({format:'eclipse-nocturna-campaign',version:1,campaign:{cycle:0}})"), false);
  assert.equal(c.run(`validateCampaignBackup({format:'eclipse-nocturna-campaign',version:1,campaign:initialState()})`), true);
  assert.equal(c.run(`(()=>{const backup={format:'eclipse-nocturna-campaign',version:1,campaign:initialState()};backup.campaign.worlds.mercury.owner='invalid';return validateCampaignBackup(backup)})()`), false);
});

test('campaign backup logs reject malformed entries and imports preserve the saved campaign', async () => {
  const c = campaign();
  c.run('save()');
  const key = 'sin-seduction-campaign-v3';
  const before = c.storage.get(key);
  const base = JSON.parse(c.run("JSON.stringify({format:BACKUP_FORMAT,version:1,campaign:initialState()})"));
  for (const entry of [null, {time:'10:00', message:'crafted', type:'good\" onmouseover=\"alert(1)'}]) {
    const payload = JSON.parse(JSON.stringify(base));
    payload.campaign.log = [entry];
    assert.equal(c.run(`validateCampaignBackup(${JSON.stringify(payload)})`), false);
    await c.run(`importCampaignBackup({size:1,text:async()=>JSON.stringify(${JSON.stringify(payload)})})`);
    assert.equal(c.storage.get(key), before, 'invalid backup must not overwrite the existing save');
  }
});

test('existing campaign logs are normalized and rendered without attacker-controlled classes', () => {
  const saved = {log:[null, {time:'10:00',message:'safe',type:'good\" onerror=\"alert(1)'}]};
  const c = campaign(saved);
  c.run('renderLog()');
  assert.doesNotMatch(c.element('event-log').innerHTML, /onerror/);
  assert.match(c.element('event-log').innerHTML, /class="log-entry "/);
  assert.match(c.element('event-log').innerHTML, /safe/);
});

test('backup controls and upload input are wired to the campaign handlers', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../main/resources/static/index.html'), 'utf8');
  for (const id of ['export-button','import-button','campaign-file']) assert.match(html, new RegExp(`id=\"${id}\"`));
  assert.match(source, /export-button.*exportCampaignBackup/);
  assert.match(source, /import-button.*campaign-file/);
  assert.match(source, /file\.size>2_000_000/);
  assert.match(html, /game\.js\?v=campaign-backup-security-20261218a/);
});

test('every campaign DOM selector resolves before controls are bound', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../main/resources/static/index.html'), 'utf8');
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
  const selectors = [...source.matchAll(/\$\('([^']+)'\)/g)].map(match => match[1]);
  assert.ok(ids.size > 0, 'campaign HTML must contain its interactive DOM');
  assert.deepEqual([...new Set(selectors.filter(id => !ids.has(id)))], [], 'a stale/misspelled ID would throw during startup and prevent all later listeners');
});

test('delegated click selectors have both a live root and a generated matching action', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../main/resources/static/index.html'), 'utf8');
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
  const delegations = [...source.matchAll(/\$\('([^']+)'\)\.addEventListener\('click',event=>\{[^}]*?\.closest\('([^']+)'\)/g)];
  assert.ok(delegations.length >= 8, 'expected delegated handlers for generated campaign actions');
  for (const [, root, selector] of delegations) {
    assert.ok(ids.has(root), `delegated root #${root} must exist`);
    const dataAttribute = selector.match(/\[data-([a-z-]+)(?:=[^\]]+)?\]/)?.[1];
    assert.ok(dataAttribute, `${selector} should delegate using a data-action attribute`);
    assert.ok(source.includes(`data-${dataAttribute}`), `${selector} must be emitted by its campaign renderer`);
  }
  assert.match(html, /id="operation-buttons"[\s\S]*?id="op-scout"/);
  assert.match(html, /id="incident-card"/);
});

test('real UI listeners route nested taps and ignore disabled delegated actions', () => {
  const start = source.indexOf('for(const[id,action]of[[');
  const end = source.indexOf('async function refreshServer()', start);
  assert.ok(start > 0 && end > start, 'campaign listener block must remain identifiable');
  const listeners = source.slice(start, end);
  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {id, dataset:{}, disabled:false, checked:false,
      classList:{toggle(){}}, addEventListener(type, fn) { this.listener = fn; },
      querySelector() { return {textContent:''}; }});
    return nodes.get(id);
  }
  const calls=[];
  const context=vm.createContext({$:node, localStorage:{getItem(){return null;},setItem(){}},
    operation:value=>calls.push(['operation',value]), resolveSectorIncident:value=>calls.push(['incident',value]),
    researchTechnology:value=>calls.push(['technology',value]), negotiateAlliance:()=>calls.push(['alliance']),
    nextCycle:()=>calls.push(['cycle']), toast(){}, save(){}, repairShip(){}, upgrade(){},
    upgradeModule(){}, buildShip(){}, upgradeShipyard(){}, createFleet(){}, selectFleet(){},
    removeFleet(){}, assignShip(){}, setCivilizationPolicy(){}, buildColony(){}, renderColonies(){},
    claimAchievement(){}, exportCampaignBackup(){}, importCampaignBackup(){}, prompt(){return null;}, soundOn:false});
  vm.runInContext(listeners, context);
  function tap(root, selector, button) {
    const event={target:{closest(value){assert.equal(value,selector);return button;}}};
    node(root).listener(event);
  }
  tap('operation-buttons','button[data-op]',{dataset:{op:'assault'},disabled:false});
  tap('operation-buttons','button[data-op]',{dataset:{op:'corrupt'},disabled:true});
  tap('incident-card','button[data-incident-choice]',{dataset:{incidentChoice:'repair'},disabled:false});
  tap('technology-list','button[data-tech-upgrade]',{dataset:{techUpgrade:'logistics'},disabled:false});
  node('alliance-button').listener();
  node('cycle-button').listener();
  assert.deepEqual(calls,[['operation','assault'],['incident','repair'],['technology','logistics'],['alliance'],['cycle']]);
});

test('mobile layout leaves campaign panels scrollable above the canvas hit surface', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../main/resources/static/game.css'), 'utf8');
  assert.match(css, /@media\s*\(max-width:\s*760px\)\s*\{[^}]*html,body\s*\{[^}]*overflow:\s*auto/s);
  assert.match(css, /\.left-rail,\.right-rail\s*\{position:relative;z-index:2\}/);
  assert.match(css, /#space\s*\{[^}]*z-index:0;pointer-events:auto\}/);
  assert.match(css, /\.map-area\s*\{pointer-events:none\}/);
  assert.match(css, /\.map-area\s+\.map-controls\s*\{pointer-events:auto\}/);
});

test('mobile target actions appear before the long NPC and research panels', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../main/resources/static/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../../main/resources/static/game.css'), 'utf8');
  assert.ok(html.indexOf('id="operation-buttons"') < html.indexOf('id="civilization-panel"'),
    'primary operations must not be buried below the full civilization and technology tree');
  assert.match(css, /\.map-area\{order:0;height:52vh;min-height:330px\}/);
  assert.match(css, /\.right-rail\{order:1[^}]*\}\.left-rail\{order:2/,
    'on narrow screens the selected target and its actions must precede the long commander panels');
  assert.match(html, /game\.css\?v=canvas-hit-test-20261210e/,
    'the mobile layout correction needs a fresh stylesheet URL');
  assert.match(css, /@media\(max-width:380px\)\{\.top-status\{gap:4px\}\.map-controls label\.toggle-label\{display:flex/ ,
    'the orbit-trails toggle must remain reachable on narrow phones');
  assert.match(css, /@media\(max-width:760px\)\{\.map-controls label\{min-width:44px;min-height:44px;justify-content:center\}\.operation-button\{min-height:44px\}/,
    'the map toggle and primary target operations need phone-sized touch targets');
});

test('world-list rerenders restore keyboard focus to the same planet', () => {
  let focused = null;
  const target = {dataset: {world: 'venus'}, focus() { focused = this; }};
  const document = {querySelectorAll(selector) { assert.equal(selector, '.world-item'); return [{dataset: {world: 'earth'}}, target]; }};
  const context = vm.createContext({document});
  const start = source.indexOf('function restoreWorldListFocus(');
  const end = source.indexOf('\nfunction render(', start);
  assert.ok(start >= 0 && end > start, 'world focus helper source boundary must exist');
  vm.runInContext(source.slice(start, end), context);
  vm.runInContext("restoreWorldListFocus('venus')", context);
  assert.equal(focused, target, 'rerendered planet entry should regain focus');
  assert.match(source, /function render\(\)\{const focusedWorldId=document\.activeElement\?\.closest\?\.\('\.world-item'\)\?\.dataset\?\.world;/);
  assert.match(source, /restoreWorldListFocus\(focusedWorldId\)/);
});

test('all native controls expose a visible keyboard-focus indicator', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../main/resources/static/game.css'), 'utf8');
  assert.match(css, /:where\(button,input,select,textarea\):focus-visible\s*\{[^}]*outline:\s*2px solid var\(--cyan\)/,
    'every native action control needs a consistent visible focus outline');
});

test('confirmation dialog traps Tab and restores focus after either action', async () => {
  const start = source.indexOf('function confirmDialog(');
  const end = source.indexOf('\nfunction renderLog(', start);
  assert.ok(start >= 0 && end > start, 'confirmation dialog source boundary must exist');
  const nodes = new Map();
  const document = {activeElement: null, listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; },
    removeEventListener(type) { delete this.listeners[type]; }};
  const makeNode = () => ({hidden: false, disabled: false, isConnected: true, listeners: {},
    focus() { document.activeElement = this; }, addEventListener(type, fn) { this.listeners[type] = fn; },
    removeEventListener(type) { delete this.listeners[type]; }});
  const $ = id => { if (!nodes.has(id)) nodes.set(id, makeNode()); return nodes.get(id); };
  const context = vm.createContext({$, document});
  vm.runInContext(source.slice(start, end), context);
  const opener = makeNode(); document.activeElement = opener;
  const dialog = vm.runInContext('confirmDialog({title:"Confirm",text:"Proceed?"})', context);
  const confirm = $('modal-confirm'), cancel = $('modal-cancel');
  assert.equal(document.activeElement, confirm, 'opening the modal must move focus inside it');
  const dispatch = (key, shiftKey=false) => {
    let prevented = false;
    document.listeners.keydown({key, shiftKey, preventDefault() { prevented = true; }});
    return prevented;
  };
  assert.equal(dispatch('Tab'), true); assert.equal(document.activeElement, cancel, 'Tab wraps from the last modal action');
  assert.equal(dispatch('Tab', true), true); assert.equal(document.activeElement, confirm, 'Shift+Tab wraps to the last modal action');
  assert.equal(dispatch('Escape'), false); assert.equal(await dialog, false);
  assert.equal($('modal-backdrop').hidden, true); assert.equal(document.activeElement, opener, 'closing restores focus to the invoking control');

  const confirmed = vm.runInContext('confirmDialog({title:"Confirm",text:"Proceed?"})', context);
  confirm.listeners.click(); assert.equal(await confirmed, true);
  assert.equal(document.activeElement, opener, 'confirming also restores focus');
});

test('all interactive campaign panels route delegated clicks to their owning actions', () => {
  const start = source.indexOf('for(const[id,action]of[[');
  const end = source.indexOf('\nasync function refreshServer()', start);
  assert.ok(start >= 0 && end > start, 'the actual campaign listener block must remain identifiable');
  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {id, dataset:{}, disabled:false, checked:false, listeners:{},
      classList:{toggle(){}}, addEventListener(type, fn) { this.listeners[type] = fn; },
      querySelector() { return {textContent:''}; }});
    return nodes.get(id);
  }
  const calls=[];
  const spy=name=>(...args)=>calls.push([name,...args]);
  const state={fleets:[{}],colonyFocus:null,commander:'Commander'};
  const context = vm.createContext({$:node, state, localStorage:{getItem(){return null;},setItem(){}},
    operation:spy('operation'), resolveSectorIncident:spy('incident'), upgradeModule:spy('module'),
    buildShip:spy('ship'), selectFleet:spy('fleet-select'), removeFleet:spy('fleet-remove'),
    assignShip:spy('fleet-ship'), setCivilizationPolicy:spy('policy'), researchTechnology:spy('research'),
    renderColonies:spy('render-colonies'), claimAchievement:spy('achievement'),
    nextCycle:spy('cycle'), repairShip:spy('repair'), upgrade:spy('upgrade'),
    upgradeShipyard:spy('shipyard'), negotiateAlliance:spy('alliance'), buildColony:spy('colony-build'),
    save:spy('save'), toast:spy('toast'), exportCampaignBackup(){}, importCampaignBackup(){}, soundOn:false, playTone(){}});
  vm.runInContext(source.slice(start,end), context);
  function tap(root, selector, dataset, disabled=false) {
    const button={dataset, disabled};
    const event={target:{closest(value){return value===selector?button:null;}}};
    node(root).listeners.click(event);
  }
  tap('operation-buttons','button[data-op]',{op:'assault'});
  tap('incident-card','button[data-incident-choice]',{incidentChoice:'shield'});
  tap('module-list','button[data-module]',{module:'weapons'});
  tap('ship-catalog','button[data-build-ship]',{buildShip:'frigate'});
  tap('fleet-list','[data-fleet-select]',{fleetSelect:'command'});
  tap('fleet-list','[data-fleet-remove]',{fleetRemove:'reserve'});
  tap('fleet-list','[data-fleet-ship]',{fleetShip:'command:interceptor:1'});
  tap('civ-policy-buttons','button[data-civ-policy]',{civPolicy:'industry'});
  tap('technology-list','button[data-tech-upgrade]',{techUpgrade:'logistics'});
  tap('colony-options','button[data-building]',{building:'science'});
  tap('achievement-list','button[data-achievement]',{achievement:'first-world'});
  tap('technology-list','button[data-tech-upgrade]',{techUpgrade:'arsenal'},true);
  assert.equal(state.colonyFocus,'science');
  assert.deepEqual(calls,[
    ['operation','assault'],['incident','shield'],['module','weapons'],['ship','frigate'],
    ['fleet-select','command'],['fleet-remove','reserve'],['fleet-ship','command','interceptor',1],
    ['policy','industry'],['research','logistics'],['render-colonies'],['achievement','first-world']
  ],'every delegated campaign panel must reach its real action, while disabled upgrades are ignored');
});

test('3D canvas overlay lets planet taps through while campaign controls remain interactive', () => {
  const html=fs.readFileSync(path.join(__dirname,'../../main/resources/static/index.html'),'utf8');
  const css=fs.readFileSync(path.join(__dirname,'../../main/resources/static/game.css'),'utf8');
  assert.ok(html.indexOf('<div id="space"')<html.indexOf('<main class="layout">'),
    'the WebGL hit surface is a sibling below the visual control layout');
  assert.match(css,/\.layout\s*\{[^}]*pointer-events:\s*none/s,
    'the transparent layout parent must not intercept pointer events from the WebGL layer');
  assert.match(css,/\.left-rail,\.right-rail\s*\{[^}]*pointer-events:\s*auto/s,
    'visible campaign panels must retain their own pointer targets');
  assert.match(css,/#space\s*\{[^}]*pointer-events:\s*auto/s,
    'the WebGL root must remain a pointer target');
  assert.match(css,/\.map-area\s*\{pointer-events:none\}/);
  assert.match(css,/\.map-area \.map-controls\s*\{pointer-events:auto\}/,
    'the orbit-trails toggle stays clickable above the canvas');

  const start=source.indexOf('const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();');
  const end=source.indexOf('\nfunction updateLabels()',start);
  assert.ok(start>=0&&end>start,'canvas raycast handler should remain isolated from WebGL initialization');
  const selected=[];
  const node={listeners:{},addEventListener(type,fn){this.listeners[type]=fn;},
    getBoundingClientRect(){return{left:10,top:20,width:400,height:300};}};
  let projected=null,coordinates=null;
  const pointer={set(x,y){coordinates=[x,y];}};
  const ray={setFromCamera(point,camera){projected={point,camera};},
    intersectObjects(objects,recursive){assert.deepEqual(objects,['planet-mesh']);assert.equal(recursive,false);return[{object:{userData:{planetId:'mars'}}}];}};
  const camera={};
  const context=vm.createContext({THREE:{Raycaster:function(){return ray;},Vector2:function(){return pointer;}},
    renderer:{domElement:node},camera,selectable:['planet-mesh'],selectWorld:(...args)=>selected.push(args)});
  vm.runInContext(source.slice(start,end),context);
  node.listeners.pointerdown({clientX:210,clientY:170});
  assert.deepEqual(coordinates,[0,0],'tap coordinates map to the center of the WebGL surface');
  assert.equal(projected.camera,camera);
  assert.deepEqual(selected,[['mars',true]],'a planet ray hit must select the world and request camera focus');
});
