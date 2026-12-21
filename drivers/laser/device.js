'use strict';
const Homey=require('homey');
const {Laser}=require('../../lib/laser');
const {demand}=require('../../lib/status');
module.exports=class extends Homey.Device {
  async onInit(){
    this.fan={on:!!this.getCapabilityValue('extraction_needed')};
    this.queue=Promise.resolve();
    this.first=true;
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
    }catch(err){
      this.client?.close();this.client=null;
      if(this.connected!==false)this.log('Laser unavailable:',err.message);
      await this.submit('offline');
      interval=10000;
    }
    if(!this.stopped)this.timer=this.homey.setTimeout(()=>this.poll(),interval);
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
      await this.setCapabilityValue('laser_state',s[0].toUpperCase()+s.slice(1));
      if(!online)events.push('offline');
      if(online&&this.connected===false)events.push('online');
      if(['ready','running','paused','finished','error'].includes(s))events.push(s);
    }
    this.first=false;this.connected=online;this.state=s;this.fan=next;
    for(const id of events){
      if(this.stopped)return;
      await this.homey.flow.getDeviceTriggerCard(id).trigger(this).catch(err=>this.error(err));
    }
  }
  async onUninit(){this.stopped=true;if(this.timer)this.homey.clearTimeout(this.timer);this.client?.close();}
  async onDeleted(){await this.onUninit();}
};
