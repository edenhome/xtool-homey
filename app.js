'use strict';
const Homey=require('homey');
module.exports=class extends Homey.App {
  async onInit(){
    for(const [id,age] of [['alarm_active',15000],['uv_ready',20000],['cpu_temperature',15000]]){
      this.homey.flow.getConditionCard(id).registerRunListener(({device,threshold})=>{
        if(!device.connected||!device.fresh?.[id]||Date.now()-device.fresh[id]>age)
          throw Error('No recent laser reading available');
        const value=device.getCapabilityValue(id);
        return id==='cpu_temperature'?value>threshold:value===true;
      });
    }
    this.homey.flow.getConditionCard('needed').registerRunListener(({device})=>!!device.getCapabilityValue('extraction_needed'));
    this.homey.flow.getConditionCard('connected').registerRunListener(({device})=>device.connected===true);
  }
};
