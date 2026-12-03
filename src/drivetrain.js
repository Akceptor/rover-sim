const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
export function demand(value){return Number.isFinite(value)?clamp(value,-1,1):0;}
export function trackDemands(throttle,steering){const l=throttle+steering,r=throttle-steering,n=Math.max(1,Math.abs(l),Math.abs(r));return {left:l/n,right:r/n};}
// Explicitly prevent drive torque fighting the brake during direction changes.
export function driveStep({value:previous,direction},requested,speed,dt,tuning){
 const raw=demand(requested),target=Math.abs(raw)<=tuning.deadband?0:Math.sign(raw)*(Math.abs(raw)-tuning.deadband)/(1-tuning.deadband);
 // Rolling downhill against a held command is not a commanded reversal.
 const reversing=target*direction<0&&speed*target<0&&Math.abs(speed)>tuning.reverseThreshold;
 if(reversing)return {value:0,direction,brake:tuning.reverseBrake};
 // Cross neutral first even when below the reversal speed threshold.
 const nextTarget=target*previous<0?0:target;
 const rate=Math.abs(nextTarget)>Math.abs(previous)?tuning.riseRate:tuning.fallRate;
 const value=previous+clamp(nextTarget-previous,-rate*dt,rate*dt);
 return {value,direction:Math.sign(target)||direction,brake:target===0?tuning.neutralBrake:0};
}
// An open axle applies equal torque, limited by the weaker wheel.
export function openAxleForces(force,available){
 const each=Math.sign(force)*Math.min(Math.abs(force)/2,...available);
 return [each,each];
}

// Solve for one axle speed in metres per second at the tire tread. A tire
// pushes in proportion to slip until it reaches its contact force limit.
export function stepLockedAxle(previous,contacts,{motor,brake,limit,mass,dt}){
 const inertia=mass/dt;
 const peakSlip=.24;
 const forceAt=(speed,contact)=>clamp((speed-contact.speed)/peakSlip,-1,1)*contact.capacity;
 const balance=speed=>inertia*(speed-previous)+contacts.reduce((sum,c)=>sum+forceAt(speed,c),0)
  -motor*Math.max(0,1-Math.max(0,speed*Math.sign(motor))/limit);
 const stationary=balance(0);
 let speed=0;
 if(Math.abs(stationary)>brake){
  const direction=-Math.sign(stationary);
  const capacity=contacts.reduce((sum,c)=>sum+c.capacity,0);
  const bound=Math.abs(previous)+(Math.abs(motor)+capacity)/inertia+peakSlip;
  let low=direction<0?-bound:0,high=direction>0?bound:0;
  for(let i=0;i<18;i++){
   const middle=(low+high)/2;
   if(balance(middle)+direction*brake>0)high=middle;
   else low=middle;
  }
  speed=(low+high)/2;
 }
 return {speed,forces:contacts.map(c=>forceAt(speed,c))};
}
