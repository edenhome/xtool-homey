'use strict';

function runtime(data) {
  const values = {};
  const raw = data.cpuTemp;
  if (Number.isFinite(raw)) {
    const c = Math.abs(raw) > 500 ? raw / 1000 : raw;
    if (c >= -50 && c <= 180) values.cpu_temperature = Math.round(c * 10) / 10;
  }
  const id = data.curMode?.taskId;
  if (typeof id === 'string' || Number.isFinite(id)) values.job_id = String(id).trim() || 'None';
  const alarm = data.curAlarmInfo?.alarm;
  if (alarm !== undefined) {
    const active = Array.isArray(alarm) ? alarm.length > 0 :
      alarm && typeof alarm === 'object' ? Object.keys(alarm).length > 0 :
      Boolean(alarm) && alarm !== '0';
    values.alarm_active = active;
    values.alarm_detail = active ? String(typeof alarm === 'object' ? JSON.stringify(alarm) : alarm).slice(0,200) : 'None';
  }
  return values;
}

function extras(source, data) {
  const values = {};
  if (source === 'uv-laser' && [true,false,1,0,'1','0'].includes(data.uv_ready))
    values.uv_ready = [true,1,'1'].includes(data.uv_ready);
  if (source === 'statistics') {
    for (const [field,key] of [['numOnlineWorking','online_jobs'],['numOfflineWorking','offline_jobs']])
      if (Number.isSafeInteger(data[field]) && data[field] >= 0) values[key] = data[field];
  }
  if (source === 'machineInfo') {
    const firmware = data.firmware;
    if (typeof firmware?.package_version === 'string') values.firmware_version = firmware.package_version;
    const flags = firmware?.accessories_status;
    if (flags && typeof flags === 'object') {
      const names = Object.keys(flags).filter(k => flags[k] === true).sort().map(k =>
        k.startsWith('bluetooth_dongle') ? 'Bluetooth dongle' : k.replace(/_app$/, '').replaceAll('_',' '));
      values.connected_accessories = names.join(', ') || 'None';
    }
  }
  return values;
}
module.exports = { runtime, extras };
