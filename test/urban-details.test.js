import {test} from 'node:test';
import assert from 'node:assert/strict';
import {overlayGeometry} from '../src/osm.js';
import {Physics} from '../src/physics.js';
import {resolveVehicle} from '../src/vehicles.js';
import {terrain} from './fixtures/osm.js';

const building={id:'apartment',outer:[[4,.9],[12,.9],[12,9],[4,9]],holes:[],height:12};
const road={id:'street',paved:true,width:5,points:[[-30,16],[30,16]]};
const overlay={buildings:[building],roads:[road]};

test('urban geometry adds level asphalt, a 7 cm curb, utilities and upper-floor balconies',()=>{
 const mesh=overlayGeometry(overlay,terrain);
 const b=mesh.buildings[0],y=vertices=>vertices.filter((_,i)=>i%3===1);
 assert.ok(b.sidewalk.length&&y(b.sidewalk).every(height=>Math.abs(height-.07)<1e-8));
 assert.ok(Math.abs(Math.min(...y(b.curb)))<1e-8&&Math.abs(Math.max(...y(b.curb))-.07)<1e-8);
 assert.ok(b.utilities.iron.length&&b.utilities.inset.length);
 assert.ok(mesh.roads[0].utilities.iron.length&&mesh.roads[0].utilities.inset.length);
 assert.deepEqual([...new Set(b.balconies.map(([,height])=>height))],[3,6,9]);
 const adjacent={...road,points:[[3,-2],[13,-2]]};
 const nearRoad=overlayGeometry({...overlay,roads:[adjacent]},terrain).buildings[0];
 assert.ok(nearRoad.sidewalk.length<b.sidewalk.length,'road-facing panels leave space for the carriageway');
});

test('default wheeled and tracked rovers can climb onto and leave the sidewalk',async()=>{
 for(const profile of ['mn168','tracked-crawler']){
  const sim=await Physics.create(resolveVehicle(profile),false,terrain,overlay);
  try{
   for(let i=0;i<200;i++)sim.step(.005,0,0);
   let supported=false,returned=false;
   for(let i=0;i<5000;i++){
    sim.step(.005,.65,0);
    const state=sim.state();
    supported ||= state.groundContacts.some(c=>c.surface==='asphalt'&&Math.abs(c.position.y-.07)<.001);
    if(state.position.x>14&&state.groundContacts.some(c=>c.surface==='ground')){
     returned=true;
     break;
    }
   }
   assert.ok(supported,`${profile} climbed onto the asphalt`);
   assert.ok(returned,`${profile} descended onto terrain (${JSON.stringify(sim.state().position)})`);
  }finally{sim.free();}
 }
});
