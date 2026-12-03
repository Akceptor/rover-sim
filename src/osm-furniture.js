import {metres} from './osm-rings.js';
import {terrainHeight} from './terrain-grid.js';

const limit=500;
const pedestrian=new Set(['footway','path','pedestrian','cycleway']);

export function processFurniture(elements,nodes,half){
 const benches=[],stairs=[],bridges=[];
 const inside=p=>p&&p.every(v=>Math.abs(v)<half-.01);
 for(const {id,type,tags={},nodes:refs} of elements){
  if(type==='node'&&tags.amenity==='bench'&&benches.length<limit&&inside(nodes.get(id))){
   const direction=Number(tags.direction);
   const bearing=Number.isFinite(direction)?direction:({N:0,E:90,S:180,W:270}[tags.direction]??0);
   benches.push({point:nodes.get(id),bearing:bearing%360,back:tags.backrest!=='no'});
  }
  if(type!=='way'||!refs||refs.length<2||refs.length>128||tags.tunnel&&tags.tunnel!=='no'||tags.indoor==='yes')continue;
  const steps=tags.highway==='steps';
  if(!steps&&(!pedestrian.has(tags.highway)||!tags.bridge||tags.bridge==='no'||tags.bridge==='proposed'))continue;
  const points=refs.map(id=>nodes.get(id));
  if(!points.every(inside))continue;
  const target=steps?stairs:bridges;
  if(target.length>=limit)continue;
  const count=Number(tags.step_count);
  const incline=String(tags.incline??'');
  const direction=incline==='up'||parseFloat(incline)>0?1:incline==='down'||parseFloat(incline)<0?-1:0;
  target.push({points,width:Math.max(.4,Math.min(8,metres(tags.width)??1.5)),count:steps&&Number.isInteger(count)&&count>0?Math.min(128,count):0,direction});
 }
 return {benches,stairs,bridges};
}

export function validFurniture(value,point){
 if(value===undefined)return true;
 const bounded=(items,valid)=>Array.isArray(items)&&items.length<=limit&&items.every(item=>item&&valid(item));
 const way=w=>Array.isArray(w.points)&&w.points.length>=2&&w.points.length<=128&&w.points.every(point)
  &&Number.isFinite(w.width)&&w.width>=.4&&w.width<=8&&Number.isInteger(w.count)&&w.count>=0&&w.count<=128&&[-1,0,1].includes(w.direction);
 return !!value&&bounded(value.benches,b=>point(b.point)&&Number.isFinite(b.bearing)&&Math.abs(b.bearing)<=360&&typeof b.back==='boolean')
  &&bounded(value.stairs,way)&&bounded(value.bridges,way);
}

