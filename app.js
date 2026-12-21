'use strict';
const Homey=require('homey');
module.exports=class extends Homey.App {
  async onInit(){
    this.homey.flow.getConditionCard('needed').registerRunListener(({device})=>!!device.getCapabilityValue('extraction_needed'));
    this.homey.flow.getConditionCard('connected').registerRunListener(({device})=>device.connected===true);
  }
};
