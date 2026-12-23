/* Health HUD v0.5.0 core: data layer, heart renderer, ECG, charts, overview. ES5 for iOS 12 Safari. */
(function(){
"use strict";
var CFG=window.HUD_CONFIG||{};
var DEMO=!!(window.HUD_FORCE_DEMO||/[?&]demo=1/.test(location.search));
var H=window.HUD={cfg:CFG,demo:DEMO,pages:{}};
function $(i){return document.getElementById(i);}
H.$=$;
function mk(parent,tag,cls,html,css){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;if(css){if(/(left|right|top|bottom):/.test(css)&&css.indexOf('position')<0)css='position:absolute;'+css;e.style.cssText=css;}parent.appendChild(e);return e;}
H.mk=mk;
function pad(n){return n<10?'0'+n:''+n;}
function fmtAge(s){if(s==null)return '--';s=Math.max(0,Math.round(s));if(s<60)return s+'s';if(s<3600)return Math.round(s/60)+'m';if(s<86400)return Math.round(s/3600)+'h';return Math.round(s/86400)+'d';}
H.fmtAge=fmtAge;
function fmtN(v,d){return (v==null||isNaN(v))?'--':Number(v).toFixed(d||0);}
H.fmtN=fmtN;
function clamp(v,a,b){return v<a?a:(v>b?b:v);}
H.clamp=clamp;

/* ------------------------------------------------------------------ stage scaling */
function fit(){var w=window.innerWidth,h=window.innerHeight,flow=(w/h)<1.15,st=$('stage');
 if(H.flow!==undefined&&H.flow!==flow){location.reload();return;}   /* layout family changed (rotation): rebuild */
 H.flow=flow;document.body.className=flow?'flow':'';document.documentElement.className=flow?'flow':'';
 if(!flow){var s=Math.min(w/1024,h/768),t='translate('+((w-1024*s)/2)+'px,'+((h-768*s)/2)+'px) scale('+s+')';st.style.zoom='';st.style.width='1024px';st.style.webkitTransform=t;st.style.transform=t;H.scale=s;}
 else{var z=Math.min(1.3,w/522);st.style.webkitTransform='none';st.style.transform='none';st.style.zoom=z;st.style.width=(w/z)+'px';H.scale=z;}}
window.addEventListener('resize',fit);window.addEventListener('orientationchange',function(){setTimeout(fit,200);});fit();

/* hi-dpi canvas helper: width/height attributes are CSS px, internal buffer is doubled */
H.prep=function(cv){var w=+cv.getAttribute('width'),h=+cv.getAttribute('height');cv.width=w*2;cv.height=h*2;cv.style.width=w+'px';cv.style.height=h+'px';var c=cv.getContext('2d');c.scale(2,2);cv._w=w;cv._h=h;return c;};
H.newCanvas=function(parent,w,h,css,cls){var c=mk(parent,'canvas',cls||'ch',null,css);c.setAttribute('width',w);c.setAttribute('height',h);c._c=H.prep(c);return c;};

/* ------------------------------------------------------------------ metric registry */
H.M={
 hr:{n:'Heart rate',u:'bpm',d:0,col:'#ff5470'},
 rhr:{n:'Resting HR',u:'bpm',d:0,col:'#ff8ea1'},
 hrv:{n:'HRV (SDNN)',u:'ms',d:0,col:'#5fd8ff'},
 rr:{n:'Respiratory rate',u:'brpm',d:1,col:'#5fd8ff'},
 spo2:{n:'Blood oxygen',u:'%',d:1,col:'#7fe6ff'},
 temp:{n:'Temperature',u:'\u00b0C',d:1,col:'#9be8ff'},
 steps:{n:'Steps',u:'steps',d:0,col:'#4fa8ff',cum:1},
 dist:{n:'Distance',u:'km',d:2,col:'#4fa8ff',cum:1},
 kcal:{n:'Active energy',u:'kcal',d:0,col:'#ffb04f',cum:1},
 sleep:{n:'Sleep',u:'h',d:1,col:'#a98cff',daily:1}
};
H.MK=['hr','rhr','hrv','rr','spo2','temp','steps','dist','kcal','sleep'];

/* ------------------------------------------------------------------ state */
var S=H.S={live:{bpm:null,ageS:null,rx:0,ble:false,rr:[],state:'off'},latest:{},status:null,apiOk:false,hist:{},t0:Date.now()};

/* ------------------------------------------------------------------ demo generators (clearly flagged SIMULATED) */
function rnd(seed){var x=Math.sin(seed*127.1+311.7)*43758.5453;return x-Math.floor(x);}
var demoBpm=72;
function demoLive(t){var tgt=70+7*Math.sin(t/23000)+3*Math.sin(t/5200)+(Math.sin(t/61000)>0.92?22:0);demoBpm+=(tgt-demoBpm)*0.08;
 var rr=60000/demoBpm;return {bpm:Math.round(demoBpm),age_s:0.4,connected:true,rr:[Math.round(rr+10*Math.sin(t/900)),Math.round(rr-12*Math.sin(t/1100))]};}
function demoLatest(){return {m:{rhr:{v:57,age_s:5400},hrv:{v:52,age_s:5400},rr:{v:14.2,age_s:5400},spo2:{v:97.6,age_s:9000},temp:{v:36.6,age_s:14000},
 steps:{v:7842,age_s:600},dist:{v:5.62,age_s:600},kcal:{v:312,age_s:600}},
 sleep:{total_min:444,deep:106,rem:112,light:226,awake:18,end_age_s:61000},cov:{}};}
var RANGES={'1h':[60,3600],'6h':[72,21600],'24h':[96,86400],'7d':[168,604800],'30d':[120,2592000],'90d':[90,7776000],'today':[24,86400]};
H.RANGES=RANGES;
function demoHist(m,range){var r=RANGES[range]||RANGES['24h'],n=r[0],span=r[1],dt=span/n,now=Date.now()/1000,t0=now-span,v=[],i,t,x,base;
 if(m==='sleep'){var days=range==='7d'?7:(range==='30d'?30:90);dt=86400;n=days;t0=now-days*86400;
  for(i=0;i<n;i++)v.push(Math.round((6.6+1.1*rnd(i+3))*60));return {m:m,t0:t0,dt:dt,n:n,v:v};}
 for(i=0;i<n;i++){t=t0+i*dt;var hod=((t/3600)%24+24)%24;
  if(m==='hr'){base=66+14*Math.max(0,Math.sin((hod-7)/24*6.283))+9*rnd(i*3.1)+(rnd(i*7.7)>0.93?30:0);v.push(Math.round(base));}
  else if(m==='rhr')v.push(Math.round(57+2*Math.sin(t/86400/3)+rnd(i)*1.5));
  else if(m==='hrv')v.push(Math.round(52+9*Math.sin(t/86400/2.3)+8*rnd(i*2.2)));
  else if(m==='rr')v.push(+(14+0.9*Math.sin(t/7200)+rnd(i)*0.6).toFixed(1));
  else if(m==='spo2')v.push(+(97.4+0.9*rnd(i*1.3)).toFixed(1));
  else if(m==='temp')v.push(+(36.5+0.25*Math.sin(t/86400*6.283-2)+0.1*rnd(i)).toFixed(2));
  else {var act=Math.max(0,Math.sin((hod-8)/14*3.1416));var perBin=(m==='steps'?600:(m==='dist'?0.45:28))*(dt/3600)*act*(0.5+rnd(i*5.3));
   v.push(m==='steps'?Math.round(perBin):+perBin.toFixed(2));}
 }
 return {m:m,t0:t0,dt:dt,n:n,v:v};}

/* ------------------------------------------------------------------ data fetching */
function xhr(url,ok,fail,method,body,hdr){var x=new XMLHttpRequest();x.open(method||'GET',url,true);x.timeout=6000;if(body)x.setRequestHeader('Content-Type','text/plain');
 x.onload=function(){if(x.status>=200&&x.status<300){var j=null;try{j=JSON.parse(x.responseText);}catch(e){}ok(j);}else if(fail)fail();};
 x.onerror=x.ontimeout=function(){if(fail)fail();};x.send(body||null);}
H.xhr=xhr;
H.getHist=function(m,range,cb){var key=m+'|'+range,c=S.hist[key],now=Date.now();
 if(c&&now-c.at<(range==='1h'?20000:60000)){cb(c.d);return;}
 if(DEMO){var d=demoHist(m,range);S.hist[key]={at:now,d:d};cb(d);return;}
 xhr('api/history?m='+m+'&range='+range,function(j){if(j){S.hist[key]={at:now,d:j};cb(j);}else cb(null);},function(){cb(c?c.d:null);});};

function pollLive(){
 if(DEMO){var j=demoLive(Date.now());applyLive(j);return;}
 xhr('api/live',function(j){S.apiOk=true;applyLive(j);},function(){S.apiOk=false;S.live.state='off';});}
function applyLive(j){if(!j)return;var L=S.live;L.ble=!!j.connected;L.rx=Date.now();L.ageS=(j.age_s==null)?null:j.age_s;
 if(j.bpm!=null&&j.bpm>0){L.bpm=j.bpm;}L.rr=j.rr||[];if(j.uptime!=null)S.uptime=j.uptime;}
function pollLatest(){
 if(DEMO){S.latest=demoLatest();S.latestAt=Date.now();return;}
 xhr('api/latest',function(j){if(j){S.latest=j;S.latestAt=Date.now();}});
 xhr('api/status',function(j){if(j)S.status=j;});}
/* current live state: live | stale | nodata | off | sim */
H.liveState=function(){var L=S.live;if(DEMO)return 'sim';if(!S.apiOk)return 'off';if(L.bpm==null)return 'nodata';
 var age=H.liveAge();return (L.ble&&age<=(CFG.staleAfterS||10))?'live':'stale';};
H.liveAge=function(){var L=S.live;if(L.ageS==null)return 999999;return L.ageS+(Date.now()-L.rx)/1000;};
/* latest metric helper: returns {v,age,state} */
H.metric=function(k){var e=S.latest&&S.latest.m&&S.latest.m[k];if(!e||e.v==null)return null;var age=e.age_s+(Date.now()-(S.latestAt||Date.now()))/1000;
 return {v:e.v,age:age,state:DEMO?'sim':'sync',today:e.today};};
H.sleepLatest=function(){var s=S.latest&&S.latest.sleep;if(!s||s.total_min==null)return null;s.age=(s.end_age_s||0)+(Date.now()-(S.latestAt||Date.now()))/1000;s.state=DEMO?'sim':'sync';return s;};
H.chipHtml=function(state,txt){return '<i class="dot s-'+state+'"></i>'+txt;};
H.srcText=function(m){if(!m)return H.chipHtml('na','No data');return H.chipHtml(m.state==='sim'?'sim':'sync',(m.state==='sim'?'Simulated':'Synced')+' \u00b7 '+fmtAge(m.age)+' ago');};

/* ------------------------------------------------------------------ master cardiac clock */
var CL=H.clock={cyc:0,bpmS:70,rate:0,buf:[],cycleMs:857,last:0};
function stepClock(now){var dt=CL.last?(now-CL.last)/1000:0;CL.last=now;if(dt>0.25)dt=0.25;
 var st=H.liveState(),run=(st==='live'||st==='sim'),tgt=(S.live.bpm||CL.bpmS);
 if(run){CL.bpmS+=(tgt-CL.bpmS)*(1-Math.exp(-dt/1.4));CL.rate+=(1-CL.rate)*(1-Math.exp(-dt/0.6));}
 else{CL.rate+=(0-CL.rate)*(1-Math.exp(-dt/0.8));}
 CL.cyc+=dt*(CL.bpmS/60)*CL.rate;CL.cycleMs=60000/CL.bpmS;
 CL.buf.push([now,CL.cyc]);while(CL.buf.length>2&&now-CL.buf[0][0]>14000)CL.buf.shift();}
H.phi=function(){return CL.cyc-Math.floor(CL.cyc);};
/* ms relative to R wave (-250..+cycle-250) */
H.msFromR=function(phi,cycMs){var x=phi*cycMs;if(x>cycMs-260)x-=cycMs;return x;};
function g(x,mu,w){var z=(x-mu)/w;return Math.exp(-z*z);}
H.ecgAt=function(ms,cycMs){var tC=Math.min(235,0.31*cycMs);
 return 0.13*g(ms,-135,26)-0.10*g(ms,-24,9)+1.0*g(ms,0,9)-0.20*g(ms,24,10)+0.27*g(ms,tC,46);};

/* ------------------------------------------------------------------ heart atlas renderer */
var atlas=[null,null,null,null],atlasN=0,FW=288,FH=496,NF=117,BEAT=13,NB=9,OFF=4;
(function(){for(var i=0;i<4;i++){(function(i){var im=new Image();im.onload=function(){atlas[i]=im;atlasN++;};im.src='assets/heart_'+i+'.jpg';})(i);}})();
function drawFrame(c,idx,alpha){idx=((idx%NF)+NF)%NF;var a=Math.floor(idx/32),s=idx%32,im=atlas[a];if(!im)return;
 c.globalAlpha=alpha;c.drawImage(im,(s%4)*FW,Math.floor(s/4)*FH,FW,FH,0,0,FW,FH);}
/* Loop = 6 original video beats + 3 synthetic bridge beats (flow-morphed camera glide back to the start view),
   9 beats / 117 frames. One loop beat = 13 frames; frame position follows the live BPM clock. */
H.drawHeart=function(cv){if(!cv._c){cv._c=cv.getContext('2d');}var c=cv._c;c.globalAlpha=1;c.fillStyle='#000';c.fillRect(0,0,FW,FH);
 if(atlasN<4)return;
 var beat=Math.floor(CL.cyc),pos=((beat%NB)*BEAT+OFF+H.phi()*BEAT)%NF,i0=Math.floor(pos),fr=pos-i0;
 drawFrame(c,i0,1);if(fr>0.02)drawFrame(c,i0+1,fr);c.globalAlpha=1;};

/* ------------------------------------------------------------------ ECG renderer */
H.drawEcg=function(cv,o){o=o||{};var c=cv._c,W=cv._w,Hh=cv._h,sp=o.speed||70,now=Date.now();
 c.clearRect(0,0,W,Hh);
 c.lineWidth=1;c.strokeStyle='rgba(255,70,100,.10)';c.beginPath();var x,y;
 for(x=0;x<=W;x+=6){c.moveTo(x+.5,0);c.lineTo(x+.5,Hh);}for(y=0;y<=Hh;y+=6){c.moveTo(0,y+.5);c.lineTo(W,y+.5);}c.stroke();
 c.strokeStyle='rgba(255,70,100,.22)';c.beginPath();for(x=0;x<=W;x+=30){c.moveTo(x+.5,0);c.lineTo(x+.5,Hh);}for(y=0;y<=Hh;y+=30){c.moveTo(0,y+.5);c.lineTo(W,y+.5);}c.stroke();
 var b=CL.buf,n=b.length;if(n<2)return;var base=Hh*0.62,amp=Hh*0.52,j=0,pts=[];
 for(x=0;x<=W;x+=1){var t=now-(W-x)/sp*1000;while(j<n-2&&b[j+1][0]<t)j++;var a=b[j],bb=b[j+1],f=(bb[0]-a[0])>0?(t-a[0])/(bb[0]-a[0]):0;f=clamp(f,0,1);
  var cy=a[1]+(bb[1]-a[1])*f,ph=cy-Math.floor(cy),cm=CL.cycleMs;
  pts.push(base-amp*H.ecgAt(H.msFromR(ph,cm),cm));}
 c.lineJoin='round';c.strokeStyle='rgba(255,60,95,.35)';c.lineWidth=3.5;c.beginPath();for(x=0;x<pts.length;x++){if(x)c.lineTo(x,pts[x]);else c.moveTo(0,pts[0]);}c.stroke();
 c.strokeStyle='#ff7d96';c.lineWidth=1.3;c.beginPath();for(x=0;x<pts.length;x++){if(x)c.lineTo(x,pts[x]);else c.moveTo(0,pts[0]);}c.stroke();
 if(o.dim){c.fillStyle='rgba(0,0,0,.55)';c.fillRect(0,0,W,Hh);c.fillStyle='#ffb02e';c.font='10px Arial';c.fillText('NO LIVE SIGNAL - RHYTHM PAUSED',8,Hh/2);}};

/* ------------------------------------------------------------------ generic line chart */
H.lineChart=function(cv,vals,o){o=o||{};var c=cv._c,W=cv._w,Hh=cv._h,pl=o.pl!=null?o.pl:34,pr=o.pr!=null?o.pr:6,pt=o.pt!=null?o.pt:6,pb=o.pb!=null?o.pb:(o.noAxis?4:16);
 c.clearRect(0,0,W,Hh);var i,mn=1e18,mx=-1e18,cnt=0;
 for(i=0;i<vals.length;i++){var v=vals[i];if(v!=null){if(v<mn)mn=v;if(v>mx)mx=v;cnt++;}}
 if(!cnt){c.fillStyle='#56728a';c.font='10px Arial';c.fillText('NO DATA IN THIS RANGE',pl+6,Hh/2);return null;}
 if(o.min!=null)mn=Math.min(mn,o.min);if(o.max!=null)mx=Math.max(mx,o.max);
 if(o.fixMin!=null)mn=o.fixMin;if(o.fixMax!=null)mx=o.fixMax;
 if(mx-mn<1e-9){mx+=1;mn-=1;}var padv=(mx-mn)*0.08;if(o.fixMin==null)mn-=padv;if(o.fixMax==null)mx+=padv;if(o.zero&&o.fixMin==null)mn=Math.max(0,mn+padv);
 var w=W-pl-pr,h=Hh-pt-pb;function X(i){return pl+(vals.length>1?i/(vals.length-1):0.5)*w;}function Y(v){return pt+h-(v-mn)/(mx-mn)*h;}
 c.lineWidth=1;c.font='9px Arial';c.fillStyle='#6f93b3';c.strokeStyle='rgba(60,160,230,.16)';
 if(!o.noAxis){for(i=0;i<=4;i++){var yy=pt+h*i/4;c.beginPath();c.moveTo(pl,yy+.5);c.lineTo(W-pr,yy+.5);c.stroke();var lv=mx-(mx-mn)*i/4;c.textAlign='right';c.fillText(lv.toFixed(o.dec||0),pl-4,yy+3);}
  if(o.xl){c.textAlign='center';for(i=0;i<o.xl.length;i++){c.fillText(o.xl[i][1],pl+w*o.xl[i][0],Hh-3);}}c.textAlign='left';}
 if(o.baseline!=null&&o.baseline>=mn&&o.baseline<=mx){c.setLineDash&&c.setLineDash([4,4]);c.strokeStyle='rgba(255,210,74,.7)';c.beginPath();c.moveTo(pl,Y(o.baseline));c.lineTo(W-pr,Y(o.baseline));c.stroke();c.setLineDash&&c.setLineDash([]);
  if(!o.noAxis){c.fillStyle='#ffd24a';c.fillText('baseline '+o.baseline.toFixed(o.dec||0),W-pr-80,Y(o.baseline)-3);}}
 var col=o.color||'#5fd8ff';
 if(o.bars){var bw=Math.max(1,w/vals.length-1);c.fillStyle=col;for(i=0;i<vals.length;i++){if(vals[i]==null)continue;var by=Y(vals[i]);c.globalAlpha=.85;c.fillRect(X(i)-bw/2,by,bw,pt+h-by);c.globalAlpha=1;}return {mn:mn,mx:mx};}
 if(o.fill){c.beginPath();var st=-1;for(i=0;i<vals.length;i++){if(vals[i]==null){continue;}if(st<0){st=i;c.moveTo(X(i),pt+h);}c.lineTo(X(i),Y(vals[i]));}
  if(st>=0){var last=vals.length-1;while(last>0&&vals[last]==null)last--;c.lineTo(X(last),pt+h);c.closePath();var gr=c.createLinearGradient(0,pt,0,pt+h);gr.addColorStop(0,col);gr.addColorStop(1,'rgba(0,0,0,0)');c.globalAlpha=.28;c.fillStyle=gr;c.fill();c.globalAlpha=1;}}
 c.strokeStyle=col;c.lineWidth=o.lw||1.5;c.lineJoin='round';c.beginPath();var pen=false;
 for(i=0;i<vals.length;i++){if(vals[i]==null){pen=false;continue;}if(!pen){c.moveTo(X(i),Y(vals[i]));pen=true;}else c.lineTo(X(i),Y(vals[i]));}c.stroke();
 return {mn:mn,mx:mx};};
H.xlabels=function(d){var out=[],n=d.v.length,i,steps=5;for(i=0;i<=steps;i++){var t=(d.t0+d.dt*Math.round((n-1)*i/steps))*1000,dt=new Date(t),span=d.dt*n,s;
  if(span<=90000)s=pad(dt.getHours())+':'+pad(dt.getMinutes());else if(span<=700000)s=['Su','Mo','Tu','We','Th','Fr','Sa'][dt.getDay()]+' '+pad(dt.getHours())+'h';else s=(dt.getMonth()+1)+'/'+dt.getDate();
  out.push([i/steps,s]);}return out;};
H.stats=function(v){var mn=1e18,mx=-1e18,s=0,n=0,last=null,i;for(i=0;i<v.length;i++){if(v[i]==null)continue;if(v[i]<mn)mn=v[i];if(v[i]>mx)mx=v[i];s+=v[i];n++;last=v[i];}
 return n?{min:mn,max:mx,avg:s/n,n:n,last:last,sum:s}:null;};

/* ------------------------------------------------------------------ overview */
var OV={};
function initOverview(){
 /* ruler */
 var r=$('rulerL'),v;for(v=180;v>=0;v-=20){var y=14+(180-v)/180*572;mk(r,'div','rl',v+'<b></b>','top:'+(y-5)+'px');}
 /* subject */
 var sj=CFG.subject||{},sd=$('subj');
 function sv(x,u){return x==null?'<span class="na" style="width:auto">--</span>':x+' '+u;}
 sd.innerHTML='<div style="color:#9be8ff;letter-spacing:1.4px;margin-bottom:3px">SUBJECT</div><div><span>Height</span>'+sv(sj.heightCm,'cm')+'</div><div><span>Weight</span>'+sv(sj.weightKg,'kg')+'</div><div><span>Age</span>'+sv(sj.age,'yrs')+'</div><div><span>Sex</span>'+sv(sj.sex,'')+'</div>';
 /* system rows */
 var rows=[['Brain &amp; nervous','sys_brain'],['Respiratory','sys_resp'],['Cardiovascular','sys_card',1],['Digestive','sys_dig'],['Musculoskeletal','sys_msk'],['Metabolic','sys_met']],sr=$('sysrows'),i;
 for(i=0;i<rows.length;i++){var d=mk(sr,'div','sysrow'+(rows[i][2]?' hot':''),'<div class="nm">'+rows[i][0]+'</div><div class="vv" id="'+rows[i][1]+'">--</div><div class="bar"><i id="'+rows[i][1]+'_b" style="width:0"></i></div>','top:'+(96+i*56)+'px');}
 /* body composition: only with a legitimate source */
 var cr=$('compRows'),cn=['Muscle','Fat','Bone','Water'];
 for(i=0;i<4;i++){mk(cr,'div',null,'<span class="lbl" style="display:inline-block;width:46px">'+cn[i]+'</span><span class="bars" style="position:relative;display:inline-block;width:96px;vertical-align:middle;background:repeating-linear-gradient(45deg,rgba(60,150,220,.18) 0,rgba(60,150,220,.18) 3px,transparent 3px,transparent 6px)"></span> <span class="na" style="font-size:9px;letter-spacing:1px">N/A</span>','height:12px;line-height:12px');}
 /* canvases */
 OV.heart=$('cvHeartO');OV.ecg=$('cvEcgO');OV.ecg._c=H.prep(OV.ecg);
 var ids=['cvResp','cvO2','cvTemp','cvAct'];for(i=0;i<ids.length;i++){var cv=$(ids[i]);cv._c=H.prep(cv);}
 /* heart panel mode buttons */
 var chips=document.querySelectorAll('[data-go]');for(i=0;i<chips.length;i++){chips[i].onclick=function(){var p=this.getAttribute('data-go').split(':');if(H.ovHeartSet)H.ovHeartSet(p[1]);else H.showPage(p[0],p[1]);};}
}
function setSys(id,txt,frac,na){var e=$(id),b=$(id+'_b');e.innerHTML=txt;e.className='vv'+(na?' na':'');b.style.width=(na?0:Math.round(clamp(frac,0,1)*76))+'px';}
function ovFetchSpark(){
 H.getHist('rr','24h',function(d){if(d)H.lineChart($('cvResp'),d.v,{noAxis:true,pl:0,pr:0,pt:2,pb:2,color:'#5fd8ff',lw:1.2});});
 H.getHist('spo2','24h',function(d){if(d)H.lineChart($('cvO2'),d.v,{noAxis:true,pl:0,pr:0,pt:2,pb:2,color:'#7fe6ff',lw:1.2});});
 H.getHist('temp','7d',function(d){if(d)H.lineChart($('cvTemp'),d.v,{noAxis:true,pl:0,pr:0,pt:2,pb:2,color:'#9be8ff',lw:1.2});});
 H.getHist('steps','today',function(d){if(d)H.lineChart($('cvAct'),d.v,{noAxis:true,pl:2,pr:2,pt:4,pb:2,color:'#3aa0ff',bars:true});});}
function zoneOf(bpm){var p=bpm/(CFG.maxHr||190);return {p:p,z:p<0.5?'REST':(p<0.6?'Z1':(p<0.7?'Z2':(p<0.8?'Z3':(p<0.9?'Z4':'Z5'))))};}
H.zoneOf=zoneOf;
H.recovery=function(cb){ /* estimated, non-clinical index from stored data; calls cb(null) if inputs are missing */
 H.getHist('hrv','30d',function(a){H.getHist('rhr','30d',function(b){H.getHist('sleep','30d',function(c){
  var sa=a&&H.stats(a.v),sb=b&&H.stats(b.v),sc=c&&H.stats(c.v);if(!sa||!sb||sa.n<5||sb.n<5){cb(null);return;}
  function sd(v,m){var s=0,n=0,i;for(i=0;i<v.length;i++)if(v[i]!=null){s+=(v[i]-m)*(v[i]-m);n++;}return Math.sqrt(s/Math.max(1,n))||1;}
  var lastA=sa.last,lastB=sb.last,zh=(lastA-sa.avg)/sd(a.v,sa.avg),zr=(lastB-sb.avg)/sd(b.v,sb.avg),zs=0,used=2;
  if(sc&&sc.n>=5){zs=(sc.last-sc.avg)/sd(c.v,sc.avg);used=3;}
  var idx=clamp(50+14*zh-14*zr+8*zs,0,100);cb({idx:Math.round(idx),zh:zh,zr:zr,zs:zs,used:used,lastA:lastA,lastB:lastB,baseA:sa.avg,baseB:sb.avg});});});});};
function fmtDur(min){return Math.floor(min/60)+'<span class="unit">h</span> '+pad(Math.round(min%60))+'<span class="unit">m</span>';}
H.fmtDur=fmtDur;
function updateOverview(){
 if(H.injOvUpdate)H.injOvUpdate();
 var L=S.live,st=H.liveState(),bpm=L.bpm,age=H.liveAge(),on=(st==='live'||st==='sim');
 $('hrBig').textContent=bpm!=null?Math.round(bpm):'--';
 $('hrBig').style.opacity=on?1:.45;
 $('hrState').innerHTML=st==='sim'?H.chipHtml('sim','Simulated'):(st==='live'?H.chipHtml('live','Live \u00b7 '+fmtAge(age)):(st==='stale'?H.chipHtml('stale','Stale \u00b7 '+fmtAge(age)):(st==='off'?H.chipHtml('na','Device offline'):H.chipHtml('na','No signal'))));
 $('ecgHr').textContent=(bpm!=null?Math.round(bpm):'--')+' BPM'+(on?'':' \u00b7 PAUSED');
 /* RR + HRV from broadcast RR intervals when available */
 var rrs=L.rr||[],rrt='--';if(rrs.length){var m=0,k;for(k=0;k<rrs.length;k++)m+=rrs[k];rrt=Math.round(m/rrs.length);}else if(bpm&&on)rrt=Math.round(60000/bpm);
 $('rrInt').innerHTML=rrt+' <span class="unit">ms</span>';
 var hv=H.metric('hrv');$('hrvO').innerHTML=(hv?fmtN(hv.v,0):'--')+' <span class="unit">ms</span>';
 $('hrvSrc').textContent=hv?(hv.state==='sim'?'SDNN \u00b7 simulated':'SDNN \u00b7 synced '+fmtAge(hv.age)+' ago'):'No HRV data';
 /* zone */
 if(bpm!=null){var z=zoneOf(bpm);$('zoneBig').textContent=z.z;$('zonePct').innerHTML=Math.round(z.p*100)+'% max*';}
 /* phase */
 var cm=CL.cycleMs,ph=H.phi(),ms=H.msFromR(ph,cm),sys=Math.min(0.37*cm,330),pn,pi;
 if(ms>=-150&&ms<-20){pi=0;pn='Atrial kick';}else if(ms>=-20&&ms<sys){pi=1;pn='Systole';}else{pi=2;pn='Diastole';}
 if(!on){pi=-1;pn='Paused';}
 for(var q=0;q<3;q++)$('ph'+q).className='phase'+(q===pi?' on':'');
 $('phaseNm').textContent=pn;$('phaseBar').style.width=Math.round(ph*100)+'px';
 /* halo pulse follows contraction */
 var pulse=on?Math.exp(-Math.pow((ms-30)/90,2)):0;$('halo').style.opacity=(0.35+0.55*pulse).toFixed(2);
 /* resp / o2 / temp */
 var m1=H.metric('rr');$('rrV').innerHTML=(m1?fmtN(m1.v,0):'--')+'<span class="unit">BRPM</span>';$('rrS').innerHTML=H.srcText(m1);
 m1=H.metric('spo2');$('o2V').innerHTML=(m1?fmtN(m1.v,0):'--')+'<span class="unit">%</span>';$('o2S').innerHTML=H.srcText(m1);
 m1=H.metric('temp');$('tmV').innerHTML=(m1?fmtN(m1.v,1):'--')+'<span class="unit">\u00b0C</span>';$('tmS').innerHTML=H.srcText(m1);
 /* activity */
 var s1=H.metric('steps'),d1=H.metric('dist'),k1=H.metric('kcal');
 $('stepV').textContent=s1?Math.round(s1.today!=null?s1.today:s1.v).toLocaleString():'--';
 $('distV').innerHTML=d1?fmtN(d1.today!=null?d1.today:d1.v,2)+'<span class="unit">km</span>':'--';
 $('kcalV').innerHTML=k1?Math.round(k1.today!=null?k1.today:k1.v)+'<span class="unit">kcal</span>':'--';
 $('actS').innerHTML=H.srcText(s1);
 /* sleep */
 var sl=H.sleepLatest();if(sl){$('slV').innerHTML=fmtDur(sl.total_min);$('slS').innerHTML=H.srcText(sl);
  var tot=Math.max(1,sl.deep+sl.rem+sl.light+sl.awake);function seg(v,col){return '<i style="display:inline-block;height:6px;width:'+(v/tot*258).toFixed(1)+'px;background:'+col+'"></i>';}
  $('slBar').innerHTML=seg(sl.light,'#3a7bff')+seg(sl.deep,'#7a4dff')+seg(sl.rem,'#c07cff')+seg(sl.awake,'#ffb02e');
  function st(n,v,col){return '<span style="display:inline-block;width:64px;height:12px;line-height:12px;font-size:9px;letter-spacing:.4px;color:#9fd6f2;text-transform:uppercase;white-space:nowrap"><i style="display:inline-block;width:5px;height:5px;margin-right:3px;background:'+col+'"></i>'+n+' '+H.fmtDur3(v)+'</span>';}
  $('slSt').innerHTML=st('Deep',sl.deep,'#7a4dff')+st('REM',sl.rem,'#c07cff')+st('Light',sl.light,'#3a7bff')+st('Awake',sl.awake,'#ffb02e');}
 else{$('slV').innerHTML='<span class="na">--</span>';$('slS').innerHTML=H.chipHtml('na','No sleep data');$('slBar').innerHTML='';$('slSt').innerHTML='';}
 /* system rows */
 var hr=bpm;setSys('sys_card',hr!=null?Math.round(hr)+' bpm':'--',hr/180,hr==null);
 m1=H.metric('rr');setSys('sys_resp',m1?fmtN(m1.v,1)+' brpm':'No data',m1?m1.v/30:0,!m1);
 m1=H.metric('hrv');setSys('sys_brain',m1?'HRV '+fmtN(m1.v,0)+' ms':'No data',m1?m1.v/100:0,!m1);
 setSys('sys_dig','No source',0,true);
 setSys('sys_msk',s1?Math.round(s1.today!=null?s1.today:s1.v).toLocaleString()+' steps':'No data',s1?(s1.today!=null?s1.today:s1.v)/10000:0,!s1);
 setSys('sys_met',k1?Math.round(k1.today!=null?k1.today:k1.v)+' kcal':'No data',k1?(k1.today!=null?k1.today:k1.v)/600:0,!k1);
 /* status */
 var sb=$('stBle'),sh=$('stHae'),sd2=$('stDev');
 sb.className='dot s-'+(st==='live'?'live':(st==='sim'?'sim':(st==='stale'?'stale':'na')));$('stBleT').textContent=st==='live'?'ok':(st==='sim'?'sim':(st==='stale'?fmtAge(age):'--'));
 var hs=S.latest&&S.latest.m&&S.latest.m.rhr?H.metric('rhr'):(H.metric('steps')||H.metric('hrv'));
 sh.className='dot s-'+(hs?(DEMO?'sim':'sync'):'na');$('stHaeT').textContent=hs?fmtAge(hs.age):'--';
 sd2.className='dot s-'+(DEMO?'sim':(S.apiOk?'live':'na'));$('stDevT').textContent=DEMO?'demo':(S.apiOk?'ok':'off');
}
H.fmtDur3=function(m){return Math.floor(m/60)+'h'+pad(Math.round(m%60));};
H.fmtDur2=function(m){return Math.floor(m/60)+'h '+pad(Math.round(m%60))+'m';};
var recTimer=0;
function updateRecovery(){H.recovery(function(r){var v=$('recV'),l=$('recL'),m=$('recM'),s=$('recS');
 if(!r){v.innerHTML='<span class="na">--</span>';l.textContent='Needs 5+ days data';m.style.left='0';s.innerHTML=H.chipHtml('na','Unavailable');return;}
 v.textContent=r.idx;l.textContent=r.idx>=67?'Well recovered':(r.idx>=40?'Moderate':'Strained');m.style.left=Math.round(r.idx/100*140)+'px';s.innerHTML=H.chipHtml('est','Estimated \u00b7 7+ metrics');H.rec=r;});}

/* ------------------------------------------------------------------ navigation */
H.page='overview';H.sub={cardio:'3d'};
H.showPage=function(p,sub){
 var pages=document.querySelectorAll('.page'),i;for(i=0;i<pages.length;i++)pages[i].className='page';
 $('p-'+p).className='page on';H.page=p;if(sub)H.sub[p]=sub;try{history.replaceState(null,'','#'+p);}catch(e){}if(H.flow)window.scrollTo(0,0);
 var tabs=document.querySelectorAll('.tab');for(i=0;i<tabs.length;i++)tabs[i].className='tab'+(tabs[i].getAttribute('data-p')===p?' on':'');
 if(p!=='overview'&&H.pages[p]){if(!H.pages[p]._built){H.pages[p].build();H.pages[p]._built=true;}H.pages[p].show&&H.pages[p].show();}
 if(p==='overview'){ovFetchSpark();updateRecovery();}
};
function initNav(){var tabs=document.querySelectorAll('.tab'),i;for(i=0;i<tabs.length;i++){tabs[i].onclick=function(){H.showPage(this.getAttribute('data-p'));};}}

/* ------------------------------------------------------------------ chrome */
var MON=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function updateChrome(){var d=new Date(),h=d.getHours(),ap=h>=12?'PM':'AM';h=h%12;if(!h)h=12;
 $('clkD').textContent=MON[d.getMonth()]+' '+pad(d.getDate())+', '+d.getFullYear();$('clkT').textContent=pad(h)+':'+pad(d.getMinutes())+' '+ap;
 var st=H.liveState(),mc=$('modechip'),age=H.liveAge();
 if(st==='sim'){mc.className='mc-demo';mc.textContent='Demo \u00b7 simulated';}
 else if(st==='live'){mc.className='mc-live';mc.textContent='Live \u00b7 BPM feed';}
 else if(st==='stale'){mc.className='mc-stale';mc.textContent='Stale \u00b7 '+fmtAge(age)+' old';}
 else if(st==='nodata'){mc.className='mc-stale';mc.textContent='Waiting for tracker';}
 else{mc.className='mc-off';mc.textContent='Device offline';}}

/* ------------------------------------------------------------------ main loop */
var lastDraw=0,lastUi=0;
function frame(ts){
 if(window.HUD_IDLE_ACTIVE){setTimeout(function(){window.requestAnimationFrame(frame);},1000);return;}var now=Date.now();stepClock(now);
 if(ts-lastDraw>=28){lastDraw=ts;
  var on=(H.liveState()==='live'||H.liveState()==='sim'),pg=H.page;
  if(pg==='overview'){if(H.ovHeartMode&&H.ovHeartMode!=='3d'){if(H.ovHeartFrame)H.ovHeartFrame(on);}else H.drawHeart(OV.heart);H.drawEcg(OV.ecg,{dim:!on});}
  else if(H.pages[pg]&&H.pages[pg].frame)H.pages[pg].frame(on);}
 if(now-lastUi>=500){lastUi=now;updateChrome();if(H.page==='overview')updateOverview();else if(H.pages[H.page]&&H.pages[H.page].update)H.pages[H.page].update();}
 window.requestAnimationFrame(frame);}

function init(){initOverview();initNav();
 pollLatest();pollLive();setInterval(pollLive,CFG.pollLiveMs||1000);setInterval(pollLatest,CFG.pollLatestMs||15000);
 setInterval(function(){S.hist={};if(H.page==='overview')ovFetchSpark();else if(H.pages[H.page]&&H.pages[H.page].show)H.pages[H.page].show();},120000);
 setInterval(updateRecovery,300000);
 setTimeout(function(){ovFetchSpark();updateRecovery();},400);
 updateChrome();updateOverview();window.requestAnimationFrame(frame);
 var q=location.hash.replace('#','');if(q&&$('p-'+q))setTimeout(function(){H.showPage(q);},50);
 /* periodic soft reload every 6 h to keep the always-on display healthy (state is stateless on device) */
 setTimeout(function(){location.reload();},6*3600*1000);}
H.initReady=function(){init();};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){H._boot&&H._boot();});
})();
