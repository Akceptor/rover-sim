import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coinTotal,createCoinHunt} from '../src/coins.js';
import {processOsm,overlayGeometry} from '../src/osm.js';
import {insideRing} from '../src/osm-footprints.js';
import {terrainHeight} from '../src/terrain-grid.js';
import {playground} from '../src/world.js';
import {osm,terrain} from './fixtures/osm.js';

function randomSeed(seed){
 return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

test('scatter three initial coins above terrain away from spawn and building interiors',()=>{
 const overlay=processOsm(osm,terrain),{water}=overlayGeometry(overlay,terrain);
 const make=seed=>createCoinHunt(terrain,[],overlay,water,randomSeed(seed)).state.active;
 const coins=make(21);
 assert.equal(coins.filter(Boolean).length,3);
 assert.notDeepEqual(coins,make(22));
 for(const {x,y,z} of coins){
  assert.ok(Math.hypot(x,z)>=18);
  assert.equal(y,terrainHeight(terrain,x,z)+.22);
  assert.ok(!overlay.buildings.some(b=>insideRing(b.outer,x,z)&&!b.holes.some(h=>insideRing(h,x,z))));
 }
});

test('collecting a coin spawns a distant replacement and the hunt stops at ten',()=>{
 const {state,update}=createCoinHunt(null,playground,null,null,randomSeed(21));
 update({...state.active[0],y:10});
 assert.equal(state.collected,0);
 for(let i=1;i<=coinTotal;i++){
  const slot=state.active.findIndex(Boolean),coin=state.active[slot];
  const previous=[...state.active];
  update(coin);
  assert.equal(state.collected,i);
  assert.equal(state.active.filter(Boolean).length,Math.min(3,coinTotal-i));
  for(const [j,active] of state.active.entries())if(j!==slot)assert.equal(active,previous[j]);
  const replacement=state.active[slot];
  if(i<=coinTotal-3){
   assert.ok(replacement);
   assert.ok(Math.hypot(replacement.x-coin.x,replacement.z-coin.z)>=35);
  }else assert.equal(replacement,null);
  update(coin);
  assert.equal(state.collected,i);
 }
});
