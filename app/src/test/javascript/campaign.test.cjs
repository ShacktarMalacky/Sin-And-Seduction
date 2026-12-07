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
