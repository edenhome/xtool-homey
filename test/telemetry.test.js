'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runtime,extras}=require('../lib/telemetry');
const Module=require('node:module'),load=Module._load;
Module._load=function(id,...args){return id==='homey'?{Device:class{},App:class{}}:load.call(this,id,...args);};
const Device=require('../drivers/laser/device'), App=require('../app');
Module._load=load;
const manifest=require('../app.json');
test('normalizes actual UV firmware samples without guessing missing values',()=>{
  assert.deepEqual(runtime({cpuTemp:50652,curMode:{taskId:''},curAlarmInfo:{alarm:null}}),
    {cpu_temperature:50.7,job_id:'None',alarm_active:false,alarm_detail:'None'});
  assert.deepEqual(runtime({}),{});
  assert.deepEqual(extras('uv-laser',{uv_ready:'0'}),{uv_ready:false});
  assert.deepEqual(extras('statistics',{numOnlineWorking:82,numOfflineWorking:19}),{online_jobs:82,offline_jobs:19});
  assert.deepEqual(extras('machineInfo',{firmware:{package_version:'40',accessories_status:{bluetooth_dongle_x:true,fan:false}}}),
    {connected_accessories:'Bluetooth dongle',firmware_version:'40'});
});
test('migrates 0.1, deduplicates events, preserves job ID and ignores stale clients',async()=>{
  const d=new Device(),events=[],caps={laser_state:'Idle',extraction_needed:false};
  d.hasCapability=k=>k in caps;d.addCapability=async k=>{caps[k]=null};
  d.getCapabilityValue=k=>caps[k];d.setCapabilityValue=async(k,v)=>{caps[k]=v;};
  d.poll=()=>{};d.getSetting=()=>60;d.error=assert.fail;
  d.homey={flow:{getDeviceTriggerCard:k=>({trigger:async(_,t)=>events.push([k,t])})}};
  await d.onInit();assert.equal(Object.keys(caps).length,11);
  const client=d.client={};await d.updateLaser('running');
  const v={uv_ready:true,alarm_active:false,alarm_detail:'None',job_id:'123'};
  await d.publish(client,v);await d.publish(client,v);
  await d.publish(client,{uv_ready:false,alarm_active:true,alarm_detail:'A'});
  await d.publish(client,v);await d.publish({}, {uv_ready:false});
  await d.updateLaser('finished');await d.updateLaser('finished');
  assert.deepEqual(events.map(e=>e[0]),['extract_on','running','uv_off','alarm_on','alarm_detail_changed','uv_on','alarm_clear','alarm_detail_changed','finished']);
  assert.equal(events.at(-1)[1].job_id,'123');
  assert.ok(events.every(([id])=>manifest.flow.triggers.some(c=>c.id===id)));
});
test('conditions reject stale data and disconnected readings',async()=>{
  const app=new App(),cards={};app.homey={flow:{getConditionCard:id=>({registerRunListener:f=>{cards[id]=f;}})}};
  await app.onInit();
  const device={connected:true,fresh:{cpu_temperature:Date.now()},getCapabilityValue:()=>51};
  assert.equal(cards.cpu_temperature({device,threshold:50}),true);
  assert.throws(()=>cards.uv_ready({device}),/recent/);
  device.connected=false;assert.throws(()=>cards.cpu_temperature({device,threshold:50}),/recent/);
});
