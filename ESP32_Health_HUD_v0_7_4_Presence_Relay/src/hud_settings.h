#pragma once
#include <Arduino.h>
// Settings tab, local saver toggle, and authenticated OTA browser form, embedded in app flash.
static const char HEALTH_HUD_SETTINGS_JS[] PROGMEM = R"HUDSETTINGS(
(function(){
'use strict';
/* v0.7.3: Settings and token-authenticated browser OTA. ES5 for iOS 12. */
var H=window.HUD,stage=document.getElementById('stage'),tabs=document.getElementById('tabs');
if(!H||!H.S||!stage||!tabs||document.getElementById('p-settings'))return;
var CSS='\
#tabs .tab{padding-left:9px;padding-right:9px;letter-spacing:1.15px}\
#hh-settings{color:#cae6f6}\
.hh-s-panel{padding:34px 17px 12px;overflow:hidden}\
.hh-s-kicker{font-size:9px;letter-spacing:2px;text-transform:uppercase;color:#6f98b1}\
.hh-s-heading{font-size:24px;letter-spacing:1.1px;color:#e2f6ff;margin:8px 0 9px}\
.hh-s-copy{font-size:11px;line-height:1.65;color:#91b7ce;letter-spacing:.2px}\
.hh-s-rule{height:1px;background:linear-gradient(90deg,rgba(76,190,240,.35),rgba(76,190,240,0));margin:15px 0}\
.hh-s-row{display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:space-between;justify-content:space-between;margin:18px 0}\
.hh-s-toggle{height:30px;width:62px;border:1px solid rgba(85,182,226,.6);background:#081e33;border-radius:16px;position:relative;cursor:pointer}\
.hh-s-toggle:after{content:"";position:absolute;width:22px;height:22px;top:3px;left:4px;border-radius:50%;background:#5b8298;-webkit-transition:left .2s;transition:left .2s}\
.hh-s-toggle.on{background:#073a43;border-color:rgba(63,224,153,.7)}\
.hh-s-toggle.on:after{left:34px;background:#35e0a0}\
.hh-s-input{display:block;width:100%;height:32px;padding:6px 9px;font-size:12px;background:rgba(2,16,34,.85);color:#e4f6ff;border:1px solid rgba(75,162,209,.47);margin:5px 0;-webkit-user-select:text;user-select:text}\
.hh-s-file{height:36px;font-size:11px;padding:6px 4px;cursor:pointer}\
.hh-s-label{display:block;margin-top:11px;font-size:9px;letter-spacing:1.1px;color:#78aac6;text-transform:uppercase}\
.hh-s-btn{cursor:pointer;display:inline-block;min-height:30px;padding:8px 11px;border:1px solid rgba(80,187,235,.55);background:rgba(15,68,107,.26);color:#addff5;font-size:10px;letter-spacing:1px;text-transform:uppercase;vertical-align:middle;margin-right:6px;margin-top:8px}\
.hh-s-btn:disabled{opacity:.35;cursor:default}\
.hh-s-btn:focus,.hh-s-btn:hover{border-color:#82e1ff;color:#fff}\
.hh-s-msg{font-size:10px;line-height:1.5;margin-top:9px;color:#95bbd3;white-space:normal;overflow-wrap:break-word}\
.hh-s-progress{height:6px;margin:12px 0 0;background:#0c3047;border:1px solid rgba(60,130,180,.35)}\
.hh-s-progress>div{height:100%;width:0;background:linear-gradient(90deg,#297eaf,#4de6d4);-webkit-transition:width .3s;transition:width .3s}\
.hh-s-note{font-size:10px;color:#e0b16f;line-height:1.55;margin-top:11px}\
.hh-s-stat{margin:12px 0 0;font-size:11px;line-height:1.95;color:#7db3d1;letter-spacing:.6px}\
.hh-s-stat b{color:#d3efff;font-weight:normal;letter-spacing:0}\
.flow #p-settings{display:none}\
.flow #p-settings.on{display:-webkit-flex;display:flex}\
.flow .hh-s-panel{min-height:240px}\
';
var style=document.createElement('style');style.textContent=CSS;document.head.appendChild(style);
var tab=document.createElement('span');tab.className='tab';tab.id='hh-settings';tab.setAttribute('data-p','settings');tab.textContent='Settings';tabs.appendChild(tab);
var page=document.createElement('div');page.id='p-settings';page.className='page';
page.innerHTML='<div class="pn hh-s-panel" style="left:14px;top:52px;width:464px;height:276px">'+
 '<div class="ttl">DISPLAY / STANDBY</div><div class="hh-s-kicker">LOCAL DISPLAY PREFERENCES</div><div class="hh-s-heading">Screensaver</div>'+
 '<div class="hh-s-copy">Show the anatomical standby view after the Helio Strap disconnects or the ESP32 live feed is unavailable for 2 continuous minutes.</div>'+
 '<div class="hh-s-row"><div><div id="hh-idle-label" class="hh-s-kicker">ENABLED</div><div class="hh-s-copy">Automatic standby • 120 seconds</div></div><button id="hh-idle-toggle" class="hh-s-toggle" type="button" role="switch" aria-label="Enable automatic screensaver" aria-checked="true"></button></div>'+
 '<div class="hh-s-rule"></div><div class="hh-s-copy">This setting is saved on this browser. Bluetooth, Apple Health syncing and record storage continue even when standby is disabled.</div></div>'+
 '<div class="pn hh-s-panel" style="left:488px;top:52px;width:521px;height:657px">'+
 '<div class="ttl">SYSTEM / SOFTWARE DELIVERY</div><div class="hh-s-kicker">LOCAL NETWORK • AUTHENTICATED</div><div class="hh-s-heading">Over-the-air updates</div>'+
 '<div class="hh-s-copy">Install a compiled ESP32 firmware image over Wi-Fi. The inactive firmware slot is updated. LittleFS health records and injury files are not overwritten.</div>'+
 '<label class="hh-s-label" for="hh-ota-token">API TOKEN (X-HUD-Token)</label><input id="hh-ota-token" class="hh-s-input" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Secret from src/config.h">'+
 '<button id="hh-ota-check" type="button" class="hh-s-btn">VERIFY OTA ACCESS</button><div id="hh-ota-slot" class="hh-s-msg">Enter your local API token to check the update slot.</div>'+
 '<div class="hh-s-rule"></div><label class="hh-s-label" for="hh-ota-file">COMPILED FIRMWARE IMAGE (.BIN)</label>'+
 '<input id="hh-ota-file" type="file" class="hh-s-input hh-s-file" accept=".bin,application/octet-stream">'+
 '<div class="hh-s-copy">Choose <b>firmware.bin</b> from PlatformIO, not the project ZIP or littlefs.bin.</div>'+
 '<button id="hh-ota-install" type="button" class="hh-s-btn">INSTALL FIRMWARE</button><div class="hh-s-progress"><div id="hh-ota-progress"></div></div>'+
 '<div id="hh-ota-result" class="hh-s-msg">Ready. The current HUD will remain active until installation is complete.</div>'+
 '<div class="hh-s-note">Use trusted Wi-Fi only: the HTTP connection is unencrypted and firmware binaries are not cryptographically signed. Never disconnect ESP32 power during an update.</div></div>'+
 '<div class="pn hh-s-panel" style="left:14px;top:338px;width:464px;height:371px">'+
 '<div class="ttl">SYSTEM / STATUS &amp; BACKUP</div><div class="hh-s-kicker">DEVICE TELEMETRY</div><div class="hh-s-heading" style="font-size:21px">Health HUD / <span id="hh-current-fw">--</span></div>'+
 '<div id="hh-stats" class="hh-s-stat">Reading system status...</div><div class="hh-s-rule" style="margin:10px 0"></div>'+
 '<div class="hh-s-copy">Before your first OTA-capable USB install, save copies of your measurements and injuries. Exports are not a full flash backup.</div>'+
 '<button id="hh-export-records" type="button" class="hh-s-btn">MEASUREMENTS</button><button id="hh-export-injuries" type="button" class="hh-s-btn">INJURIES</button></div>';
stage.insertBefore(page,document.getElementById('toast'));
var onOff=document.getElementById('hh-idle-toggle'),label=document.getElementById('hh-idle-label');
function getSaver(){return window.HUD_IDLE_CONFIG?window.HUD_IDLE_CONFIG.getEnabled():true;}
function renderSaver(){var v=getSaver();onOff.className='hh-s-toggle'+(v?' on':'');onOff.setAttribute('aria-checked',v?'true':'false');label.textContent=v?'ENABLED':'DISABLED';}
onOff.onclick=function(){if(window.HUD_IDLE_CONFIG)window.HUD_IDLE_CONFIG.setEnabled(!getSaver());renderSaver();};renderSaver();
function status(){var s=H.S.status;if(!s)return;document.getElementById('hh-current-fw').textContent=s.fw||'unknown';
 document.getElementById('hh-stats').innerHTML='BLUETOOTH &nbsp; <b>'+(s.ble&&s.ble.connected?'CONNECTED':'DISCONNECTED')+'</b><br>UPTIME &nbsp; <b>'+Math.floor((s.uptime||0)/60)+' MIN</b><br>RECORDED HEART-RATE MINUTES &nbsp; <b>'+(s.hr_minutes||0)+'</b><br>LITTLEFS USED &nbsp; <b>'+((s.fs_used||0)/1048576).toFixed(1)+' / '+((s.fs_total||0)/1048576).toFixed(1)+' MiB</b>';}
tab.onclick=function(){H.showPage('settings');status();};setInterval(function(){if(H.page==='settings')status();},3000);
document.getElementById('hh-export-records').onclick=function(){window.location.href='/api/export?fmt=json';};
document.getElementById('hh-export-injuries').onclick=function(){window.location.href='/api/injuries';};
var tokenEl=document.getElementById('hh-ota-token'),resultEl=document.getElementById('hh-ota-result');
var bar=document.getElementById('hh-ota-progress'),install=document.getElementById('hh-ota-install');
var inProgress=false;
function message(txt,success){resultEl.textContent=txt;resultEl.style.color=success===true?'#75eab7':(success===false?'#ff9a9c':'#95bbd3');}
function request(method,url,token,done){var xhr=new XMLHttpRequest();xhr.open(method,url,true);xhr.timeout=180000;xhr.setRequestHeader('X-HUD-Token',token);
 xhr.onload=function(){var obj;try{obj=JSON.parse(xhr.responseText);}catch(e){obj=null;}done(xhr.status,obj);};
 xhr.onerror=function(){done(0,null);};xhr.ontimeout=function(){done(0,null);};return xhr;}
document.getElementById('hh-ota-check').onclick=function(){var token=tokenEl.value,view=document.getElementById('hh-ota-slot');
 if(!token){view.textContent='Enter the API token first.';return;}view.textContent='Checking partition...';
 var xhr=request('GET','/api/ota/status',token,function(http,j){
  if(http===200&&j&&j.ok&&j.ota_ready){view.textContent='READY • '+j.fw+' • '+j.current_slot+' → '+j.next_slot+' • max '+(j.max_binary_bytes/1048576).toFixed(2)+' MiB';}
  else{view.textContent=http===401?'Incorrect API token.':'OTA slot unavailable. Check firmware version and Wi-Fi connection.';}
 });xhr.send();};
install.onclick=function(){
 if(inProgress)return;
 var token=tokenEl.value,files=document.getElementById('hh-ota-file').files,file=files&&files[0];
 if(!token){message('Enter your API token.',false);return;}
 if(!file||!(/\.bin$/i).test(file.name)){message('Select the compiled firmware.bin file, not a ZIP.',false);return;}
 if(file.size<65536||file.size>1572864){message('Firmware binary must fit inside the 1.5 MiB OTA partition.',false);return;}
 if(!window.confirm('Upload '+file.name+' to your ESP32? It will restart after a successful update.'))return;
 inProgress=true;install.disabled=true;bar.style.width='0%';message('Uploading firmware to inactive OTA slot...');
 var data=new FormData();data.append('firmware',file,file.name);
 var xhr=request('POST','/api/ota',token,function(http,j){
  inProgress=false;install.disabled=false;
  if(http===200&&j&&j.ok){bar.style.width='100%';message('Validated. ESP32 is restarting; the page will reload in 15 seconds.',true);setTimeout(function(){location.reload();},15000);}
  else{message(http===401?'Invalid API token.':(j&&j.error?j.error:'Update interrupted or rejected. Previous firmware should remain active.'),false);}
 });
 xhr.upload.onprogress=function(ev){if(ev.lengthComputable)bar.style.width=Math.min(99,Math.round(ev.loaded/ev.total*100))+'%';};
 xhr.send(data);
};
})();

)HUDSETTINGS";
