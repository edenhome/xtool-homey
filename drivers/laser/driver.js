'use strict';
const Homey=require('homey');
const {probe}=require('../../lib/laser');
module.exports=class extends Homey.Driver {
  async onPair(session){
    let found;
    session.setHandler('check',async ip=>{
      found=null;
      const {auth}=await probe(ip);
      found={name:'xTool F2 Ultra UV',data:{id:ip},store:{auth}};
      return true;
    });
    session.setHandler('list_devices',async()=>found?[found]:[]);
  }
};
