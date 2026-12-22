'use strict';
// Protocol reference: thecodingdad/ha-xtool b9ed34e (MIT).
const WS=require('ws');
const {randomUUID}=require('node:crypto');
const {isIPv4}=require('node:net');
const {setTimeout:wait}=require('node:timers/promises');
const {decode,eventState}=require('./status');
function check(ip){
  if(!isIPv4(ip)||! /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip))
    throw Error('Enter a private LAN IPv4 address');
}
function crc(bytes){
  let v=0;
  for(const b of bytes){
    v^=b;
    for(let i=0;i<8;i++) v=(v>>>1)^((v&1)?0xa001:0);
  }
  return v;
}
function frame(obj){
  const bytes=Buffer.from(JSON.stringify(obj)),h=Buffer.alloc(10);
  h.writeUInt16BE(0xbabe); h.writeUIntBE(bytes.length,2,3); h[5]=4;
  h.writeUInt16BE(crc(bytes),6); h.writeUInt16BE(crc(h.subarray(0,8)),8);
  return Buffer.concat([h,bytes]);
}
class Laser {
  constructor(ip,auth={},push=()=>{}){
    check(ip);this.ip=ip;this.auth={...auth};this.push=push;this.tx=0;
    this.pending=new Map();this.buf=Buffer.alloc(0);
  }
  async read(){
    if(this.auth.version===1){
      const r=await fetch('http://'+this.ip+':8080/device/runningStatus',{
        signal:AbortSignal.timeout(3000),redirect:'error'});
      if(!r.ok) throw Error('HTTP '+r.status);
      const obj=await r.json();
      return decode(obj.data??obj);
    }
    this.runtime = await this.get('/v1/device/runtime-infos');
    return decode(this.runtime);
  }
  async connect(pair=false){
    if(this.auth.version===1) return this.read();
    const url='wss://'+this.ip+':28900/websocket?id='+randomUUID()+'&function=instruction';
    // Laser uses a self-signed certificate. Pin it before sending stored credentials.
    const ws=this.ws=new WS(url,{origin:'atomm://renderer',rejectUnauthorized:false,
      handshakeTimeout:4000,maxPayload:2**20});
    ws.on('error',()=>this.close());
    ws.on('close',()=>this.close());
    ws.on('message',bytes=>{try{ this.receive(bytes); }catch{ this.close(); }});
    await new Promise((resolve,reject)=>{
      ws.once('upgrade',r=>{this.peer=r.socket.getPeerCertificate().fingerprint256;});
      ws.once('open',resolve);ws.once('error',reject);ws.once('close',()=>reject(Error('Disconnected')));
    });
    if(!this.peer || (this.auth.pin && this.peer!==this.auth.pin)) {
      this.close();throw Error('Laser certificate changed. Verify the device and pair again.');
    }
    this.auth.pin=this.peer;
    const hello={userID:'mk-guest',userKey:Buffer.from('makeblock-xtool').toString('base64'),
      token:this.auth.token||'',timezone:Intl.DateTimeFormat().resolvedOptions().timeZone};
    let reply;
    try{reply=await this.get('/v1/user/parity',hello);}
    catch(e){if(e.code!==406)throw e;reply={authState:'WAITING_BUTTON_CONFIRM'};}
    const until=Date.now()+20000;
    while(reply.authState==='WAITING_BUTTON_CONFIRM'){
      if(!pair||Date.now()>until)throw Error('Pairing requires confirmation on the laser');
      await wait(1000);
      try{reply=await this.get('/v1/user/auth-status');}catch(e){if(e.code!==406)throw e;}
    }
    if(reply.authState==='DENIED')throw Error('Pairing denied');
    this.session=reply.sessionToken;
    if(reply.token)this.auth.token=reply.token;
    this.auth.version=2;
    this.timer=setInterval(()=>{if(ws.readyState===WS.OPEN)ws.send(this.packet('/v1/user/ping',{},65510));},3000);
    return this.read();
  }
  packet(url,data,transactionId){
    return frame({type:'request',method:'GET',url,transactionId,data,params:{},
      timestamp:Date.now(),sessionToken:this.session||undefined});
  }
  get(path,data={}){
    if(this.ws?.readyState!==WS.OPEN) return Promise.reject(Error('Laser disconnected'));
    const id=this.tx=this.tx%65000+1;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('No response from laser'));},10000);
      this.pending.set(id,{resolve,reject,timer});
      this.ws.send(this.packet(path,data,id));
    });
  }
  receive(bytes){
    this.buf=Buffer.concat([this.buf,bytes]);
    while(this.buf.length>=10){
      const b=this.buf,n=10+b.readUIntBE(2,3);
      if(n>2**20||b.readUInt16BE()!==0xbabe||crc(b.subarray(0,8))!==b.readUInt16BE(8))throw Error('Invalid header');
      if(b.length<n)return;
      this.buf=b.subarray(n);
      if((b[5]&127)!==4)continue;
      const body=b.subarray(10,n);
      if(!(b[5]&128)&&crc(body)!==b.readUInt16BE(6))throw Error('Invalid payload');
      const obj=JSON.parse(body),id=Number(obj.transactionId??obj.data?.transactionId);
      const job=this.pending.get(id);
      if(job && obj.type!=='push'){
        clearTimeout(job.timer);this.pending.delete(id);
        if(Number(obj.code||0))job.reject(Object.assign(Error('Laser response '+obj.code),{code:Number(obj.code)}));
        else job.resolve(obj.data||{});
      }else{
        const state=eventState(obj);
        if(state)this.push(state);
      }
    }
  }
  close(){
    clearInterval(this.timer);
    if(this.ws?.readyState<WS.CLOSING)this.ws.terminate();
    for(const job of this.pending.values()){clearTimeout(job.timer);job.reject(Error('Connection closed'));}
    this.pending.clear();
  }
}
async function probe(ip){
  const v1=new Laser(ip,{version:1});
  try{return {state:await v1.read(),auth:v1.auth};}catch{}
  const v2=new Laser(ip);
  try{return {state:await v2.connect(true),auth:v2.auth};}finally{v2.close();}
}
module.exports={Laser,probe,crc,frame};
