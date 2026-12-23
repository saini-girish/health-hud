/* Health HUD Injuries: hierarchical anatomical atlas + injury records. ES5 (iOS 12 Safari).
   Anatomy: BodyParts3D (c) The Database Center for Life Science, CC BY-SA 2.1 Japan. Structure IDs are FMA IDs.
   Skin patches, joints and vertebral body/arch parts are DERIVED by this project (see README). */
(function(){
"use strict";
var H=window.HUD,$=H.$,mk=H.mk;
var SS=2,LAYERS=[['skin','Skin'],['muscle','Muscle'],['bone','Bone']],VIEWS={ant:'Front',post:'Back',latL:'Side'};
var STATUS={active:'Active',recovering:'Recovering',healed:'Healed'},SCOL={active:'#ff4e6a',recovering:'#ffa040',healed:'#35e08a'};
var TYPES=['Fracture','Sprain','Strain','Contusion','Laceration','Dislocation','Tendon injury','Nerve irritation','Overuse','Other'];
var KEY='hudInjuriesV1';
var jp={};H.jsonp=function(n,o){var f=jp[n];if(f){delete jp[n];f(o);}};
function loadJ(path,name,ok,fail){var B=window.HUD_JSONP_BASE;if(B){jp[name]=ok;var sc=document.createElement('script');sc.src=B+name+'.js';sc.onerror=function(){delete jp[name];if(fail)fail();};document.body.appendChild(sc);}else H.xhr(path,ok,fail);}

/* ============================================================ injury store (separate from anatomy assets) */
var ST={ver:1,items:[]};
function load(){try{var s=localStorage.getItem(KEY);if(s){var j=JSON.parse(s);if(j&&j.items)ST=j;}}catch(e){}}
var pushT=null;
function persist(noPush){ST.rev=Date.now();try{localStorage.setItem(KEY,JSON.stringify(ST));}catch(e){}
 if(noPush||H.demo)return;clearTimeout(pushT);pushT=setTimeout(function(){H.xhr('api/injuries',function(){},function(){},'PUT',JSON.stringify(ST));},700);}
function merge(items){var by={},ch=false,i;ST.items.forEach(function(x){by[x.id]=x;});
 items.forEach(function(r){var l=by[r.id];if(!l||(r.u||0)>(l.u||0)){by[r.id]=r;ch=true;}});
 ST.items=Object.keys(by).map(function(k){return by[k];});if(ch){persist(true);}}
function pull(){if(H.demo)return;H.xhr('api/injuries',function(j){if(j&&j.items){merge(j.items);if(H.pages.injuries._built)I.refresh();}},function(){});}
var INJ=H.inj={
 all:function(){return ST.items.filter(function(x){return !x.del;});},
 live:function(){return ST.items.filter(function(x){return !x.del&&x.s!=='healed';});},
 get:function(id){for(var i=0;i<ST.items.length;i++)if(ST.items[i].id===id&&!ST.items[i].del)return ST.items[i];return null;},
 forTarget:function(t){return INJ.all().filter(function(x){return x.t===t;});},
 add:function(t,layer){var now=Date.now(),x={id:'inj_'+now.toString(36)+Math.floor(Math.random()*1296).toString(36),t:t,ly:layer,s:'active',ty:'',d:'',p:null,n:'',rd:'',c:now,u:now,h:[{t:now,s:'active'}]};ST.items.push(x);persist();return x;},
 save:function(x){x.u=Date.now();persist();},
 setStatus:function(x,s){if(x.s!==s){x.s=s;x.h=x.h||[];x.h.push({t:Date.now(),s:s});if(s==='healed'&&!x.rd){var d=new Date();x.rd=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);}x.u=Date.now();persist();}},
 remove:function(x){x.del=1;x.u=Date.now();persist();},
 exportJson:function(){return JSON.stringify({ver:1,exported:new Date().toISOString(),items:INJ.all()},null,1);},
 importJson:function(t){var j=JSON.parse(t);var a=j.items||j;if(!a.length&&a.length!==0)throw 'bad';var n=0;a.forEach(function(r){if(r&&r.id&&r.t){var l=null;for(var i=0;i<ST.items.length;i++)if(ST.items[i].id===r.id)l=ST.items[i];r.u=Math.max(r.u||0,l?l.u||0:0)+ (l?1:0);if(l)ST.items.splice(ST.items.indexOf(l),1);ST.items.push(r);n++;}});persist();return n;}
};
load();

/* ============================================================ atlas helpers */
var I={A:null,cache:{},cur:{node:'BODY',layer:'bone',view:'ant',sel:null},hist:[],z:1,px:0,py:0,fs:1,_built:false};
H.pages.injuries=I;
function A(){return I.A;}
function chain(n){var out=[],A_=I.A;while(n&&A_.nodes[n]){out.push(n);n=A_.nodes[n].p;}return out;}   /* n .. BODY */
function sInfo(t){var A_=I.A;if(A_.s[t])return {id:t,name:A_.s[t].n,s:A_.s[t],kind:A_.s[t].k,isNode:false};
 if(A_.nodes[t])return {id:t,name:A_.nodes[t].n,n:A_.nodes[t],kind:'region',isNode:true};return null;}
function navNode(t){var A_=I.A;if(A_.nodes[t])return t;var s=A_.s[t];if(!s)return 'BODY';for(var i=0;i<s.nd.length;i++)if(A_.nodes[s.nd[i]])return s.nd[i];return 'BODY';}
function inSub(t,node){ /* is target t inside node's subtree */
 var A_=I.A,nds=A_.nodes[t]?[t]:(A_.s[t]?A_.s[t].nd:[]);for(var i=0;i<nds.length;i++){if(chain(nds[i]).indexOf(node)>=0)return true;}return false;}
function injMap(){var m={},ls=INJ.live(),i;for(i=0;i<ls.length;i++){var x=ls[i];if(!m[x.t]||(x.s==='active'))m[x.t]=x.s;}return m;}
function injNames(t){return INJ.forTarget(t);}
function ordWorst(a,b){return a==='active'||b==='active'?'active':'recovering';}
H.injTargets=function(){return INJ.live();};

/* ============================================================ UI build */
I.build=function(){var p=$('p-injuries');I._built=true;
 /* left: navigator */
 var L=I.L=mk(p,'div','pn','','left:11px;top:44px;width:222px;height:708px');mk(L,'div','ttl','Anatomy navigator');
 I.q=mk(L,'input',null,null,'left:8px;top:24px;width:206px;height:26px;border:1px solid rgba(60,190,255,.5);background:rgba(2,12,28,.8);color:#d4f1ff;font-size:12px;padding:0 8px;letter-spacing:.5px;-webkit-user-select:text;user-select:text;outline:0');
 I.q.setAttribute('placeholder','Search structure (e.g. C5, radius, PIP)');I.q.setAttribute('autocomplete','off');I.q.oninput=function(){I.search(I.q.value);};
 I.layerBox=mk(L,'div','chips',null,'left:8px;top:58px');I.viewBox=mk(L,'div','chips',null,'left:8px;top:84px');
 I.listT=mk(L,'div','lbl','','left:9px;top:114px');
 I.list=mk(L,'div',null,'','position:absolute;left:4px;top:128px;width:214px;height:574px;overflow-y:auto;-webkit-overflow-scrolling:touch');
 /* centre: viewer */
 var C=I.C=mk(p,'div','pn','','left:241px;top:44px;width:470px;height:708px');
 I.crumb=mk(C,'div',null,'','position:absolute;left:8px;top:6px;width:454px;height:20px;line-height:20px;overflow:hidden;white-space:nowrap;font-size:10.5px;letter-spacing:.8px;text-transform:uppercase');
 I.tb=mk(C,'div','chips',null,'left:8px;top:30px');
 [['home','Home'],['back','Back'],['zin','+'],['zout','\u2212'],['zrst','Fit']].forEach(function(b){var e=mk(I.tb,'span','chip',b[1]);e.onclick=function(){I.tool(b[0]);};});
 I.vp=mk(C,'div',null,'','position:absolute;left:8px;top:58px;width:454px;height:620px;overflow:hidden;background:#010610;border:1px solid rgba(60,190,255,.3)');
 I.inner=mk(I.vp,'div',null,'','position:absolute;left:0;top:0;-webkit-transform-origin:0 0;transform-origin:0 0');
 I.img=mk(I.inner,'img',null,'','position:absolute;left:0;top:0');I.svg=mk(I.inner,'div',null,'','position:absolute;left:0;top:0');
 I.scan=mk(I.vp,'div',null,'','position:absolute;left:0;top:0;width:100%;height:2px;background:rgba(95,216,255,.35);pointer-events:none');
 I.msg=mk(I.vp,'div','lbl','','left:12px;top:12px;white-space:normal;width:420px;line-height:13px;color:#ffb02e');
 I.foot=mk(C,'div','src','','left:9px;right:auto;bottom:4px');
 I.foot.innerHTML='Anatomy: BodyParts3D (DBCLS), CC BY-SA 2.1 JP';
 I.bindViewer();
 /* right: selection + injury controls + log */
 var R=I.R=mk(p,'div','pn','','left:721px;top:44px;width:292px;height:708px');mk(R,'div','ttl','Selected structure');
 I.info=mk(R,'div',null,'','position:absolute;left:8px;top:24px;width:276px;height:190px;overflow:hidden');
 I.form=mk(R,'div',null,'','position:absolute;left:8px;top:218px;width:276px;height:222px;overflow-y:auto;-webkit-overflow-scrolling:touch;border-top:1px solid rgba(60,190,255,.25)');
 I.logT=mk(R,'div','lbl','Injury log','left:9px;top:446px;color:#9be8ff');
 I.filt='live';I.fbox=mk(R,'div','chips',null,'left:8px;top:460px');
 [['live','Active+healing'],['active','Active'],['healed','Healed'],['all','All']].forEach(function(b){var e=mk(I.fbox,'span','chip'+(b[0]===I.filt?' on':''),b[1]);e.style.cssText='height:18px;line-height:16px;padding:0 6px;font-size:9px;margin-right:3px';e._k=b[0];e.onclick=function(){I.filt=b[0];var cs=I.fbox.children,i;for(i=0;i<cs.length;i++)cs[i].className='chip'+(cs[i]._k===I.filt?' on':'');I.renderLog();};});
 I.log=mk(R,'div',null,'','position:absolute;left:4px;top:484px;width:284px;height:190px;overflow-y:auto;-webkit-overflow-scrolling:touch');
 var bk=mk(R,'div','chips',null,'left:8px;top:680px');var e1=mk(bk,'span','chip','Backup');e1.style.cssText='height:20px;line-height:18px;padding:0 8px;font-size:9.5px';e1.onclick=function(){I.backup();};
 mk(bk,'span','lbl','JSON export / import','');
 /* layers + views chips */
 LAYERS.forEach(function(l){var e=mk(I.layerBox,'span','chip',l[1]);e._k=l[0];e.onclick=function(){I.setLayer(l[0]);};});
 Object.keys(VIEWS).forEach(function(k){var e=mk(I.viewBox,'span','chip',VIEWS[k]);e._k=k;e.onclick=function(){I.setView(k);};});
 I.setSel(null);};
I.after=function(){if(I.pendInj){var id=I.pendInj;I.pendInj=null;I.goToInjury(id);}else if(!I.nd)I.goTo(I.cur.node,{noPush:true});else I.refresh();};
I.show=function(){if(I.A){I.after();return;}I.msg.textContent='Loading anatomical atlas...';
 loadJ('assets/atlas.json','atlas',function(j){I.A=j;I.msg.textContent='';pull();I.after();},function(){I.msg.textContent='Atlas not found (assets/atlas.json). Upload the filesystem image.';});};
I.update=function(){};
I.refresh=function(){if(!I.A)return;I.renderChips();I.renderView();I.renderList();I.renderInfo();I.renderLog();};

/* ============================================================ navigation */
I.nodeData=function(n,cb){if(I.cache[n]){cb(I.cache[n]);return;}
 loadJ('assets/inj/'+n+'.json','inj_'+n,function(j){var ks=Object.keys(I.cache);if(ks.length>7)delete I.cache[ks[0]];I.cache[n]=j;cb(j);},function(){cb(null);});};
I.goTo=function(node,o){o=o||{};if(!I.A)return;if(!I.A.nodes[node])node='BODY';
 var nd=I.A.nodes[node],layer=o.layer||I.cur.layer,view=o.view||I.cur.view;
 if(nd.l.indexOf(layer)<0)layer=nd.l.indexOf('bone')>=0?'bone':nd.l[0];
 if(nd.v.indexOf(view)<0)view='ant';
 if(!o.noPush&&(I.cur.node!==node))I.hist.push({node:I.cur.node,layer:I.cur.layer,view:I.cur.view});
 I.cur.node=node;I.cur.layer=layer;I.cur.view=view;if(o.sel!==undefined)I.cur.sel=o.sel;else if(I.cur.sel&&!(inSub(I.cur.sel,node)))I.cur.sel=null;
 I.z=1;I.px=0;I.py=0;I.q.value='';
 I.nodeData(node,function(d){I.nd=d;I.renderChips();I.renderView();I.renderList();I.renderInfo();I.renderLog();});};
I.setLayer=function(l){var nd=I.A.nodes[I.cur.node];if(nd.l.indexOf(l)<0)return;I.cur.layer=l;I.renderChips();I.renderView();I.renderList();I.renderInfo();};
I.setView=function(v){var nd=I.A.nodes[I.cur.node];if(nd.v.indexOf(v)<0)return;I.cur.view=v;I.z=1;I.px=0;I.py=0;I.renderChips();I.renderView();};
I.tool=function(t){if(t==='home'){I.goTo('BODY',{});}else if(t==='back'){var h=I.hist.pop();if(h)I.goTo(h.node,{layer:h.layer,view:h.view,noPush:true});}
 else if(t==='zin')I.zoom(1.35);else if(t==='zout')I.zoom(1/1.35);else if(t==='zrst'){I.z=1;I.px=0;I.py=0;I.place();}};
I.zoom=function(f){var c=I.vpC||{x:227,y:310},nz=Math.max(0.6,Math.min(14,I.z*f)),k=nz/I.z;I.px=c.x-(c.x-I.px)*k;I.py=c.y-(c.y-I.py)*k;I.z=nz;I.place();};
I.place=function(){var s=I.fs*I.z,t='translate('+I.px+'px,'+I.py+'px) scale('+s+')';I.inner.style.webkitTransform=t;I.inner.style.transform=t;};
I.renderChips=function(){var nd=I.A.nodes[I.cur.node],i,cs=I.layerBox.children;
 for(i=0;i<cs.length;i++){var ok=nd.l.indexOf(cs[i]._k)>=0;cs[i].className='chip'+(cs[i]._k===I.cur.layer?' on':'');cs[i].style.opacity=ok?1:.35;}
 cs=I.viewBox.children;for(i=0;i<cs.length;i++){var ok2=nd.v.indexOf(cs[i]._k)>=0;cs[i].className='chip'+(cs[i]._k===I.cur.view?' on':'');cs[i].style.display=ok2?'inline-block':'none';}
 /* breadcrumb */
 var ch=chain(I.cur.node).reverse(),h='',k;for(k=0;k<ch.length;k++){h+='<span data-n="'+ch[k]+'" style="cursor:pointer;color:'+(k===ch.length-1&&!I.cur.sel?'#fff':'#7fc4e8')+'">'+I.A.nodes[ch[k]].n+'</span>'+(k<ch.length-1?' <span style="color:#456"> &gt; </span>':'');}
 if(I.cur.sel){var si=sInfo(I.cur.sel);if(si&&si.id!==I.cur.node)h+=' <span style="color:#456"> &gt; </span><span style="color:#fff">'+si.name+'</span>';}
 I.crumb.innerHTML=h;var sp=I.crumb.children,j;for(j=0;j<sp.length;j++){if(sp[j].getAttribute('data-n'))sp[j].onclick=function(){I.goTo(this.getAttribute('data-n'),{});};}
 I.crumb.scrollLeft=9999;};

/* ============================================================ viewer */
I.renderView=function(){var d=I.nd,c=I.cur;I.msg.textContent='';
 if(!d||!d.views[c.view]||!d.views[c.view].L[c.layer]){I.svg.innerHTML='';I.img.removeAttribute('src');I.msg.textContent='No '+c.layer+' structures for this region in the dataset.';return;}
 var V=d.views[c.view],L=V.L[c.layer];I.V=V;I.L_=L;
 if(I.img._src!==L.img){I.img._src=L.img;I.img.src='assets/'+L.img;}
 I.img.style.width=V.w+'px';I.img.style.height=V.h+'px';I.svg.style.width=V.w+'px';I.svg.style.height=V.h+'px';
 var vw=454,vh=620;I.fs=Math.min(vw/V.w,vh/V.h)*0.97;I.vpC={x:vw/2,y:vh/2};
 if(I.z===1&&I.px===0&&I.py===0){I.px=(vw-V.w*I.fs)/2;I.py=(vh-V.h*I.fs)/2;}
 var im=injMap(),sel=c.sel,s='<svg xmlns="http://www.w3.org/2000/svg" width="'+V.w+'" height="'+V.h+'" viewBox="0 0 '+(V.w*SS)+' '+(V.h*SS)+'" style="position:absolute;left:0;top:0">',drawn={},sw=1.6/I.fs/ (I.z>1?1:1);
 var base=2.2/(I.fs*Math.max(1,I.z)); /* line width in svg units stays ~constant on screen */
 base=base*SS/1;
 var i,sh=L.sh;
 for(i=0;i<sh.length;i++){var rid=sh[i][0],typ=sh[i][1],dd=sh[i][2],isSel=(rid===sel);
  var inj=im[rid],desc=false;
  if(typ==='n'&&!inj){var tk;for(tk in im){if(inSub(tk,rid)){desc=true;break;}}}
  var fill='rgba(95,216,255,0)',stroke=typ==='n'?'rgba(95,216,255,.45)':'rgba(130,225,255,.28)',cls='',extra='';
  if(isSel){fill='rgba(95,216,255,.22)';stroke='#e6fbff';}
  if(inj){fill='rgba('+(inj==='active'?'255,50,80':'255,150,50')+',.34)';stroke=inj==='active'?'#ff4e6a':'#ffa040';cls=' class="injp"';drawn[rid]=1;}
  else if(desc){fill='rgba(255,60,90,.16)';stroke='rgba(255,78,106,.8)';cls=' class="injd"';}
  s+='<path data-r="'+rid+'" data-t="'+typ+'"'+cls+' d="'+dd+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+(typ==='n'?base:base*0.8)+'" fill-rule="evenodd" stroke-linejoin="round" style="cursor:pointer"/>';}
 var j=L.j||[];
 for(i=0;i<j.length;i++){var jid=j[i][0],inj2=im[jid],isS=(jid===sel);
  s+='<circle data-r="'+jid+'" data-t="j" cx="'+j[i][1]+'" cy="'+j[i][2]+'" r="'+j[i][3]+'" fill="'+(inj2?'rgba(255,50,80,.35)':(isS?'rgba(95,216,255,.25)':'rgba(255,255,255,.03)'))+'" stroke="'+(inj2?'#ff4e6a':(isS?'#e6fbff':'rgba(255,230,120,.8)'))+'" stroke-width="'+base+'" stroke-dasharray="'+(base*3)+' '+(base*2)+'"'+(inj2?' class="injp"':'')+' style="cursor:pointer"/>';if(inj2)drawn[jid]=1;}
 /* injuries that live in other layers/views of this region: locator rings at their projected 3D position */
 var pr=L.pr,tk2,ghosts=0;
 for(tk2 in im){if(drawn[tk2])continue;var tinfo=I.A.s[tk2];if(!tinfo||!tinfo.c||!inSub(tk2,c.node))continue;
  var P=tinfo.c,u,v;if(c.view==='ant'){u=P[0];v=-P[2];}else if(c.view==='post'){u=-P[0];v=-P[2];}else{u=P[1];v=-P[2];}
  var cx=((u-pr[0])*pr[2]+pr[3])*SS,cy=((v-pr[1])*pr[2]+pr[3])*SS;if(cx<0||cy<0||cx>V.w*SS||cy>V.h*SS)continue;
  var rr=Math.max(10,Math.max(tinfo.e[0],tinfo.e[2])*pr[2]*SS*0.5);ghosts++;
  s+='<circle data-r="'+tk2+'" data-t="g" cx="'+cx+'" cy="'+cy+'" r="'+rr+'" fill="rgba(255,60,90,.10)" stroke="#ff4e6a" stroke-width="'+base+'" stroke-dasharray="'+(base*3)+' '+(base*3)+'" class="injp" style="cursor:pointer"/><circle cx="'+cx+'" cy="'+cy+'" r="'+(base*1.6)+'" fill="#ff4e6a"/>';}
 I.svg.innerHTML=s+'</svg>';I.place();
 I.msg.innerHTML=ghosts?'<span style="color:#ff8a9a">'+ghosts+' injury marker'+(ghosts>1?'s':'')+' from other layers shown as dashed rings</span>':'';
};
I.bindViewer=function(){var vp=I.vp,sx=0,sy=0,mv=0,dr=false,pinch=0,tgt=null;
 function pt(e){var t=e.touches&&e.touches.length?e.touches[0]:(e.changedTouches&&e.changedTouches.length?e.changedTouches[0]:e);return t;}
 function down(e){var t=pt(e);if(e.touches&&e.touches.length===2){pinch=Math.sqrt(Math.pow(e.touches[0].clientX-e.touches[1].clientX,2)+Math.pow(e.touches[0].clientY-e.touches[1].clientY,2));return;}
  sx=t.clientX;sy=t.clientY;mv=0;dr=true;tgt=e.target;}
 function move(e){if(e.touches&&e.touches.length===2&&pinch){var d=Math.sqrt(Math.pow(e.touches[0].clientX-e.touches[1].clientX,2)+Math.pow(e.touches[0].clientY-e.touches[1].clientY,2));I.zoom(d/pinch);pinch=d;mv=99;e.preventDefault();return;}
  if(!dr)return;var t=pt(e),dx=(t.clientX-sx)/H.scale,dy=(t.clientY-sy)/H.scale;mv+=Math.abs(dx)+Math.abs(dy);if(mv>5){I.px+=dx;I.py+=dy;sx=t.clientX;sy=t.clientY;I.place();}if(mv>5)e.preventDefault();}
 function up(e){if(!dr)return;dr=false;pinch=0;if(mv<=6&&tgt){var r=tgt.getAttribute&&tgt.getAttribute('data-r');if(r)I.tap(r,tgt.getAttribute('data-t'));}tgt=null;}
 vp.addEventListener('touchstart',down);vp.addEventListener('touchmove',move);vp.addEventListener('touchend',up);
 vp.addEventListener('mousedown',down);window.addEventListener('mousemove',function(e){if(dr)move(e);});window.addEventListener('mouseup',up);
 vp.addEventListener('wheel',function(e){I.zoom(e.deltaY<0?1.15:1/1.15);e.preventDefault();});
 var sc=0;setInterval(function(){if(H.page!=='injuries')return;sc=(sc+3)%620;I.scan.style.top=sc+'px';},60);};
I.tap=function(rid,typ){
 if(typ==='n'&&rid!==I.cur.node){var ns=I.A.nodes[rid];if(ns){ I.goTo(rid,{sel:null});return;}}
 if(typ==='g'){I.select(rid);return;}
 I.select(rid);};
I.select=function(id){I.cur.sel=id;I.renderChips();I.renderView();I.renderInfo();I.markList();};
I.setSel=function(id){I.cur.sel=id;};
/* ============================================================ list + search */
I.renderList=function(){var c=I.cur,nd=I.A.nodes[c.node],h='',A_=I.A,im=injMap(),ids=[],i;
 I.listT.textContent=nd.n+' \u00b7 '+c.layer;
 var rows=[];
 var kids=(nd.c||[]).slice();
 if(c.node==='BODY')kids=(nd.u||[]).concat(nd.c||[]);
 kids.forEach(function(k){var kn=A_.nodes[k];if(!kn)return;if(kn.l.indexOf(c.layer)<0&&kn.l.length&&k!=='SPINE')return;rows.push({id:k,name:kn.n,node:true,sort:'0'+kn.n});});
 var s=A_.s,k2;for(k2 in s){var x=s[k2];if(x.k!==c.layer)continue;if(x.dv&&!x.jt&&c.node.indexOf('VERT.')!==0)continue;
  var inN=false,q;for(q=0;q<x.nd.length;q++){if(x.nd[q]===c.node){inN=true;break;}}if(!inN)continue;rows.push({id:k2,name:x.n,sort:'1'+(x.jt?'z':'')+x.n});}
 rows.sort(function(a,b){return a.sort<b.sort?-1:(a.sort>b.sort?1:0);});
 I.rows=rows;
 if(!rows.length)h='<div class="lbl" style="padding:8px;white-space:normal">No '+c.layer+' structures listed for this region.</div>';
 rows.forEach(function(r,ix){var inj=r.node?(function(){var t;for(t in im)if(inSub(t,r.id)||t===r.id)return true;return false;})():!!im[r.id];
  h+='<div class="lrow" data-i="'+ix+'" style="padding:5px 6px;border-bottom:1px solid rgba(60,160,230,.14);font-size:10.5px;letter-spacing:.3px;cursor:pointer;color:'+(r.id===c.sel?'#fff':'#a9d3ea')+';background:'+(r.id===c.sel?'rgba(40,150,255,.25)':'transparent')+'">'+(inj?'<i class="dot" style="background:#ff4e6a"></i>':'')+(r.node?'<span style="color:#5fd8ff">\u203a </span>':'')+r.name+'</div>';});
 I.list.innerHTML=h;var el=I.list.children,i2;for(i2=0;i2<el.length;i2++){el[i2].onclick=function(){var r=I.rows[+this.getAttribute('data-i')];if(r.node)I.goTo(r.id,{sel:null});else I.select(r.id);};}};
I.markList=function(){var el=I.list.children,i;for(i=0;i<el.length;i++){var r=I.rows[+el[i].getAttribute('data-i')];el[i].style.color=r.id===I.cur.sel?'#fff':'#a9d3ea';el[i].style.background=r.id===I.cur.sel?'rgba(40,150,255,.25)':'transparent';}};
I.search=function(q){q=q.toLowerCase().trim();if(!q){I.renderList();return;}
 var toks=q.split(/\s+/),A_=I.A,res=[],k,t;
 function ok(n){n=n.toLowerCase();for(var i=0;i<toks.length;i++)if(n.indexOf(toks[i])<0)return false;return true;}
 for(k in A_.nodes){if(k==='BODY')continue;if(ok(A_.nodes[k].n))res.push({id:k,name:A_.nodes[k].n+' (region)',node:true});}
 for(k in A_.s){var x=A_.s[k];if(ok(x.n+' '+x.k))res.push({id:k,name:x.n+'  \u00b7 '+x.k});if(res.length>60)break;}
 I.rows=res.slice(0,60);var h='';
 I.listT.textContent='Search results ('+res.length+(res.length>60?'+':'')+')';
 I.rows.forEach(function(r,ix){h+='<div style="padding:5px 6px;border-bottom:1px solid rgba(60,160,230,.14);font-size:10.5px;cursor:pointer;color:#a9d3ea" data-i="'+ix+'">'+r.name+'</div>';});
 I.list.innerHTML=h||'<div class="lbl" style="padding:8px">No match</div>';var el=I.list.children,i;
 for(i=0;i<el.length;i++){el[i].onclick=function(){var r=I.rows[+this.getAttribute('data-i')];I.openTarget(r.id);};}};
/* direct navigation to any target (search, overview marker, log) */
I.openTarget=function(id,layerPref){if(!I.A){I.pending='BODY';I.pendingOpt={};return;}
 var s=I.A.s[id],node=navNode(id),o={sel:id};
 if(s){o.layer=s.k;o.view=(s.sf==='POST')?'post':'ant';
  /* prefer the most specific region view that contains the structure */
  var best=node,i;for(i=0;i<s.nd.length;i++){if(I.A.nodes[s.nd[i]]&&chain(s.nd[i]).length>chain(best).length)best=s.nd[i];}node=best;}
 else if(layerPref)o.layer=layerPref;
 if(I.q)I.q.value='';I.goTo(node,o);};
I.goToInjury=function(iid){var x=INJ.get(iid);if(!x)return;I.focusInj=iid;I.openTarget(x.t,x.ly);};
/* ============================================================ info + injury controls */
I.renderInfo=function(){var c=I.cur,t=c.sel||c.node,si=sInfo(t),A_=I.A;
 if(!si){I.info.innerHTML='';I.form.innerHTML='';return;}
 var h='<div style="font-size:15px;color:#eaffff;line-height:17px;margin-bottom:5px">'+si.name+'</div>';
 var meta=[];
 if(si.isNode){meta.push('Region \u00b7 '+(c.sel?'selected':'current view'));}
 else{var s=si.s;meta.push((s.k==='bone'?'Bone layer':s.k==='muscle'?'Muscle layer':'Skin layer')+(s.jt?' \u00b7 joint':''));meta.push('Side: '+(s.sd==='L'?'left':s.sd==='R'?'right':'midline'));
  if(s.fma)meta.push('ID: '+s.fma);else meta.push('ID: '+si.id);
  if(s.dv)meta.push('<span class="warn">Derived structure (not in the source dataset)</span>');}
 var tn=si.isNode?si.id:navNode(si.id);var path=chain(tn).reverse().map(function(n){return A_.nodes[n].n;}).join(' \u203a ');
 meta.push('<span style="color:#6f93b3">'+path+'</span>');
 h+='<div class="lbl" style="white-space:normal;line-height:12px;letter-spacing:.6px">'+meta.join('<br>')+'</div>';
 var btn='';
 if(!si.isNode&&si.s.k==='bone'&&!si.s.dv&&A_.nodes['VERT.'+si.id])btn+='<span class="chip" id="bOpenV">Open vertebra parts</span>';
 if(!si.isNode&&si.s.ps&&A_.nodes['VERT.'+si.s.ps])btn+='';
 if(si.isNode&&si.id!==c.node)btn+='<span class="chip" id="bOpenN">Open region</span>';
 if(!c.sel&&si.isNode)btn+='<span class="chip" id="bSelN">Select this region</span>';
 I.info.innerHTML=h+'<div style="margin-top:6px">'+btn+'</div><div class="lbl" id="vis" style="margin-top:4px;color:#ffb02e"></div>';
 var b;if((b=$('bOpenV')))b.onclick=function(){I.goTo('VERT.'+si.id,{layer:'bone'});};
 if((b=$('bOpenN')))b.onclick=function(){I.goTo(si.id,{sel:null});};
 if((b=$('bSelN')))b.onclick=function(){I.cur.sel=c.node;I.renderChips();I.renderView();I.renderInfo();};
 if(c.sel&&I.L_&&!si.isNode){var seen=false,sh=I.L_.sh,i;for(i=0;i<sh.length;i++)if(sh[i][0]===c.sel)seen=true;if(I.L_.j)for(i=0;i<I.L_.j.length;i++)if(I.L_.j[i][0]===c.sel)seen=true;
  if(!seen&&$('vis'))$('vis').textContent='Not visible from this view (hidden or on another surface). Try the other view or layer; it is still selectable from the list.';}
 I.renderForm(t,si);};
function esc(s){return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');}
I.renderForm=function(t,si){var list=INJ.forTarget(t),h='',layer=si.isNode?I.cur.layer:si.s.k;I.editing=I.editing&&INJ.get(I.editing)&&INJ.get(I.editing).t===t?I.editing:null;
 if(I.editing){var x=INJ.get(I.editing);
  h+='<div class="lbl" style="margin:6px 0 3px;color:#9be8ff">Injury details <span style="color:#6f93b3">(only location is required)</span></div>'
  +'<table style="font-size:10.5px;border-collapse:collapse;width:100%">'
  +'<tr><td class="lbl">Type</td><td><select id="fTy" style="width:150px">'+['<option value=""></option>'].concat(TYPES.map(function(y){return '<option'+(x.ty===y?' selected':'')+'>'+y+'</option>';})).join('')+'</select></td></tr>'
  +'<tr><td class="lbl">Injury date</td><td><input id="fD" type="date" value="'+esc(x.d)+'" style="width:150px"></td></tr>'
  +'<tr><td class="lbl">Pain 0-10</td><td><input id="fP" type="range" min="0" max="10" value="'+(x.p==null?0:x.p)+'" style="width:100px"> <span id="fPv">'+(x.p==null?'--':x.p)+'</span></td></tr>'
  +'<tr><td class="lbl">Status</td><td><select id="fS" style="width:150px">'+Object.keys(STATUS).map(function(k){return '<option value="'+k+'"'+(x.s===k?' selected':'')+'>'+STATUS[k]+'</option>';}).join('')+'</select></td></tr>'
  +'<tr><td class="lbl">Recovered</td><td><input id="fR" type="date" value="'+esc(x.rd)+'" style="width:150px"></td></tr>'
  +'<tr><td class="lbl" style="vertical-align:top">Notes</td><td><textarea id="fN" rows="3" style="width:150px;font-size:10.5px">'+esc(x.n)+'</textarea></td></tr></table>'
  +'<div style="margin-top:5px"><span class="chip" id="fSave">Save</span><span class="chip" id="fCancel">Cancel</span></div>'
  +'<div class="lbl" style="margin-top:3px;white-space:normal">Personal record, not a medical diagnosis. Updated: '+new Date(x.u).toLocaleString()+'</div>';
  I.form.innerHTML=h;
  var pv=$('fP');pv.oninput=function(){$('fPv').textContent=pv.value;pv._t=1;};
  $('fSave').onclick=function(){x.ty=$('fTy').value;x.d=$('fD').value;if(pv._t||x.p!=null)x.p=+pv.value;x.n=$('fN').value;x.rd=$('fR').value;var ns=$('fS').value;if(ns!==x.s)INJ.setStatus(x,ns);INJ.save(x);I.editing=null;I.refresh();};
  $('fCancel').onclick=function(){if(!x.ty&&!x.d&&x.p==null&&!x.n&&x._new){INJ.remove(x);}I.editing=null;I.refresh();};
  return;}
 h+='<div class="lbl" style="margin:6px 0 3px;color:#9be8ff">Injuries on this '+(si.isNode?'region':'structure')+'</div>';
 if(!list.length)h+='<div class="lbl" style="white-space:normal;margin-bottom:5px">None recorded. Selecting or navigating does not mark an injury.</div>';
 list.forEach(function(x){h+='<div style="border:1px solid rgba(60,160,230,.25);padding:4px 6px;margin-bottom:4px;font-size:10.5px"><span style="color:'+SCOL[x.s]+'">\u25cf '+STATUS[x.s]+'</span> \u00b7 '+esc(x.ty||'Injury')+(x.p!=null?' \u00b7 pain '+x.p+'/10':'')+(x.d?' \u00b7 '+esc(x.d):'')
  +'<div style="margin-top:3px"><span class="chip ib" data-a="edit" data-i="'+x.id+'" style="height:18px;line-height:16px;padding:0 6px;font-size:9px">Edit</span><span class="chip ib" data-a="rec" data-i="'+x.id+'" style="height:18px;line-height:16px;padding:0 6px;font-size:9px">Recovering</span><span class="chip ib" data-a="heal" data-i="'+x.id+'" style="height:18px;line-height:16px;padding:0 6px;font-size:9px">Healed</span><span class="chip ib" data-a="del" data-i="'+x.id+'" style="height:18px;line-height:16px;padding:0 6px;font-size:9px">Remove</span></div></div>';});
 h+='<span class="chip" id="bMark" style="margin-top:2px">'+(list.length?'Add another injury':'Mark injured')+'</span>';
 I.form.innerHTML=h;
 $('bMark').onclick=function(){var x=INJ.add(t,layer);x._new=1;I.editing=x.id;I.refresh();};
 var bs=I.form.querySelectorAll('.ib'),i;for(i=0;i<bs.length;i++){bs[i].onclick=function(){var a=this.getAttribute('data-a'),x2=INJ.get(this.getAttribute('data-i'));if(!x2)return;
  if(a==='edit')I.editing=x2.id;else if(a==='rec')INJ.setStatus(x2,'recovering');else if(a==='heal')INJ.setStatus(x2,'healed');else if(a==='del'){if(window.confirm('Remove this injury record? Healed records are better kept as history.'))INJ.remove(x2);}I.refresh();};}};
/* ============================================================ injury log + backup */
I.renderLog=function(){var A_=I.A,all=INJ.all(),f=I.filt,h='',groups={},order=[];
 all=all.filter(function(x){return f==='all'||(f==='live'&&x.s!=='healed')||x.s===f;});
 all.sort(function(a,b){return b.u-a.u;});
 all.forEach(function(x){var si=sInfo(x.t),reg=si?(si.isNode?si.id:navNode(si.id)):'BODY',top=chain(reg).reverse()[1]||reg,gl=A_.nodes[reg]?A_.nodes[reg].n:'Other';if(!groups[gl]){groups[gl]=[];order.push(gl);}groups[gl].push(x);});
 if(!all.length)h='<div class="lbl" style="padding:8px;white-space:normal">No injuries in this filter.</div>';
 order.forEach(function(g){h+='<div class="lbl" style="padding:3px 6px;color:#5fd8ff">'+g+'</div>';groups[g].forEach(function(x){var si=sInfo(x.t);h+='<div class="lgr" data-i="'+x.id+'" style="padding:4px 6px 4px 10px;border-bottom:1px solid rgba(60,160,230,.14);font-size:10.5px;cursor:pointer;color:#cfe9f7"><span style="color:'+SCOL[x.s]+'">\u25cf</span> '+(si?si.name:x.t)+'<span class="lbl" style="margin-left:5px">'+STATUS[x.s]+(x.ty?' \u00b7 '+esc(x.ty):'')+(x.p!=null?' \u00b7 '+x.p+'/10':'')+'</span></div>';});});
 I.log.innerHTML=h;var el=I.log.querySelectorAll('.lgr'),i;for(i=0;i<el.length;i++){el[i].onclick=function(){I.goToInjury(this.getAttribute('data-i'));};}};
I.backup=function(){var d=I.form;I.editing=null;
 d.innerHTML='<div class="lbl" style="margin:6px 0 3px;color:#9be8ff">Backup (JSON)</div><textarea id="bk" rows="6" style="width:262px;font-size:9px;-webkit-user-select:text;user-select:text"></textarea><div style="margin-top:4px"><span class="chip" id="bkE">Export</span><span class="chip" id="bkI">Import</span><span class="chip" id="bkX">Close</span></div><div class="lbl" id="bkM" style="margin-top:3px;white-space:normal"></div>';
 $('bkE').onclick=function(){$('bk').value=INJ.exportJson();$('bk').select();$('bkM').textContent='Copy this text and keep it somewhere safe.';};
 $('bkI').onclick=function(){try{var n=INJ.importJson($('bk').value);$('bkM').textContent='Imported '+n+' record(s).';I.refresh();}catch(e){$('bkM').textContent='Could not read that JSON.';}};
 $('bkX').onclick=function(){I.renderInfo();};};
/* hook used by the Overview */
H.openInjury=function(iid){H.showPage('injuries');var go=function(){I.goToInjury(iid);};if(I.A)go();else{var x=INJ.get(iid);I.pending=x?navNode0(x.t):'BODY';I.pendInj=iid;}};
function navNode0(t){return 'BODY';}
/* the Overview needs the atlas anchors without opening this page */
H.injAtlas=function(cb){if(I.A){cb(I.A);return;}loadJ('assets/atlas.json','atlas',function(j){I.A=j;cb(j);},function(){});};
H.injAnchor=function(t){var A_=I.A;if(!A_)return null;var s=A_.s[t],n=A_.nodes[t];var ov=s?s.ov:(n?n.ov:null);return ov;};
H.injSide=function(t){var A_=I.A;return A_&&A_.s[t]?A_.s[t].sd:'M';};

/* ============================================================ Overview overlay (same records drive both views) */
var OVS=null,ovSig='';
function ovInit(){var b=$('body');if(!b||OVS)return;OVS=document.createElementNS('http://www.w3.org/2000/svg','svg');OVS.setAttribute('viewBox','0 0 321 878');OVS.setAttribute('width','218');OVS.setAttribute('height','596');OVS.style.cssText='position:absolute;left:42px;top:14px;pointer-events:none;overflow:visible';b.appendChild(OVS);}
function clampN(v,a,b){return v<a?a:(v>b?b:v);}
H.injOvUpdate=function(){ovInit();if(!OVS)return;var ls=INJ.live(),sig=ls.map(function(x){return x.id+x.s+x.u;}).join('|')+(I.A?'A':'');
 if(sig===ovSig)return;ovSig=sig;
 if(!I.A){H.injAtlas(function(){ovSig='';H.injOvUpdate();});return;}
 var h='',i;
 for(i=0;i<ls.length;i++){var x=ls[i],ov=H.injAnchor(x.t);if(!ov)continue;
  var cx=158+(ov[0]-0.5)*316,cy=7+ov[1]*845,rx=clampN(ov[2]*316,0,45),ry=clampN(ov[3]*845,0,70),col=x.s==='active'?'#ff3d5c':'#ffa040',big=(rx>5||ry>5);
  h+='<g class="ovinj" data-i="'+x.id+'" style="pointer-events:auto;cursor:pointer">';
  if(big)h+='<ellipse cx="'+cx+'" cy="'+cy+'" rx="'+Math.max(rx,4)+'" ry="'+Math.max(ry,4)+'" fill="'+col+'" fill-opacity=".20" stroke="'+col+'" stroke-opacity=".55" stroke-width="1" class="injp"/>';
  h+='<circle cx="'+cx+'" cy="'+cy+'" r="9" fill="'+col+'" fill-opacity="0.001"/><circle cx="'+cx+'" cy="'+cy+'" r="5.5" fill="none" stroke="'+col+'" stroke-width="1.4" class="injp"/><circle cx="'+cx+'" cy="'+cy+'" r="2.4" fill="'+col+'"/></g>';}
 OVS.innerHTML=h;var gs=OVS.querySelectorAll('.ovinj'),k;
 for(k=0;k<gs.length;k++){(function(g){var go=function(e){H.openInjury(g.getAttribute('data-i'));if(e&&e.stopPropagation)e.stopPropagation();};g.addEventListener('click',go);g.addEventListener('touchend',function(e){e.preventDefault();go(e);});})(gs[k]);}};
setTimeout(function(){H.injAtlas(function(){ovSig='';H.injOvUpdate();});},600);
})();
