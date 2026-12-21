# xTool Laser Monitor for Homey

Unofficial SDK 3 local app for Homey Pro, Pro mini and Self-Hosted Server (Homey 12+). Designed for the F2 Ultra UV. Experimental pending physical verification. The scope is job monitoring and extraction requests. No commands for laser operation, cameras, alarms or accessory settings.

## Setup

1. Use a trusted LAN and reserve a fixed private IPv4 address for the laser. Homey must reach the laser directly.
2. With Node 24 and Homey CLI, run npm ci, npm test, npm run validate and npm run build. Verify the active Homey before running npx homey app install. Developer installs are local to that Homey.
3. Power on the idle laser. Add Device → xTool Laser Monitor → F2 Ultra UV. Enter its IP address. Confirm on the machine if requested. V1 uses HTTP 8080, V2 uses WebSocket over TLS 28900. The first V2 certificate is trusted on pairing and pinned thereafter. A new IP or changed certificate requires verifying the device and pairing again. Use only a trusted network during initial pairing.
4. Create two Homey Flows for a dedicated extractor with a suitable existing controller.
   - When **Extraction is needed**, turn the extractor on.
   - When **Extraction run-on has finished**, check **The laser is connected** and **Extraction is not needed**, then turn it off. Do not add another timer.
5. Set run-on in device settings (5–900 seconds, default 60). For a shared extractor check every source before turning off.

## Verify before use

Start with notifications in place of switch actions. Check jobs, pause, finish, a new job during run-on and loss of communication. Monitor actual airflow independently. Never rely on Homey as a safety interlock. Confirm extraction before processing. A ready event may arrive late or be absent. V1 samples about every two seconds and may miss short jobs. V2 also listens for live events. Offline detection has a timeout. Some firmware may only return to idle after a job, so use the extraction cards rather than a job-finished event.

Ready, running and paused request extraction. Confirmed idle, finished, cancelled or sleeping start the run-on. Errors, unknown states and disconnections retain an active request and reset the countdown. Homey retries after ten seconds. The request is a software state only. Physical switch state and airflow are not measured. An unavailable Homey or failed Flow may miss a change. Check the fan manually after an outage.

## Development

The tests use loopback ports 8080 and 28900 and OpenSSL (Git for Windows or PATH). Protocol reference [thecodingdad/ha-xtool](https://github.com/thecodingdad/ha-xtool) revision b9ed34e, MIT, see THIRD_PARTY_LICENSE.txt. No xTool cloud login required. Independent of xTool and Athom.
