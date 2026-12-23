/* Overview extensions (v0.7.1): body layers with injuries in red tissue/bone, in-place heart Electrical + Hemodynamics views,
   animated scan planes. ES5. Reuses the Injuries atlas assets, so nothing extra is stored. */
(function(){
"use strict";
var H=window.HUD,$=H.$,mk=H.mk,I=H.pages.injuries,INJ=H.inj,SS=2,NS='http://www.w3.org/2000/svg';
var OV={mode:'art',view:'ant',sig:'',busy:0};
var BOX={x:42,y:14,w:218,h:596};

/* ============================================================ body layer controls */
function build(){var b=$('body');if(!b||OV.built)return;OV.built=true;
 OV.art=b.querySelector('img.art');
 OV.rend=mk(b,'img','art','','left:42px;top:14px;display:none;pointer-events:none');
 OV.lay=document.createElementNS(NS,'svg');OV.lay.style.cssText='position:absolute;left:42px;top:14px;width:218px;height:596px;overflow:visible;pointer-events:none';b.appendChild(OV.lay);
 var c=mk(b,'div',null,'','position:absolute;left:262px;top:424px;width:84px');
 mk(c,'div','lbl','Layer','position:static;margin-bottom:3px');
 OV.lb={};[['art','Hologram'],['skin','Skin'],['muscle','Muscle'],['bone','Bone']].forEach(function(l){var e=mk(c,'div','chip',l[1],'position:static;display:block;margin:0 0 3px 0;padding:0 6px;height:20px;line-height:18px;font-size:9.5px;letter-spacing:.8px');e.onclick=function(){setMode(l[0]);};OV.lb[l[0]]=e;});
 mk(c,'div','lbl','View','position:static;margin:5px 0 3px');
 OV.vb={};[['ant','Front'],['post','Back']].forEach(function(l){var e=mk(c,'span','chip',l[1],'position:static;display:inline-block;margin:0 3px 0 0;padding:0 6px;height:20px;line-height:18px;font-size:9.5px');e.onclick=function(){setView(l[0]);};OV.vb[l[0]]=e;});
 chips();ring();}
function chips(){var k;for(k in OV.lb)OV.lb[k].className='chip'+(k===OV.mode?' on':'');for(k in OV.vb){OV.vb[k].className='chip'+(k===OV.view?' on':'');OV.vb[k].style.opacity=(OV.mode==='art'&&k==='post')?.35:1;}}
function setMode(m){OV.mode=m;if(m==='art')OV.view='ant';chips();OV.sig='';render();}
function setView(v){if(OV.mode==='art'&&v==='post')return;OV.view=v;chips();OV.sig='';render();}

/* ============================================================ animated scan planes (SMIL, no JS per frame) */
var Y=[20,157,241,337,420,475,604,678,840],RX=[70,138,160,100,105,113,153,128,140];
function rings(mapY,mapX){ /* returns svg string of three scan planes sweeping head -> feet -> head */
 var n=Y.length,yy=Y.concat(Y.slice(0,n-1).reverse()),rr=RX.concat(RX.slice(0,n-1).reverse()),cum=[0],i;
 for(i=1;i<yy.length;i++)cum.push(cum[i-1]+Math.abs(yy[i]-yy[i-1]));var tot=cum[cum.length-1];
 var kt=cum.map(function(c){return (c/tot).toFixed(4);}).join(';');
 var ys=yy.map(function(v){return mapY(v).toFixed(1);}).join(';'),xs=rr.map(function(v){return mapX(v).toFixed(1);}).join(';'),ry=rr.map(function(v){return (mapX(v)*0.085).toFixed(1);}).join(';');
 var cx=mapX(153),dur='9s',s='',defs=[[-1.2,1,.9,1.8],[-0.9,.55,.5,1.2],[-0.6,.3,.28,1]];
 defs.forEach(function(d){s+='<ellipse cx="'+cx+'" cy="'+mapY(20)+'" rx="'+mapX(70)+'" ry="'+(mapX(70)*0.085)+'" fill="'+(d[1]===1?'rgba(95,216,255,.10)':'none')+'" stroke="rgba(130,230,255,'+d[2]+')" stroke-width="'+(d[3]*(mapX(100)/100))+'">'+
  '<animate attributeName="cy" values="'+ys+'" keyTimes="'+kt+'" dur="'+dur+'" begin="'+d[0]+'s" repeatCount="indefinite"/>'+
  '<animate attributeName="rx" values="'+xs+'" keyTimes="'+kt+'" dur="'+dur+'" begin="'+d[0]+'s" repeatCount="indefinite"/>'+
  '<animate attributeName="ry" values="'+ry+'" keyTimes="'+kt+'" dur="'+dur+'" begin="'+d[0]+'s" repeatCount="indefinite"/></ellipse>';});
 return s;}
function ring(){OV.ringArt=rings(function(v){return v;},function(v){return v;});}

/* ============================================================ layered render */
var ovS=null;
function bodyData(cb){I.nodeData('BODY',cb);}
function nodeFor(t){var A=I.A,s=A.s[t];if(A.nodes[t])return t;if(!s)return null;var best=null,i;for(i=0;i<s.nd.length;i++){var n=s.nd[i];if(A.nodes[n]&&(!best||chainLen(n)>chainLen(best)))best=n;}return best;}
function chainLen(n){var c=0,A=I.A;while(n&&A.nodes[n]){c++;n=A.nodes[n].p;}return c;}
function tx(d,from,to){ /* region view path -> BODY view path (both are projections of the same 3D model) */
 var f0=from[0],f1=from[1],fp=from[2],fpad=from[3],t0=to[0],t1=to[1],tp=to[2],tpad=to[3];
 return d.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g,function(m,x,y){var u=(x/SS-fpad)/fp+f0,v=(y/SS-fpad)/fp+f1;return (((u-t0)*tp+tpad)*SS).toFixed(1)+','+(((v-t1)*tp+tpad)*SS).toFixed(1);});}
function render(){build();if(!OV.art)return;
 if(OV.mode==='art'){OV.art.style.display='block';OV.rend.style.display='none';
  OV.lay.setAttribute('viewBox','0 0 321 878');OV.lay.style.left='42px';OV.lay.style.top='14px';OV.lay.style.width='218px';OV.lay.style.height='596px';
  OV.lay.innerHTML=OV.ringArt;var o=$('body').querySelector('svg:not([viewBox="0 0 321 878"])');
  var arts=$('body').querySelectorAll('svg');var i;for(i=0;i<arts.length;i++){if(arts[i]!==OV.lay&&arts[i].getAttribute('viewBox')==='0 0 321 878')arts[i].style.display='block';}return;}
 var arts2=$('body').querySelectorAll('svg'),j;for(j=0;j<arts2.length;j++){if(arts2[j]!==OV.lay&&arts2[j].getAttribute('viewBox')==='0 0 321 878')arts2[j].style.display='none';}
 OV.art.style.display='none';
 if(!I.A){H.injAtlas(function(){OV.sig='';render();});return;}
 bodyData(function(d){var V=d&&d.views[OV.view],L=V&&V.L[OV.mode];if(!L){OV.rend.style.display='none';OV.lay.innerHTML='';return;}
  var sc=Math.min(BOX.w/V.w,BOX.h/V.h),w=V.w*sc,h=V.h*sc,ox=BOX.x+(BOX.w-w)/2,oy=BOX.y+(BOX.h-h)/2;
  if(OV.rend._s!==L.img){OV.rend._s=L.img;OV.rend.src='assets/'+L.img;}
  OV.rend.style.display='block';OV.rend.style.left=ox+'px';OV.rend.style.top=oy+'px';OV.rend.style.width=w+'px';OV.rend.style.height=h+'px';
  OV.lay.style.left=ox+'px';OV.lay.style.top=oy+'px';OV.lay.style.width=w+'px';OV.lay.style.height=h+'px';OV.lay.setAttribute('viewBox','0 0 '+(V.w*SS)+' '+(V.h*SS));
  var W2=V.w*SS,H2=V.h*SS,ringS=rings(function(v){return H2*(0.012+0.965*v/878);},function(v){return W2*0.5*Math.min(1,v/165);});
  var ls=INJ.live(),res=[],pend=ls.length,k;
  function done(){var s='<g>'+ringS+'</g>',q;for(q=0;q<res.length;q++)if(res[q])s+=res[q];OV.lay.innerHTML=s;
   var gs=OV.lay.querySelectorAll('[data-i]');for(q=0;q<gs.length;q++){(function(g){var go=function(e){H.openInjury(g.getAttribute('data-i'));if(e&&e.stopPropagation)e.stopPropagation();};g.addEventListener('click',go);g.addEventListener('touchend',function(e){e.preventDefault();go(e);});})(gs[q]);}}
  if(!pend){done();return;}
  ls.forEach(function(x,idx){shapeFor(x,V,L,function(s){res[idx]=s;if(--pend===0)done();});});});}
function colOf(x){return x.s==='active'?['#ff4e6a','rgba(255,50,80,.45)']:['#ffa040','rgba(255,150,50,.40)'];}
function shapeFor(x,V,L,cb){var A=I.A,t=x.t,s=A.s[t],col=colOf(x),base=2.2*SS*0.9;
 function ghost(){var P=s&&s.c,pr=L.pr;if(!P||!pr){cb('');return;}var u,v;if(OV.view==='ant'){u=P[0];v=-P[2];}else{u=-P[0];v=-P[2];}
  var cx=((u-pr[0])*pr[2]+pr[3])*SS,cy=((v-pr[1])*pr[2]+pr[3])*SS,rr=Math.max(9,Math.max(s.e[0],s.e[2])*pr[2]*SS*0.5);
  cb('<g data-i="'+x.id+'" style="pointer-events:auto;cursor:pointer"><circle cx="'+cx+'" cy="'+cy+'" r="'+rr+'" fill="rgba(255,60,90,.10)" stroke="'+col[0]+'" stroke-width="'+base+'" stroke-dasharray="'+(base*3)+' '+(base*3)+'" class="injp"/><circle cx="'+cx+'" cy="'+cy+'" r="'+(base*1.5)+'" fill="'+col[0]+'"/></g>');}
 function path(d){return '<g data-i="'+x.id+'" style="pointer-events:auto;cursor:pointer"><path d="'+d+'" fill="'+col[1]+'" stroke="'+col[0]+'" stroke-width="'+base+'" fill-rule="evenodd" stroke-linejoin="round" class="injp"/></g>';}
 if(A.nodes[t]){ /* region-level injury: use the BODY zone for that region (or its nearest zone ancestor) */
  var n=t;while(n&&n!=='BODY'){var i;for(i=0;i<L.sh.length;i++)if(L.sh[i][0]===n){cb(path(L.sh[i][2]));return;}n=A.nodes[n]?A.nodes[n].p:null;}cb('');return;}
 if(!s||s.k!==OV.mode){ghost();return;}
 var node=nodeFor(t);if(!node){ghost();return;}
 I.nodeData(node,function(nd){var RV=nd&&nd.views[OV.view],RL=RV&&RV.L[OV.mode];if(!RL){ghost();return;}var i;
  for(i=0;i<RL.sh.length;i++)if(RL.sh[i][0]===t){cb(path(tx(RL.sh[i][2],RL.pr,L.pr)));return;}
  if(RL.j)for(i=0;i<RL.j.length;i++)if(RL.j[i][0]===t){var j=RL.j[i],u=(j[1]/SS-RL.pr[3])/RL.pr[2]+RL.pr[0],v=(j[2]/SS-RL.pr[3])/RL.pr[2]+RL.pr[1];
   cb('<g data-i="'+x.id+'" style="pointer-events:auto;cursor:pointer"><circle cx="'+(((u-L.pr[0])*L.pr[2]+L.pr[3])*SS)+'" cy="'+(((v-L.pr[1])*L.pr[2]+L.pr[3])*SS)+'" r="'+(j[3]/RL.pr[2]*L.pr[2])+'" fill="'+col[1]+'" stroke="'+col[0]+'" stroke-width="'+base+'" class="injp"/></g>');return;}
  ghost();});}
/* re-render when injuries / mode change (called from the Overview's 0.5 s tick) */
var prev=H.injOvUpdate;
H.injOvUpdate=function(){if(prev)prev();build();var sig=OV.mode+OV.view+INJ.live().map(function(x){return x.id+x.s+x.u;}).join('|');if(sig!==OV.sig){OV.sig=sig;render();}
 if(HE.mode==='hem')heUpdate();else if(HE.mode==='ele')heStep();};

/* ============================================================ heart panel: Electrical + Hemodynamics in place */
var HE={mode:'3d',built:false};
function hide3d(on){['rings','halo','heartwrap','ph0','ph1','ph2','zoneKv','zoneBig','zonePct'].forEach(function(id){var e=$(id);if(e)e.style.display=on?'':'none';});}
function heBuild(){if(HE.built)return;HE.built=true;var p=$('heart');
 var E=HE.E=mk(p,'div',null,'','position:absolute;left:8px;top:34px;width:318px;height:296px;display:none');
 var img=mk(E,'img',null,'','position:absolute;left:0;top:0;width:209px;height:296px');img.src='assets/heart_ref.jpg';
 var cv=HE.cv=mk(E,'canvas',null,'','position:absolute;left:0;top:0;width:209px;height:296px;-webkit-mix-blend-mode:screen;mix-blend-mode:screen');cv.width=418;cv.height=592;cv._c=cv.getContext('2d');
 HE.svg=mk(E,'div',null,'','position:absolute;left:0;top:0;width:318px;height:296px;pointer-events:none');
 HE.step=mk(E,'div','lbl','','position:absolute;left:214px;top:196px;width:104px;white-space:normal;line-height:11px;color:#ffe9a0');
 mk(E,'div','lbl','Concept artwork. Pathways animate at textbook timing, not measured.','position:absolute;left:214px;top:250px;width:104px;white-space:normal;line-height:10px;font-size:8px;color:#a8707c');
 HE.M=mk(p,'div',null,'','position:absolute;left:8px;top:34px;width:318px;height:296px;display:none;overflow:hidden');
 heLabels();}
function heLabels(){var c=window.HUD_COND;if(!c)return;var k=209/c.w;
 function pick(fn){var best=null,bd=1e9,i;for(i=0;i<c.x.length;i++){if(c.a[i])continue;var s=fn(c.x[i],c.y[i],c.d[i]);if(s<bd){bd=s;best=[c.x[i],c.y[i]];}}return best;}
 var his=pick(function(x,y,d){return Math.abs(d-c.dMaxV*0.10);}),lbb=pick(function(x,y,d){return Math.abs(d-c.dMaxV*0.45)+(x<c.av[0]+20?200:0);}),rbb=pick(function(x,y,d){return Math.abs(d-c.dMaxV*0.40)+(x>c.av[0]+10?200:0);}),pur=pick(function(x,y,d){return Math.abs(d-c.dMaxV*0.95)+Math.abs(y-c.h*0.84)*0.3;});
 var items=[['SA node',c.sa,'#ffe9a0'],['AV node',c.av,'#ffe9a0'],['Bundle of His',his,'#fff'],['R bundle branch',rbb,'#fff'],['L bundle branch',lbb,'#fff'],['Purkinje fibres',pur,'#fff']],ly=[14,36,58,80,102,124],s='<svg width="318" height="296" style="position:absolute;left:0;top:0">';
 items.forEach(function(it,i){var x=it[1][0]*k,y=it[1][1]*k,yy=ly[i]+6;s+='<polyline points="'+x+','+y+' 206,'+yy+' 213,'+yy+'" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1"/><circle cx="'+x+'" cy="'+y+'" r="2.2" fill="'+it[2]+'"/><text x="216" y="'+(yy+3)+'" fill="'+it[2]+'" font-size="8.5" font-family="Arial" letter-spacing=".6">'+it[0].toUpperCase()+'</text>';});
 HE.svg.innerHTML=s+'</svg>';
 var n=c.x.length,i;HE.tms=new Float32Array(n);for(i=0;i<n;i++)HE.tms[i]=c.a[i]?(80*c.d[i]/c.dAV):(80+90+60*c.d[i]/c.dMaxV);
 HE.img=HE.cv._c.createImageData(418,592);HE.k=418/c.w;}
H.ovHeartSet=function(m){heBuild();HE.mode=(m==='ele'||m==='hem')?m:'3d';H.ovHeartMode=HE.mode;
 var cs=document.querySelectorAll('#heart [data-go]'),i,map={'3D VIEW':'3d','ELECTRICAL':'ele','HEMODYN.':'hem'};
 for(i=0;i<cs.length;i++)cs[i].className='chip'+(map[cs[i].textContent.toUpperCase()]===HE.mode?' on':'');
 hide3d(HE.mode==='3d');HE.E.style.display=HE.mode==='ele'?'block':'none';HE.M.style.display=HE.mode==='hem'?'block':'none';
 if(HE.mode==='hem')heUpdate();};
function heStep(){var ms=H.msFromR(H.phi(),H.clock.cycleMs)+170,on=(H.liveState()==='live'||H.liveState()==='sim');var st=!on?'Paused (no live signal)':(ms<80?'SA node firing / atrial spread':ms<170?'AV nodal delay':ms<230?'His-Purkinje activation':'Ventricular recovery');if(HE.step&&HE.step._t!==st){HE.step._t=st;HE.step.textContent='Step: '+st;}}
H.ovHeartFrame=function(on){if(HE.mode==='ele'){heStep();var c=window.HUD_COND;if(!c||!HE.img)return;var ctx=HE.cv._c,d=HE.img.data,n=c.x.length,k=HE.k,ms=H.msFromR(H.phi(),H.clock.cycleMs)+170,i,j;
  for(j=3;j<d.length;j+=4)d[j]=0;
  for(i=0;i<n;i++){var dt=ms-HE.tms[i],a=0.30,w=0;if(!on)a=0.2;else{if(dt>=0&&dt<300){w=Math.exp(-dt/55);if(dt<12)w=1;}if(!c.a[i]&&ms>=170&&ms<330)a=0.30+0.25*Math.min(1,(ms-170)/60);a=Math.min(1,a+w*0.75);}
   var x=Math.round(c.x[i]*k),y=Math.round(c.y[i]*k),o,dx,dy,g=190+Math.round(65*w),b=40+Math.round(180*w);
   for(dy=0;dy<2;dy++)for(dx=0;dx<2;dx++){o=((y+dy)*418+(x+dx))*4;d[o]=255;d[o+1]=g;d[o+2]=b;d[o+3]=Math.round(255*a);}}
  ctx.clearRect(0,0,418,592);ctx.putImageData(HE.img,0,0);
  var e=function(p,t0){var v=on&&(ms-t0)>=0&&(ms-t0)<300?Math.exp(-(ms-t0)/70):0;ctx.beginPath();ctx.fillStyle='rgba(255,235,120,'+(0.35+0.6*v)+')';ctx.arc(p[0]*k,p[1]*k,7+6*v,0,6.283);ctx.fill();};e(c.sa,0);e(c.av,80);}};
function heUpdate(){var S=H.S,b=S.live.bpm,st=H.liveState(),cm=H.clock.cycleMs,rr=S.live.rr||[],rrv=rr.length?Math.round(rr.reduce(function(a,c){return a+c;},0)/rr.length):(b?Math.round(60000/b):null),sys=Math.min(0.37*cm,330),hv=H.metric('hrv'),rh=H.metric('rhr'),F=H.fmtN;
 var h='<table class="t" style="position:static;width:316px;font-size:9.5px"><tr><th>Available</th><th>Value</th><th>Source</th></tr>'+
 '<tr><td>Heart rate</td><td>'+(b!=null?Math.round(b)+' bpm':'--')+'</td><td class="lbl">'+(st==='sim'?'simulated':'BLE live')+'</td></tr>'+
 '<tr><td>R-R interval</td><td>'+(rrv||'--')+' ms</td><td class="lbl">'+(rr.length?'broadcast':'from BPM')+'</td></tr>'+
 '<tr><td>Cycle length</td><td>'+(b?Math.round(cm):'--')+' ms</td><td class="lbl">derived</td></tr>'+
 '<tr><td>Systole (est.)</td><td>~'+Math.round(sys)+' ms</td><td class="lbl">textbook</td></tr>'+
 '<tr><td>HRV (SDNN)</td><td>'+(hv?F(hv.v,0)+' ms':'--')+'</td><td class="lbl">Apple Health</td></tr>'+
 '<tr><td>Resting HR</td><td>'+(rh?F(rh.v,0)+' bpm':'--')+'</td><td class="lbl">Apple Health</td></tr></table>'+
 '<table class="t" style="position:static;width:316px;font-size:9.5px;margin-top:8px"><tr><th>Not available from this system</th><th>Why</th></tr>'+
 [['Blood pressure','needs a cuff / BP sensor'],['Stroke volume','needs imaging'],['Ejection fraction','needs echocardiography'],['Cardiac output','needs stroke volume'],['Vascular resistance','needs BP and output']].map(function(r){return '<tr><td style="color:#ff8d8d">'+r[0]+'</td><td class="lbl">'+r[1]+'</td></tr>';}).join('')+'</table>';
 if(HE.M._h!==h){HE.M._h=h;HE.M.innerHTML=h;}}
/* tabs / init */
setTimeout(function(){build();render();},300);
})();
