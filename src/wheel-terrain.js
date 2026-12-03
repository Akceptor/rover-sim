// Small, deterministic surface patches sampled against the underlying terrain.
const shapes=[
 {length:.66,width:.34,height:.045,color:0x777366,profile:(u,v)=>1-.4*Math.abs(u+.3*v)},
 {length:.34,width:1.04,height:.060,color:0x71624c,profile:(u,v)=>1-.35*Math.abs(v)},
 {length:1.36,width:.96,height:.085,color:0x7d7159,profile:(u,v)=>.15+.85*Math.sin(Math.PI*v)**2},
];
const divisions=12;

export function wheelTerrain(half,heightAt,blocked=()=>false){
 const patches=[];
 for(const [ring,radius] of [2.4,6,12,22,38,64,96].entries()){
  const count=6+ring*4;
  for(let i=0;i<count;i++){
   const angle=i*2*Math.PI/count+ring*.73;
   const x=radius*Math.cos(angle),z=radius*Math.sin(angle);
   const shape=shapes[(i+ring)%shapes.length];
   const reach=Math.hypot(shape.length,shape.width)/2;
   if(Math.abs(x)+reach>=half||Math.abs(z)+reach>=half||blocked(x,z,reach))continue;
   const vertices=[],indices=[];
   const yaw=angle+i*.57,cos=Math.cos(yaw),sin=Math.sin(yaw);
   for(let row=0;row<=divisions;row++)for(let col=0;col<=divisions;col++){
    const u=2*row/divisions-1,v=2*col/divisions-1;
    const along=u*shape.length/2,across=v*shape.width/2;
    const px=x+along*cos-across*sin,pz=z+along*sin+across*cos;
    const taper=Math.max(0,1-u*u)*Math.max(0,1-v*v);
    const rise=shape.height*taper*shape.profile(u,v);
    vertices.push(rounded(px),rounded(heightAt(px,pz)+rise-.003),rounded(pz));
    if(row<divisions&&col<divisions){
     const a=row*(divisions+1)+col,b=a+1,c=a+divisions+1;
     indices.push(a,b,c,b,c+1,c);
    }
   }
   patches.push({kind:'wheel-terrain',color:shape.color,vertices,indices});
  }
 }
 return patches;
}

function rounded(metres){return Math.round(metres*10000)/10000;}
