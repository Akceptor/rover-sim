import {terrainHeight} from './terrain-grid.js';
import {barrierOccupies,insideRing} from './osm-footprints.js';
import {createWaterIndex} from './water.js';

export const coinTotal=10;
const activeLimit=3;

export function createCoinHunt(terrain,objects,overlay,water,random=Math.random){
 const half=terrain?(terrain.size-1)*terrain.spacing/2:50;
 const waterAt=createWaterIndex(water,terrain);
 const obstacles=objects.filter(o=>o.position&&o.size&&o.kind!=='ground');
 const state={active:Array(activeLimit).fill(null),collected:0};
 const visited=[];
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
 const clamp=value=>Math.max(-half,Math.min(half,value));

 function place(rover,replacement){
  const minimum=replacement?Math.min(75,half*.7):Math.min(18,half*.4);
  const separation=Math.min(12,half*.3);
  const edge=half*.96;
  for(let attempt=0;attempt<2000;attempt++){
   const radius=attempt<500?(replacement?minimum*2.5:minimum*3):2*half;
   const minX=Math.max(-edge,rover.x-radius),maxX=Math.min(edge,rover.x+radius);
   const minZ=Math.max(-edge,rover.z-radius),maxZ=Math.min(edge,rover.z+radius);
   const x=minX+random()*(maxX-minX),z=minZ+random()*(maxZ-minZ);
   const point={x,z};
   if(distance(point,rover)<minimum||state.active.some(c=>c&&distance(c,point)<separation)||
      visited.some(c=>distance(c,point)<separation))continue;
   if(waterAt(x,z)||barrierOccupies(overlay?.barriers,x,z,.5)||
      overlay?.buildings.some(b=>!b.minHeight&&insideRing(b.outer,x,z)&&!b.holes.some(h=>insideRing(h,x,z)))||
      obstacles.some(o=>Math.abs(o.position[0]-x)<o.size[0]/2+.45&&Math.abs(o.position[2]-z)<o.size[2]/2+.45))continue;
   const y=terrain?terrainHeight(terrain,x,z):0;
   if(terrain&&[[.5,0],[-.5,0],[0,.5],[0,-.5]].some(([dx,dz])=>
    Math.abs(terrainHeight(terrain,clamp(x+dx),clamp(z+dz))-y)>.25))continue;
   return {x,y:y+.22,z};
  }
  return null;
 }

 let lastSpawnAttempt={x:0,z:0};
 function fill(rover,replacement){
  lastSpawnAttempt={x:rover.x,z:rover.z};
  const target=Math.min(activeLimit,coinTotal-state.collected);
  let active=state.active.filter(Boolean).length;
  for(let i=0;i<state.active.length&&active<target;i++){
   if(state.active[i])continue;
   state.active[i]=place(rover,replacement);
   if(state.active[i])active++;
  }
 }
 fill(lastSpawnAttempt,false);

 return {state,update(rover){
  let pickedUp=false;
  for(const [i,coin] of state.active.entries()){
   if(!coin||Math.abs(rover.y-coin.y)>=.65||distance(rover,coin)>.55)continue;
   visited.push(coin);
   state.active[i]=null;
   state.collected++;
   pickedUp=true;
  }
  const target=Math.min(activeLimit,coinTotal-state.collected);
  if(pickedUp||state.active.filter(Boolean).length<target&&distance(rover,lastSpawnAttempt)>=5)fill(rover,true);
 }};
}
