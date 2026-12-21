'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {decode,demand}=require('../lib/status');
const {Laser,frame,crc}=require('../lib/laser');
const {once}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {WebSocketServer}=require('ws');
test('status mapping and unknown response',()=>{
  assert.equal(decode({curMode:{mode:'Work',subMode:'workPause'}}),'paused');
  assert.equal(decode({curMode:{mode:'P_OFFLINE_READY_WORK'}}),'ready');
  assert.equal(decode({curMode:{mode:'P_EMERGENCY_STOP'}}),'error');
  assert.equal(decode({curMode:{mode:'new'}}),'unknown');
  assert.throws(()=>decode({}));
  assert.throws(()=>new Laser('example.com'));
});
test('pause, cooldown, immediate restart and lost connection',()=>{
  let f={on:false};
  for(const [time,status,on] of [[0,'idle',false],[1,'ready',true],[2,'running',true],
    [3,'paused',true],[90,'finished',true],[149,'running',true],[152,'idle',true],
    [200,'offline',true],[260,'unknown',true],[300,'error',true],[500,'idle',true],
    [559,'idle',true],[560,'idle',false]]){
    f=demand(f,status,time*1000,60);assert.equal(f.on,on,status+' '+time);
  }
});
test('V1 local HTTP read only',async t=>{
  const server=require('http').createServer((req,res)=>{
    assert.equal(req.url,'/device/runningStatus');assert.equal(req.method,'GET');
    res.end(JSON.stringify({data:{curMode:{mode:'P_WORKING'}}}));
  });
  server.listen(8080,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const c=new Laser('10.0.0.1',{version:1});c.ip='127.0.0.1';
  assert.equal(await c.connect(),'running');
});
test('V2 TLS, button pairing, token, job pushes and pin check',async t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'test-laser-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const gitSSL='C:/Program Files/Git/usr/bin/openssl.exe';
  execFileSync(fs.existsSync(gitSSL)?gitSSL:'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout','key','-out','cert','-days','1','-subj','/CN=localhost'],{cwd,stdio:'pipe'});
  const server=require('https').createServer({key:fs.readFileSync(path.join(cwd,'key')),cert:fs.readFileSync(path.join(cwd,'cert'))});
  const wss=new WebSocketServer({server,path:'/websocket'});
  server.listen(28900,'127.0.0.1');await once(server,'listening');
  t.after(()=>{wss.close();server.close();});
  wss.on('connection',socket=>socket.on('message',buf=>{
    const {method,url,transactionId,sessionToken}=JSON.parse(buf.subarray(10));
    assert.equal(method,'GET');
    const reply=(code,data)=>socket.send(frame({type:'response',transactionId,code,data}));
    if(url==='/v1/user/parity')return reply(406,{});
    if(url==='/v1/user/auth-status')return reply(0,{token:'test',sessionToken:'testSession'});
    assert.equal(url,'/v1/device/runtime-infos');assert.equal(sessionToken,'testSession');
    const push=type=>frame({type:'push',url:'/work/status',data:{module:'STATUS_CONTROLLER',type}});
    const parts=Buffer.concat([push('WORK_STARTED'),push('WORK_FINISHED')]);
    socket.send(parts.subarray(0,7));socket.send(parts.subarray(7));
    reply(0,{curMode:{mode:'P_IDLE'}});
  }));
  const events=[], c=new Laser('10.0.0.1',{},s=>events.push(s));c.ip='127.0.0.1';t.after(()=>c.close());
  assert.equal(await c.connect(true),'idle');assert.equal(c.auth.token,'test');
  assert.deepEqual(events,['running','finished']);c.close();
  const wrong=new Laser('10.0.0.1',{pin:'wrong'});wrong.ip='127.0.0.1';
  await assert.rejects(wrong.connect(),/certificate/);
  assert.equal(crc(Buffer.from('123456789')),0xbb3d);
});
test('device cards emit once and preserve the request across offline samples',async t=>{
  const Module=require('node:module'),load=Module._load;
  Module._load=function(id,...args){return id==='homey'?{Device:class{}}:load.call(this,id,...args);};
  const DriverDevice=require('../drivers/laser/device');Module._load=load;
  const d=new DriverDevice(),events=[];
  d.homey={flow:{getDeviceTriggerCard:id=>({trigger:async()=>events.push(id)})}};
  d.setCapabilityValue=async()=>{};d.getSetting=()=>60;d.fan={on:false};d.first=true;
  for(const s of ['idle','ready','running','running','paused','offline','idle'])await d.updateLaser(s);
  assert.deepEqual(events,['extract_on','ready','running','paused','offline','online']);
  d.fan.since-=60001;await d.updateLaser('idle');assert.equal(events.at(-1),'extract_off');
});
