#!/usr/bin/env node
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {ProcessGroup} from '../src/process-group.js';
import {locationPresets} from '../src/locations.js';

const temp=await fs.mkdtemp(path.join(os.tmpdir(),'rover-map-startup-'));let browser,group;
try{
 const smokeOnly=process.argv.includes('--smoke-only');
 const config=JSON.parse(await fs.readFile('config/default.json'));config.savedLocationsDir=path.join(temp,'saved-locations');config.httpPort=8108;config.udpPort=9015;config.mavlink.port=14573;config.terrain=null;config.osm=smokeOnly?{cacheDir:path.join(temp,'osm'),endpoint:'http://127.0.0.1:1',timeoutMs:100}:false;
 await fs.writeFile(path.join(temp,'config.json'),JSON.stringify(config));
 const url='http://127.0.0.1:8108';
 const channel=process.argv.includes('--chromium')?'chromium':'chrome';
 browser=await chromium.launch({channel,headless:true});
 const failures=[];
 for(const fault of smokeOnly?['none']:['none','missing-library','partial-init','setWorld','select','setPicking','update']){
  const context=await browser.newContext({viewport:smokeOnly?{width:1100,height:800}:{width:1440,height:1000}});
  if(smokeOnly)await context.addInitScript(()=>localStorage.setItem('graphicsQuality','performance'));
  const page=await context.newPage(),errors=[],diagnostics=[];
  page.on('pageerror',error=>errors.push(error.message));
  const driveCommands=[];
  if(smokeOnly)page.on('websocket',socket=>socket.on('framesent',({payload})=>{
   if(typeof payload!=='string')return;
   const command=JSON.parse(payload);
   if(command.type==='keys')driveCommands.push(command);
  }));
  page.on('console',message=>{if(message.type()==='error')diagnostics.push(message.text());});
  await context.route('https://tile.openstreetmap.org/**',route=>route.abort());
  if(fault==='missing-library')await context.route(/\/leaflet\.(js|css)$/,route=>route.fulfill({status:500,body:'asset unavailable'}));
  else if(fault!=='none')await context.route('**/location-map.js',async route=>{
   const response=await route.fetch(),source=await response.text();
   const marker=fault==='partial-init'?'const attribution=':fault==='select'?'function select(point,pan=true){':fault==='setWorld'?'setWorld(data){':fault==='setPicking'?'setPicking(enabled,message){':'update(state){';
   assert.ok(source.includes(marker));
   const injection=`throw new Error('injected ${fault} failure');`;
   await route.fulfill({response,body:source.replace(marker,fault==='partial-init'?injection+marker:marker+injection)});
  });
  try{
   group=new ProcessGroup({graceMs:2000});
   group.start('backend',process.execPath,['src/server.js','--standalone','--location-picker','--config',path.join(temp,'config.json')],{ipc:true});
   for(let i=0;i<100;i++){try{await fetch(url+'/api/state');break;}catch{}await delay(50);}
   await page.goto(url);
   await page.waitForFunction(()=>document.querySelector('#connection').textContent==='Standalone physics active',null,{timeout:5000});
   await page.waitForFunction(count=>document.querySelectorAll('#locationSelect option').length===count,locationPresets.length+1);
   await page.waitForFunction(()=>document.querySelector('#startupStatus').textContent.includes('Choose a start'));
   await page.selectOption('#locationSelect',smokeOnly?'stryiskyi-park':'kyiv');await page.locator('#loadLocation').click();
   await page.waitForFunction(()=>document.querySelector('#startTerrainStatus').textContent.includes('ready'));
   assert.notEqual(await page.locator('#landscape').textContent(),'Loading landscape');
   assert.match(await page.locator('#landscape').textContent(),smokeOnly?/320 m/:/960 m/);
   await page.getByRole('button',{name:'Stop physics',exact:true}).waitFor();
   await page.waitForFunction(()=>Number(document.querySelector('#time').textContent)>0);
   await page.waitForFunction(()=>document.querySelector('#startupStatus').textContent==='Physics running.');
   assert.match(await page.locator('#startupDetails').textContent(),/Terrain from bundled or cached data.*Satellite imagery/);
   if(smokeOnly){
    const state=()=>fetch(url+'/api/state').then(r=>r.json());
    assert.equal((await state()).osm.status,'ready');
    assert.ok(await page.evaluate(async()=>{
     const {fpvOutput}=await import('/app.js');
     return !!(fpvOutput.scene.getObjectByName('instanced-stair-tread')&&fpvOutput.scene.getObjectByName('instanced-bench-seat'));
    }));
    const readCoordinates=()=>page.locator('#roverCoordinates').textContent();
    const startCoordinates=await readCoordinates(),{mapPosition:startPoint,position:before}=await state();
    const coordinateValues=startCoordinates.match(/-?\d+\.\d{7}/g)?.map(Number);
    assert.ok(coordinateValues?.length===2&&Math.abs(coordinateValues[0]-startPoint.lat)<.000001&&Math.abs(coordinateValues[1]-startPoint.lon)<.000001,`Displayed ${startCoordinates}; expected ${JSON.stringify(startPoint)}`);
    await page.locator('#viewport').focus();
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'viewport');
    await page.keyboard.down('w');
    await page.keyboard.down('ArrowRight');
    try{
     await page.waitForFunction(async()=>{
      const {inputs}=await fetch('/api/state').then(r=>r.json());
      return inputs.throttle===1&&inputs.steering===1;
     },null,{timeout:5000});
     assert.ok(driveCommands.some(({throttle})=>throttle>0&&throttle<1),'throttle ramps through partial inputs');
     assert.ok(driveCommands.some(({steering})=>steering>0&&steering<1),'steering ramps through partial inputs');
     await page.keyboard.up('ArrowRight');
     await page.waitForFunction(async start=>{
      const {position}=await fetch('/api/state').then(r=>r.json());
      return Math.hypot(position.x-start.x,position.z-start.z)>.25;
     },before,{timeout:10000});
     for(let i=0;i<20&&(await readCoordinates())===startCoordinates;i++)await delay(100);
     const currentCoordinates=await readCoordinates();
     assert.notEqual(currentCoordinates,startCoordinates,`Rover moved to ${JSON.stringify((await state()).mapPosition)}, but the coordinate readout stayed fixed`);
    }finally{await page.keyboard.up('ArrowRight');await page.keyboard.up('w');}
    await page.waitForFunction(async()=>{
     const {inputs}=await fetch('/api/state').then(r=>r.json());
     return inputs.throttle===0&&inputs.steering===0;
    },null,{timeout:5000});
   }
   await page.getByRole('button',{name:'Settings',exact:true}).click();
   await page.getByRole('button',{name:'Start video',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#videoStatus').textContent.includes('Streaming'),null,{timeout:5000});
   const {frames:initialFrames}=await fetch(url+'/api/video').then(r=>r.json());
   await page.waitForFunction(async initialFrames=>{
    const {frames}=await fetch('/api/video').then(r=>r.json());
    return frames>initialFrames;
   },initialFrames,{polling:100,timeout:5000});
   await page.getByRole('button',{name:'Stop video',exact:true}).click();await page.keyboard.press('Escape');
   await page.getByRole('button',{name:'Chase',exact:true}).click();
   assert.equal(await page.locator('#camera').inputValue(),'chase');
   if(fault==='none')assert.equal(await page.locator('.leaflet-control-zoom').count(),1);
   else{
    assert.match(await page.locator('#mapTileStatus').textContent(),/Map unavailable.*reload/i);
    assert.equal(await page.locator('#recenterMap').isDisabled(),true);
    assert.equal(await page.locator('.leaflet-control-zoom').count(),0,'failed map resources are removed');
    assert.ok(diagnostics.some(message=>message.includes('Location map failed')),diagnostics.join('\n'));
   }
   assert.deepEqual(errors,[]);
   console.log(`${fault}: live backend, preset loading, timing, camera stream and controls passed`);
  }catch(error){
   const status=await page.locator('#connection').textContent();
   const backend=await fetch(url+'/api/state',{signal:AbortSignal.timeout(2000)})
    .then(response=>`HTTP ${response.status}`,error=>error.message);
   console.error(`${fault}: ${error.stack}\nconnection: ${status}\nbackend: ${backend}\npage errors: ${[...new Set(errors)].join('; ')}`);
   failures.push(fault);
  }finally{await context.close();await group?.stop();}
 }
 assert.deepEqual(failures,[],'map faults must not stop cockpit startup or rendering');
}finally{await browser?.close();await group?.stop();await fs.rm(temp,{recursive:true,force:true});}