export function furnitureObjects(terrain,furniture){
 if(!furniture)return [];
 const half=(terrain.size-1)*terrain.spacing/2;
 const inside=p=>p.every(v=>Math.abs(v)<half);
 const height=p=>terrainHeight(terrain,...p.map(v=>Math.max(-half,Math.min(half,v))));
 const objects=[],connections=new Map();
 const box=(kind,color,size,position,yaw,angle=0)=>objects.push({kind,color,size,position,yaw,angle});
 const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
 const sample=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
 const segments=points=>points.slice(1).map((b,i)=>({a:points[i],b,length:distance(points[i],b)})).filter(s=>s.length>.01);
 for(const {point,bearing,back} of furniture.benches){
  if(!inside(point))continue;
  const yaw=(90-bearing)*Math.PI/180,cos=Math.cos(yaw),sin=Math.sin(yaw);
  const at=(u,v)=>[point[0]+u*cos+v*sin,point[1]-u*sin+v*cos];
  const feet=[at(-.63,0),at(.63,0)],ground=feet.map(height);
  const seat=Math.max(height(point),...ground)+.43;
  const part=(kind,color,size,p,y)=>box(kind,color,size,[p[0],y,p[1]],yaw);
  part('bench-seat',0x896344,[1.6,.07,.45],point,seat+.035);
  for(const [i,p] of feet.entries()){
   const base=ground[i]-.05;
   part('bench-leg',0x383936,[.09,seat-base,.32],p,(seat+base)/2);
  }
  if(back){
   part('bench-back',0x896344,[1.6,.25,.055],at(0,-.196),seat+.34);
   for(const u of [-.63,.63])part('bench-back',0x383936,[.06,.40,.06],at(u,-.19),seat+.20);
  }
 }

 const stairEndpoints=new Set(furniture.stairs.flatMap(s=>[s.points[0].join(','),s.points.at(-1).join(',')]));
 for(const {points,width} of furniture.bridges){
  if(!points.every(inside))continue;
  const parts=segments(points),length=parts.reduce((sum,p)=>sum+p.length,0);
  if(length<.5)continue;
  const ends=[points[0],points.at(-1)];
  const elevations=ends.map(p=>height(p)+(stairEndpoints.has(p.join(','))?.65:.015));
  ends.forEach((p,i)=>connections.set(p.join(','),elevations[i]));
  let travelled=0;
  for(const {a,b,length:span} of parts){
   const divisions=Math.min(32,Math.ceil(span/2));
   const surface=(p,t)=>Math.max(height(p)+.015,elevations[0]+(elevations[1]-elevations[0])*t+Math.min(.8,length*.08)*Math.sin(Math.PI*t));
   let start=a,low=surface(a,travelled/length);
   const yaw=-Math.atan2(b[1]-a[1],b[0]-a[0]);
   for(let i=1;i<=divisions;i++){
    const end=sample(a,b,i/divisions),high=surface(end,(travelled+span*i/divisions)/length);
    const [x,z]=sample(start,end,.5),pitch=Math.atan2(high-low,span/divisions);
    const pieceLength=Math.hypot(span/divisions,high-low)+.025,y=(low+high)/2;
    box('footbridge-deck',0x81756a,[pieceLength,.12,width],[x+.06*Math.sin(pitch)*Math.cos(yaw),y-.06*Math.cos(pitch),z-.06*Math.sin(pitch)*Math.sin(yaw)],yaw,pitch);
    for(const side of [-1,1]){
     const offset=side*(width/2-.035),dx=offset*Math.sin(yaw),dz=offset*Math.cos(yaw);
     box('footbridge-rail',0x535452,[pieceLength,.06,.065],[x+dx,y+.78,z+dz],yaw,pitch);
     box('footbridge-rail',0x535452,[.07,.81,.07],[x+dx,y+.375,z+dz],yaw);
    }
    start=end;low=high;
   }
   travelled+=span;
  }
 }

 for(const {points,width,count,direction} of furniture.stairs){
  if(!points.every(inside))continue;
  const first=points[0],last=points.at(-1);
  const elevation=p=>connections.get(p.join(','))??height(p);
  const startConnected=connections.has(first.join(',')),endConnected=connections.has(last.join(','));
  const reverse=startConnected!==endConnected?startConnected:direction<0||!direction&&elevation(first)>elevation(last);
  const path=reverse?points.slice().reverse():points;
  const parts=segments(path),length=parts.reduce((sum,p)=>sum+p.length,0);
  if(length<.2)continue;
  const steps=count||Math.min(128,Math.max(1,Math.round(length/.32)));
  const low=elevation(path[0]),end=path.at(-1),delta=elevation(end)-low;
  const estimatedRise=steps<=4?.09:.15;
  const connected=connections.has(end.join(','));
  const followTerrain=!connected&&steps>4&&length>=terrain.spacing&&delta>0;
  const rise=connected||followTerrain||delta>=steps*.065?delta/steps:estimatedRise;
  const treadHeights=Array.from({length:steps},(_,i)=>low+(i+1)*rise);
  if(followTerrain){
   // Follow measured grade along longer flights so terrain curvature doesn't
   // turn a wide stair into a raised wall alongside the adjacent path.
   let start=0,part=0;
   for(let i=0;i<steps-1;i++){
    const distance=(i+1)*length/steps;
    while(part<parts.length-1&&start+parts[part].length<distance)start+=parts[part++].length;
    const {a,b,length:span}=parts[part];
    const expected=treadHeights[i];
    const surveyed=height(sample(a,b,(distance-start)/span));
    const previous=i?treadHeights[i-1]:low;
    treadHeights[i]=Math.max(previous,Math.min(low+delta,expected*.20+surveyed*.80));
   }
  }
  let travelled=0;
  for(const {a,b,length:span} of parts){
   const yaw=-Math.atan2(b[1]-a[1],b[0]-a[0]);
   const start=travelled;
   travelled+=span;
   for(let step=Math.floor(start/length*steps);step<steps;step++){
    const from=Math.max(start,step*length/steps),to=Math.min(travelled,(step+1)*length/steps);
    if(to-from<=.001)continue;
    const [x,z]=sample(a,b,((from+to)/2-start)/span);
    const top=treadHeights[step],bottom=Math.min(top-.12,height([x,z])-.08);
    box('stair-tread',0xa49b8e,[to-from+.008,top-bottom,width],[x,(top+bottom)/2,z],yaw);
    if(to>=travelled-.001)break;
   }
  }
  // The elevation raster can miss the upper landing of a short flight.
  // Blend that landing back into the approach on the high side.
  const top=low+steps*rise,gap=top-height(end);
  if(connected||steps>4||gap<=.035)continue;
  const {a,b,length:span}=parts.at(-1);
  const dx=(b[0]-a[0])/span,dz=(b[1]-a[1])/span;
  const run=Math.min(3,Math.max(.4,gap*5));
  const approach=[end[0]+dx*run,end[1]+dz*run];
  if(!inside(approach))continue;
  const base=height(approach)+.012,pitch=Math.atan2(base-top,run);
  const [x,z]=sample(end,approach,.5);
  box('stair-approach',0xa49b8e,[Math.hypot(run,base-top)+.015,.10,width],
   [x+.05*Math.sin(pitch)*dx,(top+base)/2-.05*Math.cos(pitch),z+.05*Math.sin(pitch)*dz],-Math.atan2(dz,dx),pitch);
 }
 return objects;
}
