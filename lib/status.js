'use strict';
const codes = {
  P_BOOT:'starting', P_INIT:'starting', P_IDLE:'idle', P_SLEEP:'sleeping',
  P_READY:'ready', P_ONLINE_READY_WORK:'ready', P_OFFLINE_READY_WORK:'ready',
  P_WORKING:'running', P_WORK_DONE:'finished', P_FINISH:'finished',
  P_PAUSE:'paused', P_HUNG:'paused', P_ERROR:'error', P_EMERGENCY_STOP:'error',
  P_FRAMING:'framing', P_FRAME_READY:'framing', P_MEASURE:'measuring',
  P_WORK_BUSY:'busy', P_UPGRADE:'updating'
};
function decode(data) {
  const m=data?.curMode;
  if (!m?.mode) throw Error('Missing xTool runtime status');
  const mode=String(m.mode).toUpperCase(), sub=String(m.subMode||'').toUpperCase();
  const phase={WORKREADY:'ready',WORKING:'running',WORKPAUSE:'paused'}[sub];
  return (['WORK','P_WORK'].includes(mode) && phase) || codes[mode] ||
    (mode==='P_WORK' && !sub ? 'idle' : 'unknown');
}
function eventState({url='',data={}}) {
  if(!['/work/status','/device/status','/work/result'].includes('/'+url.replace(/^\//,''))) return;
  if(!['STATUS_CONTROLLER','WORK_RESULT'].includes(data.module)) return;
  if(String(data.info).toLowerCase()==='framing') return data.type==='WORK_FINISHED'?'idle':'framing';
  if(data.result==='failed') return 'error';
  return {WORK_PREPARED:'ready',WORK_STARTED:'running',WORK_PAUSED:'paused',
    WORK_RESUMED:'running',WORK_FINISHED:'finished',WORK_CANCELLED:'cancelled'}[data.type];
}
// Release only on a fresh, positively inactive sample. Never use a blind off timer.
function demand(previous, state, now, delay) {
  if(['ready','running','paused'].includes(state)) return {on:true};
  if(!previous.on) return {on:false};
  if(!['idle','finished','sleeping','cancelled'].includes(state)) return {on:true};
  const since=previous.since??now;
  return now-since>=delay*1000 ? {on:false} : {on:true,since};
}
module.exports={decode,eventState,demand};
