#pragma once
#include <Arduino.h>
// Embedded display enhancement (never formats LittleFS).
static const char HEALTH_HUD_IDLE_JS[] PROGMEM = R"HUDIDLE(
(function(){
'use strict';
/* Health HUD v0.7.3: ES5, iOS 12 compatible. Diagnostic interface, not medical alarm. */
var H=window.HUD;
if(!H||!H.S||document.getElementById('hh-idle'))return;
var DOWN_MS=120000,SNOOZE_MS=600000;
var since=0,snoozeUntil=0,shown=false,lastReason='';
var idleEnabled=true;try{idleEnabled=window.localStorage.getItem('healthhud.screensaver.enabled.v1')!=='0';}catch(e){}
var style=document.createElement('style');
style.textContent='\
#hh-fullscreen{position:absolute;right:306px;top:3px;width:26px;height:23px;z-index:70;opacity:.47;color:#8bcde8;cursor:pointer;border:1px solid rgba(75,183,230,.18);border-radius:2px;transition:opacity .3s,border-color .3s;background:rgba(2,15,31,.3)}\
#hh-fullscreen:hover,#hh-fullscreen:focus{opacity:1;border-color:rgba(95,216,255,.5)}\
#hh-fullscreen svg{display:block;margin:3px auto 0;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.3}\
.flow #hh-fullscreen{position:relative;right:auto;top:auto;display:inline-block;vertical-align:middle;margin:0 0 4px 10px}\
#hh-fs-tip{position:fixed;z-index:400;bottom:17px;left:50%;-webkit-transform:translateX(-50%);transform:translateX(-50%);background:rgba(3,16,33,.97);border:1px solid rgba(94,207,255,.5);box-shadow:0 0 20px rgba(22,103,167,.2);padding:12px 18px;font:12px/1.5 Arial,sans-serif;letter-spacing:.2px;color:#def2ff;max-width:85vw;text-align:center;display:none;pointer-events:none}\
#hh-idle{position:fixed;left:0;top:0;width:100%;height:100%;z-index:250;display:none;overflow:hidden;color:#d8f0ff;isolation:isolate;background:radial-gradient(ellipse at 69% 48%,#08192d 0%,#030914 46%,#010307 92%);font-family:Arial,sans-serif;-webkit-font-smoothing:antialiased}\
#hh-idle.hh-visible{display:block}\
#hh-idle:before{content:"";position:absolute;left:0;right:0;top:0;bottom:0;background-image:linear-gradient(rgba(53,145,208,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(53,145,208,.035) 1px,transparent 1px);background-size:32px 32px;pointer-events:none}\
#hh-idle:after{content:"";position:absolute;left:3%;top:5%;right:3%;bottom:5%;border:1px solid rgba(70,155,208,.13);pointer-events:none}\
.hh-idle-logo{position:absolute;left:8%;top:10%;font-size:11px;letter-spacing:4px;color:#6fbedf;text-transform:uppercase;opacity:.67}\
.hh-idle-kicker{position:absolute;left:8%;top:33%;font-size:10px;letter-spacing:4px;color:#6d9cb6;text-transform:uppercase}\
.hh-idle-clock{position:absolute;left:7.6%;top:37%;font-size:70px;font-weight:200;letter-spacing:4px;color:#c8e8fa;text-shadow:0 0 24px rgba(24,116,174,.15)}\
.hh-idle-date{position:absolute;left:8%;top:53%;font-size:12px;letter-spacing:2.4px;color:#6894ae;text-transform:uppercase}\
.hh-idle-rule{position:absolute;left:8%;top:64%;width:33%;max-width:380px;height:1px;background:linear-gradient(90deg,rgba(109,195,240,.6),rgba(109,195,240,0))}\
.hh-idle-state{position:absolute;left:8%;top:67%;font-size:12px;letter-spacing:2px;color:#d39b9e;text-transform:uppercase}\
.hh-idle-detail{position:absolute;left:8%;top:72%;font-size:11px;color:#68889f;line-height:1.7;max-width:37%;letter-spacing:.25px}\
.hh-idle-body{position:absolute;left:50%;top:9%;width:35%;height:81%;object-fit:contain;opacity:.23;-webkit-filter:drop-shadow(0 0 12px rgba(38,155,255,.32));filter:drop-shadow(0 0 12px rgba(38,155,255,.32));-webkit-animation:hh-drift 75s ease-in-out infinite alternate;animation:hh-drift 75s ease-in-out infinite alternate;pointer-events:none}\
.hh-idle-scan{position:absolute;left:52%;top:13%;width:32%;height:73%;border:1px solid rgba(85,191,245,.13);border-radius:50%;box-shadow:0 0 80px rgba(21,115,185,.025),inset 0 0 55px rgba(21,115,185,.025);pointer-events:none}\
.hh-idle-scan:before{content:"";position:absolute;left:11%;top:11%;right:11%;bottom:11%;border:1px dashed rgba(99,186,224,.10);border-radius:50%}\
.hh-idle-glow{position:absolute;left:64%;top:40%;height:9px;width:9px;border-radius:50%;background:#953e55;box-shadow:0 0 27px 7px rgba(150,39,76,.22);-webkit-animation:hh-breathe 11s ease-in-out infinite;animation:hh-breathe 11s ease-in-out infinite;pointer-events:none}\
.hh-idle-bottom{position:absolute;right:7%;bottom:9%;text-transform:uppercase;letter-spacing:2px;font-size:9px;color:#547892}\
#hh-idle-return{position:absolute;left:8%;bottom:9%;padding:10px 13px;color:#8fbacb;background:rgba(10,36,61,.3);border:1px solid rgba(96,176,220,.20);font:10px Arial,sans-serif;letter-spacing:1.4px;text-transform:uppercase;cursor:pointer}\
#hh-idle-return:hover,#hh-idle-return:focus{border-color:rgba(95,216,255,.55);color:#deefff}\
#hh-idle-fs{position:absolute;right:7%;top:9%;border:1px solid rgba(96,176,220,.18);padding:7px 9px;background:rgba(4,19,35,.3);color:#628fa7;font:10px Arial,sans-serif;letter-spacing:1.2px;text-transform:uppercase;cursor:pointer}\
@-webkit-keyframes hh-drift{from{-webkit-transform:translate3d(-8px,5px,0)}to{-webkit-transform:translate3d(8px,-5px,0)}}\
@keyframes hh-drift{from{transform:translate3d(-8px,5px,0)}to{transform:translate3d(8px,-5px,0)}}\
@-webkit-keyframes hh-breathe{0%,100%{opacity:.27;-webkit-transform:scale(.76)}50%{opacity:.67;-webkit-transform:scale(1.18)}}\
@keyframes hh-breathe{0%,100%{opacity:.27;transform:scale(.76)}50%{opacity:.67;transform:scale(1.18)}}\
@media(max-width:650px){.hh-idle-body{left:39%;width:59%;opacity:.16}.hh-idle-scan{left:40%;width:55%}.hh-idle-clock{top:37%;font-size:52px}.hh-idle-date{top:50%}.hh-idle-kicker{top:32%}.hh-idle-detail{max-width:76%}.hh-idle-rule{width:75%}.hh-idle-state{top:66%}}\
@media(prefers-reduced-motion:reduce){.hh-idle-body,.hh-idle-glow{-webkit-animation:none!important;animation:none!important}}';
document.head.appendChild(style);
var nav=document.getElementById('nav');
var fs=document.createElement('button');fs.type='button';fs.id='hh-fullscreen';fs.title='Fullscreen / iPad Home Screen mode';fs.setAttribute('aria-label','Enter or exit fullscreen');
fs.innerHTML='<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 7V2h5M11 2h5v5M16 11v5h-5M7 16H2v-5"/></svg>';
if(nav)nav.appendChild(fs);
var tip=document.createElement('div');tip.id='hh-fs-tip';tip.textContent='On this iPad: open Safari Share → Add to Home Screen, then launch Health HUD from its icon for an app-like display.';document.body.appendChild(tip);
var tipTimer=null;
function notice(s){tip.textContent=s;tip.style.display='block';if(tipTimer)clearTimeout(tipTimer);tipTimer=setTimeout(function(){tip.style.display='none';},7000);}
function fullscreen(){var d=document,el=d.documentElement;
 var exit=d.exitFullscreen||d.webkitExitFullscreen||d.webkitCancelFullScreen;
 var enter=el.requestFullscreen||el.webkitRequestFullscreen||el.webkitRequestFullScreen;
 try{
  if(d.fullscreenElement||d.webkitFullscreenElement){if(exit){var z=exit.call(d);if(z&&z.catch)z.catch(function(){notice('Could not exit fullscreen.');});}return;}
  if(enter){var r=enter.call(el);if(r&&r.catch)r.catch(function(){notice('Fullscreen unavailable here. On iPad, use Safari Share → Add to Home Screen.');});return;}
  if(navigator.standalone){notice('Already running in Home Screen app mode.');return;}
  notice('On this iPad: Safari Share → Add to Home Screen, then open the new Health HUD icon.');
 }catch(e){notice('Fullscreen unavailable here. On iPad, use Safari Share → Add to Home Screen.');}}
fs.onclick=fullscreen;
var saver=document.createElement('div');saver.id='hh-idle';saver.setAttribute('role','region');saver.setAttribute('aria-label','Health HUD standby screen');
saver.innerHTML='<div class="hh-idle-logo">H E A L T H &nbsp; / &nbsp; H U D</div>'+
 '<div class="hh-idle-scan"></div><img class="hh-idle-body" src="assets/body.png" alt="" aria-hidden="true"><div class="hh-idle-glow"></div>'+
 '<div class="hh-idle-kicker">SYSTEM / STANDBY</div><div class="hh-idle-clock" id="hh-time">--:--</div><div class="hh-idle-date" id="hh-date"></div>'+
 '<div class="hh-idle-rule"></div><div class="hh-idle-state" id="hh-state">HEART RATE LINK LOST</div>'+
 '<div class="hh-idle-detail" id="hh-detail">Waiting for the Helio Strap. This is a visual standby screen, not a health alert.</div>'+
 '<button id="hh-idle-return" type="button">VIEW DASHBOARD &nbsp; / &nbsp; 10 MIN</button>'+
 '<button id="hh-idle-fs" type="button">FULLSCREEN</button><div class="hh-idle-bottom">AUTOMATIC RECONNECTION ENABLED &nbsp; // &nbsp; ARCHIVED HEALTH DATA PRESERVED</div>';
document.body.appendChild(saver);document.getElementById('hh-idle-fs').onclick=fullscreen;
document.getElementById('hh-idle-return').onclick=function(){snoozeUntil=Date.now()+SNOOZE_MS;setVisible(false);};
function pad(n){return n<10?'0'+n:''+n;}
function tickClock(){var d=new Date(),h=d.getHours(),ap=h>=12?'PM':'AM';h=h%12;if(!h)h=12;
 document.getElementById('hh-time').textContent=pad(h)+':'+pad(d.getMinutes())+' '+ap;
 document.getElementById('hh-date').textContent=['SUN','MON','TUE','WED','THU','FRI','SAT'][d.getDay()]+'  /  '+['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][d.getMonth()]+' '+pad(d.getDate())+'  /  '+d.getFullYear();}
function setVisible(on){if(shown===on)return;shown=on;window.HUD_IDLE_ACTIVE=on;saver.className=on?'hh-visible':'';if(on)tickClock();}
window.HUD_IDLE_CONFIG={getEnabled:function(){return idleEnabled;},setEnabled:function(v){idleEnabled=!!v;since=0;snoozeUntil=0;try{window.localStorage.setItem('healthhud.screensaver.enabled.v1',idleEnabled?'1':'0');}catch(e){}if(!idleEnabled)setVisible(false);}};
function update(){if(!idleEnabled||H.page==='settings'||H.demo){since=0;setVisible(false);return;}
 var now=Date.now(),S=H.S,received=S.live&&S.live.rx&&now-S.live.rx<15000;
 var online=!!S.apiOk&&!!received;
 var ble=online&&S.live.ble===true;
 if(ble){since=0;snoozeUntil=0;setVisible(false);return;}
 if(!since)since=now;
 if(now-since>=DOWN_MS && now>=snoozeUntil){
  var reason=online?'HEART RATE LINK LOST':'HUD CONNECTION UNAVAILABLE';
  if(reason!==lastReason){lastReason=reason;document.getElementById('hh-state').textContent=reason;
   document.getElementById('hh-detail').textContent=online?'Helio Strap disconnected. The Health HUD is waiting for Bluetooth reconnection. Historical Apple Health data is still available.':'Unable to verify the live connection with the ESP32. Waiting for the dashboard data feed to resume.';}
  setVisible(true);
 }
 if(shown)tickClock();
}
update();setInterval(update,1000);
})();

)HUDIDLE";
