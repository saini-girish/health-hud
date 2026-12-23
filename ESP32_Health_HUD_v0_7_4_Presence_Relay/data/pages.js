/* Health HUD v0.5.0 pages: Vitals, Cardio, Spine & Posture, Body Systems, Trends, Analysis */
(function(){
"use strict";
var H=window.HUD,$=H.$,mk=H.mk,CFG=H.cfg,M=H.M,S=H.S,fmtN=H.fmtN,fmtAge=H.fmtAge,clamp=H.clamp;
function pn(parent,css,title,cls){var d=mk(parent,'div','pn'+(cls?' '+cls:''),null,css);if(title)mk(d,'div','ttl',title);return d;}
function chips(parent,css,items,cur,cb){var w=mk(parent,'div','chips',null,css),els=[];
 items.forEach(function(it){var e=mk(w,'span','chip'+(it[0]===cur?' on':''),it[1]);e._k=it[0];e.onclick=function(){els.forEach(function(x){x.className='chip'+(x===e?' on':'');});cb(it[0]);};els.push(e);});return w;}
function row(parent,css,l,v){return mk(parent,'div',null,'<span class="lbl" style="display:inline-block;width:110px">'+l+'</span><span class="val" style="font-size:13px">'+v+'</span>',css);}
function ageClock(age){var t=new Date(Date.now()-age*1000);return ('0'+t.getHours()).slice(-2)+':'+('0'+t.getMinutes()).slice(-2);}
var STAT={sim:'Simulated',sync:'Synced',live:'Live',stale:'Stale',est:'Estimated',na:'Unavailable'};

/* ============================================================ VITALS */
var V={};
V.tiles=[['hr','24h'],['rhr','30d'],['hrv','30d'],['rr','24h'],['spo2','24h'],['temp','7d'],['steps','today'],['dist','today'],['kcal','today'],['sleep','30d'],['rec'],['na']];
V.build=function(){var p=$('p-vitals');V.el={};
 V.tiles.forEach(function(t,i){var c=i%4,r=Math.floor(i/4),k=t[0],d=pn(p,'left:'+(11+c*253)+'px;top:'+(44+r*239)+'px;width:243px;height:229px','',k==='hr'?'red tile':'tile');
  if(k==='na'){mk(d,'div','ttl','Not measured');
   mk(d,'div','txt','<b>Blood pressure</b> &middot; no cuff/sensor<br><b>Clinical ECG</b> &middot; BPM feed only<br><b>Body composition</b> &middot; no source<br><b>Stroke volume / EF / output</b> &middot; not measurable<br><b>Glucose</b> &middot; no source<br><br><span class="warn">Shown as unavailable on purpose. Nothing is estimated or invented.</span>','left:10px;top:30px;width:225px;line-height:17px');return;}
  var nm=k==='rec'?'Recovery index (est.)':M[k].n;mk(d,'div','ttl',nm);
  var big=mk(d,'div','big','--',null),meta=mk(d,'div','meta','',null);meta.style.bottom='auto';meta.style.top='62px';
  var src=mk(d,'div','src','');
  var cv=null;if(k!=='rec'){cv=H.newCanvas(d,225,118,'left:8px;top:84px');}
  V.el[k]={big:big,meta:meta,src:src,cv:cv,range:t[1]};
  if(k==='rec'){mk(d,'div','txt','Relative index (0-100) from HRV and resting HR versus your own 30-day baseline, plus sleep when available. <b>Not a clinical measure.</b> Method: Analysis page.','left:10px;top:92px;width:225px');}});
 V.loaded=0;};
V.show=function(){var k;for(k in V.el){(function(k){var e=V.el[k];if(!e.cv)return;H.getHist(k,e.range,function(d){if(!d)return;e.d=d;var o={pl:30,pt:4,pb:15,color:M[k].col,fill:!M[k].cum&&!M[k].daily,bars:!!(M[k].cum||M[k].daily),dec:M[k].d,xl:H.xlabels(d),zero:!!(M[k].cum)};if(k==='sleep'){d={m:'sleep',t0:d.t0,dt:d.dt,n:d.n,v:d.v.map(function(x){return x==null?null:x/60;})};o.dec=1;o.xl=H.xlabels(d);}H.lineChart(e.cv,d.v,o);});})(k);}V.update();};
V.update=function(){var st=H.liveState(),k,m;
 for(k in V.el){var e=V.el[k];if(!e.big)continue;
  if(k==='hr'){var b=S.live.bpm;e.big.innerHTML=(b!=null?Math.round(b):'--')+'<span class="unit">bpm</span>';
   e.meta.innerHTML=st==='sim'?'Simulated':(st==='live'?'Live \u00b7 '+fmtAge(H.liveAge())+' ago':(st==='stale'?'Stale \u00b7 last sample '+fmtAge(H.liveAge())+' ago':'No live signal'));
   e.src.innerHTML=H.chipHtml(st==='live'?'live':(st==='sim'?'sim':(st==='stale'?'stale':'na')),'BLE heart-rate broadcast');}
  else if(k==='sleep'){var s=H.sleepLatest();e.big.innerHTML=s?H.fmtDur(s.total_min):'--';e.meta.innerHTML=s?'Ended '+ageClock(s.age)+' \u00b7 '+fmtAge(s.age)+' ago':'No sleep data';e.src.innerHTML=H.srcText(s);}
  else if(k==='rec'){var r=H.rec;e.big.innerHTML=r?r.idx:'<span class="na">--</span>';e.meta.innerHTML=r?'Estimated \u00b7 non-clinical':'Needs 5+ days of HRV and RHR';e.src.innerHTML=r?H.chipHtml('est','Estimated'):H.chipHtml('na','Unavailable');}
  else{m=H.metric(k);var v=m?(M[k].cum&&m.today!=null?m.today:m.v):null;e.big.innerHTML=(v!=null?(k==='steps'?Math.round(v).toLocaleString():fmtN(v,M[k].d)):'--')+'<span class="unit">'+M[k].u+'</span>';
   e.meta.innerHTML=m?('Measured '+ageClock(m.age)+' \u00b7 '+fmtAge(m.age)+' ago'+(M[k].cum?' \u00b7 today':'')):'No data';e.src.innerHTML=H.srcText(m);}}};
H.pages.vitals=V;

/* ============================================================ CARDIO */
var C={mode:'3d',range:'1h'};
C.build=function(){var p=$('p-cardio');
 var L=C.L=pn(p,'left:11px;top:44px;width:504px;height:708px','','red');
 chips(L,'left:10px;top:7px',[['3d','3D view'],['ele','Electrical'],['hem','Hemodynamics']],H.sub.cardio||'3d',function(k){C.setMode(k);});
 mk(L,'div','note','Illustration \u00b7 not a scan','right:10px;top:11px;color:#ff9aae');
 C.modes={};
 /* ---- 3D */
 var m3=C.modes['3d']=mk(L,'div','abs',null,'left:0;top:34px;width:504px;height:674px');
 mk(m3,'div','abs','<svg width="340" height="580" viewBox="0 0 340 580"><g fill="none" stroke="rgba(255,70,100,.3)"><circle cx="170" cy="290" r="165"/><circle cx="170" cy="290" r="140" stroke="rgba(60,170,255,.25)"/></g><g class="rot1" style="-webkit-transform-origin:170px 290px;transform-origin:170px 290px"><circle cx="170" cy="290" r="155" fill="none" stroke="rgba(255,90,110,.5)" stroke-width="1.5" stroke-dasharray="46 24 8 24"/></g><g class="rot2" style="-webkit-transform-origin:170px 290px;transform-origin:170px 290px"><circle cx="170" cy="290" r="128" fill="none" stroke="rgba(80,190,255,.4)" stroke-dasharray="3 10"/></g></svg>','left:4px;top:4px');
 C.halo=mk(m3,'div','abs',null,'left:-30px;top:60px;width:400px;height:460px;border-radius:50%;background:radial-gradient(circle,rgba(255,50,80,.30) 0,rgba(255,30,60,.1) 45%,transparent 72%)');
 C.cv3=mk(m3,'canvas','art',null,'left:12px;top:8px;width:325px;height:560px');C.cv3.width=288;C.cv3.height=496;
 mk(m3,'div','lbl','CARDIAC CYCLE (illustrative timing at current BPM)','left:352px;top:6px;width:142px;white-space:normal;line-height:11px;color:#ff9aae');
 C.cyc=mk(m3,'div','abs',null,'left:352px;top:44px;width:142px');
 C.ecg3=H.newCanvas(m3,480,84,'left:12px;top:578px;border:1px solid rgba(255,80,100,.45);background:rgba(30,2,8,.8)','ecg');
 mk(m3,'div','lbl','ECG \u00b7 LEAD II \u00b7 SIMULATED RHYTHM (BPM-TIMED, NOT MEASURED)','left:14px;top:566px;font-size:8.5px;color:#ff8ea1');
 /* ---- electrical */
 var me=C.modes.ele=mk(L,'div','abs',null,'left:0;top:34px;width:504px;height:674px;display:none');
 C.refImg=mk(me,'img','abs',null,'left:14px;top:6px;width:345px;height:489px');C.refImg.src='assets/heart_ref.jpg';
 C.cvC=mk(me,'canvas','abs',null,'left:14px;top:6px;width:345px;height:489px;-webkit-mix-blend-mode:screen;mix-blend-mode:screen');C.cvC.width=600;C.cvC.height=850;C.cvC._c=C.cvC.getContext('2d');
 C.svgL=mk(me,'div','abs','','left:0;top:0;width:504px;height:500px;pointer-events:none');
 C.tim=mk(me,'div','abs',null,'left:372px;top:6px;width:124px');
 C.ecgE=H.newCanvas(me,480,84,'left:12px;top:578px;border:1px solid rgba(255,80,100,.45);background:rgba(30,2,8,.8)','ecg');
 mk(me,'div','lbl','ECG \u00b7 SIMULATED \u00b7 ACTIVATION TIMES ARE TEXTBOOK VALUES, NOT YOUR MEASUREMENTS','left:14px;top:566px;font-size:8.5px;color:#ff8ea1');
 C.condLoaded=false;
 if(window.HUD_COND){C.cond=window.HUD_COND;C.buildCondLabels();}
 /* ---- hemodynamics */
 var mh=C.modes.hem=mk(L,'div','abs',null,'left:0;top:34px;width:504px;height:674px;display:none');
 C.cvH=mk(mh,'canvas','art',null,'left:12px;top:8px;width:210px;height:362px');C.cvH.width=288;C.cvH.height=496;
 C.hemA=mk(mh,'div','abs',null,'left:236px;top:8px;width:260px');
 C.hemN=mk(mh,'div','abs',null,'left:12px;top:388px;width:480px');
 /* ---- right column */
 var R=pn(p,'left:525px;top:44px;width:488px;height:110px','Live heart rate','red');C.rLive=R;
 C.hrBig=mk(R,'div','hrbig','--','left:12px;top:26px');mk(R,'div','hrunit','BPM','left:92px;top:58px');
 C.hrSt=mk(R,'div','lbl','','left:12px;top:78px;color:#ff9aae');
 C.hrInfo=mk(R,'div','txt','','left:150px;top:30px;width:200px');
 C.zones=mk(R,'div','abs',null,'left:360px;top:30px;width:118px');
 var Hh=pn(p,'left:525px;top:164px;width:488px;height:190px','Heart-rate history','red');C.rHist=Hh;
 chips(Hh,'right:8px;top:4px',[['1h','1H'],['6h','6H'],['24h','24H']],'1h',function(k){C.range=k;C.loadHist();});
 C.cvHist=H.newCanvas(Hh,474,134,'left:6px;top:28px');C.histT=mk(Hh,'div','src','','left:9px;right:auto');
 var Rr=pn(p,'left:525px;top:364px;width:488px;height:130px','Resting heart rate \u00b7 30 days');C.cvRhr=H.newCanvas(Rr,474,88,'left:6px;top:20px');C.rhrT=mk(Rr,'div','src','');
 var Hv=pn(p,'left:525px;top:504px;width:488px;height:130px','HRV (SDNN) \u00b7 30 days');C.cvHrv=H.newCanvas(Hv,474,88,'left:6px;top:20px');C.hrvT=mk(Hv,'div','src','');
 var B=pn(p,'left:525px;top:644px;width:488px;height:108px','Comparison against personal baseline');C.base=mk(B,'div','abs',null,'left:8px;top:22px;width:472px');
 C.setMode(H.sub.cardio||'3d');};
C.setMode=function(k){C.mode=k;var i;for(i in C.modes)C.modes[i].style.display=(i===k?'block':'none');
 var cs=C.L.querySelectorAll('.chip');for(i=0;i<cs.length;i++){var map={'3D VIEW':'3d','ELECTRICAL':'ele','HEMODYNAMICS':'hem'};cs[i].className='chip'+(map[cs[i].textContent.toUpperCase()]===k?' on':'');}
 H.sub.cardio=k;C.update();};
C.show=function(){C.setMode(H.sub.cardio||'3d');C.loadHist();
 H.getHist('rhr','30d',function(d){if(!d)return;C.rhrD=d;var s=H.stats(d.v);H.lineChart(C.cvRhr,d.v,{color:'#ff8ea1',fill:true,baseline:s?s.avg:null,xl:H.xlabels(d),dec:0,pl:28});C.update();});
 H.getHist('hrv','30d',function(d){if(!d)return;C.hrvD=d;var s=H.stats(d.v);H.lineChart(C.cvHrv,d.v,{color:'#5fd8ff',fill:true,baseline:s?s.avg:null,xl:H.xlabels(d),dec:0,pl:28});C.update();});
 H.getHist('hr','7d',function(d){if(d){C.hr7=d;C.update();}});};
C.loadHist=function(){H.getHist('hr',C.range,function(d){if(!d)return;C.hrD=d;var s=H.stats(d.v);
 H.lineChart(C.cvHist,d.v,{color:'#ff5470',fill:true,xl:H.xlabels(d),dec:0,pl:28,min:50});
 C.histT.innerHTML=s?('Min '+Math.round(s.min)+' \u00b7 Avg '+Math.round(s.avg)+' \u00b7 Max '+Math.round(s.max)+' bpm \u00b7 '+(H.demo?'simulated':'stored on device')):'No stored heart-rate data in this range';});};
C.buildCondLabels=function(){var c=C.cond,k=345/c.w,ox=14,oy=6;
 /* label targets: found from the conduction map (ventricular pixels at given path fractions) */
 function pick(fn){var best=null,bd=1e9,i;for(i=0;i<c.x.length;i++){if(c.a[i])continue;var s=fn(c.x[i],c.y[i],c.d[i]);if(s<bd){bd=s;best=[c.x[i],c.y[i]];}}return best;}
 var his=pick(function(x,y,d){return Math.abs(d-c.dMaxV*0.10);}),
 lbb=pick(function(x,y,d){return Math.abs(d-c.dMaxV*0.45)+(x<c.av[0]+20?200:0);}),
 rbb=pick(function(x,y,d){return Math.abs(d-c.dMaxV*0.40)+(x>c.av[0]+10?200:0);}),
 pur=pick(function(x,y,d){return Math.abs(d-c.dMaxV*0.95)+Math.abs(y-c.h*0.84)*0.3;});
 var items=[['SA node (sinus)',c.sa,'#ffe9a0'],['AV node',c.av,'#ffe9a0'],['Bundle of His',his,'#fff'],['Right bundle branch',rbb,'#fff'],['Left bundle branch',lbb,'#fff'],['Purkinje fibres',pur,'#fff']];
 var svg='<svg width="504" height="500" style="position:absolute;left:0;top:0">',ly=[250,276,302,328,354,380],i;
 /* labels sit in a column right of the artwork; leaders end on the pathway */
 items.forEach(function(it,i){var tx=ox+it[1][0]*k,ty=oy+it[1][1]*k,y=ly[i];
  svg+='<polyline points="'+tx+','+ty+' '+(362)+','+y+' 372,'+y+'" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1"/><circle cx="'+tx+'" cy="'+ty+'" r="2.5" fill="'+it[2]+'"/>';
  mk(C.modes.ele,'div','nodelbl',it[0],'left:375px;top:'+(y-6)+'px;color:'+it[2]);});
 C.svgL.innerHTML=svg+'</svg>';C.condReady=true;C.buildCondPix();};
C.buildCondPix=function(){var c=C.cond,n=c.x.length,i;C.tms=new Float32Array(n);
 for(i=0;i<n;i++){C.tms[i]=c.a[i]?(80*c.d[i]/c.dAV):(80+90+60*c.d[i]/c.dMaxV);}
 C.img=C.cvC._c.createImageData(600,850);};
C.drawCond=function(on){var c=C.cond;if(!c||!C.condReady)return;var ctx=C.cvC._c,cm=H.clock.cycleMs,ph=H.phi(),ms=H.msFromR(ph,cm)+170,d=C.img.data,n=c.x.length,i,k=600/c.w;
 var j;for(j=0;j<d.length;j+=4){d[j+3]=0;}
 for(i=0;i<n;i++){var dt=ms-C.tms[i],a=0.30,w=0;
  if(!on){a=0.2;}else{if(dt>=0&&dt<300){w=Math.exp(-dt/55);if(dt<12)w=1;}
   if(!c.a[i]&&ms>=170&&ms<330)a=0.30+0.25*Math.min(1,(ms-170)/60);
   a=Math.min(1,a+w*0.75);}
  var x=Math.round(c.x[i]*k),y=Math.round(c.y[i]*k),dx,dy,o,r=255,g=190+Math.round(65*w),b=40+Math.round(180*w);
  for(dy=0;dy<2;dy++)for(dx=0;dx<2;dx++){o=((y+dy)*600+(x+dx))*4;d[o]=r;d[o+1]=g;d[o+2]=b;d[o+3]=Math.round(255*a);}}
 ctx.clearRect(0,0,600,850);ctx.putImageData(C.img,0,0);
 /* nodes glow */
 var sa=c.sa,av=c.av,gl=function(p,t0,t1){var e=ms-t0;var v=(e>=0&&e<t1)?Math.exp(-e/70):0;ctx.beginPath();ctx.fillStyle='rgba(255,235,120,'+(0.35+0.6*v)+')';ctx.arc(p[0]*k,p[1]*k,7+6*v,0,6.283);ctx.fill();};
 if(on){gl(sa,0,300);gl(av,80,300);}
 C.tlStep=!on?-1:(ms<80?0:(ms<170?1:(ms<230?2:3)));};
C.update=function(){var st=H.liveState(),on=(st==='live'||st==='sim'),b=S.live.bpm,cm=H.clock.cycleMs;
 C.hrBig.textContent=b!=null?Math.round(b):'--';C.hrBig.style.opacity=on?1:.45;
 C.hrSt.innerHTML=st==='sim'?H.chipHtml('sim','Simulated'):(st==='live'?H.chipHtml('live','Live \u00b7 '+fmtAge(H.liveAge())):(st==='stale'?H.chipHtml('stale','Stale \u00b7 '+fmtAge(H.liveAge())):H.chipHtml('na','No signal')));
 var rr=S.live.rr||[],rrv=rr.length?Math.round((rr[0]+(rr[1]||rr[0]))/(rr[1]?2:1)):(b?Math.round(60000/b):null);
 C.hrInfo.innerHTML='<b>R-R</b> '+(rrv||'--')+' ms '+(rr.length?'<span class="lbl">(broadcast)</span>':'<span class="lbl">(from BPM)</span>')+'<br><b>Cycle</b> '+(b?Math.round(cm):'--')+' ms<br><b>Source</b> BLE 0x180D / 0x2A37<br><span class="lbl">Heart rate only. No ECG.</span>';
 if(b!=null){var z=H.zoneOf(b),zi=['REST','Z1','Z2','Z3','Z4','Z5'].indexOf(z.z),h='<div class="lbl" style="margin-bottom:3px">Zone '+z.z+' \u00b7 '+Math.round(z.p*100)+'% max*</div>';
  for(var q=0;q<5;q++){h+='<span style="display:inline-block;width:21px;height:'+(8+q*4)+'px;margin-right:2px;vertical-align:bottom;background:'+(q+1===zi?'#ff4e6a':'rgba(255,80,100,.2)')+'"></span>';}C.zones.innerHTML=h+'<div class="lbl" style="font-size:7.5px;margin-top:2px">*max HR assumed</div>';}
 /* baseline compare */
 var rows=[],hrS=C.hr7&&H.stats(C.hr7.v),rS=C.rhrD&&H.stats(C.rhrD.v),vS=C.hrvD&&H.stats(C.hrvD.v);
 function cmp(n,now,base,u,note){var d=(now!=null&&base!=null)?now-base:null;return '<tr><td>'+n+'</td><td>'+(now!=null?fmtN(now,0)+' '+u:'--')+'</td><td>'+(base!=null?fmtN(base,0)+' '+u:'--')+'</td><td style="color:'+(d==null?'#56728a':(Math.abs(d)<3?'#35e08a':'#ffb02e'))+'">'+(d==null?'--':(d>0?'+':'')+fmtN(d,0))+'</td><td class="lbl">'+note+'</td></tr>';}
 var rh=H.metric('rhr'),hv=H.metric('hrv');
 C.base.innerHTML='<table class="t" style="position:static;width:472px"><tr><th>Metric</th><th>Now / last</th><th>Baseline</th><th>Diff</th><th>Basis</th></tr>'+cmp('Heart rate',b,hrS?hrS.avg:null,'bpm','7-day mean')+cmp('Resting HR',rh?rh.v:(rS?rS.last:null),rS?rS.avg:null,'bpm','30-day mean')+cmp('HRV (SDNN)',hv?hv.v:(vS?vS.last:null),vS?vS.avg:null,'ms','30-day mean')+'</table>';
 /* 3d cycle panel */
 var sys=Math.min(0.37*cm,330),atr=110,dia=Math.max(0,cm-sys-atr),ms=H.msFromR(H.phi(),cm),pi=!on?-1:(ms>=-150&&ms<-20?0:(ms>=-20&&ms<sys?1:2));
 if(C.mode==='3d'){var tot=cm,h2='<div style="height:10px;width:142px;background:rgba(255,80,100,.12);margin-bottom:10px"><i style="display:inline-block;height:10px;width:'+(atr/tot*142)+'px;background:#ffb04f"></i><i style="display:inline-block;height:10px;width:'+(sys/tot*142)+'px;background:#ff4e6a"></i><i style="display:inline-block;height:10px;width:'+(dia/tot*142)+'px;background:#5a2a40"></i></div>';
  [['Atrial kick','~'+atr+' ms','#ffb04f'],['Ventricular systole','~'+Math.round(sys)+' ms','#ff4e6a'],['Diastole / filling','~'+Math.round(dia)+' ms','#a86a85']].forEach(function(r,i){h2+='<div style="margin-bottom:9px;padding-left:7px;border-left:2px solid '+(i===pi?r[2]:'rgba(255,80,100,.2)')+';color:'+(i===pi?'#fff':'#a8707c')+'"><div class="lbl" style="color:inherit">'+r[0]+'</div><div style="font-size:14px">'+(b?r[1]:'--')+'</div></div>';});
  h2+='<div class="lbl" style="white-space:normal;line-height:11px;margin-top:6px">Durations are textbook proportions scaled to your BPM, not measured values.</div>';C.cyc.innerHTML=h2;}
 if(C.mode==='ele'){var tl=[['SA node fires','0 ms'],['Atrial spread','~0-80 ms'],['AV nodal delay','~80-170 ms'],['His-Purkinje','~170-230 ms']],hh='<div class="lbl" style="margin:0 0 6px;color:#ffe9a0">Activation sequence</div>';
  tl.forEach(function(r,i){hh+='<div style="margin-bottom:8px;padding-left:7px;border-left:2px solid '+(i===C.tlStep?'#ffd24a':'rgba(255,210,74,.2)')+';color:'+(i===C.tlStep?'#fff':'#a8946a')+'"><div class="lbl" style="color:inherit">'+r[0]+'</div><div style="font-size:12px">'+r[1]+'</div></div>';});C.tim.innerHTML=hh+'<div class="lbl" style="white-space:normal;line-height:11px;margin-top:4px">Pathways animate on the concept artwork. Timing is illustrative.</div>';}
 if(C.mode==='hem'){var rr2=rrv;C.hemA.innerHTML='<table class="t" style="position:static;width:260px"><tr><th>Available</th><th>Value</th><th>Source</th></tr>'+
  '<tr><td>Heart rate</td><td>'+(b!=null?Math.round(b)+' bpm':'--')+'</td><td class="lbl">'+(st==='sim'?'simulated':'BLE live')+'</td></tr>'+
  '<tr><td>R-R interval</td><td>'+(rr2||'--')+' ms</td><td class="lbl">'+(rr.length?'broadcast':'from BPM')+'</td></tr>'+
  '<tr><td>Cycle length</td><td>'+(b?Math.round(cm):'--')+' ms</td><td class="lbl">derived</td></tr>'+
  '<tr><td>Systole (est.)</td><td>~'+Math.round(sys)+' ms</td><td class="lbl">textbook</td></tr>'+
  '<tr><td>HRV (SDNN)</td><td>'+(hv?fmtN(hv.v,0)+' ms':'--')+'</td><td class="lbl">Apple Health</td></tr>'+
  '<tr><td>Resting HR</td><td>'+(rh?fmtN(rh.v,0)+' bpm':'--')+'</td><td class="lbl">Apple Health</td></tr></table>';
  C.hemN.innerHTML='<table class="t" style="position:static;width:480px"><tr><th>Not available from this system</th><th>Why</th></tr>'+
  [['Blood pressure','Needs a cuff or validated BP sensor'],['Stroke volume','Needs imaging or invasive monitoring'],['Ejection fraction','Needs echocardiography / imaging'],['Cardiac output','Needs stroke volume'],['Systemic vascular resistance','Needs BP and cardiac output'],['Electrical conduction (measured)','Needs a clinical ECG; the strap broadcasts heart rate only']].map(function(r){return '<tr><td class="bad" style="color:#ff8d8d">'+r[0]+'</td><td class="lbl" style="font-size:9px">'+r[1]+'</td></tr>';}).join('')+'</table><div class="note" style="position:static;margin-top:10px;white-space:normal">Unavailable variables are listed, never estimated or invented.</div>';}};
C.frame=function(on){if(C.mode==='3d'){H.drawHeart(C.cv3);H.drawEcg(C.ecg3,{dim:!on});var ph=H.phi(),ms=H.msFromR(ph,H.clock.cycleMs),pulse=on?Math.exp(-Math.pow((ms-30)/90,2)):0;C.halo.style.opacity=(0.35+0.55*pulse).toFixed(2);}
 else if(C.mode==='hem'){H.drawHeart(C.cvH);}
 else if(C.mode==='ele'){C.drawCond(on);H.drawEcg(C.ecgE,{dim:!on});}};
H.pages.cardio=C;


/* Spine reference illustrations */
var P = {};
P.build = function(){
 var page = $('p-spine');
 var view = pn(page,'left:11px;top:44px;width:470px;height:708px','Spine reference');
 var art = mk(view,'img','art',null,'left:64px;top:55px;width:340px;height:630px');
 function select(name){
  art.src = 'assets/spine_' + name + '.svg';
  art.alt = name === 'lat' ? 'Lateral spine illustration' : 'Frontal spine illustration';
 }
 chips(view,'left:10px;top:29px',[['front','Frontal'],['lat','Lateral']],'front',select);
 var info = pn(page,'left:491px;top:44px;width:522px;height:150px','About this view');
 mk(info,'div','note','Illustrative reference. No patient images or measurements are included.',
    'left:12px;top:35px;right:12px;white-space:normal');
 select('front');
};
H.pages.spine = P;

/* ============================================================ BODY SYSTEMS */
var Y={};
Y.build=function(){var p=$('p-systems');Y.el={};
 var defs=[
  ['Cardiovascular','red',[['hr','Heart rate'],['rhr','Resting HR'],['hrv','HRV (SDNN)']],'hr','24h'],
  ['Respiratory','',[['rr','Respiratory rate'],['spo2','Blood oxygen']],'rr','24h'],
  ['Nervous system &amp; sleep','',[['sleep','Sleep (last night)'],['hrv','HRV (SDNN)'],['rec','Recovery (est.)']],'sleep','30d'],
  ['Musculoskeletal','',[['steps','Steps today'],['dist','Distance today']],'steps','today'],
  ['Metabolic &amp; energy','',[['kcal','Active energy today'],['temp','Temperature']],'kcal','today'],
  ['Not sourced','',null]];
 defs.forEach(function(df,i){var c=i%3,r=Math.floor(i/3),d=pn(p,'left:'+(11+c*338)+'px;top:'+(44+r*360)+'px;width:326px;height:348px',df[0],df[1]);
  if(!df[2]){mk(d,'div','txt','<b>Digestive</b> &middot; no source<br><b>Blood pressure</b> &middot; no sensor<br><b>Body composition</b> &middot; no source<br><b>Glucose</b> &middot; no source<br><b>Clinical ECG</b> &middot; not available<br><br><span class="warn">Listed so the gaps are visible. Nothing is estimated.</span>','left:12px;top:34px;width:300px;line-height:19px;font-size:11px');return;}
  var rows=[];df[2].forEach(function(m,j){var e=mk(d,'div','abs','','left:12px;top:'+(32+j*40)+'px;width:300px;height:36px');rows.push([m[0],e,m[1]]);});
  var cv=H.newCanvas(d,306,df[2].length>2?170:190,'left:10px;top:'+(32+df[2].length*40+8)+'px');var cap=mk(d,'div','lbl','','left:12px;bottom:6px');
  Y.el[i]={rows:rows,cv:cv,m:df[3],range:df[4],cap:cap};});
 if(false){}
 var bt=mk($('p-systems'),'div','chip','Spine reference \u2192','position:absolute;left:11px;top:752px;display:none');};
Y.show=function(){var i;for(i in Y.el){(function(e){H.getHist(e.m,e.range,function(d){if(!d)return;var v=d.v;if(e.m==='sleep')v=v.map(function(x){return x==null?null:x/60;});
 H.lineChart(e.cv,v,{color:M[e.m].col,fill:!M[e.m].cum&&!M[e.m].daily,bars:!!(M[e.m].cum||M[e.m].daily),dec:M[e.m].d,xl:H.xlabels(d),pl:30});e.cap.textContent=M[e.m].n+' \u00b7 '+({'24h':'last 24 h','30d':'last 30 days','today':'today by hour'})[e.range];});})(Y.el[i]);}Y.update();};
Y.update=function(){var i;for(i in Y.el){Y.el[i].rows.forEach(function(r){var k=r[0],s='',vv='--',src='';
 if(k==='hr'){var b=S.live.bpm,st=H.liveState();vv=(b!=null?Math.round(b):'--')+' bpm';src=H.chipHtml(st==='live'?'live':(st==='sim'?'sim':(st==='stale'?'stale':'na')),st==='live'?'Live':(st==='sim'?'Simulated':(st==='stale'?'Stale':'No signal')));}
 else if(k==='sleep'){var sl=H.sleepLatest();vv=sl?H.fmtDur2(sl.total_min):'--';src=H.srcText(sl);}
 else if(k==='rec'){vv=H.rec?H.rec.idx+' / 100':'--';src=H.rec?H.chipHtml('est','Estimated'):H.chipHtml('na','Unavailable');}
 else{var m=H.metric(k);var v=m?(M[k].cum&&m.today!=null?m.today:m.v):null;vv=v!=null?(k==='steps'?Math.round(v).toLocaleString():fmtN(v,M[k].d))+' '+M[k].u:'--';src=H.srcText(m);}
 r[1].innerHTML='<div class="lbl">'+r[2]+'</div><div><span class="val" style="font-size:17px">'+vv+'</span> <span class="lbl" style="margin-left:6px">'+src+'</span></div>';});}};
H.pages.systems=Y;

/* ============================================================ TRENDS */
var T={m:'hr',range:'24h'};
T.build=function(){var p=$('p-trends');
 var FL=H.flow,TW=FL?492:1002,top=pn(p,'left:11px;top:44px;width:'+TW+'px;height:'+(FL?98:62)+'px','');
 chips(top,'left:10px;top:7px'+(FL?';width:'+(TW-16)+'px;white-space:normal':''),H.MK.map(function(k){return [k,M[k].n.replace('Respiratory rate','Resp').replace('Blood oxygen','SpO2').replace('Active energy','Energy').replace('Heart rate','HR').replace('Resting HR','RHR')];}),'hr',function(k){T.m=k;T.load();});
 chips(top,'left:10px;top:'+(FL?66:33)+'px',[['1h','Last hour'],['6h','6 hours'],['24h','24 hours'],['7d','7 days'],['30d','30 days'],['90d','90 days']].map(function(x){return FL?[x[0],x[1].replace('Last hour','1h').replace(' hours','h').replace(' days','d')]:x;}),'24h',function(k){T.range=k;T.load();});
 if(!FL)mk(top,'div','lbl','Long ranges need stored history on the device','right:10px;top:38px');
 T.main=pn(p,'left:11px;top:116px;width:'+TW+'px;height:'+(FL?520:346)+'px','');T.ttl=mk(T.main,'div','ttl','');
 T.cv=H.newCanvas(T.main,FL?TW-12:760,FL?250:296,'left:6px;top:30px');
 T.st=mk(T.main,'div','abs',null,FL?'left:10px;top:292px;width:'+(TW-20)+'px':'left:782px;top:34px;width:210px');
 T.sm={};var i;
 for(i=0;i<10;i++){(function(i){var k=H.MK[i],c=i%5,r=Math.floor(i/5),d=pn(p,'left:'+(11+c*202)+'px;top:'+(472+r*146)+'px;width:192px;height:136px',M[k].n);d.style.cursor='pointer';
  var cv=H.newCanvas(d,176,96,'left:8px;top:20px');T.sm[k]={cv:cv,tx:mk(d,'div','src','')};d.onclick=function(){T.m=k;T.load();var cs=top.querySelectorAll('.chip');var j;for(j=0;j<cs.length;j++)if(j<10)cs[j].className='chip'+(j===H.MK.indexOf(k)?' on':'');};})(i);}
 };
T.load=function(){var k=T.m,rg=T.range,mm=M[k];if(k==='sleep'&&(rg==='1h'||rg==='6h'||rg==='24h'))rg='7d';
 H.getHist(k,rg,function(d){if(!d)return;var v=d.v;if(k==='sleep')v=v.map(function(x){return x==null?null:x/60;});var s=H.stats(v);
 T.ttl.textContent=mm.n+' \u00b7 '+({'1h':'last hour','6h':'last 6 hours','24h':'last 24 hours','7d':'last 7 days','30d':'last 30 days','90d':'last 90 days'})[rg]+(H.demo?' \u00b7 SIMULATED':'');
 H.lineChart(T.cv,v,{color:mm.col,fill:!mm.cum&&!mm.daily,bars:!!(mm.cum||mm.daily),dec:mm.d,xl:H.xlabels(d),baseline:(s&&!mm.cum)?s.avg:null,pl:40,zero:!!mm.cum});
 H.getHist(k,'30d',function(b){var bs=b&&H.stats(k==='sleep'?b.v.map(function(x){return x==null?null:x/60;}):b.v);
  T.st.innerHTML=s?('<div class="lbl">Latest</div><div class="val" style="font-size:26px">'+fmtN(s.last,mm.d)+'<span class="unit">'+mm.u+'</span></div><br><table class="t" style="position:static;width:210px"><tr><td class="lbl">Min</td><td>'+fmtN(s.min,mm.d)+'</td></tr><tr><td class="lbl">Average</td><td>'+fmtN(s.avg,mm.d)+'</td></tr><tr><td class="lbl">Max</td><td>'+fmtN(s.max,mm.d)+'</td></tr><tr><td class="lbl">Samples</td><td>'+s.n+' / '+v.length+' bins</td></tr>'+(bs?'<tr><td class="lbl">30-day avg</td><td>'+fmtN(bs.avg,mm.d)+'</td></tr><tr><td class="lbl">Range avg vs 30d</td><td style="color:#ffb02e">'+(s.avg-bs.avg>=0?'+':'')+fmtN(s.avg-bs.avg,mm.d)+'</td></tr>':'')+'</table><div class="lbl" style="margin-top:8px;white-space:normal;line-height:11px">'+(mm.cum?'Bars are per-bin totals.':'Dashed line = average of this range.')+'</div>'):'<div class="lbl">No data in this range</div>';});});};
T.show=function(){T.load();var k;for(k in T.sm){(function(k){var rg=(k==='sleep')?'30d':(M[k].cum?'7d':'7d');H.getHist(k,rg,function(d){if(!d)return;var v=k==='sleep'?d.v.map(function(x){return x==null?null:x/60;}):d.v;H.lineChart(T.sm[k].cv,v,{noAxis:true,pl:2,pr:2,pt:4,pb:4,color:M[k].col,fill:!M[k].cum&&!M[k].daily,bars:!!(M[k].cum||M[k].daily)});var s=H.stats(v);T.sm[k].tx.textContent=s?('7d avg '+fmtN(s.avg,M[k].d)+' '+M[k].u):'No data';});})(k);}};
H.pages.trends=T;

/* ============================================================ ANALYSIS */
var A={};
A.build=function(){var p=$('p-analysis');A.cards=[];var titles=['Heart rate vs baseline','Resting heart rate','HRV deviation','Sleep','Activity','Recovery index (estimated)'],i;
 for(i=0;i<6;i++){var c=i%3,r=Math.floor(i/3),d=pn(p,'left:'+(11+c*338)+'px;top:'+(44+r*186)+'px;width:326px;height:176px',titles[i],i===5?'red':'');A.cards.push(mk(d,'div','txt','','left:11px;top:28px;width:304px'));}
 var W=pn(p,'left:11px;top:422px;width:496px;height:330px','Weekly comparison \u00b7 last 7 days vs previous 7');A.week=mk(W,'div','abs',null,'left:8px;top:26px;width:480px');
 var D=pn(p,'left:517px;top:422px;width:496px;height:330px','Data coverage \u00b7 last 7 days');A.cov=mk(D,'div','abs',null,'left:8px;top:26px;width:480px');};
A.show=function(){var keys=['hr','rhr','hrv','sleep','steps','kcal','rr','spo2','temp'],n=0,data={};
 keys.forEach(function(k){H.getHist(k,'30d',function(d){data[k]=d;n++;if(n===keys.length)A.compute(data);});});};
function win(d,fromDay,toDay){ /* stats over a window of days back from now */
 if(!d)return null;var now=Date.now()/1000,a=now-fromDay*86400,b=now-toDay*86400,s=0,c=0,sum=0,i;
 for(i=0;i<d.v.length;i++){var t=d.t0+i*d.dt;if(t>=a&&t<b&&d.v[i]!=null){s+=d.v[i];c++;}}return c?{avg:s/c,sum:s,n:c,tot:Math.round((b-a)/d.dt)}:null;}
function sdOf(d,days){if(!d)return null;var now=Date.now()/1000,v=[],i;for(i=0;i<d.v.length;i++){if(d.t0+i*d.dt>=now-days*86400&&d.v[i]!=null)v.push(d.v[i]);}if(v.length<3)return null;var m=0;v.forEach(function(x){m+=x;});m/=v.length;var q=0;v.forEach(function(x){q+=(x-m)*(x-m);});return {m:m,sd:Math.sqrt(q/v.length),n:v.length};}
A.compute=function(D){var sd=function(x,u,dd){return x==null?'--':fmtN(x,dd||0)+(u?' '+u:'');},C=A.cards,w;
 /* 1 HR vs baseline */
 var b=S.live.bpm,h1=win(D.hr,1,0),h7=win(D.hr,7,0),h30=win(D.hr,30,0);
 C[0].innerHTML=h7?('Now <b>'+(b!=null?Math.round(b):'--')+'</b> bpm \u00b7 24 h avg <b>'+sd(h1&&h1.avg,'bpm')+'</b><br>7-day avg <b>'+sd(h7.avg,'bpm')+'</b> \u00b7 30-day avg <b>'+sd(h30&&h30.avg,'bpm')+'</b><br><br>'+(h1&&h1.avg-h7.avg>5?'<span class="warn">The last 24 hours ran above your 7-day average. Common contributors include activity, caffeine, heat, stress or illness.</span>':(h1&&h1.avg-h7.avg<-5?'Below your 7-day average over the last 24 hours.':'<span class="good">Within a few bpm of your usual range.</span>'))):'<span class="na">No stored heart-rate history yet.</span>';
 /* 2 RHR */
 var r7=win(D.rhr,7,0),r30=win(D.rhr,30,7),rl=D.rhr&&H.stats(D.rhr.v);
 C[1].innerHTML=r7?('Last 7 days <b>'+sd(r7.avg,'bpm',1)+'</b><br>Prior 3 weeks <b>'+sd(r30&&r30.avg,'bpm',1)+'</b><br>Latest <b>'+sd(rl&&rl.last,'bpm')+'</b><br><br>'+(r30&&r7.avg-r30.avg>=3?'<span class="warn">Resting HR is up ~'+fmtN(r7.avg-r30.avg,1)+' bpm. This can accompany poor sleep, fatigue, stress or illness; it is not a diagnosis.</span>':(r30&&r7.avg-r30.avg<=-3?'Lower than the prior weeks, often seen with improved fitness or recovery.':'<span class="good">Stable versus prior weeks.</span>'))):'<span class="na">No resting heart-rate data synced yet.</span>';
 /* 3 HRV */
 var hs=sdOf(D.hrv,30),hl=D.hrv&&H.stats(D.hrv.v);
 if(hs&&hl){var z=(hl.last-hs.m)/(hs.sd||1);C[2].innerHTML='Latest <b>'+fmtN(hl.last,0)+'</b> ms \u00b7 30-day mean <b>'+fmtN(hs.m,0)+'</b> \u00b1 '+fmtN(hs.sd,0)+'<br>Deviation <b>'+(z>=0?'+':'')+fmtN(z,1)+' SD</b><br><br>'+(z<=-1?'<span class="warn">Below your usual range. Lower HRV can follow poor sleep, hard training, alcohol or illness.</span>':(z>=1?'Above your usual range, often a sign of good recovery.':'<span class="good">Within your normal variation.</span>'))+'<br><span class="lbl" style="display:block;white-space:normal;line-height:11px;margin-top:4px">Apple Health HRV is SDNN; strap RR-based values differ.</span>';}
 else C[2].innerHTML='<span class="na">Needs 3+ HRV samples.</span>';
 /* 4 sleep */
 var sl=D.sleep,s7=win(sl,7,0),ss=sdOf(sl,14),lastN=sl&&H.stats(sl.v);
 C[3].innerHTML=s7?('Last night <b>'+(lastN?H.fmtDur2(lastN.last):'--')+'</b><br>7-night avg <b>'+H.fmtDur2(s7.avg)+'</b>'+(ss?' \u00b7 variability \u00b1 '+Math.round(ss.sd)+' min':'')+'<br><br>'+(s7.avg<420?'<span class="warn">Average under 7 h. Adults are commonly advised to aim for 7 h or more.</span>':'<span class="good">Average of 7 h or more.</span>')+(ss&&ss.sd>60?'<br><span class="warn">Duration varies by more than an hour night to night.</span>':'')):'<span class="na">No sleep episodes synced yet.</span>';
 /* 5 activity */
 var a7=win(D.steps,7,0),a1=win(D.steps,1,0);
 C[4].innerHTML=a7?('Today <b>'+sd(a1&&a1.sum,'steps')+'</b><br>Daily avg (7 d) <b>'+sd(a7.sum/7,'steps')+'</b><br><br>'+(a1&&a1.sum<a7.sum/7*0.6?'Below your usual daily activity so far.':'<span class="good">In line with your usual activity.</span>')):'<span class="na">No step data synced yet.</span>';
 /* 6 recovery */
 H.recovery(function(r){H.rec=r;C[5].innerHTML=r?('Index <b style="font-size:20px">'+r.idx+'</b> / 100 <span class="lbl">estimated, non-clinical</span><br>HRV z <b>'+fmtN(r.zh,1)+'</b> \u00b7 RHR z <b>'+fmtN(r.zr,1)+'</b>'+(r.used===3?' \u00b7 sleep z <b>'+fmtN(r.zs,1)+'</b>':'')+'<br><span class="lbl" style="white-space:normal;line-height:11px;display:block;margin-top:4px">Method: 50 + 14\u00b7z(HRV) \u2212 14\u00b7z(resting HR) + 8\u00b7z(sleep), each z-score vs your own 30-day mean and SD, clipped 0-100. Meaningful only as change over time. Limits: needs 5+ days, ignores training load, illness, alcohol, cycle and sensor error.</span>'):'<span class="na">Unavailable: needs 5+ days of HRV and resting HR.</span>';});
 /* weekly table */
 var wk=[['Heart rate','hr','bpm',0,'avg'],['Resting HR','rhr','bpm',0,'avg'],['HRV','hrv','ms',0,'avg'],['Sleep / night','sleep','min',0,'avg'],['Steps / day','steps','',0,'sum'],['Active energy / day','kcal','kcal',0,'sum']],h='<table class="t" style="position:static;width:480px"><tr><th>Metric</th><th>Last 7 d</th><th>Prior 7 d</th><th>Change</th></tr>';
 wk.forEach(function(r){var a=win(D[r[1]],7,0),bb=win(D[r[1]],14,7),va=a?(r[4]==='sum'?a.sum/7:a.avg):null,vb=bb?(r[4]==='sum'?bb.sum/7:bb.avg):null,ch=(va!=null&&vb)?(va-vb)/vb*100:null;
  h+='<tr><td>'+r[0]+'</td><td>'+(va!=null?fmtN(va,0)+' '+r[2]:'<span class="na">--</span>')+'</td><td>'+(vb!=null?fmtN(vb,0)+' '+r[2]:'<span class="na">--</span>')+'</td><td style="color:'+(ch==null?'#56728a':(Math.abs(ch)<5?'#35e08a':'#ffb02e'))+'">'+(ch==null?'--':(ch>0?'+':'')+fmtN(ch,0)+'%')+'</td></tr>';});
 A.week.innerHTML=h+'</table><div class="lbl" style="margin-top:10px;white-space:normal;line-height:12px">Changes under about 5% are within normal day-to-day variation. Interpretation is descriptive only and is not medical advice.</div>';
 /* coverage */
 var cv='<table class="t" style="position:static;width:480px"><tr><th>Metric</th><th>Last sample</th><th>7-day coverage</th></tr>';
 ['hr','rhr','hrv','rr','spo2','temp','steps','kcal','sleep'].forEach(function(k){var d=D[k],a=win(d,7,0),m=H.metric(k),pc=a?Math.round(100*a.n/Math.max(1,a.tot)):0;
  cv+='<tr><td>'+M[k].n+'</td><td>'+(k==='sleep'?(H.sleepLatest()?fmtAge(H.sleepLatest().age)+' ago':'<span class="na">none</span>'):(m?fmtAge(m.age)+' ago':'<span class="na">none</span>'))+'</td><td><span class="bars" style="position:relative;display:inline-block;width:110px;vertical-align:middle"><i style="width:'+pc+'%;background:'+(pc>60?'#35e08a':(pc>20?'#ffb02e':'#ff4e4e'))+'"></i></span> '+pc+'%</td></tr>';});
 A.cov.innerHTML=cv+'</table><div class="lbl" style="margin-top:8px;white-space:normal;line-height:12px">Not every Zepp measurement reaches Apple Health, and iOS delays background exports. Missing fields stay empty.</div>';};
A.update=function(){};
H.pages.analysis=A;

H.initReady();
})();
