'use strict';
const Homey=require('homey');
const {Laser}=require('../../lib/laser');
const {demand}=require('../../lib/status');
const {runtime,extras}=require('../../lib/telemetry');
module.exports=class extends Homey.Device {
  async onInit(){
    this.fan={on:!!this.getCapabilityValue('extraction_needed')};
    this.queue=Promise.resolve();
    this.first=true;
    this.samples={};
    this.fresh={};
    this.due={};
    this.telemetryQueue=Promise.resolve();
    for(const id of require('../../app.json').drivers[0].capabilities){
      if(!this.hasCapability(id))await this.addCapability(id);
    }
    this.poll();
  }
  async poll(){
    if(this.stopped)return;
    let interval=2000;
    try{
      let state;
      if(!this.client){
        const auth=this.getStoreValue('auth');
        const client=new Laser(this.getData().id,auth,s=>{
          if(this.client===client){this.revision++;this.submit(s);}
        });
        this.client=client;
        this.revision=0;
        state=await client.connect();
        if(client.auth.token!==auth?.token)await this.setStoreValue('auth',client.auth);
        if(this.revision)state=null;
      }else{
        const before=this.revision;
        state=await this.client.read();
        if(before!==this.revision)state=null;
      }
      if(state)await this.submit(state);
      if(this.client?.runtime && !this.stopped){
        this.publish(this.client,runtime(this.client.runtime));
        this.refreshExtras(this.client);
      }
    }catch(err){
      this.client?.close();this.client=null;
      this.due={};this.fresh={};
      if(this.connected!==false)this.log('Laser unavailable:',err.message);
      await this.submit('offline');
      interval=10000;
    }
    if(!this.stopped)this.timer=this.homey.setTimeout(()=>this.poll(),interval);
  }
  async refreshExtras(client){
    if(this.refreshing)return;
    this.refreshing=true;
    try{
      for(const [source,period] of [['uv-laser',5000],['statistics',30000],['machineInfo',60000]]){
        if(this.stopped||this.client!==client)return;
        if(this.due[source]>Date.now())continue;
        this.due[source]=Date.now()+period;
        try{
          const data=await client.get('/v1/device/'+source);
          this.publish(client,extras(source,data));
        }catch(err){
          this.due[source]=Date.now()+60000;
          this.log('Optional status unavailable:',source,err.message);
        }
      }
    }finally{this.refreshing=false;}
  }
  publish(client,values){
    this.telemetryQueue=this.telemetryQueue.then(async()=>{
      for(const [id,value] of Object.entries(values)){
        if(this.stopped||this.client!==client)return;
        const previous=this.samples[id];
        if(previous!==value)await this.setCapabilityValue(id,value);
        this.samples[id]=value;
        this.fresh[id]=Date.now();
        if(id==='job_id'&&value!=='None'&&['running','ready','paused'].includes(this.state))this.lastJob=value;
        if(previous===value)continue;
        if(id==='alarm_active' && (value||previous!==undefined))
          await this.fire(value?'alarm_on':'alarm_clear',{alarm:values.alarm_detail});
        if(id==='uv_ready'&&previous!==undefined)await this.fire(value?'uv_on':'uv_off');
        if(previous!==undefined && ['cpu_temperature','online_jobs','offline_jobs','firmware_version','connected_accessories','job_id','alarm_detail'].includes(id))
          await this.fire(id+'_changed',{value});
      }
    }).catch(err=>this.error(err));
    return this.telemetryQueue;
  }
  async fire(id,tokens={}){
    if(!this.stopped)await this.homey.flow.getDeviceTriggerCard(id).trigger(this,tokens).catch(err=>this.error(err));
  }
  submit(s){
    this.queue=this.queue.then(()=>this.updateLaser(s)).catch(err=>this.error(err));
    return this.queue;
  }
  async updateLaser(s){
    if(this.stopped)return;
    const online=s!=='offline', previous=this.state;
    const next=demand(this.fan,s,Date.now(),this.getSetting('delay')??60);
    const events=[];
    if(this.first||next.on!==this.fan.on){
      await this.setCapabilityValue('extraction_needed',next.on);
      if(next.on||this.fan.on)events.push(next.on?'extract_on':'extract_off');
    }
    if(previous!==s){
      if(s==='ready'||(s==='running'&&!['paused','ready'].includes(previous)))this.lastJob=null;
      if(s==='finished'&&this.due)this.due.statistics=0;
      await this.setCapabilityValue('laser_state',s[0].toUpperCase()+s.slice(1));
      if(!online)events.push('offline');
      if(online&&this.connected===false)events.push('online');
      if(['ready','running','paused','finished','error'].includes(s))events.push(s);
    }
    this.first=false;this.connected=online;this.state=s;this.fan=next;
    for(const id of events){
      if(this.stopped)return;
      await this.fire(id,id==='finished'?{job_id:this.lastJob||'Unknown'}:{});
    }
  }
  async onUninit(){this.stopped=true;if(this.timer)this.homey.clearTimeout(this.timer);this.client?.close();}
  async onDeleted(){await this.onUninit();}
};
