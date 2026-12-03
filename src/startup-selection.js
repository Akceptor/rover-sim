import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

export class StartupSelectionStore{
 constructor(configPath,report){
  this.file=path.resolve(configPath)+'.startup.local.json';
  this.report=report;
  this.selection={};
  this.written=this.selection;
  this.pending=Promise.resolve();
 }
 async load(){
  try{
   const state=JSON.parse(await fs.readFile(this.file,'utf8'));
   if(state?.version===1)this.selection=this.written={vehicle:state.vehicle,location:state.location};
  }catch(error){if(error.code!=='ENOENT')this.report(error);}
  return this.selection;
 }
 remember(update){
  const next={...this.selection,...update};
  if(JSON.stringify(next)===JSON.stringify(this.selection))return this.pending;
  this.selection=next;
  this.pending=this.pending.then(async()=>{
   const temp=`${this.file}.${randomUUID()}.tmp`;
   try{
    await fs.writeFile(temp,JSON.stringify({version:1,...next})+'\n',{flag:'wx',mode:0o600});
    await fs.rename(temp,this.file);
    this.written=next;
   }finally{await fs.rm(temp,{force:true});}
  }).catch(error=>{
   if(this.selection===next)this.selection=this.written;
   this.report(error);
  });
  return this.pending;
 }
}
