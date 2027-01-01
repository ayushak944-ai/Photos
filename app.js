const $=s=>document.querySelector(s),DAY=864e5;
let db,all=[],list=[],rows=[],tab='lib',group='a',folder=null,cols=3,picked=new Set,selecting=false,cur=-1;
const urls=new Map,els=new Map;
const req=r=>new Promise((y,n)=>{const t=r.transaction;
  if(t?.mode==='readwrite'){t.oncomplete=()=>y(r.result);t.onabort=()=>n(t.error||Error('Not saved'))}else{r.onsuccess=()=>y(r.result);r.onerror=()=>n(r.error)}});
const store=(s,m='readonly')=>db.transaction(s,m).objectStore(s);
const sigs=new Map,sig=p=>[p.out?.size,p.view?.size,p.preview?.size].join();
const save=async p=>{
  if(sigs.get(p.id)!==sig(p)){await req(store('originals','readwrite').put(p));sigs.set(p.id,sig(p))}
  const m={};for(const k of['name','date','from','dv','tv','w','h','albums','fav','hidden','deletedAt','caption','tags','edit','checked','pk','doc'])m[k]=p[k];
  await req(store('thumbnails','readwrite').put({id:'m:'+p.id,m}));
};
const month=d=>new Date(d).toLocaleDateString('en',{month:'long',year:'numeric'});

async function init(){
  const o=indexedDB.open('photos',1);
  o.onupgradeneeded=()=>['originals','thumbnails'].forEach(s=>o.result.createObjectStore(s,{keyPath:'id'}));
  db=await req(o);
  all=await req(store('originals').getAll());
  const map=new Map(all.map(p=>[p.id,p]));all.forEach(p=>sigs.set(p.id,sig(p)));
  for(const o of await req(store('thumbnails').getAll(IDBKeyRange.bound('m:','m;')))){const p=map.get(o.id.slice(2));if(p)Object.assign(p,o.m)}
  for(const p of all.filter(p=>p.deletedAt&&Date.now()-p.deletedAt>30*DAY))await destroy(p);
  navigator.storage?.persist?.();
  refresh();
}
async function destroy(p){
  await req(store('originals','readwrite').delete(p.id));await req(store('thumbnails','readwrite').delete(p.id));await req(store('thumbnails','readwrite').delete('m:'+p.id));
  all=all.filter(x=>x!==p);
}
async function thumb(file){
  let src,w,h,url;
  if(file.type.startsWith('video')){
    src=document.createElement('video');url=URL.createObjectURL(file);src.muted=true;src.playsInline=true;src.preload='auto';src.src=url;
    await new Promise((y,n)=>{src.onloadeddata=y;src.onerror=n;setTimeout(n,8000);src.load()});
    w=src.videoWidth;h=src.videoHeight;
  }else{src=await createImageBitmap(file);w=src.width;h=src.height}
  const c=document.createElement('canvas');c.width=320;c.height=Math.max(1,Math.round(320*h/w));
  c.getContext('2d').drawImage(src,0,0,c.width,c.height);
  src.close?.();if(url)URL.revokeObjectURL(url);
  const blob=await new Promise(y=>c.toBlob(y,'image/webp',.78));
  return{blob,w,h};
}
async function add(files){
  let n=0,bad=0;
  for(const f of files){
    if(!/^(image|video)\//.test(f.type))continue;
    $('#sub').textContent=`Importing ${++n} of ${files.length}`;
    try{
      const t=await thumb(f),id=crypto.randomUUID();
      const p={id,blob:f,name:f.name,type:f.type,size:f.size,date:f.lastModified,w:t.w,h:t.h,albums:[],fav:false,deletedAt:0,caption:'',tags:''};
      await req(store('thumbnails','readwrite').put({id,blob:t.blob}));await save(p);all.push(p);
    }catch{bad++}
  }
  refresh();if(bad)alert(`${bad} file(s) could not be imported. The format may be unsupported, or storage may be full.`);
}
function refresh(){
  const q=$('#q').value.toLowerCase().trim();
  list=all.filter(p=>folder==='bin'?p.deletedAt&&(!p.hidden||unlocked):!p.deletedAt&&(folder==='hid'?p.hidden:!p.hidden&&(folder==='fav'?p.fav:folder==='vid'?p.type.startsWith('video'):folder?p.albums.includes(folder.slice(2)):true)));
  if(tab==='find'&&q)list=list.filter(p=>[p.name,p.caption,p.tags,p.albums.join(' '),month(p.date),new Date(p.date).toDateString(),p.type,p.fav?'favorite':''].join(' ').toLowerCase().includes(q));
  list.sort((a,b)=>b.date-a.date);
  const menu=tab==='col'&&!folder;
  $('#cards').replaceChildren();
  if(menu){
    const live=all.filter(p=>!p.deletedAt&&!p.hidden);
    [['fav','Favorites',live.filter(p=>p.fav)],['vid','Videos',live.filter(p=>p.type.startsWith('video'))],
     ...[...new Set(live.flatMap(p=>p.albums))].map(a=>['a:'+a,a,live.filter(p=>p.albums.includes(a))]),
     ['hid','Hidden',all.filter(p=>p.hidden&&!p.deletedAt)],['bin','Recently Deleted',all.filter(p=>p.deletedAt&&(!p.hidden||unlocked))]].forEach(([k,label,items])=>{
      const b=document.createElement('button'),n=document.createElement('span'),c=document.createElement('small');
      n.textContent=label;c.textContent=items.length;b.append(n,c);b.onclick=()=>go(k);cover(b,k,items);$('#cards').append(b);
    });
  }
  $('#title').textContent=folder?(folder.startsWith('a:')?folder.slice(2):{fav:'Favorites',vid:'Videos',hid:'Hidden',bin:'Recently Deleted'}[folder]):{lib:'Library',col:'Collections',find:'Search',mem:'Memories'}[tab];
  $('#sub').textContent=selecting?`${picked.size} selected`:`${list.length} item${list.length===1?'':'s'}${list.length?', '+month(list.at(-1).date)+' to '+month(list[0].date):''}`;
  $('#empty').hidden=menu||list.length>0;$('#empty').textContent=all.length?'Nothing here yet.':'Tap Import or drop files here to add photos and videos.';
  $('#back').hidden=!folder;$('#q').hidden=tab!=='find';$('#seg').hidden=tab!=='lib'||selecting;
  $('#tabs').hidden=selecting;$('#batch').hidden=!selecting;
  $('[data-a=del]').textContent=folder==='bin'?'Delete forever':'Delete';
  layout(menu);
}
function layout(menu){
  const size=($('#scroll').clientWidth-(cols-1)*2)/cols;rows=[];let y=0,key='',row;
  for(const p of menu?[]:list){
    const d=new Date(p.date),k=tab!=='lib'||group==='a'?'':group==='y'?String(d.getFullYear()):group==='m'?month(d):d.toDateString();
    if(k!==key){key=k;rows.push({y,h:48,head:k});y+=48;row=null}
    if(!row||row.items.length===cols){row={y,h:size+2,size,items:[]};rows.push(row);y+=row.h}
    row.items.push(p);
  }
  $('#grid').style.height=y+'px';els.forEach(e=>e.remove());els.clear();draw();
}
async function show(img,id){
  let u=urls.get(id);
  if(!u){const t=await req(store('thumbnails').get(id));if(!t)return;u=urls.get(id)||URL.createObjectURL(t.blob)}
  urls.delete(id);urls.set(id,u);img.src=u;
  if(urls.size>250)for(const[k,v]of urls){if(urls.size<=200)break;if(!document.querySelector(`[data-id="${k}"]`)){URL.revokeObjectURL(v);urls.delete(k)}}
}
function draw(){
  const g=$('#grid'),top=$('#scroll').scrollTop-g.offsetTop,bottom=top+$('#scroll').clientHeight;
  let a=0,z=rows.length;while(a<z){const m=(a+z)>>1;rows[m].y+rows[m].h<top?a=m+1:z=m}
  const keep=new Set;
  for(let i=Math.max(0,a-2),extra=0;i<rows.length&&extra<=2;i++){
    const r=rows[i];if(r.y>bottom)extra++;keep.add(i);if(els.has(i))continue;
    const el=document.createElement('div');el.className='row';el.style.cssText=`transform:translateY(${r.y}px);height:${r.h}px`;
    if(r.head){const h=document.createElement('h2');h.textContent=r.head;el.append(h)}
    else for(const p of r.items){
      const t=document.createElement('div'),img=new Image;img.decoding='async';t.className='tile'+(picked.has(p.id)?' on':'');t.dataset.id=p.id;t.style.cssText=`width:${r.size}px;height:${r.size}px`;t.append(img);
      const mark=(p.type.startsWith('video')?'▶ ':'')+(p.fav?'♥':'')+(p.deletedAt?Math.max(1,30-Math.floor((Date.now()-p.deletedAt)/DAY))+'d':'');
      if(mark){const b=document.createElement('b');b.textContent=mark;t.append(b)}
      el.append(t);show(img,p.id);
    }
    els.set(i,el);g.append(el);
  }
  els.forEach((e,i)=>{if(!keep.has(i)){e.remove();els.delete(i)}});
}
let tick;$('#scroll').onscroll=()=>{tick??=requestAnimationFrame(()=>{tick=null;draw()})};
addEventListener('resize',()=>layout(tab==='col'&&!folder));

let hold,held,start,pinch=0;
function toggle(t){const id=t.dataset.id;picked.delete(id)||picked.add(id);t.classList.toggle('on',picked.has(id));$('#sub').textContent=`${picked.size} selected`}
$('#grid').onpointerdown=e=>{const t=e.target.closest('.tile');held=false;start=[e.clientX,e.clientY];if(t)hold=setTimeout(()=>{held=true;if(!selecting){selecting=true;refresh()}toggle($(`[data-id="${t.dataset.id}"]`))},450)};
$('#grid').onpointermove=e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>8)clearTimeout(hold)};
$('#grid').onpointerup=$('#grid').onpointercancel=()=>clearTimeout(hold);
$('#grid').onclick=e=>{const t=e.target.closest('.tile');if(!t||held)return;selecting?toggle(t):open(list.findIndex(p=>p.id===t.dataset.id),t)};
const density=d=>{const s=[1,3,5];cols=s[Math.max(0,Math.min(2,s.indexOf(cols)+d))];layout(tab==='col'&&!folder)};
const gap=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
$('#scroll').ontouchstart=e=>{if(e.touches.length===2){pinch=gap(e.touches);clearTimeout(hold)}};
$('#scroll').ontouchmove=e=>{if(pinch&&e.touches.length===2){const r=gap(e.touches)/pinch;if(r>1.3||r<.75){density(r>1?-1:1);pinch=0}}};
$('#zoom').onclick=()=>{cols=cols===5?1:cols+2;layout(tab==='col'&&!folder)};
$('#shape').onclick=e=>{e.target.textContent=$('#grid').classList.toggle('fit')?'Square':'Fit'};

let full,scale=1,px=0,py=0;
const stage=$('#stage'),move=()=>stage.firstChild.style.transform=`translate(${px}px,${py}px) scale(${scale})`;
function open(i,from){
  if(i<0||!list[i])return close();
  cur=i;const p=list[i],video=p.type.startsWith('video');
  if(full)URL.revokeObjectURL(full);full=URL.createObjectURL(p.out||p.view||p.blob);
  const m=video?new Image:prep(p);m.draggable=false;if(video){m.controls=true;m.playsInline=true}
  stage.replaceChildren(m);stage.style.transform='';scale=1;px=py=0;$('#view').hidden=false;$('#bg').style.opacity=1;
  $('#when').textContent=new Date(p.date).toLocaleDateString();$('#vfav').textContent=p.fav?'Unfavorite':'Favorite';
  $('#vrest').hidden=!p.deletedAt;$('#vfav').hidden=!!p.deletedAt;$('#vdel').textContent=p.deletedAt?'Delete forever':'Delete';
  if(from){const r=from.getBoundingClientRect(),s=Math.max(r.width/innerWidth,r.height/innerHeight);
    stage.animate([{transform:`translate(${r.x+r.width/2-innerWidth/2}px,${r.y+r.height/2-innerHeight/2}px) scale(${s})`,opacity:.5},{transform:'none',opacity:1}],{duration:350,easing:'cubic-bezier(.22,1,.36,1)'})}
  info();
}
function close(){$('#view').hidden=true;$('#sheet').hidden=true;stage.replaceChildren();if(full)URL.revokeObjectURL(full);full=null;cur=-1}
function info(){
  const p=list[cur];$('#meta').replaceChildren();
  for(const[k,v]of[['File',p.name],['Resolution',`${p.w} × ${p.h}`],['Size',(p.size/1e6).toFixed(2)+' MB'],['File date',new Date(p.date).toLocaleString()]]){
    const a=document.createElement('dt'),b=document.createElement('dd');a.textContent=k;b.textContent=v;$('#meta').append(a,b)}
  $('#cap').value=p.caption;$('#tags').value=p.tags;
}
$('#cap').onchange=e=>{list[cur].caption=e.target.value;save(list[cur])};
$('#tags').onchange=e=>{list[cur].tags=e.target.value;save(list[cur])};
const pts=new Map;let g0,last=0;
stage.onpointerdown=e=>{
  const m=stage.firstChild;if(m.tagName==='VIDEO'&&e.clientY>m.getBoundingClientRect().bottom-80)return;
  stage.setPointerCapture(e.pointerId);pts.set(e.pointerId,e);
  const a=[...pts.values()];g0={x:e.clientX,y:e.clientY,px,py,scale,d:a.length>1?gap(a):0,t:Date.now(),multi:a.length>1};
};
stage.onpointermove=e=>{
  if(!pts.has(e.pointerId))return;pts.set(e.pointerId,e);const a=[...pts.values()],dx=e.clientX-g0.x,dy=e.clientY-g0.y;
  if(a.length>1)scale=Math.max(1,Math.min(5,g0.scale*gap(a)/g0.d));
  else if(scale>1){px=g0.px+dx;py=g0.py+dy}
  else if(!g0.multi){const down=dy>Math.abs(dx);stage.style.transform=down?`translate(${dx}px,${dy}px) scale(${1-dy/2000})`:`translateX(${dx}px)`;$('#bg').style.opacity=down?1-dy/500:1;return}
  const mx=innerWidth*(scale-1)/2,my=innerHeight*(scale-1)/2;px=Math.max(-mx,Math.min(mx,px));py=Math.max(-my,Math.min(my,py));requestAnimationFrame(()=>stage.firstChild&&move());
};
stage.onpointerup=stage.onpointercancel=e=>{
  if(!pts.delete(e.pointerId)||pts.size||g0.multi||e.type==='pointercancel'){if(!pts.size&&scale===1){stage.style.transform='';$('#bg').style.opacity=1}return}
  const dx=e.clientX-g0.x,dy=e.clientY-g0.y,fast=Date.now()-g0.t<250;
  if(Math.hypot(dx,dy)<8){if(Date.now()-last<300){scale=scale>1?1:2.5;px=py=0;move()}last=Date.now();return}
  if(scale>1)return;
  stage.style.transform='';$('#bg').style.opacity=1;
  if(dy>Math.abs(dx)&&dy>120)close();
  else if(-dy>Math.abs(dx)&&dy<-80)$('#sheet').hidden=false;
  else if(Math.abs(dx)>(fast?30:innerWidth/3))step(dx<0?1:-1);
};
function step(d){if(!list[cur+d])return;open(cur+d);stage.animate([{transform:`translateX(${d*100}%)`},{transform:'none'}],{duration:300,easing:'cubic-bezier(.22,1,.36,1)'})}

function download(p){const a=document.createElement('a'),u=URL.createObjectURL(p.out||p.blob);a.href=u;a.download=fname(p);a.click();setTimeout(()=>URL.revokeObjectURL(u),30000)}
async function share(items){
  const files=items.map(p=>new File([p.out||p.blob],fname(p),{type:(p.out||p.blob).type}));
  if(navigator.canShare?.({files}))try{await navigator.share({files});return}catch(e){if(e.name==='AbortError')return}
  items.forEach(download);
}
async function remove(items){
  if(folder==='bin'){if(!confirm(`Permanently delete ${items.length} item(s)?`))return;for(const p of items)await destroy(p)}
  else for(const p of items){p.deletedAt=Date.now();await save(p)}
}
async function fav(items){const v=items.some(p=>!p.fav);for(const p of items){p.fav=v;await save(p)}}
$('#close').onclick=close;$('#info').onclick=()=>$('#sheet').hidden=!$('#sheet').hidden;
$('#vshare').onclick=()=>share([list[cur]]);
$('#vfav').onclick=async()=>{const p=list[cur];await fav([p]);refresh();const i=list.indexOf(p);i<0?close():open(i)};
$('#vdel').onclick=async()=>{const i=cur;await remove([list[i]]);refresh();open(Math.min(i,list.length-1))};
$('#vrest').onclick=async()=>{const i=cur,p=list[i];p.deletedAt=0;await save(p);refresh();open(Math.min(i,list.length-1))};
const done=()=>{selecting=false;picked.clear();$('#sel').textContent='Select';refresh()};
$('#sel').onclick=()=>{if(selecting)return done();selecting=true;$('#sel').textContent='Cancel';refresh()};
$('#batch').onclick=async e=>{
  const a=e.target.dataset.a,items=all.filter(p=>picked.has(p.id));if(!a)return;
  if(!items.length)return alert('Select at least one item first.');
  if(a==='share')await share(items);if(a==='save')items.forEach(download);if(a==='fav')await fav(items);if(a==='del')await remove(items);
  if(a==='album'){const n=prompt('Album name (new or existing)')?.trim();if(!n)return;for(const p of items){if(!p.albums.includes(n))p.albums.push(n);await save(p)}}
  done();
};
$('#tabs').onclick=e=>{const t=e.target.dataset.t;if(!t)return;tab=t;folder=null;document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('on',b===e.target));$('#scroll').scrollTop=0;refresh()};
$('#seg').onclick=e=>{const g=e.target.dataset.g;if(!g)return;group=g;document.querySelectorAll('#seg button').forEach(b=>b.classList.toggle('on',b===e.target));refresh()};
$('#back').onclick=()=>{folder=null;done()};
$('#q').oninput=refresh;
$('#file').onchange=async e=>{await add([...e.target.files]);e.target.value=''};
ondragover=e=>e.preventDefault();ondrop=e=>{e.preventDefault();add([...e.dataTransfer.files])};
onkeydown=e=>{
  if(cur<0||e.target.tagName==='INPUT')return;
  if(e.key==='ArrowRight')step(1);if(e.key==='ArrowLeft')step(-1);if(e.key==='Escape')close();
  if(e.key==='f'&&!list[cur].deletedAt)$('#vfav').click();if(e.key==='Delete')$('#vdel').click();
  if(e.key===' '){e.preventDefault();const v=stage.querySelector('video');v&&(v.paused?v.play():v.pause())}
};
const sys=matchMedia('(prefers-color-scheme:dark)');let theme;try{theme=localStorage.theme}catch{}
const paint=()=>document.documentElement.dataset.theme=theme||(sys.matches?'dark':'light');
sys.onchange=paint;paint();
$('#theme').onclick=()=>{theme=document.documentElement.dataset.theme==='dark'?'light':'dark';try{localStorage.theme=theme}catch{}paint()};
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
init().catch(()=>$('#sub').textContent='Storage is unavailable. Leave private browsing and reload.');

;
let unlocked=false;
const pref=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage[k]||'null');localStorage[k]=JSON.stringify(v)}catch{return null}};
const fname=p=>p.out?p.name.replace(/\.\w+$/,'')+'-edited.jpg':p.name;
const el=(tag,text,fn)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(fn)e.onclick=fn;return e};
const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].join('.');
async function go(k){
  if(k==='hid'&&!unlocked){
    const old=pref('pin'),n=prompt(old?'Enter your 4-digit PIN':'Create a 4-digit PIN');if(n===null)return;
    if(!/^\d{4}$/.test(n))return alert('The PIN must be 4 digits.');
    const h=await hash(n);if(old&&h!==old)return alert('Wrong PIN.');pref('pin',h);unlocked=true;
  }
  folder=k;refresh();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&unlocked){unlocked=false;close();folder=null;done()}});
const order=()=>{const have=[...new Set(all.filter(p=>!p.deletedAt&&!p.hidden).flatMap(p=>p.albums))],o=pref('order')||[];return[...o.filter(a=>have.includes(a)),...have.filter(a=>!o.includes(a))]};
function cover(b,k,items){
  const p=items.find(p=>p.id===(pref('covers')||{})[k])||items[0];if(!p)return;
  const i=new Image;i.decoding="async";i.dataset.id=p.id;if(k==='hid')i.className='blur';b.prepend(i);show(i,p.id);
}
const baseRefresh=refresh;
refresh=function(){
  baseRefresh();const cards=$('#cards'),tools=$('#tools');tools.replaceChildren();
  if(tab==='col'&&!folder){
    const names=order(),mine=[...cards.children].filter(c=>names.includes(c.querySelector('span').textContent));
    const bin=cards.children[2+names.length];
    names.forEach(n=>cards.insertBefore(mine.find(c=>c.querySelector('span').textContent===n),bin));
  }
  if(folder?.startsWith('a:')){
    const a=folder.slice(2);
    tools.append(el('button','Rename',async()=>{
      const n=prompt('New album name',a)?.trim();if(!n||n===a)return;
      const o=order().map(x=>x===a?n:x),c=pref('covers')||{};c['a:'+n]=c[folder];pref('covers',c);pref('order',[...new Set(o)]);
      for(const p of all.filter(p=>p.albums.includes(a))){p.albums=[...new Set(p.albums.map(x=>x===a?n:x))];await save(p)}
      folder='a:'+n;refresh();
    }),el('button','Move up',()=>{const o=order(),i=o.indexOf(a);if(i>0)[o[i-1],o[i]]=[o[i],o[i-1]];pref('order',o);alert(`${a} is now number ${o.indexOf(a)+1}.`)}),
    el('button','Set cover',()=>{if(picked.size!==1)return alert('Tap Select, pick one photo, then tap Set cover.');const c=pref('covers')||{};c[folder]=[...picked][0];pref('covers',c);done()}),
    el('button','Delete album',async()=>{if(!confirm('Delete this album? Photos stay in your library.'))return;for(const p of all){p.albums=p.albums.filter(x=>x!==a);await save(p)}folder=null;done()}));
  }
  if(tab==='mem'){
    list=[];layout(true);$('#title').textContent='Memories';$('#seg').hidden=true;
    const live=all.filter(p=>!p.deletedAt&&!p.hidden&&p.type.startsWith('image')).sort((a,b)=>a.date-b.date),g=new Map;
    for(const p of live)for(const k of[month(p.date),...p.albums])(g.get(k)||g.set(k,[]).get(k)).push(p);
    cards.replaceChildren(...[...g].reverse().map(([k,items])=>{const b=el('button','',()=>play(k,items));b.append(el('span',k),el('small',items.length));cover(b,'m:'+k,items);return b}));
    $('#empty').hidden=g.size>0;$('#sub').textContent=g.size+' memories';
  }
};
function play(title,items){
  const box=el('div'),pic=el('div'),bar=el('div');box.className='full';pic.className='pic';bar.className='bar';
  let i=0,timer,url,on=true,secs=4,anim;
  const next=()=>{
    if(url)URL.revokeObjectURL(url);const p=items[i++%items.length],m=new Image;m.src=url=URL.createObjectURL(p.out||p.view||p.blob);pic.replaceChildren(m);
    anim=m.animate([{transform:'scale(1)',opacity:0},{opacity:1,offset:.15},{transform:'scale(1.15) translate(2%,-2%)',opacity:1}],{duration:secs*1000,fill:'forwards'});
    clearTimeout(timer);timer=setTimeout(next,secs*1000);
  };
  const pp=el('button','Pause',()=>{on=!on;pp.textContent=on?'Pause':'Play';if(on)next();else{clearTimeout(timer);anim.pause()}});
  const sp=el('button','Speed: normal',()=>{secs=secs===4?2:secs===2?7:4;sp.textContent='Speed: '+{4:'normal',2:'fast',7:'slow'}[secs];if(on)next()});
  bar.append(el('button','Close',()=>{clearTimeout(timer);URL.revokeObjectURL(url);box.remove()}),el('span',title),pp,sp);
  box.append(pic,bar);document.body.append(box);next();
}
const strip=el('div'),track=el('div');strip.id='strip';strip.append(track);$('#view').append(strip);
let quiet=0;
function film(){
  const pad=innerWidth/2-22;track.style.cssText=`position:relative;height:1px;width:${list.length*44+pad*2-2}px`;
  const c=Math.round(strip.scrollLeft/44),n=Math.ceil(innerWidth/88)+4,keep=new Set;
  for(let i=Math.max(0,c-n);i<Math.min(list.length,c+n);i++){
    const id=list[i].id;keep.add(id);let d=track.querySelector(`[data-id="${id}"]`);
    if(!d){d=el('div','',()=>open(list.findIndex(p=>p.id===id)));d.dataset.id=id;const m=new Image;d.append(m);track.append(d);show(m,id)}
    d.style.left=pad+i*44+'px';
  }
  [...track.children].forEach(d=>keep.has(d.dataset.id)||d.remove());
}
strip.onscroll=()=>requestAnimationFrame(()=>{if(cur<0)return;film();const i=Math.round(strip.scrollLeft/44);if(Date.now()<=quiet||!list[i])return;const u=urls.get(list[i].id);if(i!==cur&&u){const t=new Image;t.src=u;stage.replaceChildren(t)}clearTimeout(strip.t);strip.t=setTimeout(()=>cur>=0&&open(i,null,true),140)});
const baseOpen=open;
open=function(i,from,scrub){
  baseOpen(i,from);if(cur<0)return;
  $('#vedit').hidden=list[cur].type.startsWith('video')||!!list[cur].deletedAt;
  if(!scrub){quiet=Date.now()+200;film();strip.scrollLeft=cur*44;film()}
  if(!$('#sheet').hidden)exif(list[cur]);
};
async function exif(p){const x=await readExif(p.blob);delete x.date;if(list[cur]===p)for(const[k,v]of Object.entries(x))$('#meta').append(el('dt',k),el('dd',v))}
async function rethumb(p){
  const t=await thumb(new File([p.out||p.view||p.blob],p.name,{type:(p.out||p.view||p.blob).type}));
  await req(store('thumbnails','readwrite').put({id:p.id,blob:t.blob}));
  const u=urls.get(p.id);if(u)URL.revokeObjectURL(u);urls.delete(p.id);
}
async function copy(p){
  const c={...p,id:crypto.randomUUID(),name:'Copy of '+p.name,albums:[...p.albums]},t=await req(store('thumbnails').get(p.id));
  await req(store('thumbnails','readwrite').put({id:c.id,blob:t.blob}));await save(c);all.push(c);return c;
}
const FILTERS={Original:{},Vivid:{Saturation:35,Contrast:15},Warm:{Warmth:35},Cool:{Warmth:-35},Dramatic:{Contrast:40,Shadows:-25,Saturation:-10},Mono:{Saturation:-100},Noir:{Saturation:-100,Contrast:45,Vignette:40}};
$('#vedit').onclick=async()=>{
  const p=list[cur],src=p.view||p.blob,e=structuredClone(p.edit||{v:{},rot:0,crop:'Original'});
  const box=el('div'),pic=el('div'),slide=el('input'),label=el('div'),bars=[0,1,2,3].map(()=>el('div'));box.className='full';pic.className='pic';slide.type='range';label.style.textAlign='center';bars.forEach(b=>b.className='bar');
  let key='Exposure',wait=0;
  let busy=false,dirty=false,shown;
  const paint=async()=>{if(busy){dirty=true;return}busy=true;try{do{dirty=false;const r=await job({id:p.id,blob:src,e,max:900,type:'image/jpeg',quality:.85});if(shown)URL.revokeObjectURL(shown);const i=new Image;i.src=shown=URL.createObjectURL(r.blob);await i.decode();pic.replaceChildren(i)}while(dirty&&box.isConnected)}finally{busy=false}};
  const pick=k=>{key=k;slide.min=['Sharpness','Vignette','Crop zoom'].includes(k)?0:-100;slide.max=k==='Crop zoom'?70:100;slide.value=k==='Crop zoom'?e.zoom||0:e.v[k]||0;label.textContent=`${k} ${slide.value}`};
  slide.oninput=()=>{if(key==='Crop zoom')e.zoom=+slide.value;else e.v[key]=+slide.value;label.textContent=`${key} ${slide.value}`;paint()};
  bars[0].append(...[...KEYS,'Crop zoom'].map(k=>el('button',k,()=>pick(k))));
  bars[1].append(...Object.entries(FILTERS).map(([n,v])=>el('button',n,()=>{e.v={...v};pick(key);paint()})));
  bars[2].append(el('button','Rotate',()=>{e.rot=(e.rot+1)%4;paint()}),el('button','Flip H',()=>{e.fx=!e.fx;paint()}),el('button','Flip V',()=>{e.fy=!e.fy;paint()}),...['Original','1:1','16:9','4:3'].map(r=>el('button',r,()=>{e.crop=r;paint()})));
  const finish=()=>{box.remove();if(shown)URL.revokeObjectURL(shown)};
  const commit=async asCopy=>{
    const out=(await job({blob:src,e,max:4096,type:'image/jpeg',quality:.92})).blob,t=asCopy?await copy(p):p;
    t.edit=e;t.out=out;await save(t);await rethumb(t);finish();refresh();open(list.indexOf(t));
  };
  bars[3].append(el('button','Cancel',finish),el('button','Revert to original',async()=>{delete p.edit;delete p.out;await save(p);await rethumb(p);finish();refresh();open(list.indexOf(p))}),el('button','Save copy',()=>commit(true)),el('button','Done',()=>commit(false)));
  box.append(pic,label,slide,...bars);document.body.append(box);pick(key);paint();
};
const baseBatch=$('#batch').onclick;
$('#batch').onclick=async ev=>{
  const a=ev.target.dataset.a;if(a!=='hide'&&a!=='dup')return baseBatch(ev);
  const items=all.filter(p=>picked.has(p.id));if(!items.length)return alert('Select at least one item first.');
  if(a==='dup')for(const p of items)await copy(p);
  else{if(!pref('pin')){const n=prompt('Create a 4-digit PIN for Hidden');if(!/^\d{4}$/.test(n))return alert('The PIN must be 4 digits.');pref('pin',await hash(n))}
    for(const p of items){p.hidden=folder!=='hid';await save(p)}}
  done();
};
const baseDone=refresh;refresh=()=>{baseDone();$('[data-a=hide]').textContent=folder==='hid'?'Unhide':'Hide'};
let drag=null;const move0=$('#grid').onpointermove,down0=$('#grid').onpointerdown;
$('#grid').onpointerdown=e=>{down0(e);drag=selecting?new Set:null};
$('#grid').onpointermove=e=>{move0(e);if(!drag||!e.buttons||Math.abs(e.clientX-start[0])<12)return;const t=document.elementFromPoint(e.clientX,e.clientY)?.closest('.tile');if(t&&!drag.has(t.dataset.id)){drag.add(t.dataset.id);toggle(t);held=true}};
$('#dir').onclick=async()=>{
  if(!window.showDirectoryPicker){const i=el('input');i.type='file';i.webkitdirectory=true;i.multiple=true;i.onchange=()=>add([...i.files]);return i.click()}
  try{const files=[],walk=async d=>{for await(const h of d.values())h.kind==='file'?files.push(await h.getFile()):await walk(h)};await walk(await showDirectoryPicker());await add(files)}catch(e){if(e.name!=='AbortError')alert('That folder could not be read.')}
};

;
const pool=window.Worker&&window.OffscreenCanvas?new Worker('render.js'):null,jobs=new Map;let seq=0;
if(pool)pool.onmessage=({data})=>{const j=jobs.get(data.n);jobs.delete(data.n);data.error?j[1](Error(data.error)):j[0](data)};
function job(m){return pool?new Promise((y,n)=>{jobs.set(++seq,[y,n]);pool.postMessage({...m,n:seq})}):work(m)}
const videoThumb=thumb;
thumb=async f=>f.type.startsWith('video')?videoThumb(f):job({blob:f,type:'image/webp',quality:.78});

let heicLib;
const loadHeic=()=>heicLib||=new Promise((y,n)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';s.onload=y;s.onerror=()=>{heicLib=null;s.remove();n(Error('decoder'))};document.head.append(s)});
add=async function(files){
  let n=0;const bad=[];
  for(let f of files){
    const heic=/\.hei[cf]$/i.test(f.name)||/hei[cf]/.test(f.type);
    if(!heic&&!/^(image|video)\//.test(f.type))continue;
    $('#sub').textContent=`Importing ${++n} of ${files.length}`;
    try{
      if(heic&&!/hei[cf]/.test(f.type))f=new File([f],f.name,{type:'image/heic',lastModified:f.lastModified});
      let t,view;
      try{t=await thumb(f)}catch(x){
        if(!heic)throw x;await loadHeic();view=[await heic2any({blob:f,toType:'image/jpeg',quality:.92})].flat()[0];t=await thumb(new File([view],f.name,{type:'image/jpeg'}));
      }
      const id=crypto.randomUUID(),meta=f.type.startsWith('image')?await readExif(f):{};
      const p={id,blob:f,view,name:f.name,type:f.type,size:f.size,date:meta.date||f.lastModified,checked:true,w:t.w,h:t.h,albums:[],fav:false,deletedAt:0,caption:'',tags:''};
      await req(store('thumbnails','readwrite').put({id,blob:t.blob}));await save(p);all.push(p);
    }catch{bad.push(f.name)}
  }
  refresh();if(bad.length)alert(`Could not import: ${bad.slice(0,8).join(', ')}. HEIC needs one online session to get its decoder. Storage may also be full.`);
};
let migrated=false;
async function migrate(){
  let changed=false;
  for(const p of all.filter(p=>!p.checked&&p.type.startsWith('image'))){const d=(await readExif(p.blob)).date;if(d){p.date=d;changed=true}p.checked=true;await save(p)}
  if(changed)refresh();
}
const prior=refresh;refresh=()=>{prior();if(!migrated&&db){migrated=true;migrate()}};

const stg=$('#stage'),ptr=new Map;let s0,tapped=0,sides=[],moving=false;
const clearSides=()=>{sides.forEach(m=>{URL.revokeObjectURL(m.src);m.remove()});sides=[]};
const addSides=()=>{for(const d of[-1,1]){const p=list[cur+d];if(!p)continue;const m=new Image;m.className='side';m.style.left=d*100+'%';m.src=URL.createObjectURL(p.type.startsWith('video')?p.blob:p.out||p.view||p.blob);if(p.type.startsWith('video'))show(m,p.id);stg.append(m);sides.push(m)}};
const clamp=()=>{const x=innerWidth*(scale-1)/2,y=innerHeight*(scale-1)/2;px=Math.max(-x,Math.min(x,px));py=Math.max(-y,Math.min(y,py))};
const zoomAt=(x,y,to,from,ox,oy)=>{const cx=x-innerWidth/2,cy=y-innerHeight/2;px=cx-(cx-ox)*to/from;py=cy-(cy-oy)*to/from;scale=to;clamp();move()};
const mid=a=>({x:(a[0].clientX+a[1].clientX)/2,y:(a[0].clientY+a[1].clientY)/2});
stg.onpointerdown=e=>{
  const m=stg.firstChild;if(moving||m.tagName==='VIDEO'&&e.clientY>m.getBoundingClientRect().bottom-80)return;
  stg.setPointerCapture(e.pointerId);ptr.set(e.pointerId,e);const a=[...ptr.values()],two=a.length>1;
  s0={x:e.clientX,y:e.clientY,px,py,scale,t:Date.now(),two,d:two?gap(a):0,m:two?mid(a):null,axis:''};
};
stg.onpointermove=e=>{
  if(!ptr.has(e.pointerId))return;ptr.set(e.pointerId,e);const a=[...ptr.values()],dx=e.clientX-s0.x,dy=e.clientY-s0.y;
  if(a.length>1){clearSides();stg.style.transform='';const c=mid(a);zoomAt(c.x,c.y,Math.max(1,Math.min(5,s0.scale*gap(a)/s0.d)),s0.scale,s0.px+c.x-s0.m.x,s0.py+c.y-s0.m.y);return}
  if(s0.two)return;
  if(scale>1){px=s0.px+dx;py=s0.py+dy;clamp();move();return}
  if(!s0.axis){if(Math.hypot(dx,dy)<8)return;s0.axis=Math.abs(dx)>Math.abs(dy)?'x':'y';if(s0.axis==='x')addSides()}
  if(s0.axis==='x')stg.style.transform=`translateX(${list[cur+(dx<0?1:-1)]?dx:dx/3}px)`;
  else{stg.style.transform=`translate(${dx}px,${dy}px) scale(${1-Math.max(0,dy)/2000})`;$('#bg').style.opacity=1-Math.max(0,dy)/500}
};
stg.onpointerup=stg.onpointercancel=e=>{
  if(!ptr.delete(e.pointerId)||ptr.size||s0.two)return;
  const dx=e.clientX-s0.x,dy=e.clientY-s0.y,quick=Date.now()-s0.t<250;
  if(!s0.axis&&Math.hypot(dx,dy)<8){if(Date.now()-tapped<300){scale>1?(scale=1,px=py=0,move()):zoomAt(e.clientX,e.clientY,2.5,1,0,0);tapped=0}else tapped=Date.now();return}
  if(scale>1)return;
  if(s0.axis==='x'){
    const d=dx<0?1:-1,go=list[cur+d]&&(Math.abs(dx)>innerWidth/3||quick&&Math.abs(dx)>30),from=stg.style.transform||'none',to=go?`translateX(${-d*innerWidth}px)`:'translateX(0)';
    moving=true;stg.animate([{transform:from},{transform:to}],{duration:220,easing:'cubic-bezier(.22,1,.36,1)'}).onfinish=()=>{moving=false;clearSides();stg.style.transform='';if(go&&cur>=0)open(cur+d)};
    stg.style.transform=to;
  }else{stg.style.transform='';$('#bg').style.opacity=1;if(dy>120)close();else if(dy<-80)$('#sheet').hidden=false}
};

const META=['id','name','type','size','date','checked','w','h','albums','fav','hidden','deletedAt','caption','tags','edit'];
$('#backup').onclick=async()=>{
  if(!all.length)return alert('There is nothing to back up yet.');
  const parts=[],items=[];
  for(const p of all){
    const m={};META.forEach(k=>m[k]=p[k]);const t=await req(store('thumbnails').get(p.id));
    m.files=[];for(const[k,b]of[['blob',p.blob],['view',p.view],['out',p.out],['thumb',t?.blob]])if(b){m.files.push([k,b.size,b.type]);parts.push(b)}
    items.push(m);
  }
  const head=new Blob([JSON.stringify({items,pin:pref('pin'),order:pref('order'),covers:pref('covers')})]);
  download({name:`photos-${new Date().toISOString().slice(0,10)}.backup`,blob:new Blob([new Uint32Array([head.size]),head,...parts])});
};
$('#restore').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    const len=new Uint32Array(await f.slice(0,4).arrayBuffer())[0],head=JSON.parse(await f.slice(4,4+len).text());let at=4+len,n=0;
    for(const m of head.items){
      const{files,...p}=m,got={};for(const[k,size,type]of files){if(at+size>f.size)throw Error();got[k]=f.slice(at,at+=size,type)}
      if(all.some(x=>x.id===p.id))continue;
      const{thumb:t,...blobs}=got;Object.assign(p,blobs);await req(store('thumbnails','readwrite').put({id:p.id,blob:t}));await save(p);all.push(p);n++;
    }
    for(const k of['pin','order','covers'])if(head[k]&&!pref(k))pref(k,head[k]);
    refresh();alert(`Restored ${n} item(s).`);
  }catch{alert('Restore failed. The file may be incomplete, or storage may be full.')}
  e.target.value='';
};

;
migrated=true;META.push('from','dv');
function nameDate(s){
  const m=s.match(/(?<!\d)((?:19|20)\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:(?!\d)\D{0,4}([01]\d|2[0-3])[-_.h]?([0-5]\d)[-_.m]?([0-5]\d))?/);
  if(!m)return;const d=new Date(+m[1],m[2]-1,+m[3],+(m[4]||12),+(m[5]||0),+(m[6]||0));
  if(d.getDate()===+m[3]&&d<=Date.now())return d.getTime();
}
async function videoDate(b){
  for(const part of[b.slice(0,1<<20),b.slice(Math.max(0,b.size-(1<<20)))]){
    const v=new DataView(await part.arrayBuffer());
    for(let i=0;i+20<v.byteLength;i++)if(v.getUint32(i)===0x6d766864){
      const s=v.getUint8(i+4)?Number(v.getBigUint64(i+8)):v.getUint32(i+8),t=(s-2082844800)*1000;if(t>0&&t<=Date.now())return t;
    }
  }
}
let dating=false;
async function dates(){
  if(dating)return;dating=true;let changed=false,n=0;
  for(const p of all.filter(p=>!p.dv)){
    if(p.from!=='you'){
      const video=p.type.startsWith('video'),real=video?await videoDate(p.blob):(await readExif(p.blob)).date,named=real?0:nameDate(p.name);
      p.date=real||named||p.blob.lastModified||p.date;p.from=real?(video?'video data':'camera data'):named?'file name':'file date (may be wrong)';changed=true;
    }
    p.dv=1;await save(p);if(++n%20===0)await new Promise(requestAnimationFrame);
  }
  dating=false;if(changed)refresh();
}
const r1=refresh;refresh=()=>{r1();if(db&&all.some(p=>!p.dv))dates()};
const a1=add;add=async files=>{for(let i=0;i<files.length;i+=12){await a1(files.slice(i,i+12));await new Promise(requestAnimationFrame)}await dates()};
const field=el('input'),lab=el('label','Date taken (change it if wrong)');field.type='datetime-local';lab.append(field);$('#sheet').append(lab);
const o1=open;open=function(i,from,scrub){
  o1(i,from,scrub);if(cur<0)return;const p=list[cur],d=new Date(p.date);
  $('#when').textContent=d.toLocaleString([],{dateStyle:'medium',timeStyle:'short'});
  field.value=new Date(p.date-d.getTimezoneOffset()*6e4).toISOString().slice(0,16);
  $('#meta').append(el('dt','Date from'),el('dd',p.from||'checking'));
};
field.onchange=async()=>{const t=new Date(field.value).getTime(),p=list[cur];if(!t)return;p.date=t;p.from='you';await save(p);refresh();open(list.indexOf(p))};
const all1=el('button','Select all');all1.dataset.a='all';$('#batch').prepend(all1);
const b1=$('#batch').onclick;$('#batch').onclick=e=>{if(e.target.dataset.a!=='all')return b1(e);list.forEach(p=>picked.add(p.id));refresh()};
let typing;$('#q').oninput=()=>{clearTimeout(typing);typing=setTimeout(refresh,120)};

;
const NOEDIT={v:{},rot:0,crop:'Original'},ver=p=>p.out?p.out.size:0;
const disp=p=>p.preview&&p.pk===ver(p)?p.preview:p.out||p.view||p.blob;
const shrink=async(blob,max)=>job({blob,e:NOEDIT,max,type:'image/jpeg',quality:.85});
const small=new Map,job0=job;
job=async m=>{if(m.max!==900||!m.id)return job0(m);if(!small.has(m.id))small.set(m.id,(await shrink(m.blob,900)).blob);return job0({...m,blob:small.get(m.id),id:'s'+m.id})};

add=async files=>{
  const list0=files.filter(f=>/^(image|video)\//.test(f.type)||/\.hei[cf]$/i.test(f.name)),toast=el('div'),bad=[];
  toast.id='toast';toast.className='glass';document.body.append(toast);let n=0;
  for(let f of list0){
    toast.textContent=`Importing ${++n} of ${list0.length}`;
    try{
      const heic=/\.hei[cf]$/i.test(f.name)||/hei[cf]/.test(f.type),video=f.type.startsWith('video');
      let view,pre,t,w,h;
      if(video){t=await thumb(f);w=t.w;h=t.h}
      else{
        try{pre=await shrink(f,1600)}catch(x){if(!heic)throw x;await loadHeic();view=[await heic2any({blob:f,toType:'image/jpeg'})].flat()[0];pre=await shrink(view,1600)}
        w=pre.w;h=pre.h;t=await job({blob:pre.blob,type:'image/webp',quality:.78});
      }
      const id=crypto.randomUUID(),p={id,blob:f,view,preview:pre?.blob,pk:0,name:f.name,type:f.type||'image/heic',size:f.size,date:f.lastModified,w,h,albums:[],fav:false,deletedAt:0,caption:'',tags:''};
      await req(store('thumbnails','readwrite').put({id,blob:t.blob}));await save(p);all.push(p);
    }catch{bad.push(f.name)}
  }
  toast.remove();try{await dates()}catch{dating=false}refresh();if(bad.length)ask(`${bad.length} file(s) were NOT saved. Storage may be full, so keep the originals.\n${bad.slice(0,5).join(', ')}`);
};
let filling=false;
async function fill(){
  if(filling||!db)return;filling=true;
  for(const p of all.filter(p=>p.type.startsWith('image')&&!(p.preview&&p.pk===ver(p)))){
    try{p.preview=(await shrink(p.out||p.view||p.blob,1600)).blob;p.pk=ver(p);if(all.includes(p))await save(p)}catch{}
    await new Promise(y=>setTimeout(y,100));
  }
  filling=false;
}
setTimeout(fill,2500);
const lite=(items,fn)=>{const old=items.map(p=>p.out);items.forEach(p=>{if(p.type.startsWith('image'))p.out=disp(p)});try{fn()}finally{items.forEach((p,i)=>p.out=old[i])}};
const play0=play;play=(t,items)=>play0(t,items.map(p=>({...p,out:disp(p)})));
const move1=stg.onpointermove;stg.onpointermove=e=>lite([list[cur-1],list[cur+1]].filter(Boolean),()=>move1(e));

const P={lib:'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',col:'M5 8h14v12H5zM8 4h8',mem:'M12 3l2.5 6 6.5.5-5 4.300 1.600 6.200L12 16.700 6.400 20 8 13.800 3 9.500 9.500 9z',find:'M10 4a6 6 0 100 12 6 6 0 000-12M15 15l5 5',share:'M12 3v12M8 7l4-4 4 4M6 11v9h12v-9',heart:'M12 20S4 15 4 9a4 4 0 018-2 4 4 0 018 2c0 6-8 11-8 11z',edit:'M4 8h10M18 8h2M4 16h2M10 16h10M16 6v4M8 14v4',trash:'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',info:'M12 3a9 9 0 100 18 9 9 0 000-18M12 11v6M12 7v.01',back:'M15 5l-7 7 7 7'};
const icon=n=>`<svg class="i" viewBox="0 0 24 24"><path d="${P[n]}"/></svg>`;
document.querySelectorAll('#tabs button').forEach(b=>b.innerHTML=icon(b.dataset.t)+`<span>${b.textContent}</span>`);
for(const[s,n]of[['#vshare','share'],['#vedit','edit'],['#info','info'],['#close','back']])$(s).innerHTML=icon(n);
const menu=el('div');menu.id='menu';menu.className='glass';menu.hidden=true;document.body.append(menu);
const imp=$('#file').parentElement;
menu.append(imp,$('#dir'),$('#zoom'),$('#shape'),$('#theme'),$('#backup'),$('#restore').parentElement);
const plus=el('button','+',()=>$('#file').click()),dots=el('button','•••',()=>menu.hidden=!menu.hidden);plus.className=dots.className='pill';$('.acts').append(plus,dots);
document.addEventListener('click',e=>{if(e.target!==dots)menu.hidden=true});

const open2=open;open=function(i,from,scrub){
  if(list[i])lite([list[i]],()=>open2(i,from,scrub));else return open2(i,from,scrub);
  if(cur<0)return;const p=list[cur];
  $('#vfav').innerHTML=icon('heart');$('#vfav').firstChild.style.fill=p.fav?'currentColor':'none';
  if(!p.deletedAt)$('#vdel').innerHTML=icon('trash');
};
let tap,downAt;
stg.addEventListener('pointerdown',e=>downAt=[e.clientX,e.clientY,Date.now()]);
stg.addEventListener('pointerup',e=>{if(!downAt||stg.firstChild?.tagName==='VIDEO'||Math.hypot(e.clientX-downAt[0],e.clientY-downAt[1])>8||Date.now()-downAt[2]>250)return;if(tap){clearTimeout(tap);tap=null}else tap=setTimeout(()=>{tap=null;$('#view').classList.toggle('clean')},310)});
const close0=$('#close').onclick;$('#close').onclick=()=>{$('#view').classList.remove('clean');close0()};

let was=cols;const layout0=layout;layout=m=>{layout0(m);if(was!==cols){$('#grid').animate([{transform:`scale(${cols/was})`,opacity:.4},{transform:'none',opacity:1}],{duration:280,easing:'cubic-bezier(.22,1,.36,1)'});was=cols}};

const edit0=$('#vedit').onclick;
$('#vedit').onclick=async()=>{
  await edit0();const box=$('.full'),[adj,fil,crop,act]=box.querySelectorAll('.bar'),slide=box.querySelector('input'),label=slide.previousSibling;
  act.classList.add('head');act.children[1].textContent='Revert';box.prepend(act);const tabs=el('div');tabs.className='bar';
  const groups={Adjust:[adj,label,slide],Filters:[fil],Crop:[crop]};
  const pickTab=n=>{for(const[k,v]of Object.entries(groups))v.forEach(x=>x.style.display=k===n?'':'none');[...tabs.children].forEach(b=>b.classList.toggle('on',b.textContent===n))};
  tabs.append(...Object.keys(groups).map(n=>el('button',n,()=>pickTab(n))));box.append(tabs);
  for(const bar of[adj,fil])bar.addEventListener('click',e=>[...bar.children].forEach(b=>b.classList.toggle('on',b===e.target)));
  adj.firstChild.classList.add('on');pickTab('Adjust');
};

;
filling=true;
const note=t=>{const n=el('div',t);n.id='toast';n.className='glass';document.body.append(n);setTimeout(()=>n.remove(),2000);return n};
window.alert=note;
function ask(text,{input,pin,value=''}={}){return new Promise(res=>{
  const d=el('div'),row=el('div'),f=el('input');d.className='dlg';row.className='row2';d.append(el('b',text));
  const end=v=>{d.remove();res(v)};d.cancel=()=>end(null);
  if(pin){let s='';const dots=el('div'),pad=el('div');dots.className='dots';pad.className='pad';const paint=()=>dots.textContent='●'.repeat(s.length)+'○'.repeat(4-s.length);
    for(const k of['1','2','3','4','5','6','7','8','9','Cancel','0','⌫'])pad.append(el('button',k,()=>{if(k==='Cancel')return end(null);s=k==='⌫'?s.slice(0,-1):(s+k).slice(0,4);paint();if(s.length===4)setTimeout(()=>end(s),150)}));
    pad.children[9].style.fontSize='15px';paint();d.append(dots,pad)}
  else{if(input){f.value=value;d.append(f)}row.append(el('button','Cancel',d.cancel),el('button','OK',()=>end(input?f.value.trim():true)));d.append(row)}
  document.body.append(d);if(input)f.focus();
})}
async function checkPin(){
  const old=pref('pin'),n=await ask(old?'Enter PIN':'Create a 4-digit PIN',{pin:true});if(!n)return false;
  const h=await hash(n);if(old&&h!==old){note('Wrong PIN');return false}pref('pin',h);return true;
}
go=async k=>{if(k==='hid'&&!unlocked){if(!await checkPin())return;unlocked=true}folder=k;refresh()};
remove=async items=>{if(folder==='bin'){if(!await ask(`Permanently delete ${items.length} item(s)?`))return;for(const p of items)await destroy(p)}else for(const p of items){p.deletedAt=Date.now();await save(p)}};
const b2=$('#batch').onclick;
$('#batch').onclick=async e=>{
  const a=e.target.dataset.a,items=all.filter(p=>picked.has(p.id));
  if(!items.length||a!=='album'&&a!=='hide')return b2(e);
  if(a==='album'){const n=await ask('Album name',{input:true});if(!n)return;for(const p of items){if(!p.albums.includes(n))p.albums.push(n);await save(p)}}
  else{if(!pref('pin')&&!await checkPin())return;for(const p of items){p.hidden=folder!=='hid';await save(p)}}
  done();
};
const r3=refresh;refresh=()=>{r3();if(!folder?.startsWith('a:'))return;const a=folder.slice(2),[ren,,,del]=$('#tools').children;
  ren.onclick=async()=>{const n=await ask('New album name',{input:true,value:a});if(!n||n===a)return;const c=pref('covers')||{};c['a:'+n]=c[folder];pref('covers',c);pref('order',[...new Set(order().map(x=>x===a?n:x))]);for(const p of all.filter(p=>p.albums.includes(a))){p.albums=[...new Set(p.albums.map(x=>x===a?n:x))];await save(p)}folder='a:'+n;refresh()};
  del.onclick=async()=>{if(!await ask('Delete this album? Photos stay.'))return;for(const p of all){p.albums=p.albums.filter(x=>x!==a);await save(p)}folder=null;done()};
};

const dec=new Map,thumbBg=(m,id)=>{const u=urls.get(id);if(u)m.style.background=`url(${u}) center/contain no-repeat`};
function prep(p){const k=p.id+ver(p);let m=dec.get(k);if(!m){m=new Image;m.draggable=false;m.src=URL.createObjectURL(disp(p));m.decode().then(()=>m.style.background='',()=>{});thumbBg(m,p.id);dec.set(k,m);if(dec.size>7){const[k0,v]=dec.entries().next().value;if(!v.isConnected){URL.revokeObjectURL(v.src);dec.delete(k0)}}}return m}
const o4=open;open=function(i,from,scrub){
  o4(i,from,scrub);if(cur<0)return;const p=list[cur];
  if(p.type.startsWith('image')){const m=prep(p);m.removeAttribute('class');if(m.complete&&m.naturalWidth)m.style.cssText='';stage.firstChild.replaceWith(m)}
  setTimeout(()=>[list[cur+1],list[cur-1]].forEach(q=>q?.type.startsWith('image')&&prep(q)),60);
};
const mv=stg.onpointermove;stg.onpointermove=e=>{mv(e);stg.querySelectorAll('.side:not([data-bg])').forEach(m=>{m.dataset.bg=1;const q=list[cur+(parseInt(m.style.left)>0?1:-1)];if(q)thumbBg(m,q.id)})};

let touched=0;addEventListener('pointerdown',()=>touched=Date.now(),true);
setTimeout(async()=>{for(const p of all.filter(p=>p.type.startsWith('image')&&!(p.preview&&p.pk===ver(p)))){
  while(Date.now()-touched<2500||cur>=0)await new Promise(y=>setTimeout(y,800));
  try{p.preview=(await shrink(p.out||p.view||p.blob,1600)).blob;p.pk=ver(p);if(all.includes(p))await save(p)}catch{}
  await new Promise(y=>setTimeout(y,250));
}},3000);

const FS=`precision mediump float;varying vec2 u;uniform sampler2D t;uniform vec2 px;uniform float v[9];
void main(){vec3 c=texture2D(t,u).rgb;float l=dot(c,vec3(.3,.59,.11));
c+=v[7]*(4.*c-texture2D(t,u+vec2(px.x,0)).rgb-texture2D(t,u-vec2(px.x,0)).rgb-texture2D(t,u+vec2(0,px.y)).rgb-texture2D(t,u-vec2(0,px.y)).rgb);
c=vec3(l)+(c-l)*(1.+v[3]);c=(c*pow(2.,v[0])-.502)*(1.+v[1])+.502+v[2]*.392;
c+=(v[6]*(1.-l)*(1.-l)+v[5]*l*l)*.314;c.r+=v[4]*.157;c.b-=v[4]*.157;vec2 d=u-.5;c*=1.-v[8]*dot(d,d)*2.;gl_FragColor=vec4(c,1.);}`;
$('#vedit').onclick=async()=>{
  const p=list[cur],src=p.view||p.blob,e=structuredClone(p.edit||{v:{},rot:0,crop:'Original'});
  const base=await createImageBitmap((await shrink(src,1280)).blob);
  const mk2=(c,t)=>{const x=el(c);x.className=t;return x},box=mk2('div','ed'),head=mk2('div','h'),pic=mk2('div','pic'),rail=mk2('div','rail'),dial=el('input'),tabs=mk2('div','t'),cv=el('canvas');dial.type='range';
  const gl=cv.getContext('webgl'),sh=(type,s)=>{const o=gl.createShader(type);gl.shaderSource(o,s);gl.compileShader(o);return o},pr=gl.createProgram();
  gl.attachShader(pr,sh(gl.VERTEX_SHADER,'attribute vec2 a;varying vec2 u;void main(){u=vec2(a.x+1.,1.-a.y)/2.;gl_Position=vec4(a,0,1);}'));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());for(const k of['WRAP_S','WRAP_T'])gl.texParameteri(gl.TEXTURE_2D,gl['TEXTURE_'+k],gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  const paint=()=>{gl.uniform1fv(gl.getUniformLocation(pr,'v'),KEYS.map(k=>(e.v[k]||0)/100));gl.drawArrays(gl.TRIANGLE_STRIP,0,4)};
  const geo=()=>{const c=draw2(base,{...e,v:{},box:mode==='Crop'?null:e.box},1280);cv.width=c.width;cv.height=c.height;gl.viewport(0,0,c.width,c.height);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.uniform2f(gl.getUniformLocation(pr,'px'),1/c.width,1/c.height);paint()};
  let key='Exposure',mode='Adjust';
  const chip=(name,mark,on,fn)=>{const b=el('button','',fn),i=el('i',mark);b.className=on?'on':'';b.append(i,el('span',name));return b};
  const show2=()=>{
    dial.style.visibility=mode==='Filters'?'hidden':'visible';
    const zoom=mode==='Crop',k=zoom?'zoom':key;dial.min=zoom||['Sharpness','Vignette'].includes(k)?0:-100;dial.max=zoom?70:100;dial.value=zoom?e.zoom||0:e.v[k]||0;
    if(mode==='Adjust')rail.replaceChildren(...KEYS.map(n=>chip(n,e.v[n]||n.slice(0,2),n===key,()=>{key=n;show2()})));
    if(mode==='Filters')rail.replaceChildren(...Object.entries(FILTERS).map(([n,v])=>{const b=chip(n,'',JSON.stringify(v)===JSON.stringify(e.v),()=>{e.v={...v};paint();show2()}),t=draw2(base,{v,rot:e.rot,crop:'1:1'},96);t.style.cssText='width:56px;height:56px;border-radius:8px';b.firstChild.replaceWith(t);return b}));
    if(zoom)rail.replaceChildren(chip('Rotate','↻',0,()=>{e.rot=(e.rot+1)%4;delete e.box;geo();show2()}),chip('Flip','⇆',e.fx,()=>{e.fx=!e.fx;geo();show2()}),chip('Vertical','⇅',e.fy,()=>{e.fy=!e.fy;geo();show2()}),...['Original','1:1','16:9','4:3'].map(r=>chip(r,'▢',e.crop===r,()=>{e.crop=r;delete e.box;geo();show2()})));
    [...tabs.children].forEach(b=>b.className=b.textContent===mode?'on':'');cropper(pic,cv,e,mode==='Crop');
  };
  let wait=0;dial.oninput=()=>{const x=+dial.value;if(mode==='Crop'){e.zoom=x;wait||=requestAnimationFrame(()=>{wait=0;geo()})}else{e.v[key]=x;const b=rail.children[KEYS.indexOf(key)];b.firstChild.textContent=x;paint()}};
  const end=()=>{base.close();gl.getExtension('WEBGL_lose_context')?.loseContext();box.remove()};box.cancel=end;
  const commit=async()=>{const n=note('Saving…'),out=(await job({blob:src,e,max:4096,type:'image/jpeg',quality:.92})).blob;p.edit=e;p.out=out;p.preview=(await shrink(out,1600)).blob;p.pk=ver(p);await save(p);await rethumb(p);end();n.remove();refresh();open(list.indexOf(p))};
  const ok=el('button','Done',commit);ok.className='ok';
  head.append(el('button','Cancel',end),el('button','Revert',async()=>{delete p.edit;delete p.out;delete p.preview;await save(p);await rethumb(p);end();refresh();open(list.indexOf(p))}),ok);
  tabs.append(...['Adjust','Filters','Crop'].map(n=>el('button',n,()=>{mode=n;geo();show2()})));pic.append(cv);box.append(head,pic,rail,dial,tabs);document.body.append(box);geo();show2();
};

let leaving=0;const arm=()=>{if(!history.state&&Date.now()>leaving)history.pushState(1,'')};
addEventListener('click',arm,true);
addEventListener('popstate',()=>{
  const d=$('.dlg'),ed=$('.ed'),full=$('.full');
  if(d)d.cancel();else if(ed)ed.cancel();else if(full)full.querySelector('button').click();else if(cur>=0)$('#close').click();else if(selecting)done();else if(folder){folder=null;refresh()}else if(tab!=='lib')$('#tabs button').click();
  else{leaving=Date.now()+2000;note('Press back again to exit');setTimeout(arm,2100);return}
  history.pushState(1,'');
});
arm();

;
thumb=(old=>async f=>{
  if(!f.type.startsWith('video'))return old(f);
  const v=document.createElement('video'),u=URL.createObjectURL(f),wait=n=>new Promise((y,no)=>{v['on'+n]=y;v.onerror=no;setTimeout(no,8000)});
  try{v.muted=true;v.playsInline=true;v.preload='metadata';const a=wait('loadeddata');v.src=u;await a;const b=wait('seeked');v.currentTime=Math.min(1,(v.duration||2)/2)||.1;await b;
    const c=mk(320,Math.round(320*v.videoHeight/v.videoWidth)||180);c.getContext('2d').drawImage(v,0,0,c.width,c.height);
    return{blob:await new Promise(y=>c.toBlob(y,'image/webp',.75)),w:v.videoWidth,h:v.videoHeight};
  }finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(u)}
})(thumb);

let picking=false,target=null;
addEventListener('visibilitychange',e=>{if(picking)e.stopImmediatePropagation()},true);
for(const s of['#file','#dir'])$(s).addEventListener('click',()=>{picking=true;target=folder},true);
addEventListener('focus',()=>setTimeout(()=>picking=false,1500));
const add2=add;add=async files=>{
  const to=picking?target:folder,had=new Set(all.map(p=>p.id));await add2(files);picking=false;
  for(const p of all.filter(p=>!had.has(p.id))){if(to==='hid')p.hidden=true;else if(to==='fav')p.fav=true;else if(to?.startsWith('a:'))p.albums.push(to.slice(2));else continue;await save(p)}
  if(to&&to!=='bin'&&(to!=='hid'||unlocked))folder=to;refresh();
};

const r4=refresh;refresh=()=>{r4();if(folder==='hid')$('#tools').replaceChildren(el('button','Change PIN',async()=>{const old=pref('pin');pref('pin',null);if(await checkPin())note('PIN changed');else pref('pin',old)}))};

const playbtn=el('button','▶',()=>player(cur));playbtn.id='playbtn';$('#view').append(playbtn);
const o5=open;open=function(i,from,scrub){
  o5(i,from,scrub);const p=list[cur],v=cur>=0&&p.type.startsWith('video');playbtn.hidden=!v;if(!v)return;
  const old=stage.firstChild,m=new Image;old.removeAttribute('src');old.load?.();thumbBg(m,p.id);m.src=urls.get(p.id)||'icon-512.png';old.replaceWith(m);if(!urls.get(p.id))show(m,p.id);
};

const clock=s=>{s=Math.max(0,s|0);const h=s/3600|0;return(h?h+':':'')+String(s/60%60|0).padStart(h?2:1,'0')+':'+String(s%60).padStart(2,'0')};
function player(i){
  const q=list.filter(p=>p.type.startsWith('video'));let n=q.indexOf(list[i]),url,A=null,B=null,fit=0,dim=0,sleep,hide,sub;
  const box=el('div'),v=el('video'),shade=el('div'),touch=el('div'),up=el('div'),down=el('div'),msg=el('div'),name=el('span'),bar=el('input'),now=el('b'),total=el('b');
  box.className='full vp';shade.className='dim';touch.className='touch';up.className='ui up';down.className='ui down';msg.className='msg';bar.type='range';bar.max=1000;v.playsInline=true;v.preload='auto';
  const say=t=>{msg.textContent=t;clearTimeout(msg.t);msg.t=setTimeout(()=>msg.textContent='',900)};
  const keep=()=>{if(!v.duration)return;const m=pref('pos')||{};m[q[n].id]=v.currentTime<v.duration-5?v.currentTime:0;pref('pos',m)};
  const wake=()=>{box.classList.remove('off');clearTimeout(hide);hide=setTimeout(()=>!v.paused&&box.classList.add('off'),3500)};
  const load=k=>{if(!q[k])return;if(url){keep();URL.revokeObjectURL(url)}n=k;A=B=null;v.replaceChildren();url=URL.createObjectURL(q[n].blob);v.src=url;name.textContent=q[n].name;v.onloadedmetadata=()=>{v.currentTime=(pref('pos')||{})[q[n].id]||0;v.play().catch(()=>{})};wake()};
  const toggle=()=>v.paused?v.play():v.pause(),skip=s=>{v.currentTime+=s;say((s>0?'+':'')+s+' s')};
  const exit=()=>{keep();clearTimeout(sleep);v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(url);screen.orientation?.unlock?.();document.fullscreenElement&&document.exitFullscreen();box.remove()};
  const btn=(t,f)=>{const b=el('button',t,()=>{f(b);wake()});return b};
  const lock=btn('🔓',b=>{b.textContent=box.classList.toggle('locked')?'🔒':'🔓'});lock.className='lock';
  up.append(btn('‹',exit),name,lock);
  const l1=el('div'),l2=el('div'),l3=el('div');l1.className=l2.className=l3.className='line';
  const pp=btn('⏸',toggle);v.onplay=()=>pp.textContent='⏸';v.onpause=()=>pp.textContent='▶';
  l1.append(now,bar,total);l2.append(btn('⏮',()=>load(n-1)),btn('−10',()=>skip(-10)),pp,btn('+10',()=>skip(10)),btn('⏭',()=>load(n+1)));
  const file=el('input');file.type='file';file.accept='.srt,.vtt';file.onchange=async()=>{const t=(await file.files[0].text()).replace(/(\d),(\d{3})/g,'$1.$2'),tr=el('track');tr.default=true;tr.src=URL.createObjectURL(new Blob([t.startsWith('WEBVTT')?t:'WEBVTT\n\n'+t],{type:'text/vtt'}));v.replaceChildren(tr)};
  const clip=async()=>{
    if(A===null||B===null)return say('Set A and B first');if(!v.captureStream)return say('Not supported');
    v.loop=false;v.currentTime=A;await v.play();v.playbackRate=1;const rec=new MediaRecorder(v.captureStream()),parts=[],end=B;B=A=null;say('Saving clip…');
    rec.ondataavailable=e=>parts.push(e.data);rec.onstop=()=>add([new File(parts,'clip-'+Date.now()+'.webm',{type:'video/webm'})]);rec.start();
    const t=setInterval(()=>{if(v.currentTime>=end||v.ended||v.paused){clearInterval(t);rec.stop();v.pause();say('Clip saved')}},100);
  };
  l3.append(btn('1×',b=>{const s=[.25,.5,.75,1,1.25,1.5,2,3,4],r=s[(s.indexOf(v.playbackRate)+1)%s.length];v.playbackRate=v.defaultPlaybackRate=r;b.textContent=r+'×'}),
    btn('Fit',b=>{fit=(fit+1)%3;v.style.objectFit=['contain','cover','fill'][fit];b.textContent=['Fit','Fill','Stretch'][fit]}),
    btn('A-B',()=>{if(A===null){A=v.currentTime;say('A set')}else if(B===null&&v.currentTime>A){B=v.currentTime;say('Repeating A-B')}else{A=B=null;say('A-B off')}}),
    btn('Clip',clip),btn('Subs',()=>file.click()),btn('Loop',()=>say((v.loop=!v.loop)?'Loop on':'Loop off')),btn('Mute',()=>say((v.muted=!v.muted)?'Muted':'Sound on')),
    btn('Rotate',async()=>{try{await box.requestFullscreen();await screen.orientation.lock(screen.orientation.type.startsWith('portrait')?'landscape':'portrait')}catch{say('Turn your phone')}}),
    btn('PiP',()=>v.requestPictureInPicture?.().catch(()=>say('Not supported'))),
    btn('Sleep',()=>{clearTimeout(sleep);sleep=setTimeout(()=>v.pause(),18e5);say('Pausing in 30 min')}));
  down.append(l1,l2,l3);
  v.ontimeupdate=()=>{if(B!==null&&v.currentTime>=B)v.currentTime=A;now.textContent=clock(v.currentTime);total.textContent=clock(v.duration);if(document.activeElement!==bar)bar.value=v.currentTime/v.duration*1000||0};
  bar.oninput=()=>{v.currentTime=bar.value/1000*v.duration;wake()};bar.onchange=()=>bar.blur();
  v.onended=()=>load(n+1);v.onerror=()=>v.getAttribute('src')&&say('This video format cannot play in Chrome');
  let s,tap=0;
  touch.onpointerdown=e=>{touch.setPointerCapture(e.pointerId);s={x:e.clientX,y:e.clientY,t:v.currentTime,vol:v.volume,dim,axis:''}};
  touch.onpointermove=e=>{if(!s||box.classList.contains('locked'))return;const dx=e.clientX-s.x,dy=s.y-e.clientY;if(!s.axis){if(Math.hypot(dx,dy)<14)return;s.axis=Math.abs(dx)>Math.abs(dy)?'x':'y'}
    if(s.axis==='x'){s.to=Math.max(0,Math.min(v.duration,s.t+dx/innerWidth*90));say(clock(s.to))}
    else if(s.x>innerWidth/2){v.volume=Math.max(0,Math.min(1,s.vol+dy/300));say('Volume '+Math.round(v.volume*100)+'%')}
    else{dim=Math.max(0,Math.min(.85,s.dim-dy/300));shade.style.opacity=dim;say('Brightness '+Math.round((1-dim)*100)+'%')}};
  touch.onpointerup=e=>{if(!s)return;const a=s.axis;if(a==='x')v.currentTime=s.to;s=null;if(a)return;
    if(!box.classList.contains('locked')&&Date.now()-tap<300){const x=e.clientX/innerWidth;x<.35?skip(-10):x>.65?skip(10):toggle();tap=0}else{tap=Date.now();box.classList.contains('off')?wake():box.classList.add('off')}};
  box.append(v,shade,touch,msg,up,down);document.body.append(box);load(n);
}

function cropper(pic,cv,e,on){
  pic.querySelector('.box')?.remove();if(!on)return;
  const d=el('div');d.className='box';const b=e.box||{x:0,y:0,w:1,h:1};
  const place=()=>{const r=cv.getBoundingClientRect(),o=pic.getBoundingClientRect();Object.assign(d.style,{left:r.x-o.x+b.x*r.width+'px',top:r.y-o.y+b.y*r.height+'px',width:b.w*r.width+'px',height:b.h*r.height+'px'})};
  for(const[cx,cy]of[[0,0],[1,0],[0,1],[1,1]]){
    const h=el('b');h.style.cssText=`${cx?'right':'left'}:-4px;${cy?'bottom':'top'}:-4px;border-${cx?'left':'right'}:0;border-${cy?'top':'bottom'}:0`;
    h.onpointerdown=ev=>{h.setPointerCapture(ev.pointerId);h.onpointermove=m=>{const r=cv.getBoundingClientRect(),x=Math.max(0,Math.min(1,(m.clientX-r.x)/r.width)),y=Math.max(0,Math.min(1,(m.clientY-r.y)/r.height));
      let l=b.x,t=b.y,R=b.x+b.w,B=b.y+b.h;cx?R=Math.max(x,l+.15):l=Math.min(x,R-.15);cy?B=Math.max(y,t+.15):t=Math.min(y,B-.15);Object.assign(b,{x:l,y:t,w:R-l,h:B-t});e.box=b;place()};h.onpointerup=()=>h.onpointermove=null};
    d.append(h);
  }
  pic.append(d);requestAnimationFrame(place);
}

const up0=stg.onpointerup;let glide,trail=[];
stg.addEventListener('pointerdown',()=>{cancelAnimationFrame(glide);trail=[]});
stg.addEventListener('pointermove',e=>{if(scale>1){trail.push([e.clientX,e.clientY,e.timeStamp]);if(trail.length>4)trail.shift()}});
stg.onpointerup=stg.onpointercancel=e=>{
  up0(e);if(scale<=1.2||cur<0)return;
  const p=list[cur],m=stage.firstChild;if(!m.dataset.hd&&!m.busy&&p.type.startsWith('image')){m.busy=1;shrink(p.out||p.view||p.blob,3200).then(z=>{m.busy=0;const h=new Image,u=URL.createObjectURL(z.blob);h.src=u;h.decode().then(()=>{if(stage.firstChild!==m)return URL.revokeObjectURL(u);h.dataset.hd=1;h.style.transform=m.style.transform;h.onload=null;m.replaceWith(h)},()=>{})})}
  if(trail.length<2)return;const[a,z]=[trail[0],trail.at(-1)];let vx=(z[0]-a[0])/(z[2]-a[2]||1)*16,vy=(z[1]-a[1])/(z[2]-a[2]||1)*16;trail=[];
  const go2=()=>{vx*=.93;vy*=.93;if(Math.hypot(vx,vy)<.5||cur<0||scale<=1)return;px+=vx;py+=vy;bound();paintZoom();glide=requestAnimationFrame(go2)};go2();
};
const shut=$('#close').onclick;$('#close').onclick=()=>{
  const t=cur>=0&&$(`#grid [data-id="${list[cur].id}"]`);if(!t)return shut();
  const r=t.getBoundingClientRect();$('#bg').style.opacity=0;
  stage.animate([{transform:'none'},{transform:`translate(${r.x+r.width/2-innerWidth/2}px,${r.y+r.height/2-innerHeight/2}px) scale(${r.width/innerWidth})`}],{duration:260,easing:'cubic-bezier(.22,1,.36,1)'}).onfinish=shut;
};
const sc=$('#scroll');let ratio=1;
sc.ontouchmove=e=>{if(!pinch||e.touches.length!==2)return;ratio=Math.max(.6,Math.min(1.7,gap(e.touches)/pinch));$('#grid').style.transformOrigin=`50% ${sc.scrollTop+innerHeight/2}px`;$('#grid').style.transform=`scale(${ratio})`};
sc.ontouchend=()=>{if(!pinch||ratio===1)return;$('#grid').style.transform='';if(ratio>1.2)density(-1);else if(ratio<.83)density(1);pinch=0;ratio=1};

;
const dest=()=>{try{return sessionStorage.to||''}catch{return''}},setDest=v=>{try{v?sessionStorage.to=v:delete sessionStorage.to}catch{}};
for(const s of['#file','#dir'])$(s).addEventListener('click',()=>setDest(folder||'lib'),true);
addEventListener('focus',e=>e.stopImmediatePropagation(),true);
const put=(id,blob)=>req(store('thumbnails','readwrite').put({id,blob}));
function filmIcon(){const c=mk(320,320),x=c.getContext('2d');x.fillStyle='#2c2c34';x.fillRect(0,0,320,320);x.fillStyle='#ff8800';x.beginPath();x.moveTo(120,95);x.lineTo(235,160);x.lineTo(120,225);x.fill();return new Promise(y=>c.toBlob(y,'image/webp',.8))}
const isVid=f=>f.type.startsWith('video')||/\.(mkv|mp4|webm|mov|avi|3gp|m4v)$/i.test(f.name);
const assign=(p,to)=>{if(to==='hid')p.hidden=true;else if(to==='fav')p.fav=true;else if(to.startsWith('a:')&&!p.albums.includes(to.slice(2)))p.albums.push(to.slice(2))};
const add3=add;add=async files=>{
  const to=dest()||folder||'lib',had=new Set(all.map(p=>p.id)),rest=[];let n=0;const t=note('Adding…');
  for(const f of files){
    const old=all.find(p=>!p.deletedAt&&p.name===f.name&&p.size===f.size);
    if(old){assign(old,to);await save(old);n++;continue}
    if(!isVid(f)){rest.push(f);continue}
    try{const id=crypto.randomUUID(),p={id,blob:f,name:f.name,type:f.type||'video/x-matroska',size:f.size,date:f.lastModified,w:0,h:0,albums:[],fav:false,deletedAt:0,caption:'',tags:''};
      assign(p,to);await put(id,await filmIcon());await save(p);all.push(p);n++;t.textContent=`Added ${n}`}catch{note('Storage is full')}
  }
  t.remove();
  if(rest.length){picking=false;folder=null;await add2(rest);for(const p of all.filter(p=>!had.has(p.id)&&!p.type.startsWith('video'))){assign(p,to);await save(p)}}
  picking=false;setDest('');
  if(to==='hid'&&!unlocked){note('Added to Hidden');folder=null}else folder=to==='lib'?null:to;
  refresh();covers();
};

async function frame(blob){
  const v=document.createElement('video'),u=URL.createObjectURL(blob),ev=n=>new Promise((y,no)=>{v['on'+n]=y;v.onerror=no;setTimeout(no,5000)});
  try{v.muted=true;v.playsInline=true;v.preload='auto';v.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01';document.body.append(v);const a=ev('loadeddata');v.src=u;await a;
    for(const at of[.1,.35,.6]){const s=ev('seeked');v.currentTime=(isFinite(v.duration)?v.duration*at:at)||.1;await s;
      await v.play().catch(()=>{});await new Promise(y=>{v.requestVideoFrameCallback?v.requestVideoFrameCallback(y):setTimeout(y,200);setTimeout(y,600)});v.pause();
      const c=mk(320,Math.round(320*v.videoHeight/v.videoWidth)||180),x=c.getContext('2d');x.drawImage(v,0,0,c.width,c.height);
      const d=x.getImageData(0,0,c.width,c.height).data;let sum=0;for(let i=0;i<d.length;i+=400)sum+=d[i]+d[i+1]+d[i+2];
      if(sum/(d.length/400)/3>18)return{blob:await new Promise(y=>c.toBlob(y,'image/webp',.75)),w:v.videoWidth,h:v.videoHeight};
    }
  }finally{v.removeAttribute('src');v.load();v.remove();URL.revokeObjectURL(u)}
}
let covering=false;
async function covers(){
  if(covering)return;covering=true;let p;
  while(p=all.find(p=>p.type.startsWith('video')&&p.tv!==4)){
    while($('.vp')||cur>=0)await new Promise(y=>setTimeout(y,1000));
    let r;try{r=await frame(p.blob)}catch{}
    if(!all.includes(p))continue;
    await put(p.id,r?r.blob:await filmIcon());if(r){p.w=r.w;p.h=r.h}p.tv=4;await save(p);
    const u=urls.get(p.id);urls.delete(p.id);document.querySelectorAll(`[data-id="${p.id}"] img`).forEach(i=>show(i,p.id));if(u)setTimeout(()=>URL.revokeObjectURL(u),3000);
    await new Promise(y=>setTimeout(y,300));
  }
  covering=false;
}
setTimeout(covers,1500);

const mv3=stg.onpointermove;stg.onpointermove=e=>{const q=[list[cur-1],list[cur+1]].filter(p=>p?.type.startsWith('video')),o=q.map(p=>p.blob);q.forEach(p=>p.blob=new Blob);try{mv3(e)}finally{q.forEach((p,i)=>p.blob=o[i])}};

const player0=player;player=i=>{
  const item=list[i];player0(i);const box=$('.vp'),v=box.querySelector('video'),row=box.querySelectorAll('.line')[2];
  let ac,bands,panel;const f={Brightness:100,Contrast:100,Saturate:100,Hue:0};
  const slider=(name,min,max,val,fn)=>{const l=el('label'),r=el('input');r.type='range';r.min=min;r.max=max;r.value=val;r.oninput=()=>fn(+r.value);l.append(el('span',name),r);return l};
  const eqOn=()=>{if(ac)return ac.resume();ac=new AudioContext();let node=ac.createMediaElementSource(v);bands=[60,230,910,3600,14000].map(hz=>{const b=ac.createBiquadFilter();b.type='peaking';b.frequency.value=hz;node.connect(b);node=b;return b});node.connect(ac.destination)};
  const fx=el('button','Effects',()=>{
    if(panel){panel.remove();panel=null;return}panel=el('div');panel.className='fx';
    for(const k of Object.keys(f))panel.append(slider(k,0,k==='Hue'?360:200,f[k],x=>{f[k]=x;v.style.filter=`brightness(${f.Brightness}%) contrast(${f.Contrast}%) saturate(${f.Saturate}%) hue-rotate(${f.Hue}deg)`}));
    panel.append(el('b','Equalizer'));[60,230,910,3600,14000].forEach((hz,j)=>panel.append(slider(hz<1000?hz+' Hz':hz/1000+' kHz',-12,12,bands?.[j].gain.value||0,x=>{eqOn();bands[j].gain.value=x})));
    box.append(panel);
  });
  row.prepend(fx,el('button','VLC app',()=>{v.pause();share([item])}));
  box.addEventListener('pointerup',e=>{const x=e.clientX/innerWidth;if(!e.target.classList.contains('touch'))return;const now=Date.now();if(now-(box.last||0)<300&&(x<.35||x>.65)){const r=el('div');r.className='rip';r.style[x<.5?'left':'right']='-60px';box.append(r);setTimeout(()=>r.remove(),500)}box.last=now},true);
  new MutationObserver((_,o)=>{if(!box.isConnected){ac?.close();o.disconnect()}}).observe(document.body,{childList:true});
};

;
const rawFrame=frame;frame=async b=>{while(Date.now()-touched<2000)await new Promise(y=>setTimeout(y,500));return rawFrame(b)};
const VI={'‹':'M15 4l-8 8 8 8 2-2-6-6 6-6z','⏮':'M6 5h3v14H6zM20 5v14l-10-7z','⏭':'M15 5h3v14h-3zM4 5l10 7-10 7z','−10':'M11 6v12l-8-6zM21 6v12l-8-6z','+10':'M3 6l8 6-8 6zM13 6l8 6-8 6z','▶':'M7 4l13 8-13 8z','⏸':'M6 5h4v14H6zM14 5h4v14h-4z'};
const vicon=k=>`<svg viewBox="0 0 24 24"><path d="${VI[k]}"/></svg>`;
const player3=player;player=i=>{
  const item=list[i],vids=list.filter(p=>p.type.startsWith('video'));player3(i);
  const box=$('.vp'),v=box.querySelector('video'),row=box.querySelectorAll('.line')[2];let pp,panel;
  for(const b of box.querySelectorAll('button')){const k=b.textContent;if(k==='⏸'||k==='▶')pp=b;if(k==='Clip')b.remove();else if(VI[k])b.innerHTML=vicon(k)}
  pp.className='big';v.onplay=()=>pp.innerHTML=vicon('⏸');v.onpause=()=>pp.innerHTML=vicon('▶');
  const current=()=>vids.find(p=>p.name===box.querySelector('.up span').textContent)||item;
  const keep=async file=>{setDest(current().hidden?'hid':'lib');const was=folder;await add([file]);folder=was;refresh()};
  const sheet=()=>{const old=panel;panel?.remove();panel=null;if(old)return null;panel=el('div');panel.className='fx';box.append(panel);return panel};
  const trim=()=>{
    const s=sheet();if(!s)return;if(!isFinite(v.duration)){s.textContent='This video’s length is unknown, so it cannot be trimmed.';return}
    let a=0,b=v.duration;const info=el('b');
    const handle=(name,val,fn)=>{const l=el('label'),r=el('input');r.type='range';r.min=0;r.max=v.duration;r.step=.1;r.value=val;r.style.flex=1;r.oninput=()=>{fn(+r.value);v.pause();v.currentTime=+r.value;info.textContent=`${clock(a)} – ${clock(b)}`};l.append(el('span',name),r);return l};
    info.textContent=`${clock(a)} – ${clock(b)}`;
    s.append(info,handle('Start',a,x=>a=x),handle('End',b,x=>b=x),el('button','Save trimmed copy',async()=>{
      if(b-a<1)return note('Choose at least 1 second');if(!v.captureStream)return note('Not supported');
      sheet();v.loop=false;v.playbackRate=1;v.currentTime=a;await v.play();
      const rec=new MediaRecorder(v.captureStream()),parts=[],src=v.currentSrc;rec.ondataavailable=e=>parts.push(e.data);
      rec.onstop=()=>keep(new File(parts,'trim-'+Date.now()+'.webm',{type:'video/webm'}));rec.start();note(`Saving, takes ${Math.round(b-a)} seconds`);
      const t=setInterval(()=>{if(v.currentTime>=b||v.paused||v.ended||v.currentSrc!==src){clearInterval(t);rec.stop();v.pause()}},100);
    }));
  };
  const playlist=()=>{const s=sheet();if(!s)return;for(const p of vids){const x=el('button',p.name,()=>{box.querySelector('.up button').click();player(list.indexOf(p))});x.className='item';s.append(x)}};
  const snap=()=>{if(!v.videoWidth)return;const c=mk(v.videoWidth,v.videoHeight);c.getContext('2d').drawImage(v,0,0);c.toBlob(async x=>{await keep(new File([x],'frame-'+Date.now()+'.jpg',{type:'image/jpeg'}));note('Frame saved')},'image/jpeg',.92)};
  row.prepend(el('button','Playlist',playlist),el('button','Trim',trim),el('button','Snapshot',snap));
  const pts=new Map;let hold,rate,d0=0,z=1,z0=1;
  const release=e=>{pts.delete(e.pointerId);clearTimeout(hold);if(rate){v.playbackRate=rate;rate=0}d0=0};
  box.addEventListener('pointerdown',e=>{if(!e.target.classList.contains('touch'))return;pts.set(e.pointerId,e);if(pts.size===2){clearTimeout(hold);d0=gap([...pts.values()]);z0=z}else hold=setTimeout(()=>{if(!v.paused){rate=v.playbackRate;v.playbackRate=2;note('2× speed')}},600)},true);
  box.addEventListener('pointermove',e=>{const s=pts.get(e.pointerId);if(!s)return;if(Math.hypot(e.clientX-s.clientX,e.clientY-s.clientY)>14)clearTimeout(hold);if(pts.size===2&&d0){pts.set(e.pointerId,e);z=Math.max(1,Math.min(4,z0*gap([...pts.values()])/d0));v.style.transform=`scale(${z})`;e.stopPropagation()}},true);
  box.addEventListener('pointerup',release,true);box.addEventListener('pointercancel',release,true);
};
async function dedupe(){
  const seen=new Set,extra=[];for(const p of all.filter(p=>!p.deletedAt).sort((a,b)=>!!b.hidden-!!a.hidden)){const k=p.name+'|'+p.size;seen.has(k)?extra.push(p):seen.add(k)}
  if(!extra.length)return note('No duplicates found');
  if(!await ask(`Move ${extra.length} duplicate(s) to Recently Deleted?`))return;
  for(const p of extra){p.deletedAt=Date.now();await save(p)}refresh();
}
$('#menu').append(el('button','Remove duplicates',dedupe));

;
addEventListener('unhandledrejection',e=>note('Problem: '+(e.reason?.message||e.reason)));
remove=async items=>{
  if(!items.length)return;
  const forever=folder==='bin';
  if(!await ask(forever?`Permanently delete ${items.length} item(s)?`:`Delete ${items.length} item(s)?`))return;
  if(forever){for(const p of items)await destroy(p);return}
  try{for(const p of items){p.deletedAt=Date.now();await save(p)}}
  catch{if(await ask('Storage is too full to move these. Delete them permanently?'))for(const p of items)await destroy(p);else items.forEach(p=>p.deletedAt=0)}
};
const r5=refresh;refresh=()=>{r5();if(folder==='bin'&&list.length)$('#tools').replaceChildren(el('button','Delete all forever',async()=>{await remove([...list]);refresh()}))};
const o6=open;open=function(i,from,scrub){
  o6(i,from,scrub);if(!from||cur<0||!list[cur].type.startsWith('video'))return;
  player(cur);
};
const about=el('button','Version 31',async()=>{const s=await navigator.storage?.estimate?.();note(s?`Version 31 · ${(s.usage/1e9).toFixed(2)} GB used`:'Version 31')});
$('#menu').append(about);

;
;
remove=async items=>{
  if(!items.length)return;
  let how='forever';
  if(folder==='bin'){if(!await ask(`Permanently delete ${items.length} item(s)?`))return}
  else how=await new Promise(res=>{const d=el('div');d.className='dlg';const end=x=>{d.remove();res(x)};d.cancel=()=>end(null);
    d.append(el('b',`Delete ${items.length} item(s)?`),el('button','Move to Recently Deleted',()=>end('bin')),el('button','Delete permanently (frees space)',()=>end('forever')),el('button','Cancel',d.cancel));document.body.append(d)});
  if(!how)return;const t=note('Deleting…');
  for(const p of [...items]){if(how==='bin'){p.deletedAt=Date.now();await save(p)}else await destroy(p)}
  t.remove();note(`${items.length} item(s) ${how==='bin'?'moved to Recently Deleted':'deleted'}`);refresh();
};
const PI={back:'M15 4l-8 8 8 8 2-2-6-6 6-6z',dots:'M10 5a2 2 0 104 0 2 2 0 10-4 0M10 12a2 2 0 104 0 2 2 0 10-4 0M10 19a2 2 0 104 0 2 2 0 10-4 0',prev:'M6 5h3v14H6zM20 5v14l-10-7z',next:'M15 5h3v14h-3zM4 5l10 7-10 7z',rw:'M11 6v12l-8-6zM21 6v12l-8-6z',fw:'M3 6l8 6-8 6zM13 6l8 6-8 6z',play:'M7 4l13 8-13 8z',pause:'M6 5h4v14H6zM14 5h4v14h-4z'};
player=i=>{
  const q=list.filter(p=>p.type.startsWith('video'));let n=Math.max(0,q.indexOf(list[i])),url,fit=0,dim=0,z=1,sleep,hide,panel,ac,bands,locked=false;
  const box=el('div'),v=el('video'),shade=el('div'),touch=el('div'),up=el('div'),down=el('div'),msg=el('div'),title=el('span'),bar=el('input'),now=el('b'),total=el('b');
  box.className='full vp n';shade.className='dim';touch.className='touch';up.className='ui up';down.className='ui down';msg.className='msg';bar.type='range';bar.max=1000;v.playsInline=true;
  const btn=(k,f,c)=>{const b=el('button','',()=>{f();wake()});b.innerHTML=`<svg viewBox="0 0 24 24"><path d="${PI[k]}"/></svg>`;if(c)b.className=c;return b};
  const say=t=>{msg.textContent=t;clearTimeout(msg.t);msg.t=setTimeout(()=>msg.textContent='',900)};
  const wake=()=>{box.classList.remove('off');clearTimeout(hide);hide=setTimeout(()=>!v.paused&&!panel&&box.classList.add('off'),3000)};
  const keepPos=()=>{if(!v.duration)return;const m=pref('pos')||{};m[q[n].id]=v.currentTime<v.duration-5?v.currentTime:0;pref('pos',m)};
  const load=k=>{if(!q[k])return;if(url){keepPos();URL.revokeObjectURL(url)}n=k;v.replaceChildren();v.poster=urls.get(q[n].id)||'';url=URL.createObjectURL(q[n].blob);v.src=url;title.textContent=q[n].name;
    v.onloadedmetadata=()=>{v.currentTime=(pref('pos')||{})[q[n].id]||0;v.play().catch(()=>{})};wake()};
  const toggle=()=>v.paused?v.play():v.pause(),skip=s=>{v.currentTime+=s;say((s>0?'+':'')+s+' s')};
  const exit=()=>{keepPos();clearTimeout(sleep);ac?.close();v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(url);screen.orientation?.unlock?.();if(document.fullscreenElement)document.exitFullscreen();box.remove();$('#view').style.visibility=''};
  const keep=async f=>{setDest(q[n].hidden?'hid':'lib');const was=folder;await add([f]);folder=was;refresh()};
  const close=()=>{panel?.remove();panel=null;wake()};
  const sheet=(head,items)=>{close();panel=el('div');panel.className='sheet';panel.append(el('b',head));for(const x of items)panel.append(x);box.append(panel)};
  const row=(t,f,val)=>{const b=el('button',t,f);if(val!==undefined)b.append(el('span',val));return b};
  const slide=(name,min,max,val,fn)=>{const l=el('label'),r=el('input');r.type='range';r.min=min;r.max=max;r.step=.1;r.value=val;r.oninput=()=>fn(+r.value);l.append(el('span',name),r);return l};
  const speed=()=>sheet('Playback speed',[.5,.75,1,1.25,1.5,2,3,4].map(s=>row(s+'×',()=>{v.playbackRate=v.defaultPlaybackRate=s;close()},v.playbackRate===s?'✓':'')));
  const subs=()=>{const f=el('input');f.type='file';f.accept='.srt,.vtt';f.onchange=async()=>{const t=(await f.files[0].text()).replace(/(\d),(\d{3})/g,'$1.$2'),tr=el('track');tr.default=true;tr.src=URL.createObjectURL(new Blob([t.startsWith('WEBVTT')?t:'WEBVTT\n\n'+t],{type:'text/vtt'}));v.replaceChildren(tr)};f.click();close()};
  const effects=()=>{const f={brightness:1,contrast:1,saturate:1},apply=()=>v.style.filter=Object.entries(f).map(([k,x])=>`${k}(${x})`).join(' ');
    const eq=(j,x)=>{if(!ac){ac=new AudioContext();let node=ac.createMediaElementSource(v);bands=[60,230,910,3600,14000].map(hz=>{const b=ac.createBiquadFilter();b.type='peaking';b.frequency.value=hz;node.connect(b);return node=b});node.connect(ac.destination)}bands[j].gain.value=x};
    sheet('Picture and sound',[...Object.keys(f).map(k=>slide(k,0,2,f[k],x=>{f[k]=x;apply()})),...['Bass','Low mid','Mid','High mid','Treble'].map((t,j)=>slide(t,-12,12,bands?.[j].gain.value||0,x=>eq(j,x)))])};
  const trim=()=>{if(!isFinite(v.duration)||!v.captureStream)return say('Cannot trim this video');let a=0,b=v.duration;const info=el('span'),show=()=>info.textContent=`${clock(a)} – ${clock(b)}`;show();
    const seek=x=>{v.pause();v.currentTime=x;show()};
    sheet('Trim',[info,slide('Start',0,b,0,x=>seek(a=x)),slide('End',0,b,b,x=>seek(b=x)),row('Save trimmed copy',async()=>{if(b-a<1)return say('Too short');close();v.loop=false;v.playbackRate=1;v.currentTime=a;await v.play();
      const rec=new MediaRecorder(v.captureStream()),parts=[],src=v.src;rec.ondataavailable=e=>parts.push(e.data);rec.onstop=()=>keep(new File(parts,'trim-'+Date.now()+'.webm',{type:'video/webm'}));rec.start();say('Saving…');
      const t=setInterval(()=>{if(v.currentTime>=b||v.paused||v.ended||v.src!==src){clearInterval(t);rec.stop();v.pause()}},100)})])};
  const snap=()=>{close();if(!v.videoWidth)return;const c=mk(v.videoWidth,v.videoHeight);c.getContext('2d').drawImage(v,0,0);c.toBlob(async x=>{await keep(new File([x],'frame-'+Date.now()+'.jpg',{type:'image/jpeg'}));say('Frame saved')},'image/jpeg',.92)};
  const menu=()=>{if(panel)return close();sheet('Options',[
    row('Playback speed',speed,v.playbackRate+'×'),
    row('Screen fit',()=>{fit=(fit+1)%3;v.style.objectFit=['contain','cover','fill'][fit];close()},['Fit','Fill','Stretch'][fit]),
    row('Rotate screen',async()=>{close();try{await box.requestFullscreen();await screen.orientation.lock(screen.orientation.type.startsWith('portrait')?'landscape':'portrait')}catch{say('Turn your phone')}}),
    row('Lock controls',()=>{close();locked=true;box.classList.add('locked')}),
    row('Loop',()=>{v.loop=!v.loop;close()},v.loop?'On':'Off'),
    row('Sound',()=>{v.muted=!v.muted;close()},v.muted?'Off':'On'),
    row('Subtitles',subs),row('Picture and equalizer',effects),row('Trim',trim),row('Snapshot',snap),
    row('Playlist',()=>sheet('Playlist',q.map((p,k)=>row(p.name,()=>{close();load(k)},k===n?'▶':'')))),
    row('Picture in picture',()=>{close();v.requestPictureInPicture?.().catch(()=>say('Not supported'))}),
    row('Sleep in 30 minutes',()=>{close();clearTimeout(sleep);sleep=setTimeout(()=>v.pause(),18e5);say('Sleep timer set')}),
    row('Open in VLC or share',()=>{close();v.pause();share([q[n]])})])};
  const unlock=el('button','Tap to unlock',()=>{locked=false;box.classList.remove('locked');wake()});unlock.className='unlock';
  up.append(btn('back',exit),title,btn('dots',menu));
  const seek=el('div'),ctr=el('div');seek.className=ctr.className='line';seek.append(now,bar,total);
  const pp=btn('pause',toggle,'big');ctr.append(btn('prev',()=>load(n-1)),btn('rw',()=>skip(-10)),pp,btn('fw',()=>skip(10)),btn('next',()=>load(n+1)));down.append(seek,ctr);
  const icon2=k=>pp.innerHTML=`<svg viewBox="0 0 24 24"><path d="${PI[k]}"/></svg>`;v.onplay=()=>{icon2('pause');wake()};v.onpause=()=>icon2('play');
  v.ontimeupdate=()=>{if(box.classList.contains('off'))return;now.textContent=clock(v.currentTime);total.textContent=clock(v.duration);if(document.activeElement!==bar)bar.value=v.currentTime/v.duration*1000||0};
  bar.oninput=()=>{v.currentTime=bar.value/1000*v.duration;wake()};bar.onchange=()=>bar.blur();v.onended=()=>load(n+1);
  v.onloadeddata=()=>{if(!v.videoWidth)say('Picture not supported: use Open in VLC')};v.onerror=()=>v.getAttribute('src')&&say('Cannot play: use Open in VLC');
  const pts=new Map;let s,tap=0,hold,rate=0,d0=0,z0=1;
  touch.onpointerdown=e=>{touch.setPointerCapture(e.pointerId);pts.set(e.pointerId,e);if(pts.size===2){clearTimeout(hold);s=null;d0=gap([...pts.values()]);z0=z;return}
    s={x:e.clientX,y:e.clientY,t:v.currentTime,vol:v.volume,dim,axis:''};hold=setTimeout(()=>{if(!v.paused&&!locked){rate=v.playbackRate;v.playbackRate=2;say('2× speed');s=null}},600)};
  touch.onpointermove=e=>{if(!pts.has(e.pointerId)||locked)return;pts.set(e.pointerId,e);if(pts.size===2){z=Math.max(1,Math.min(4,z0*gap([...pts.values()])/d0));v.style.transform=`scale(${z})`;return}
    if(!s)return;const dx=e.clientX-s.x,dy=s.y-e.clientY;if(!s.axis){if(Math.hypot(dx,dy)<14)return;clearTimeout(hold);s.axis=Math.abs(dx)>Math.abs(dy)?'x':'y'}
    if(s.axis==='x'){s.to=Math.max(0,Math.min(v.duration||0,s.t+dx/innerWidth*90));say(clock(s.to))}
    else if(s.x>innerWidth/2){v.volume=Math.max(0,Math.min(1,s.vol+dy/300));say('Volume '+Math.round(v.volume*100)+'%')}
    else{dim=Math.max(0,Math.min(.85,s.dim-dy/300));shade.style.opacity=dim;say('Brightness '+Math.round((1-dim)*100)+'%')}};
  touch.onpointerup=touch.onpointercancel=e=>{pts.delete(e.pointerId);clearTimeout(hold);if(rate){v.playbackRate=rate;rate=0}if(!s)return;const a=s.axis,to=s.to;s=null;
    if(e.type==='pointercancel')return;if(a){if(a==='x'&&isFinite(to))v.currentTime=to;return}if(panel)return close();
    if(!locked&&Date.now()-tap<300){const x=e.clientX/innerWidth;x<.35?skip(-10):x>.65?skip(10):toggle();tap=0}else{tap=Date.now();box.classList.contains('off')?wake():box.classList.add('off')}};
  box.append(v,shade,touch,msg,up,down,unlock);document.body.append(box);$('#view').style.visibility='hidden';load(n);
};
;
let cineBox,cineFrame,cineReady;
function cine(){
  if(cineBox)return;const up=el('div');cineBox=el('div');cineFrame=el('iframe');cineBox.hidden=true;up.className='up';up.hidden=true;
  up.append(el('button','‹',()=>{if(cineFrame.contentDocument.body.classList.contains('locked'))return note('Screen is locked');hideCine()}));
  cineFrame.allow='fullscreen; picture-in-picture; autoplay; web-share';cineFrame.style.cssText='position:absolute;inset:0;width:100%;height:100%;border:0';
  cineReady=new Promise(y=>cineFrame.onload=y);cineFrame.src='player.html';cineBox.append(up,cineFrame);document.body.append(cineBox);
}
setTimeout(cine,1200);
player=i=>{
  cine();const q=list.filter(p=>p.type.startsWith('video')),k=Math.max(0,q.indexOf(list[i]));
  cineSecret=q.some(p=>p.hidden);cineBox.hidden=false;cineBox.className='full vp';$('#view').style.visibility='hidden';
  const go=()=>cineFrame.contentWindow.cine.add(q.map(p=>Object.assign(new File([p.blob],p.name,{type:p.type||'video/mp4'}),{secret:!!p.hidden})),k);
  cineFrame.contentWindow.cine?go():cineReady.then(go);
};

;let cineSecret=false,editSecret=false;
function hideCine(){cineFrame.contentWindow.cine?.stop();cineBox.className='';cineBox.hidden=true;$('#view').style.visibility='';if(cur>=0)$('#close').click()}
window.cineSave=async(file,secret)=>{setDest(secret?'hid':'lib');const was=folder;await add([new File([file],file.name,{type:file.type})]);folder=was==='hid'&&!unlocked?null:was;refresh()};
window.cineHold=on=>{picking=on};
for(const x of['#file','#dir'])for(const ev of['change','cancel'])$(x).addEventListener(ev,()=>setTimeout(()=>picking=false,500));
$('#vedit').addEventListener('click',()=>editSecret=!!list[cur]?.hidden);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)return;if(cineSecret&&cineBox&&!cineBox.hidden)hideCine();if(editSecret)($('.ed')?.end||$('.ed')?.cancel)?.()});
;
$('#info').addEventListener('click',()=>cur>=0&&!$('#sheet').hidden&&exif(list[cur]));
const r16=refresh;refresh=()=>{r16();$('#sel').textContent=selecting?'Cancel':'Select'};
setTimeout(async()=>{for(const p of [...all].sort((a,b)=>b.date-a.date).slice(0,200)){if(urls.has(p.id))continue;const t=await req(store('thumbnails').get(p.id));if(t&&!urls.has(p.id))urls.set(p.id,URL.createObjectURL(t.blob))}},600);
const ADJ=['Auto','Exposure','Brilliance','Highlights','Shadows','Contrast','Brightness','Black Point','Saturation','Vibrance','Warmth','Tint','Sharpness','Definition','Noise Reduction','Vignette','Background Blur'];
const LOOKS={Original:{},Vivid:{Saturation:30,Contrast:12},'Vivid Warm':{Saturation:28,Contrast:12,Warmth:28},'Vivid Cool':{Saturation:28,Contrast:12,Warmth:-28},Dramatic:{Contrast:35,Shadows:-20,Saturation:-12},'Dramatic Warm':{Contrast:35,Shadows:-20,Warmth:30},'Dramatic Cool':{Contrast:35,Shadows:-20,Warmth:-30},Mono:{Saturation:-100},Silvertone:{Saturation:-100,Contrast:20,Brightness:12},Noir:{Saturation:-100,Contrast:50,'Black Point':30,Vignette:35}};
const values=e=>ADJ.slice(1).map(k=>Math.max(-1,Math.min(1,((e.off?.[k]?0:e.v[k]||0)+(e.auto?.[k]||0)*(e.autoAmount??100)/100+(LOOKS[e.look]?.[k]||0)*(e.amount??100)/100)/100)));
const SHADER=`precision mediump float;varying vec2 u;uniform sampler2D t;uniform vec2 px;uniform float a[16],r;uniform vec4 q;uniform sampler2D b;uniform vec2 f;
float L(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 avg(float r){vec2 x=vec2(px.x*r,0.),y=vec2(0.,px.y*r);return(texture2D(t,u+x).rgb+texture2D(t,u-x).rgb+texture2D(t,u+y).rgb+texture2D(t,u-y).rgb)*.25;}
void main(){vec3 c=texture2D(t,u).rgb,n=c;if(a[11]!=0.||a[13]!=0.)n=avg(r);c=mix(c,n,a[13]);c+=(c-n)*a[11]*2.;if(a[12]!=0.)c+=(c-avg(12.*r))*a[12];c*=pow(2.,a[0]);
float l=L(c),m=clamp(L(texture2D(b,u*q.xy+q.zw).rgb)*pow(2.,a[0]),0.,1.),k=a[3]*(1.-smoothstep(0.,.65,m));c+=a[1]*(.35*(1.-m)*(1.-m)-.15*m*m)+(c-l)*a[1]*.15;c+=a[2]*.35*smoothstep(.4,1.,m);c=c*(1.+k*.8)+k*.07;
c=(c-.5)*(1.+a[4]*.7)+.5+a[5]*.25;c=(c-a[6]*.2)/(1.-a[6]*.2);l=L(c);
float s=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(l),c,(1.+a[7])*(1.+a[8]*(1.-s)));
c.r+=a[9]*.12;c.b-=a[9]*.12;c.g-=a[10]*.1;vec2 d=u*q.xy+q.zw-.5;c*=1.-a[14]*dot(d,d)*1.8;if(a[15]>0.){vec2 g=u*q.xy+q.zw,o=vec2(.012),p=vec2(.012,-.012);vec3 z=(texture2D(b,g).rgb*2.+texture2D(b,g+o).rgb+texture2D(b,g-o).rgb+texture2D(b,g+p).rgb+texture2D(b,g-p).rgb)/6.;c=mix(c,c+z-texture2D(t,u).rgb,a[15]*smoothstep(.18,.42,distance(g,f)));}gl_FragColor=vec4(clamp(c,0.,1.),1.);}`;
function painter(){
  const cv=el('canvas'),gl=cv.getContext('webgl',{preserveDrawingBuffer:true}),pr=gl.createProgram();
  for(const[t,s]of[[gl.VERTEX_SHADER,'attribute vec2 p;varying vec2 u;void main(){u=vec2(p.x+1.,1.-p.y)*.5;gl_Position=vec4(p,0,1);}'],[gl.FRAGMENT_SHADER,SHADER]]){const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);gl.attachShader(pr,o)}
  gl.linkProgram(pr);gl.useProgram(pr);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());for(const k of['WRAP_S','WRAP_T'])gl.texParameteri(gl.TEXTURE_2D,gl['TEXTURE_'+k],gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());for(const k of['WRAP_S','WRAP_T'])gl.texParameteri(gl.TEXTURE_2D,gl['TEXTURE_'+k],gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.activeTexture(gl.TEXTURE0);gl.uniform1i(gl.getUniformLocation(pr,'b'),1);
  const ua=gl.getUniformLocation(pr,'a'),up=gl.getUniformLocation(pr,'px'),uq=gl.getUniformLocation(pr,'q'),ur=gl.getUniformLocation(pr,'r');
  return{focus(p){gl.uniform2fv(gl.getUniformLocation(pr,'f'),p)},map(c){const k=64/Math.max(c.width,c.height),t=mk(Math.max(1,Math.round(c.width*k)),Math.max(1,Math.round(c.height*k))),x=t.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(c,0,0,t.width,t.height);gl.activeTexture(gl.TEXTURE1);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,t);gl.activeTexture(gl.TEXTURE0)},cv,max:gl.getParameter(gl.MAX_TEXTURE_SIZE),lost:()=>gl.isContextLost(),load(c,q=[1,1,0,0],k=1){gl.uniform4fv(uq,q);gl.uniform1f(ur,k);cv.width=c.width;cv.height=c.height;gl.viewport(0,0,c.width,c.height);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.uniform2f(up,1/c.width,1/c.height)},draw(v){gl.uniform1fv(ua,v);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)},free(){gl.getExtension('WEBGL_lose_context')?.loseContext()}};
}
function geom(img,e,max,boxed=true){
  const turn=e.rot%2,W=turn?img.height:img.width,H=turn?img.width:img.height,a=(e.angle||0)*Math.PI/180,C=Math.abs(Math.cos(a)),S=Math.abs(Math.sin(a));
  const cover=Math.max((W*C+H*S)/W,(W*S+H*C)/H),k=Math.min(1,max/Math.max(W,H)),c=mk(Math.round(W*k),Math.round(H*k)),x=c.getContext('2d');
  x.translate(c.width/2,c.height/2);x.rotate(a);x.scale((e.fx?-1:1)*k*cover,(e.fy?-1:1)*k*cover);x.rotate(e.rot*Math.PI/2);x.drawImage(img,-img.width/2,-img.height/2);
  const ratio={'1:1':1,'16:9':16/9,'9:16':9/16,'4:3':4/3,'3:2':1.5}[e.crop]||c.width/c.height;
  let w=c.width,h=c.height;if(w/h>ratio)w=h*ratio;else h=w/ratio;w*=1-(e.zoom||0)/100;h*=1-(e.zoom||0)/100;
  let X=(c.width-w)/2,Y=(c.height-h)/2;const b=boxed&&e.box;if(b){X+=b.x*w;Y+=b.y*h;w*=b.w;h*=b.h}
  const o=mk(Math.max(1,Math.round(w)),Math.max(1,Math.round(h)));o.getContext('2d').drawImage(c,X,Y,w,h,0,0,o.width,o.height);return o;
}
$('#vedit').onclick=async()=>{
  const p=list[cur],src=p.view||p.blob,e={v:{},rot:0,crop:'Original',look:'Original',amount:100,angle:0,...structuredClone(p.edit||{})};
  const busy=note('Opening editor…'),base=await createImageBitmap((await shrink(src,1600)).blob);busy.remove();
  const div=c=>{const x=el('div');x.className=c;return x},box=div('ed'),head=div('h'),pic=div('pic'),label=div('lbl'),rail=div('rail'),dial=el('input'),tabs=div('t'),gl=painter();dial.type='range';
  const hist=[JSON.stringify(e)];let at=0,mode='Adjust',key='Auto',frame=0,looks=null;
  const paint=raw=>gl.draw(raw?new Array(15).fill(0):values(e)),geo=()=>{gl.load(geom(base,e,1600,mode!=='Crop'));paint()};
  const undo=el('button','↶',()=>jump(-1)),redo=el('button','↷',()=>jump(1)),sync=()=>{undo.disabled=!at;redo.disabled=at>=hist.length-1};
  const mark=()=>{const s=JSON.stringify(e);if(s===hist[at])return;hist.splice(++at,Infinity,s);sync()};
  const jump=d=>{if(!hist[at+d])return;at+=d;for(const k in e)delete e[k];Object.assign(e,JSON.parse(hist[at]));looks=null;geo();show();sync()};
  const auto=()=>{
    if(e.auto){e.auto=false;e.v={...e.prior};return}
    const c=geom(base,e,200),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,l=[];for(let i=0;i<d.length;i+=4)l.push((d[i]*.299+d[i+1]*.587+d[i+2]*.114)/255);l.sort((a,b)=>a-b);
    const q=x=>l[x*(l.length-1)|0],lim=x=>Math.round(Math.max(-35,Math.min(35,x)));e.prior={...e.v};e.auto=true;
    Object.assign(e.v,{Exposure:lim((.52-q(.5))*50),Contrast:lim((.8-q(.98)+q(.02))*40),Highlights:lim((.9-q(.98))*40),Shadows:lim((.25-q(.2))*90),Vibrance:15,Sharpness:10});
  };
  const chip=(name,text,on,fn)=>{const b=el('button','',fn),i=el('i',text);b.className=on?'on':'';b.append(i,el('span',name));return b};
  const tell=x=>label.textContent=mode==='Crop'?`Straighten ${x}°`:mode==='Filters'?`${e.look} ${x}`:key==='Auto'?(e.auto?'Auto on':'Tap Auto to enhance'):`${key} ${x}`;
  const show=()=>{
    const[min,max,val]=mode==='Crop'?[-45,45,e.angle||0]:mode==='Filters'?[0,100,e.amount??100]:[['Sharpness','Definition','Noise Reduction','Vignette'].includes(key)?0:-100,100,e.v[key]||0];
    dial.min=min;dial.max=max;dial.value=val;tell(val);dial.style.visibility=mode==='Adjust'&&key==='Auto'||mode==='Filters'&&e.look==='Original'?'hidden':'visible';
    if(mode==='Adjust')rail.replaceChildren(...ADJ.map(n=>chip(n,n==='Auto'?'✦':e.v[n]||n.split(' ').map(w=>w[0]).join(''),n===key||n==='Auto'&&e.auto,()=>{if(n==='Auto'){auto();paint();mark()}else if(n===key&&e.v[n]){e.v[n]=0;paint();mark()}key=n;show()})));
    if(mode==='Filters'){
      if(!looks){const s=painter();s.load(geom(base,{...e,crop:'1:1',box:null},96));looks=Object.fromEntries(Object.keys(LOOKS).map(n=>{s.draw(values({v:{},look:n}));const c=mk(s.cv.width,s.cv.height);c.getContext('2d').drawImage(s.cv,0,0);c.style.cssText='width:56px;height:56px;border-radius:8px';return[n,c]}));s.free()}
      rail.replaceChildren(...Object.keys(LOOKS).map(n=>{const b=chip(n,'',e.look===n,()=>{e.look=n;e.amount=100;paint();mark();show()});b.firstChild.replaceWith(looks[n]);return b}))}
    if(mode==='Crop'){const geoSet=f=>()=>{f();delete e.box;looks=null;geo();mark();show()};
      rail.replaceChildren(chip('Rotate','↻',0,geoSet(()=>e.rot=(e.rot+1)%4)),chip('Flip','⇆',e.fx,geoSet(()=>e.fx=!e.fx)),chip('Vertical','⇅',e.fy,geoSet(()=>e.fy=!e.fy)),...['Original','1:1','4:3','3:2','16:9','9:16'].map(n=>chip(n,'▢',e.crop===n,geoSet(()=>e.crop=n))))}
    [...tabs.children].forEach(b=>b.className=b.textContent===mode?'on':'');cropper(pic,gl.cv,e,mode==='Crop');tiltUI(box,dial,e,mode,geo,mark);
  };
  dial.oninput=()=>{const x=+dial.value;tell(x);if(mode==='Crop'){e.angle=x;frame||=requestAnimationFrame(()=>{frame=0;geo()})}else{if(mode==='Filters')e.amount=x;else{e.v[key]=x;rail.children[ADJ.indexOf(key)].firstChild.textContent=x}paint()}};
  dial.onchange=()=>{looks=mode==='Crop'?null:looks;mark()};
  pic.onpointerdown=ev=>{if(ev.target===gl.cv)paint(true)};pic.onpointerup=pic.onpointercancel=()=>{paint();mark()};
  const end=()=>{base.close();gl.free();box.remove()};box.cancel=end;
  const finish=async()=>{open(list.indexOf(p))};
  const done=el('button','Done',async()=>{
    if(!at)return end();const n=note('Saving…'),b=e.box||{w:1,h:1};
    const render=async limit=>{const big=await createImageBitmap(src),g1=geom(big,e,limit/Math.max(b.w,b.h));big.close();const o=tiles(gl,g1,values(e),Math.max(1,g1.width/geom(base,e,1600).width));if(gl.lost())throw Error();return new Promise((y,no)=>o.toBlob(x=>x?y(x):no(),'image/jpeg',.92))};
    let out;try{try{out=await render(8192)}catch{out=await render(4096)}}catch{return note('Could not save. Your original is unchanged.')}
    p.edit=structuredClone(e);p.out=out;p.preview=(await shrink(out,1600)).blob;p.pk=ver(p);await save(p);await rethumb(p);end();n.remove();refresh();finish();
  });done.className='ok';
  const revert=el('button','Revert',async()=>{delete p.edit;delete p.out;delete p.preview;await save(p);await rethumb(p);end();refresh();finish()});revert.disabled=!p.edit;
  head.append(el('button','Cancel',end),undo,redo,revert,done);
  tabs.append(...['Adjust','Filters','Crop'].map(n=>el('button',n,()=>{mode=n;geo();show()})));
  pic.append(gl.cv);box.append(head,pic,label,rail,dial,tabs);document.body.append(box);geo();show();sync();
};

;async function tiles(gl,src,v,k){
  const W=src.width,H=src.height,m=Math.ceil(13*k),step=Math.min(2048,gl.max)-2*m,out=mk(W,H),ox=out.getContext('2d'),tile=mk(1,1),tx=tile.getContext('2d');
  for(let y=0;y<H;y+=step)for(let x=0;x<W;x+=step){
    const w=Math.min(step,W-x),h=Math.min(step,H-y),l=Math.max(0,x-m),t=Math.max(0,y-m),tw=Math.min(W,x+w+m)-l,th=Math.min(H,y+h+m)-t;
    await new Promise(y=>setTimeout(y));tile.width=tw;tile.height=th;tx.drawImage(src,l,t,tw,th,0,0,tw,th);gl.load(tile,[tw/W,th/H,l/W,t/H],k);gl.draw(v);ox.drawImage(gl.cv,x-l,y-t,w,h,x,y,w,h);
  }
  return out;
}
;
const GAP=16;let G=null,nb=[],run=null,tapT=null,lastTap=0,inline=null,inlineT=0,posterQueue=Promise.resolve();
const wide=()=>innerWidth+GAP,vdec=new Map,prepImg=prep;
const poster=async(p,m)=>{
  let rec=await req(store('thumbnails').get('p:'+p.id));
  if(!rec){const v=document.createElement('video'),u=URL.createObjectURL(p.blob),ev=n=>new Promise((y,no)=>{v['on'+n]=y;v.onerror=no;setTimeout(no,5000)});
    try{v.muted=true;v.playsInline=true;v.preload='auto';v.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01';document.body.append(v);const a=ev('loadeddata');v.src=u;await a;const s=ev('seeked');v.currentTime=Math.min(1,(v.duration||1)/10)||.1;await s;
      const k=Math.min(1,1280/Math.max(v.videoWidth,v.videoHeight)),c=mk(v.videoWidth*k,v.videoHeight*k);c.getContext('2d').drawImage(v,0,0,c.width,c.height);
      const x=c.getContext('2d').getImageData(c.width>>1,c.height>>1,1,1).data;if(x[0]+x[1]+x[2]<30)return;
      rec={id:'p:'+p.id,blob:await new Promise(y=>c.toBlob(y,'image/jpeg',.85))};await req(store('thumbnails','readwrite').put(rec));
    }finally{v.removeAttribute('src');v.load();v.remove();URL.revokeObjectURL(u)}
  }
  m.own=URL.createObjectURL(rec.blob);m.src=m.own;
};
prep=p=>{
  if(!p.type.startsWith('video'))return prepImg(p);
  let m=vdec.get(p.id);if(m)return m;
  m=new Image;m.draggable=false;m.src=urls.get(p.id)||'icon-512.png';if(!urls.get(p.id))show(m,p.id);vdec.set(p.id,m);posterQueue=posterQueue.then(()=>poster(p,m)).catch(()=>{});
  if(vdec.size>7){const[k,old]=vdec.entries().next().value;if(!old.isConnected){if(old.own)URL.revokeObjectURL(old.own);vdec.delete(k)}}
  return m;
};
function stopInline(){clearTimeout(inlineT);if(!inline)return;const u=inline.src;inline.removeAttribute('src');inline.load();inline.remove();URL.revokeObjectURL(u);inline=null}
function playInline(p){
  stopInline();inlineT=setTimeout(()=>{if(cur<0||list[cur]!==p||$('.vp')||document.hidden)return;const v=el('video');v.className='inline';v.muted=true;v.loop=true;v.playsInline=true;v.onplaying=()=>v.style.opacity=1;v.src=URL.createObjectURL(p.blob);stage.append(v);inline=v;v.play().catch(()=>{})},280);
}
const o18=open;open=function(i,from,scrub){
  stopInline();o18(i,from,scrub);if(cur<0)return;const p=list[cur];
  if(p.type.startsWith('video')){const m=prep(p);m.classList.remove('side');m.style.cssText='';stage.firstChild.replaceWith(m);playInline(p)}
  setTimeout(()=>[list[cur+1],list[cur-1]].forEach(q=>q&&prep(q)),80);
};
const close18=close;close=()=>{stopInline();close18()};
const player18=player;player=i=>{stopInline();player18(i)};
strip.addEventListener('scroll',()=>{if(Date.now()>quiet)stopInline()});
document.addEventListener('visibilitychange',()=>document.hidden&&stopInline());
const destroy18=destroy;destroy=async p=>{await destroy18(p);await req(store('thumbnails','readwrite').delete('p:'+p.id))};

const dropSides=()=>{nb.forEach(m=>{m.remove();m.classList.remove('side');m.style.left=''});nb=[]};
const addNb=()=>{dropSides();for(const d of[-1,1]){const q=list[cur+d];if(!q)continue;const m=prep(q);m.classList.add('side');m.style.transform='';m.style.left=d*wide()+'px';stage.append(m);nb.push(m)}};
const settle=()=>{if(!run)return;const{a,d}=run;run=null;a.onfinish=null;a.cancel();dropSides();stage.style.transform='';if(d&&cur>=0)open(cur+d)};
const slideTo=(x,d,speed)=>{
  const to=`translate3d(${-d*wide()}px,0,0)`,ms=Math.max(140,Math.min(330,Math.abs(-d*wide()-x)/Math.max(speed,1.3)*1.8));stage.style.transform=to;
  const a=stage.animate([{transform:`translate3d(${x}px,0,0)`},{transform:to}],{duration:ms,easing:'cubic-bezier(.2,.7,.3,1)'});run={a,d};a.onfinish=settle;
};
const sharpen=()=>{const p=list[cur],m=stage.firstChild;if(scale<=1.2||!p||!p.type.startsWith('image')||m.dataset.hd||m.busy)return;m.busy=1;
  shrink(p.out||p.view||p.blob,3200).then(z=>{const h=new Image,u=URL.createObjectURL(z.blob);h.draggable=false;h.src=u;return h.decode().then(()=>{m.busy=0;const swap=()=>{if(stage.firstChild!==m)return URL.revokeObjectURL(u);if(G)return setTimeout(swap,200);h.dataset.hd=1;h.style.transform=m.style.transform;m.replaceWith(h)};swap()})}).catch(()=>m.busy=0)};
const coast=(vx,vy)=>{vx*=16;vy*=16;const go=()=>{vx*=.93;vy*=.93;if(Math.hypot(vx,vy)<.5||cur<0||scale<=1)return;px+=vx;py+=vy;bound();paintZoom();glide=requestAnimationFrame(go)};go()};
const reveal=()=>{const r=rows.find(r=>r.items?.some(x=>x.id===list[cur]?.id));if(!r)return;const s=$('#scroll'),y=$('#grid').offsetTop+r.y;if(y<s.scrollTop||y+r.h>s.scrollTop+s.clientHeight-150){s.scrollTop=y-s.clientHeight/3;draw()}};
function dismiss(){
  if(cur<0)return close();stopInline();reveal();const t=$(`#grid [data-id="${list[cur].id}"]`),r=t?.getBoundingClientRect();
  const to=r?`translate3d(${r.x+r.width/2-innerWidth/2}px,${r.y+r.height/2-innerHeight/2}px,0) scale(${r.width/innerWidth})`:'translate3d(0,100%,0) scale(.6)';
  $('#bg').style.opacity=0;const a=stage.animate([{transform:stage.style.transform||'none'},{transform:to}],{duration:260,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'});
  a.onfinish=()=>{close();a.cancel();stage.style.transform='';$('#bg').style.opacity=1;$('#view').classList.remove('clean')};
}
$('#close').onclick=dismiss;
const tapOn=e=>{
  const p=list[cur],now=Date.now();
  if(p.type.startsWith('video')){return $('#view').classList.toggle('clean')}
  if(now-lastTap<280){clearTimeout(tapT);lastTap=0;const m=stage.firstChild;m.style.transition='transform .25s';setTimeout(()=>m.style.transition='',260);if(scale>1){scale=1;px=py=0;paintZoom()}else{zoomTo(e.clientX,e.clientY,fillZoom(),1,0,0);laterSharp()}$('#view').classList.toggle('clean',scale>1);return}
  lastTap=now;tapT=setTimeout(()=>$('#view').classList.toggle('clean'),290);
};
stg.onpointerdown=e=>{
  settle();if(e.isPrimary)ptr.clear();stg.setPointerCapture(e.pointerId);ptr.set(e.pointerId,e);const a=[...ptr.values()],two=a.length>1;
  G={x:e.clientX,y:e.clientY,px,py,scale,two,d:two?gap(a):0,m:two?mid(a):null,axis:'',tr:[[e.clientX,e.clientY,e.timeStamp]]};if(two){dropSides();stage.style.transform=''}
};
stg.onpointermove=e=>{
  if(!G||!ptr.has(e.pointerId))return;ptr.set(e.pointerId,e);const a=[...ptr.values()],dx=e.clientX-G.x,dy=e.clientY-G.y;
  if(a.length>1){const c=mid(a);lift();return zoomTo(c.x,c.y,Math.max(.8,Math.min(6,G.scale*gap(a)/G.d)),G.scale,G.px+c.x-G.m.x,G.py+c.y-G.m.y)}
  if(G.two)return;G.tr.push([e.clientX,e.clientY,e.timeStamp]);if(G.tr.length>5)G.tr.shift();
  if(scale>1){px=G.px+dx;py=G.py+dy;lift();bound();return paintZoom()}
  if(!G.axis){if(Math.hypot(dx,dy)<6)return;G.axis=Math.abs(dx)>Math.abs(dy)?'x':'y';if(G.axis==='x')addNb()}
  if(G.axis==='x')stage.style.transform=`translate3d(${list[cur+(dx<0?1:-1)]?dx:dx/3}px,0,0)`;
  else{stage.style.transform=`translate3d(${dx}px,${dy}px,0) scale(${1-Math.max(0,dy)/1600})`;$('#bg').style.opacity=1-Math.max(0,dy)/400}
};
stg.onpointerup=e=>{
  downAt=null;if(!ptr.delete(e.pointerId)||ptr.size)return;const s=G;G=null;if(!s||cur<0)return;
  if(s.two)return endZoom();
  const dx=e.clientX-s.x,dy=e.clientY-s.y,a=s.tr[0],dt=e.timeStamp-a[2]||1,vx=(e.clientX-a[0])/dt,vy=(e.clientY-a[1])/dt;
  if(!s.axis&&Math.hypot(dx,dy)<8)return tapOn(e);
  if(scale>1){endZoom();return coast(vx,vy)}
  if(s.axis==='x'){const d=dx<0?1:-1,has=!!list[cur+d],go=has&&(Math.abs(dx)>innerWidth*.22||Math.abs(vx)>.3&&vx*dx>0);slideTo(has?dx:dx/3,go?d:0,Math.abs(vx))}
  else if(dy>110||vy>.5&&dy>30)dismiss();
  else{stage.style.transform='';$('#bg').style.opacity=1;if(dy<-70){$('#sheet').hidden=false;exif(list[cur])}}
};
stg.onpointercancel=e=>{ptr.delete(e.pointerId);downAt=G=null;stage.style.transform='';$('#bg').style.opacity=1;dropSides()};
;
let zoomFrame=0,sharpT=0,liftT=0;
function paintZoom(){zoomFrame||=requestAnimationFrame(()=>{zoomFrame=0;const m=stage.firstChild;if(m)m.style.transform=`translate3d(${px}px,${py}px,0) scale(${scale})`})}
function bound(){const m=stage.firstChild,r=m.naturalWidth/m.naturalHeight||1,w=Math.min(innerWidth,innerHeight*r),x=Math.max(0,(w*scale-innerWidth)/2),y=Math.max(0,(w/r*scale-innerHeight)/2);px=Math.max(-x,Math.min(x,px));py=Math.max(-y,Math.min(y,py))}
function zoomTo(x,y,to,from,ox,oy){const cx=x-innerWidth/2,cy=y-innerHeight/2;scale=to;px=cx-(cx-ox)*to/from;py=cy-(cy-oy)*to/from;bound();paintZoom()}
function lift(){clearTimeout(liftT);const m=stage.firstChild;if(m.style.willChange!=='transform')m.style.willChange='transform'}
function laterSharp(){clearTimeout(sharpT);sharpT=setTimeout(()=>G?laterSharp():sharpen(),400)}
function endZoom(){
  const m=stage.firstChild;
  if(scale<1.15||scale>5){const to=scale<1.15?1:5;m.style.transition='transform .22s';px*=to/scale;py*=to/scale;scale=to;if(to===1)px=py=0;bound();paintZoom();setTimeout(()=>m.style.transition='',240)}
  $('#view').classList.toggle('clean',scale>1);liftT=setTimeout(()=>m.style.willChange='',300);laterSharp();
}

;const EASE='cubic-bezier(.22,1,.36,1)';
function fillZoom(){const m=stage.firstChild,k=m.naturalWidth/m.naturalHeight||1,w=Math.min(innerWidth,innerHeight*k);return Math.max(2,Math.min(4,innerWidth/w,9)*1,Math.min(4,innerHeight/(w/k)))}
const up20=stg.onpointerup;stg.onpointerup=e=>{const s=G;if(s&&!s.two&&s.scale>1){const m=stage.firstChild,k=m.naturalWidth/m.naturalHeight||1,edge=Math.max(0,(Math.min(innerWidth,innerHeight*k)*s.scale-innerWidth)/2)-2,dx=e.clientX-s.x,d=dx<0?1:-1;
  if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(e.clientY-s.y)&&(d>0?s.px<=-edge:s.px>=edge)&&list[cur+d]){ptr.delete(e.pointerId);G=downAt=null;return open(cur+d)}}up20(e)};
$('#scroll').ontouchend=()=>{if(!pinch||ratio===1)return;const k=ratio,old=cols;pinch=0;ratio=1;$('#grid').style.transform='';if(k>1.2)density(-1);else if(k<.83)density(1);$('#grid').getAnimations().forEach(a=>a.cancel());$('#grid').animate([{transform:`scale(${k*cols/old})`},{transform:'none'}],{duration:300,easing:EASE})};
const pill=el('div');pill.id='pill';pill.className='glass';document.body.append(pill);
$('#scroll').addEventListener('scroll',()=>{const y=$('#scroll').scrollTop-$('#grid').offsetTop,w=rows.find(w=>w.items&&w.y+w.h>y);if(!w||y<40)return;pill.textContent=month(w.items[0].date);pill.classList.add('on');clearTimeout(pill.t);pill.t=setTimeout(()=>pill.classList.remove('on'),900)},{passive:true});
let cardUrls=[];const r20=refresh;refresh=()=>{r20();const c=$('#cards');cardUrls.forEach(u=>URL.revokeObjectURL(u));cardUrls=[];const big=tab==='lib'&&group!=='a'&&group!=='d'&&!selecting&&!folder;c.classList.toggle('big',big);if(!big)return;
  const g=new Map;for(const p of list){const k=group==='y'?String(new Date(p.date).getFullYear()):month(p.date);(g.get(k)||g.set(k,[]).get(k)).push(p)}
  c.replaceChildren(...[...g].map(([k,items])=>{const p=items.find(p=>p.type.startsWith('image'))||items[0],i=new Image,b=el('button','',()=>{group=group==='y'?'m':'a';document.querySelectorAll('#seg button').forEach(x=>x.classList.toggle('on',x.dataset.g===group));refresh();if(group==='a'){const w=rows.find(w=>w.items?.some(x=>x.id===items[0].id));if(w){$('#scroll').scrollTop=$('#grid').offsetTop+w.y;draw()}}});
    if(p.type.startsWith('image')){i.src=URL.createObjectURL(disp(p));cardUrls.push(i.src)}else show(i,p.id);b.append(i,el('span',k));return b}));list=[];layout(false)};
const open20=open;open=function(i,from,scrub){open20(i,from,scrub);if(!from||cur<0)return;const p=list[cur],m=stage.firstChild;if(!p.type.startsWith('image')||!p.w)return;
  stage.getAnimations().forEach(a=>a.cancel());const b=from.getBoundingClientRect(),W=innerWidth,H=innerHeight,k=p.w/p.h,w=Math.min(W,H*k),h=w/k,z=Math.max(b.width/w,b.height/h);
  m.animate([{transform:`translate(${b.x+b.width/2-W/2}px,${b.y+b.height/2-H/2}px) scale(${z})`,clipPath:`inset(${(H-b.height/z)/2}px ${(W-b.width/z)/2}px)`},{transform:'none',clipPath:'inset(0px 0px)'}],{duration:330,easing:EASE})};
let sorting=false;async function autoAlbums(){if(sorting)return;sorting=true;for(const p of all.filter(p=>p.doc===undefined&&p.type.startsWith('image')&&!p.hidden)){const t=await req(store('thumbnails').get(p.id));if(!t)continue;const m=await createImageBitmap(t.blob),c=mk(32,32),x=c.getContext('2d');x.drawImage(m,0,0,32,32);m.close();const d=x.getImageData(0,0,32,32).data;let n=0;for(let i=0;i<d.length;i+=4){const a=Math.max(d[i],d[i+1],d[i+2]);if(a>110&&a-Math.min(d[i],d[i+1],d[i+2])<50)n++}
  const tag=/screenshot/i.test(p.name)?'Screenshots':n>620?'Documents':'';if(tag&&!p.albums.includes(tag))p.albums.push(tag);p.doc=!!tag;await save(p)}sorting=false}
const a20=add;add=async f=>{await a20(f);try{await autoAlbums()}catch{sorting=false}refresh()};setTimeout(autoAlbums,4000);
function tiltUI(box,dial,e,mode,geo,mark){let t=box.querySelector('.tilt');if(!t){t=el('div');t.className='tilt';for(const[k,n]of[['tv','Vertical'],['th','Horizontal']]){const l=el('label',n),i=el('input');i.type='range';i.min=-40;i.max=40;i.dataset.k=k;i.oninput=()=>{e[k]=+i.value;geo()};i.onchange=mark;l.append(i);t.append(l)}dial.after(t)}t.hidden=mode!=='Crop';t.querySelectorAll('input').forEach(i=>i.value=e[i.dataset.k]||0)}
const geom20=geom;geom=(img,e,max,boxed)=>{let c=geom20(img,e,max,boxed);for(const[v,flat]of[[e.tv,true],[e.th,false]]){if(!v)continue;const o=mk(c.width,c.height),x=o.getContext('2d'),n=flat?c.height:c.width,k=v/100;for(let j=0;j<n;j++){const f=1+Math.abs(k)/2+k*(j/n-.5);flat?x.drawImage(c,0,j,c.width,1,c.width*(1-f)/2,j,c.width*f,1):x.drawImage(c,j,0,1,c.height,j,c.height*(1-f)/2,1,c.height*f)}c=o}return c};
let copied=null;const info20=el('button','Copy edits',()=>{const p=list[cur];if(!p.edit)return note('This photo has no edits');copied=structuredClone(p.edit);delete copied.box;delete copied.marks;delete copied.fix;delete copied.focus;note('Edits copied. Select photos, then Paste edits.')});$('#sheet').append(info20);
async function applyOut(p,out){p.out=out;p.preview=(await shrink(out,1600)).blob;p.pk=ver(p);await save(p);await rethumb(p)}
const paste=el('button','Paste edits',async()=>{if(!copied)return note('Copy edits from a photo first');const items=all.filter(p=>picked.has(p.id)&&p.type.startsWith('image'));note('Applying edits…');const gl=painter();
  for(const p of items){const e=structuredClone(copied);if(p.edit?.marks)e.marks=p.edit.marks;const out=await renderOut(p,e);if(out){p.edit=e;await applyOut(p,out)}}gl.free();done()});paste.dataset.a='paste';
const batch20=$('#batch').onclick;$('#batch').append(paste);$('#batch').onclick=e=>e.target.dataset.a==='paste'?0:batch20(e);
const mark20=el('button','✎',async()=>{const p=list[cur];if(!p.type.startsWith('image'))return note('Markup is for photos');const src=await createImageBitmap(p.out||p.view||p.blob),k=Math.min(1,4096/Math.max(src.width,src.height)),base=mk(src.width*k,src.height*k);base.getContext('2d').drawImage(src,0,0,base.width,base.height);src.close();
  const box=el('div'),pic=el('div'),bar=el('div'),cv=mk(base.width,base.height),x=cv.getContext('2d'),strokes=[];box.className='ed';pic.className='pic';bar.className='rail';let color='#ff3b30';cv.style.touchAction='none';
  const paint=()=>{x.drawImage(base,0,0);x.lineCap=x.lineJoin='round';x.lineWidth=cv.width/140;for(const s of strokes){x.strokeStyle=s.c;x.beginPath();s.p.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.stroke()}};
  const at=e=>{const r=cv.getBoundingClientRect();return[(e.clientX-r.x)*cv.width/r.width,(e.clientY-r.y)*cv.height/r.height]};let s=null;
  cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);strokes.push(s={c:color,p:[at(e)]})};cv.onpointermove=e=>{if(s){s.p.push(at(e));paint()}};cv.onpointerup=cv.onpointercancel=()=>s=null;
  box.cancel=()=>box.remove();bar.append(el('button','Cancel',box.cancel),...['#ff3b30','#ffd60a','#34c759','#0a84ff','#000000','#ffffff'].map(c=>{const b=el('button','●',()=>color=c);b.style.cssText=`color:${c};font-size:30px;text-shadow:0 0 2px #888`;return b}),el('button','Undo',()=>{strokes.pop();paint()}),el('button','Done',async()=>{if(strokes.length){await applyOut(p,await new Promise(y=>cv.toBlob(y,'image/jpeg',.92)));refresh();open(list.indexOf(p))}box.remove()}));
  paint();pic.append(cv);box.append(pic,bar);document.body.append(box)});$('.bot').insertBefore(mark20,$('#vfav'));
const play20=play;play=(t,items)=>{play20(t,items);const box=$('.full:not(.vp)'),a=new Audio,f=el('input');a.loop=true;f.type='file';f.accept='audio/*';f.onchange=()=>{a.src=URL.createObjectURL(f.files[0]);a.play()};box.querySelector('.bar').append(el('button','Music',()=>f.click()));new MutationObserver((_,o)=>{if(!box.isConnected){a.pause();URL.revokeObjectURL(a.src);o.disconnect()}}).observe(document.body,{childList:true})};
const pin20=checkPin,rand=()=>crypto.getRandomValues(new Uint8Array(32));checkPin=async()=>{const id=pref('bio');
  if(id){try{await navigator.credentials.get({publicKey:{challenge:rand(),allowCredentials:[{type:'public-key',id:new Uint8Array(id)}],userVerification:'required'}});return true}catch{}}
  const ok=await pin20();if(ok&&!id&&await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable()&&await ask('Unlock Hidden with fingerprint next time?'))try{const c=await navigator.credentials.create({publicKey:{challenge:rand(),rp:{name:'Photos'},user:{id:rand(),name:'me',displayName:'me'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required'}}});pref('bio',[...new Uint8Array(c.rawId)])}catch{note('Fingerprint was not set up')}return ok};
$('#menu').append(el('button','Read text in photos',async()=>{if(!await ask('This downloads an outside text reader. Continue?'))return;try{if(!window.Tesseract)await new Promise((y,n)=>{const s=el('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js';s.onload=y;s.onerror=n;document.head.append(s)});const w=await Tesseract.createWorker('eng');let n=0;const todo=all.filter(p=>p.type.startsWith('image')&&!p.hidden&&!p.tags.includes('text:'));
  for(const p of todo){note(`Reading ${++n} of ${todo.length}`);const t=(await w.recognize(disp(p))).data.text.replace(/\s+/g,' ').slice(0,2000);p.tags+=' text: '+t;await save(p)}await w.terminate();note('Done. Search for a word.')}catch{note('Text reader could not load')}}));
;
const RATIO={'1:1':1,'4:3':4/3,'3:4':.75,'3:2':1.5,'2:3':2/3,'16:9':16/9,'9:16':9/16,'5:4':1.25,'4:5':.8};
function persp(c,e){for(const[v,flat]of[[e.tv,true],[e.th,false]]){if(!v)continue;const o=mk(c.width,c.height),x=o.getContext('2d'),n=flat?c.height:c.width,k=v/100;for(let j=0;j<n;j++){const f=1+Math.abs(k)/2+k*(j/n-.5);flat?x.drawImage(c,0,j,c.width,1,c.width*(1-f)/2,j,c.width*f,1):x.drawImage(c,j,0,1,c.height,j,c.height*(1-f)/2,1,c.height*f)}c=o}return c}
geom=(img,e,max,boxed=true)=>{
  const turn=e.rot%2,W=turn?img.height:img.width,H=turn?img.width:img.height,a=(e.angle||0)*Math.PI/180,C=Math.abs(Math.cos(a)),S=Math.abs(Math.sin(a)),cover=Math.max((W*C+H*S)/W,(W*S+H*C)/H),k=Math.min(1,max/Math.max(W,H));
  let c=mk(Math.round(W*k),Math.round(H*k));const x=c.getContext('2d');x.translate(c.width/2,c.height/2);x.rotate(a);x.scale((e.fx?-1:1)*k*cover,(e.fy?-1:1)*k*cover);x.rotate(e.rot*Math.PI/2);x.drawImage(img,-img.width/2,-img.height/2);c=persp(c,e);
  let w=c.width,h=c.height;const q=RATIO[e.crop]||w/h;if(w/h>q)w=h*q;else h=w/q;w*=1-(e.zoom||0)/100;h*=1-(e.zoom||0)/100;
  let X=(c.width-w)/2,Y=(c.height-h)/2;const b=boxed&&e.box;if(b){X+=b.x*w;Y+=b.y*h;w*=b.w;h*=b.h}
  const o=mk(Math.max(1,Math.round(w)),Math.max(1,Math.round(h)));o.getContext('2d').drawImage(c,X,Y,w,h,0,0,o.width,o.height);return o;
};
function level(c){const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,W=c.width,L=i=>d[i]+d[i+1]+d[i+2],hist=new Float32Array(61);
  for(let y=1;y<c.height-1;y++)for(let x=1;x<W-1;x++){const i=(y*W+x)*4,u=i-W*4,n=i+W*4,gx=L(u+4)+2*L(i+4)+L(n+4)-L(u-4)-2*L(i-4)-L(n-4),gy=L(n-4)+2*L(n)+L(n+4)-L(u-4)-2*L(u)-L(u+4),m=Math.hypot(gx,gy);if(m<240)continue;const t=(Math.atan2(gy,gx)*180/Math.PI%90+135)%90-45;if(Math.abs(t)<=15)hist[Math.round((t+15)*2)]+=m}
  let n=30;hist.forEach((v,i)=>{if(v>hist[n])n=i});let q=0,w=0;for(let j=Math.max(0,n-2);j<=Math.min(60,n+2);j++){q+=j*hist[j];w+=hist[j]}return w?Math.round((15-q/w/2)*2)/2:0}
function inkOn(cv,marks,b){b||={x:0,y:0,w:1,h:1};const x=cv.getContext('2d'),unit=cv.width/b.w;
  for(const m of marks||[]){const pts=m.p.map(([u,v])=>[(u-b.x)/b.w*cv.width,(v-b.y)/b.h*cv.height]),a=pts[0],z=pts.at(-1);x.save();x.strokeStyle=x.fillStyle=m.c;x.lineWidth=m.w*unit;x.lineCap=x.lineJoin='round';if(m.t==='Marker'){x.globalAlpha=.35;x.lineWidth*=4}x.beginPath();
    if(m.t==='Text'){x.font=`600 ${m.w*unit*7}px sans-serif`;x.fillText(m.s,...a)}else if(m.t==='Box')x.rect(a[0],a[1],z[0]-a[0],z[1]-a[1]);else if(m.t==='Oval')x.ellipse((a[0]+z[0])/2,(a[1]+z[1])/2,Math.abs(z[0]-a[0])/2,Math.abs(z[1]-a[1])/2,0,0,7);
    else{pts.forEach((q,i)=>i?x.lineTo(...q):x.moveTo(...q));if(m.t==='Arrow'){const g=Math.atan2(z[1]-a[1],z[0]-a[0]);for(const s of[-.5,.5]){x.moveTo(...z);x.lineTo(z[0]-x.lineWidth*4*Math.cos(g+s),z[1]-x.lineWidth*4*Math.sin(g+s))}}}
    x.stroke();x.restore()}}
async function keepExif(orig,out){try{
  const h=new Uint8Array(await orig.slice(0,262144).arrayBuffer()),v=new DataView(h.buffer);if(v.getUint16(0)!==0xffd8)return out;
  let o=2;while(v.getUint16(o)!==0xffe1||v.getUint32(o+4)!==0x45786966){if(v.getUint8(o)!==255)return out;o+=2+v.getUint16(o+2)}
  const t=o+10,le=v.getUint16(t)===0x4949,u16=a=>v.getUint16(a,le),u32=a=>v.getUint32(a,le),d=t+u32(t+4),n=u16(d);for(let i=0;i<n;i++)if(u16(d+2+i*12)===274)v.setUint16(d+10+i*12,1,le);
  const next=u32(d+2+n*12);if(next){v.setUint32(d+2+n*12,0,le);let at=0,len=0;for(let i=0;i<u16(t+next);i++){const q=t+next+2+i*12;if(u16(q)===513)at=u32(q+8);if(u16(q)===514)len=u32(q+8)}if(at)h.fill(0,t+at,t+at+len)}
  return new Blob([out.slice(0,2),h.slice(o,o+2+v.getUint16(o+2)),out.slice(2)],{type:'image/jpeg'})}catch{return out}}
async function renderOut(p,e){const gl=painter();try{for(const max of[8192,4096])try{const b=e.box||{w:1,h:1},big=await createImageBitmap(p.view||p.blob),g=geom(big,e,max/Math.max(b.w,b.h));big.close();heal(g,e.fix,e.box);gl.map(g);gl.focus(local(e));const o=await tiles(gl,g,values(e),Math.max(1,g.width/Math.round(Math.min(innerWidth,600)*Math.min(devicePixelRatio,2.6))));inkOn(o,e.marks,e.box);if(gl.lost())throw 0;const out=await new Promise(y=>o.toBlob(y,'image/jpeg',.92));if(out)return await keepExif(p.blob,out)}catch{}}finally{gl.free()}}
function cropBox(pic,cv,e,on,mark){
  pic.querySelector('.box')?.remove();if(!on)return;const d=el('div'),b={...(e.box||{x:0,y:0,w:1,h:1})},lim=(v,a,c)=>Math.max(a,Math.min(c,v));d.className='box';
  const place=()=>{const r=cv.getBoundingClientRect(),o=pic.getBoundingClientRect();Object.assign(d.style,{left:r.x-o.x+b.x*r.width+'px',top:r.y-o.y+b.y*r.height+'px',width:b.w*r.width+'px',height:b.h*r.height+'px'})};
  const drag=(node,fn)=>node.onpointerdown=ev=>{ev.stopPropagation();node.setPointerCapture(ev.pointerId);const s={...b},r=cv.getBoundingClientRect();node.onpointermove=m=>{fn(s,(m.clientX-ev.clientX)/r.width,(m.clientY-ev.clientY)/r.height);e.box={...b};place()};node.onpointerup=node.onpointercancel=()=>{node.onpointermove=null;mark()}};
  drag(d,(s,x,y)=>{b.x=lim(s.x+x,0,1-s.w);b.y=lim(s.y+y,0,1-s.h)});
  for(const[cx,cy]of[[0,0],[1,0],[0,1],[1,1]]){const h=el('b');h.style.cssText=`${cx?'right':'left'}:-4px;${cy?'bottom':'top'}:-4px;border-${cx?'left':'right'}:0;border-${cy?'top':'bottom'}:0`;
    drag(h,(s,x,y)=>{const mw=cx?1-s.x:s.x+s.w,mh=cy?1-s.y:s.y+s.h;let w=lim(s.w+(cx?x:-x),.15,mw),t=lim(s.h+(cy?y:-y),.15,mh);if(e.crop!=='Free')w=t=Math.min(Math.max(w,t),mw,mh);Object.assign(b,{x:cx?s.x:s.x+s.w-w,y:cy?s.y:s.y+s.h-t,w,h:t})});d.append(h)}
  pic.append(d);requestAnimationFrame(place)}
const ICONS=['M4 20L15 9M15 3v3M21 9h-3M20 4l-2 2','M12 3a9 9 0 100 18 9 9 0 000-18M7 9h4M9 7v4M13 16h4','M12 4a8 8 0 100 16zM12 4a8 8 0 010 16','M12 8a4 4 0 100 8 4 4 0 000-8M12 2v2M12 20v2M2 12h2M20 12h2','M12 3a9 9 0 100 18 9 9 0 000-18M6 18L18 6','M12 3a9 9 0 100 18zM12 3a9 9 0 010 18','M12 9a3 3 0 100 6 3 3 0 000-6M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2','M12 3a9 9 0 100 18 9 9 0 000-18M12 9a3 3 0 100 6 3 3 0 000-6','M12 3l6 8a7 7 0 11-12 0z','M3 12l4-6 5 12 5-12 4 6','M10 4h4v10a4 4 0 11-4 0z','M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11M12 3v17','M12 4l9 16H3z','M3 19L9 8l4 7 3-4 5 8z','M5 6v.01M12 6v.01M19 6v.01M8 12v.01M16 12v.01M5 18v.01M12 18v.01M19 18v.01','M3 5h18v14H3zM12 8a4 4 0 100 8 4 4 0 000-8','M12 8a4 4 0 100 8 4 4 0 000-8M4 4v.01M20 4v.01M4 20v.01M20 20v.01M12 3v.01M12 21v.01M3 12v.01M21 12v.01'];
const svg=d=>`<svg class="i" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
async function editor(start){
  if($('.veil')||$('.ed'))return;const p=list[cur];editSecret=!!p.hidden;
  const veil=el('div'),ghost=new Image;veil.className='veil';ghost.src=$('#stage img')?.src||'';veil.append(ghost);document.body.append(veil);await saving;
  const base=!p.out&&p.preview?await createImageBitmap(p.preview):await createImageBitmap((await shrink(p.view||p.blob,1600)).blob);
  const e={v:{},off:{},rot:0,crop:'Free',look:'Original',amount:100,angle:0,marks:[],fix:[],...structuredClone(p.edit||{})};if(e.auto===true)e.auto=null;
  const div=c=>{const x=el('div');x.className=c;return x},box=div('ed'),head=div('h'),pic=div('pic'),label=div('lbl'),rail=div('rail'),dial=ruler(),tabs=div('t'),gl=sharedPainter(),ink=el('canvas');dial.type='range';ink.className='ink';
  const hist=[JSON.stringify(e)];let at=0,mode=start,key='Auto',ck='angle',tool='Pen',color='#ff3b30',size=6,looks=null,frame=0,zk=1,zx=0,zy=0;
  const zoomed=()=>gl.cv.style.transform=ink.style.transform=`translate(${zx}px,${zy}px) scale(${zk})`;
  const overlay=()=>{if(ink.width!==gl.cv.width||ink.height!==gl.cv.height){ink.width=gl.cv.width;ink.height=gl.cv.height}else ink.getContext('2d').clearRect(0,0,ink.width,ink.height);if(mode!=='Crop')inkOn(ink,e.marks,e.box);if(live?.t==='fix')inkOn(ink,[{t:'Marker',c:'#fff',w:live.w/2,p:live.p}],e.box);requestAnimationFrame(()=>Object.assign(ink.style,{left:gl.cv.offsetLeft+'px',top:gl.cv.offsetTop+'px',width:gl.cv.offsetWidth+'px',height:gl.cv.offsetHeight+'px'}))};
  const P=Math.round(Math.min(innerWidth,600)*Math.min(devicePixelRatio,2.6));let draft=false,pf=0,rawNow=false,shown='',a0=null;const cache=new Map;
  const paint=raw=>{rawNow=raw;pf||=requestAnimationFrame(()=>{pf=0;gl.focus(local(e));gl.draw(rawNow?new Array(16).fill(0):values(e))})},fit=()=>{const r=pic.getBoundingClientRect(),k=Math.min(r.width/gl.cv.width,r.height/gl.cv.height);gl.cv.style.width=gl.cv.width*k+'px';gl.cv.style.height=gl.cv.height*k+'px'},
    geo=()=>{const b=mode!=='Crop'?e.box:null,key=JSON.stringify([e.rot,e.fx,e.fy,e.angle,e.tv,e.th,e.crop,b,e.zoom,draft]);let f=cache.get(key);
      if(!f||JSON.stringify(e.fix.slice(0,f.n))!==f.fx){if(cache.size>3)cache.clear();f={g:geom(base,e,draft?P/2:P,mode!=='Crop'),n:0,fx:'[]'};cache.set(key,f)}
      if(e.fix.length>f.n){heal(f.g,e.fix.slice(f.n),b);f.n=e.fix.length;f.fx=JSON.stringify(e.fix)}
      if(shown!==key+f.fx){shown=key+f.fx;gl.map(f.g);gl.load(f.g,undefined,draft?.5:1)}fit();zoomed();paint();overlay()};
  const undo=el('button','↶',()=>jump(-1)),redo=el('button','↷',()=>jump(1)),sync=()=>{if(!undo.firstElementChild){undo.innerHTML=svg('M9 5L4 10l5 5M4 10h11a5 5 0 010 10h-3');redo.innerHTML=svg('M15 5l5 5-5 5M20 10H9a5 5 0 000 10h3')}undo.disabled=!at;redo.disabled=at>=hist.length-1};
  const mark=()=>{const s=JSON.stringify(e);if(s===hist[at])return;hist.splice(++at,Infinity,s);sync()};
  const jump=d=>{if(!hist[at+d])return;at+=d;for(const k in e)delete e[k];Object.assign(e,JSON.parse(hist[at]));looks=null;geo();show();sync()};
  const chip=(name,inner,on,fn,dim)=>{const b=el('button','',fn),i=el('i');i.innerHTML=inner;b.className=on?'on':'';b.style.opacity=dim?.35:1;b.append(i,el('span',name));return b};
  const enhance=()=>{const c=geom(base,e,200),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,l=[];for(let i=0;i<d.length;i+=4)l.push((d[i]*.299+d[i+1]*.587+d[i+2]*.114)/255);l.sort((a,b)=>a-b);const q=x=>l[x*(l.length-1)|0],m=x=>Math.round(Math.max(-35,Math.min(35,x)));
    e.auto={Exposure:m((.52-q(.5))*50),Contrast:m((.8-q(.98)+q(.02))*40),Highlights:m((.9-q(.98))*40),Shadows:m((.25-q(.2))*90),Vibrance:12,Sharpness:10,Warmth:cast(d,2,0,.16),Tint:cast(d,1,-1,.25)};e.autoAmount=100};
  const setup=()=>mode==='Adjust'?(key==='Auto'?[0,100,e.autoAmount??100,'Auto strength']:[['Sharpness','Definition','Noise Reduction','Vignette','Background Blur'].includes(key)?0:-100,100,e.v[key]||0,key]):mode==='Filters'?[0,100,e.amount??100,e.look]:mode==='Crop'?[ck==='angle'?-45:-40,ck==='angle'?45:40,e[ck]||0,{angle:'Straighten',tv:'Vertical',th:'Horizontal'}[ck]]:[2,30,size,mode==='Clean Up'?'Brush size':tool+' thickness'];
  const show=()=>{const[min,max,val,name]=setup(),left=rail.scrollLeft;dial.min=min;dial.max=max;dial.value=val;label.textContent=`${name} ${val}`;
    dial.style.visibility=mode==='Adjust'&&key==='Auto'&&!e.auto||mode==='Filters'&&e.look==='Original'?'hidden':'visible';
    if(mode==='Adjust')rail.replaceChildren(...ADJ.map((n,j)=>chip(n,!e.off[n]&&e.v[n]||svg(ICONS[j]),n===key,()=>{if(n==='Auto'){if(e.auto&&key==='Auto')e.auto=null;else if(!e.auto)enhance()}else if(n===key&&e.v[n])e.off[n]=!e.off[n];key=n;paint();mark();show()},e.off[n])));
    if(mode==='Filters'){if(!looks){const t0=geom(base,{...e,crop:'1:1',box:null},96);looks=Object.keys(LOOKS).map(n=>{const c=mk(t0.width,t0.height),v=LOOKS[n],k=x=>(v[x]||0)/100,w=k('Warmth');c.getContext('2d').drawImage(t0,0,0);c.style.cssText=`width:56px;height:56px;border-radius:8px;filter:saturate(${1+k('Saturation')}) contrast(${1+k('Contrast')*.7}) brightness(${1+k('Brightness')*.4}) sepia(${Math.max(0,w)*.8}) hue-rotate(${Math.max(0,-w)*40}deg)`;return c})}
      rail.replaceChildren(...Object.keys(LOOKS).map((n,j)=>{const b=chip(n,'',e.look===n,()=>{e.look=n;e.amount=100;paint();mark();show()});b.firstChild.replaceWith(looks[j]);return b}))}
    if(mode==='Crop'){const act=f=>()=>{f();looks=null;geo();mark();show()},reshape=f=>act(()=>{f();delete e.box});
      rail.replaceChildren(...[['angle','Straighten'],['tv','Vertical'],['th','Horizontal']].map(([k,n])=>chip(n,e[k]||svg(ICONS[4]),ck===k,()=>{ck=k;show()})),chip('Auto level','⌁',0,act(()=>{const was=e.angle||0;e.angle=level(geom(base,{...e,angle:0,box:null},900));ck='angle';if(e.angle===was)note('Already level')})),chip('Rotate','↻',0,reshape(()=>{turnMarks(e,!e.fx!==!e.fy?1:0);e.rot=(e.rot+1)%4})),chip('Flip','⇆',e.fx,act(()=>{turnMarks(e,2);e.fx=!e.fx})),chip('Flip V','⇅',e.fy,act(()=>{turnMarks(e,3);e.fy=!e.fy})),chip('Reset','⟲',0,reshape(()=>{e.angle=e.tv=e.th=0;e.crop='Free'})),...['Free','Original',...Object.keys(RATIO)].map(n=>chip(n,'▢',e.crop===n,reshape(()=>e.crop=n))))}
    if(mode==='Markup')rail.replaceChildren(chip('Clear all','✕',0,()=>{e.marks=[];overlay();mark()}),...[['Pen','✎'],['Marker','▮'],['Line','╱'],['Arrow','➚'],['Box','▭'],['Oval','◯'],['Text','T'],['Eraser','⌫']].map(([n,g])=>chip(n,g,tool===n,()=>{tool=n;show()})),...['#ff3b30','#ffd60a','#34c759','#0a84ff','#000000','#ffffff'].map(c=>{const b=chip('','',color===c,()=>{color=c;show()});b.firstChild.style.background=c;return b}));
    if(mode==='Clean Up')rail.replaceChildren(chip('Clear drawings','✕',0,()=>{e.marks=[];overlay();mark()}),chip('Undo last','↶',0,()=>{e.fix.pop();geo();mark();show()}),el('span','Paint over what you want gone'));rail.classList.toggle('snap',mode==='Adjust');rail.scrollLeft=left;if(mode==='Adjust'){rings(rail,e);quiet2=Date.now()+600;rail.children[ADJ.indexOf(key)].scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'})}[...tabs.children].forEach(b=>b.className=b.textContent===mode?'on':'');cropBox(pic,gl.cv,e,mode==='Crop',mark)};
  dial.oninput=()=>{let x=+dial.value;if(mode!=='Markup'&&dial.min<0&&Math.abs(x)<=3){if(x&&setup()[2])navigator.vibrate?.(8);x=0;dial.value=0}
    if(mode==='Adjust'){if(key==='Auto')e.autoAmount=x;else{e.v[key]=x;e.off[key]=false;rail.children[ADJ.indexOf(key)].firstChild.innerHTML=x||svg(ICONS[ADJ.indexOf(key)])}paint();rings(rail,e)}else if(mode==='Filters'){e.amount=x;paint()}else if(mode==='Crop'){e[ck]=x;if(a0!==null){const w=gl.cv.offsetWidth,h=gl.cv.offsetHeight,cover=t=>{const c=Math.abs(Math.cos(t*Math.PI/180)),n=Math.abs(Math.sin(t*Math.PI/180));return Math.max((w*c+h*n)/w,(w*n+h*c)/h)};gl.cv.style.transform=`rotate(${x-a0}deg) scale(${Math.max(cover(x-a0),cover(x)/cover(a0))})`}else frame||=requestAnimationFrame(()=>{frame=0;geo()})}else{size=x;brush()}label.textContent=`${setup()[3]} ${x}`};
  dial.onchange=()=>{if(mode==='Crop')looks=null;mark()};
  dial.onstart=()=>{a0=mode==='Crop'&&ck==='angle'?e.angle:null;if(a0===null&&mode!=='Markup'&&mode!=='Clean Up'){draft=true;geo()}};dial.onend=()=>{if(draft||a0!==null){draft=false;a0=null;geo()}};
  let ax=0,ay=0,quiet2=0;const centre=()=>{const m=mid([...pts.values()]),o=pic.getBoundingClientRect();return[m.x-o.x-o.width/2,m.y-o.y-o.height/2]};
  rail.onscroll=()=>{if(mode!=='Adjust'||Date.now()<quiet2)return;const o=rail.getBoundingClientRect(),cx=o.x+o.width/2,all2=[...rail.children];let n=0,best=1e9;all2.forEach((b,i)=>{const r=b.getBoundingClientRect(),x=Math.abs(r.x+r.width/2-cx);if(x<best){best=x;n=i}});if(ADJ[n]===key)return;key=ADJ[n];navigator.vibrate?.(5);all2.forEach((b,i)=>b.className=i===n?'on':'');const[min,max,val,name]=setup();dial.min=min;dial.max=max;dial.value=val;label.textContent=`${name} ${val}`;dial.style.visibility=key==='Auto'&&!e.auto?'hidden':'visible'};
  const pts=new Map;let live=null,d0=0,k0=1,last=null;
  const uv=ev=>{const r=ink.getBoundingClientRect(),b=e.box||{x:0,y:0,w:1,h:1};return[b.x+(ev.clientX-r.x)/r.width*b.w,b.y+(ev.clientY-r.y)/r.height*b.h]};
  const erase=([u,v],R=.015)=>{const f=e.box||{w:1,h:1},ar=ink.height*f.w/(ink.width*f.h),n=e.marks.length;e.marks=e.marks.filter(m=>!hit(m,u,v,R,ar));if(e.marks.length<n)overlay();return e.marks.length<n};
  const brush=()=>{let d=pic.querySelector('.dot');if(!d){d=el('div');d.className='dot';pic.append(d)}const w=(mode==='Clean Up'?size/200:size/1000)*gl.cv.offsetWidth/(e.box?.w||1);d.style.width=d.style.height=Math.max(3,w)+'px';clearTimeout(d.t);d.t=setTimeout(()=>d.remove(),900)};
  pic.onpointerdown=async ev=>{pic.setPointerCapture(ev.pointerId);pts.set(ev.pointerId,ev);last=ev;if(mode==='Crop')return;
    if(pts.size===2){if(live?.p&&live.t!=='fix'){e.marks.pop();overlay()}live=null;d0=gap([...pts.values()]);k0=zk;const[cx,cy]=centre();ax=cx-zx;ay=cy-zy;paint();return}
    if(mode==='Clean Up'){const q=uv(ev);live={t:'fix',w:size/400,p:[q],inked:erase(q,size/400)};overlay();return}
    if(mode==='Adjust'&&key==='Background Blur'){e.focus=uv(ev);paint();return}
    if(mode!=='Markup'){if(zk===1){paint(true);label.textContent='Original';ink.style.opacity=0}return}
    const q=uv(ev);if(tool==='Eraser'){live='erase';return erase(q)}
    if(tool==='Text'){const near=e.marks.find(m=>m.t==='Text'&&Math.hypot(m.p[0][0]-q[0],m.p[0][1]-q[1])<.08);if(near){live={move:near};return}pts.delete(ev.pointerId);const s=await ask('Add text',{input:true});if(s){e.marks.push({t:'Text',c:color,w:size/1000,p:[q],s});overlay();mark()}return}
    live={t:tool,c:color,w:size/1000,p:[q]};e.marks.push(live)};
  pic.onpointermove=ev=>{if(!pts.has(ev.pointerId))return;pts.set(ev.pointerId,ev);
    if(pts.size===2){const[cx,cy]=centre();zk=Math.max(1,Math.min(5,k0*gap([...pts.values()])/d0));zx=cx-ax*zk/k0;zy=cy-ay*zk/k0;if(zk===1)zx=zy=0;return zoomed()}
    if(live==='erase')return erase(uv(ev));if(live?.move){live.move.p=[uv(ev)];return overlay()}
    if(live){if(live.t==='Pen'||live.t==='Marker'||live.t==='fix')live.p.push(uv(ev));else live.p[1]=uv(ev);if(live.t==='fix'&&erase(uv(ev),live.w))live.inked=true;return overlay()}
    if(zk>1&&mode!=='Crop'){zx+=ev.clientX-last.clientX;zy+=ev.clientY-last.clientY;last=ev;zoomed()}};
  pic.onpointerup=pic.onpointercancel=ev=>{pts.delete(ev.pointerId);if(pts.size||mode==='Crop')return;if(live?.t==='fix'){if(live.inked)note('Drawing removed');else{e.fix.push({w:live.w,p:live.p});live=null;geo()}}live=null;overlay();ink.style.opacity=1;paint();mark();const t=setup();label.textContent=`${t[3]} ${t[2]}`};
  const end=()=>{base.close();cache.clear();gl.cv.style.cssText='';box.remove()};box.end=end;
  box.cancel=async()=>{if(!at||await ask('Discard your changes?'))end()};
  const after=()=>{end();refresh();open(list.indexOf(p))};
  const done=el('button','Done',async()=>{if(!at)return end();draft=false;mode='Adjust';geo();gl.draw(values(e));const c=mk(gl.cv.width,gl.cv.height);c.getContext('2d').drawImage(gl.cv,0,0);inkOn(c,e.marks,e.box);
    const quick=await new Promise(y=>c.toBlob(y,'image/jpeg',.9)),m=stage.firstChild;if(m)m.src=URL.createObjectURL(quick);end();saveEdit(p,e)});done.className='ok';
  const revert=el('button','Revert',async()=>{if(!await ask('Revert to original?'))return;delete p.edit;delete p.out;delete p.preview;await save(p);await rethumb(p);after()});revert.disabled=!p.edit&&!p.out;
  head.append(el('button','Cancel',()=>box.cancel()),undo,redo,revert,done);
  tabs.append(...['Adjust','Filters','Crop','Markup','Clean Up'].map(n=>el('button',n,()=>{mode=n;zk=1;zx=zy=0;zoomed();geo();show()})));
  pic.append(gl.cv,ink);box.append(head,pic,label,rail,dial,tabs);document.body.append(box);geo();show();sync();veil.remove();
}
$('#vedit').onclick=()=>editor('Adjust');mark20.onclick=()=>list[cur].type.startsWith('image')?editor('Markup'):note('Markup is for photos');
;
$('#menu').append(el('button','Speed check',async()=>{
  const wait=t=>new Promise(y=>setTimeout(y,t)),img=list.findIndex(p=>p.type.startsWith('image'));if(img<0||list.length<2)return note('Add some photos first');
  const run=async step=>{const f=[];let l=performance.now();for(let i=0;i<90;i++){step(i);await new Promise(requestAnimationFrame);const n=performance.now();f.push(n-l);l=n}const avg=f.reduce((a,b)=>a+b)/f.length;f.sort((a,b)=>a-b);return`${Math.round(1000/avg)} fps, slow frame ${Math.round(f[85])} ms`};
  note('Testing, do not touch');const s=$('#scroll'),y=s.scrollTop,scroll=await run(i=>s.scrollTop+=i<45?40:-40);s.scrollTop=y;
  open(img);await wait(1500);const swipe=await run(i=>{if(i%30===0)addNb();stage.style.transform=`translate3d(${-(i%30)*13}px,0,0)`;if(i%30===29){dropSides();stage.style.transform='';open(cur+(list[cur+1]?1:-1))}});
  open(img);await wait(1500);const zoom=await run(i=>{scale=1+(i<45?i:90-i)/20;paintZoom()});scale=1;px=py=0;paintZoom();
  await editor('Adjust');await wait(800);const box=$('.ed'),d=box.querySelector('.ruler');box.querySelector('.rail button:nth-child(2)').click();d.dispatchEvent(new Event('pointerdown'));
  const edit=await run(i=>{d.value=i%40+5;d.dispatchEvent(new Event('input'))});box.end();close();
  ask(`Speed check, version 31\n${list.length} items\nScroll: ${scroll}\nSwipe: ${swipe}\nZoom: ${zoom}\nEdit: ${edit}`);$('.dlg .row2 button').hidden=true;
}));
;
function ruler(){
  const d=el('div'),t=el('div');d.className='ruler';d.append(t);let min=0,max=100,val=0,timer=0,live=false;
  const place=()=>{t.style.width=`calc(100% + ${(max-min)*7}px)`;t.style.backgroundSize=`${(max-min)*7+1}px 12px`;d.scrollLeft=(val-min)*7};
  Object.defineProperties(d,{min:{get:()=>min,set:x=>min=+x},max:{get:()=>max,set:x=>max=+x},value:{get:()=>val,set:x=>{val=+x;if(!live)place()}}});
  d.onscroll=()=>{const x=Math.max(min,Math.min(max,Math.round(d.scrollLeft/7+min)));if(!live&&x===val)return;clearTimeout(timer);
    if(x!==val){if(!live){live=true;d.onstart?.()}val=x;d.oninput?.()}
    timer=setTimeout(()=>{if(!live)return;live=false;place();d.onend?.();d.onchange?.()},160)};
  return d;
}
function rings(rail,e){[...rail.children].forEach((b,i)=>{const n=ADJ[i],v=n==='Auto'?(e.auto?e.autoAmount:0):e.off[n]?0:Math.abs(e.v[n]||0);b.firstChild.classList.add('ring');b.firstChild.style.setProperty('--v',v)})}
function cast(d,a,b,k){let s=0;for(let i=0;i<d.length;i+=4)s+=b<0?d[i+a]-(d[i]+d[i+2])/2:d[i+a]-d[i+b];return Math.round(Math.max(-15,Math.min(15,s/(d.length/4)*k*10/1.6)))}
let saving=Promise.resolve();
function saveEdit(p,e){
  note('Saving…');
  saving=saving.then(async()=>{const out=await renderOut(p,e);if(!out)throw 0;if(!all.includes(p))return;p.edit=e;await applyOut(p,out);refresh();note('Saved')}).catch(()=>ask('The edit was not saved. Storage may be full. Your original is unchanged.'));
}
addEventListener('beforeunload',e=>{if($('.ed'))e.preventDefault()});

;function turnMarks(e,t){const f=[([u,v])=>[1-v,u],([u,v])=>[v,1-u],([u,v])=>[1-u,v],([u,v])=>[u,1-v]][t];e.marks=(e.marks||[]).map(m=>({...m,p:m.p.map(f)}));e.fix=(e.fix||[]).map(m=>({...m,p:m.p.map(f)}));const b=e.box;if(b&&t===2)e.box={...b,x:1-b.x-b.w};if(b&&t===3)e.box={...b,y:1-b.y-b.h}}
;
function local(e){const f=e.focus||[.5,.5],b=e.box||{x:0,y:0,w:1,h:1};return[(f[0]-b.x)/b.w,(f[1]-b.y)/b.h]}
function heal(cv,fix,b){
  if(!fix?.length)return;b||={x:0,y:0,w:1,h:1};const x=cv.getContext('2d'),W=cv.width,H=cv.height;
  for(const s of fix){
    const pts=s.p.map(([u,v])=>[(u-b.x)/b.w*W,(v-b.y)/b.h*H]),r=s.w*W/b.w,xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
    const L=Math.max(0,Math.floor(Math.min(...xs)-r-5)),T=Math.max(0,Math.floor(Math.min(...ys)-r-5)),w=Math.min(W,Math.ceil(Math.max(...xs)+r+5))-L,h=Math.min(H,Math.ceil(Math.max(...ys)+r+5))-T;if(w<3||h<3)continue;
    const mc=mk(w,h),m=mc.getContext('2d');m.lineWidth=r*2;m.lineCap=m.lineJoin='round';m.beginPath();pts.forEach(([p,q],i)=>i?m.lineTo(p-L,q-T):m.moveTo(p-L,q-T));m.lineTo(pts.at(-1)[0]-L+.1,pts.at(-1)[1]-T);m.stroke();
    const M=m.getImageData(0,0,w,h).data,inside=(i,j)=>i>=0&&j>=0&&i<w&&j<h&&M[(j*w+i)*4+3]>40;
    const X=Math.max(0,L-w*2),Y=Math.max(0,T-h*2),RW=Math.min(W,L+w*3)-X,RH=Math.min(H,T+h*3)-Y,img=x.getImageData(X,Y,RW,RH),d=img.data,at=(i,j)=>((T-Y+j)*RW+L-X+i)*4;
    const ring=[],hole=[];for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(inside(i,j))hole.push([i,j]);else if((i+j)%2===0&&(inside(i+3,j)||inside(i-3,j)||inside(i,j+3)||inside(i,j-3)))ring.push([i,j]);
    let best=null,score=Infinity;
    for(const k of[1,1.4,1.9])for(let a=0;a<16;a++){
      const ox=Math.round(Math.cos(a*Math.PI/8)*w*k),oy=Math.round(Math.sin(a*Math.PI/8)*h*k);if(L+ox<0||T+oy<0||L+ox+w>W||T+oy+h>H||hole.some((p,n)=>n%7===0&&inside(p[0]+ox,p[1]+oy)))continue;
      const sum=[0,0,0],sq=[0,0,0];for(const[i,j]of ring){const p=at(i,j),q=at(i+ox,j+oy);for(let c=0;c<3;c++){const v=d[p+c]-d[q+c];sum[c]+=v;sq[c]+=v*v}}
      const n=ring.length||1,shift=sum.map(v=>v/n),sc=sq.reduce((t,v,c)=>t+v/n-shift[c]**2*.7,0);if(sc<score){score=sc;best={ox,oy,shift}}
    }
    if(!best){const lum=q=>d[q]+d[q+1]+d[q+2],edge=ring.map(([i,j])=>[i,j,at(i,j)]),mid=edge.map(r=>lum(r[2])).sort((a,b)=>a-b)[edge.length>>1],good=edge.filter(r=>Math.abs(lum(r[2])-mid)<45),step=Math.max(1,good.length/48|0),S=good.filter((_,n)=>n%step===0).map(([i,j,p])=>[i,j,d[p],d[p+1],d[p+2]]);if(!S.length)continue;
      const mean=[2,3,4].map(c=>S.reduce((t,r)=>t+r[c],0)/S.length);
      for(const[i,j]of hole){let sum=0;const v=[0,0,0];for(const r of S){const k=1/(((r[0]-i)**2+(r[1]-j)**2)**2+1);sum+=k;for(let c=0;c<3;c++)v[c]+=k*r[c+2]}const t=S[Math.random()*S.length|0],p=at(i,j);for(let c=0;c<3;c++)d[p+c]=v[c]/sum+(t[c+2]-mean[c])*.6}
      x.putImageData(img,X,Y);continue}const src=d.slice();for(const[i,j]of hole){const p=at(i,j),q=at(i+best.ox,j+best.oy);for(let c=0;c<3;c++)d[p+c]=src[q+c]+best.shift[c]}x.putImageData(img,X,Y);
  }
}
;
let glOne=null;
function sharedPainter(){if(!glOne||glOne.lost())glOne=painter();return glOne}
setTimeout(()=>{if($('.ed'))return;const g=sharedPainter(),c=mk(4,4);c.getContext('2d');g.map(c);g.load(c);g.draw(new Array(16).fill(0))},3500);
;
const IC={fav:'M12 20S4 15 4 9a4 4 0 018-2 4 4 0 018 2c0 6-8 11-8 11z',album:'M4 7h16v13H4zM7 4h10M12 10v7M8.500 13.500h7',share:'M12 3v12M8 7l4-4 4 4M6 11v9h12v-9',save:'M12 3v12M8 11l4 4 4-4M5 20h14',del:'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',hide:'M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6zM4 4l16 16',dup:'M8 8h12v12H8zM4 16V4h12',all:'M4 12l5 5L20 6',paste:'M9 4h6v3H9zM7 5H5v16h14V5h-2',
  Videos:'M3 6h12v12H3zM15 10l6-3v10l-6-3',Hidden:'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4','Recently Deleted':'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',Screenshots:'M7 2h10v20H7zM11 19h2',Documents:'M6 3h9l4 4v14H6zM9 12h7M9 16h7',play:'M7 4l13 8-13 8z',pause:'M7 5v14M17 5v14',off:'M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6',on:'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M19 6a8 8 0 010 12',full:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'};
let lastTab='';
const r28=refresh;refresh=()=>{
  r28();const c=$('#cards');document.querySelectorAll('#batch button').forEach(b=>{if(!b.querySelector('svg'))b.innerHTML=svg(IC[b.dataset.a])+`<span>${b.textContent}</span>`});
  c.classList.remove('chips');
  if(tab==='col'&&!folder){const util=[],mine=[];for(const b of[...c.querySelectorAll('button')]){const n=b.querySelector('span').textContent;if(IC[n]){b.classList.add('util');b.querySelector('img')?.remove();b.insertAdjacentHTML('afterbegin',svg(IC[n]));util.push(b)}else mine.push(b)}c.replaceChildren(el('h3','My Albums'),...mine,el('h3','Utilities'),...util)}
  if(tab==='find'&&!$('#q').value.trim()){const live=all.filter(p=>!p.deletedAt&&!p.hidden),words=new Set(['Videos','Favorites','Screenshots','Documents',...[...live].sort((a,b)=>b.date-a.date).map(p=>month(p.date)).slice(0,400),...live.flatMap(p=>p.albums)]);
    c.classList.add('chips');c.replaceChildren(el('h3','Suggestions'),...[...words].slice(0,14).map(w=>el('button',w,()=>{$('#q').value=w==='Videos'?'video':w==='Favorites'?'favorite':w;refresh()})));list=[];layout(false);$('#empty').hidden=true}
  
  if(lastTab!==tab+folder){lastTab=tab+folder;$('#scroll').animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:240,easing:EASE})}
};
const bar28=el('div');bar28.id='thumbar';document.body.append(bar28);let grab=false,barT=0;
const placeBar=()=>{const s=$('#scroll'),max=s.scrollHeight-s.clientHeight;if(max<s.clientHeight*2)return;bar28.style.transform=`translateY(${120+(s.clientHeight-300)*s.scrollTop/max}px)`;bar28.classList.add('on');clearTimeout(barT);barT=setTimeout(()=>grab||bar28.classList.remove('on'),1200)};
$('#scroll').addEventListener('scroll',placeBar,{passive:true});
bar28.onpointerdown=e=>{grab=true;bar28.setPointerCapture(e.pointerId)};bar28.onpointerup=bar28.onpointercancel=()=>{grab=false;placeBar()};
bar28.onpointermove=e=>{if(!grab)return;const s=$('#scroll');s.scrollTop=Math.max(0,Math.min(1,(e.clientY-140)/(s.clientHeight-300)))*(s.scrollHeight-s.clientHeight)};
let spot=null;const ts28=sc.ontouchstart;
sc.ontouchstart=e=>{ts28(e);if(e.touches.length!==2)return;const[a,b]=e.touches,x=(a.clientX+b.clientX)/2,y=(a.clientY+b.clientY)/2;spot={x,y,id:document.elementFromPoint(x,y)?.closest('.tile')?.dataset.id};$('#grid').style.transformOrigin=`${x}px ${y-$('#grid').getBoundingClientRect().top}px`};
sc.ontouchmove=e=>{if(!pinch||e.touches.length!==2)return;ratio=Math.max(.55,Math.min(1.9,gap(e.touches)/pinch));$('#grid').style.transform=`scale(${ratio})`};
sc.ontouchend=()=>{if(!pinch||ratio===1||!spot)return;const k=ratio,old=cols,g=$('#grid');pinch=0;ratio=1;g.style.transform='';if(k>1.2)density(-1);else if(k<.83)density(1);g.getAnimations().forEach(a=>a.cancel());
  const w=rows.find(w=>w.items?.some(x=>x.id===spot.id));if(w&&old!==cols){sc.scrollTop+=g.getBoundingClientRect().top+w.y+w.size/2-spot.y;draw()}
  g.style.transformOrigin=`${spot.x}px ${spot.y-g.getBoundingClientRect().top}px`;g.animate([{transform:`scale(${k*cols/old})`},{transform:'none'}],{duration:320,easing:EASE})};

const vbar=el('div'),vpp=el('button'),vmute=el('button'),vfull=el('button'),frames=el('div'),head28=el('i'),shots=new Map;vbar.id='vbar';vbar.hidden=true;frames.append(head28);vbar.append(vpp,frames,vmute,vfull);$('#view').append(vbar);
vfull.innerHTML=svg(IC.full);vfull.onclick=()=>player(cur);let shown28='',raf28=0;
const tick28=()=>{if(vbar.hidden||cur<0)return;const v=inline,key=(v&&!v.paused?'pause':'play')+(v&&!v.muted?'on':'off');if(key!==shown28){shown28=key;vpp.innerHTML=svg(IC[v&&!v.paused?'pause':'play']);vmute.innerHTML=svg(IC[v&&!v.muted?'on':'off'])}
  if(v?.duration)head28.style.transform=`translateX(${v.currentTime/v.duration*(frames.clientWidth-3)}px)`;raf28=requestAnimationFrame(tick28)};
vpp.onclick=()=>inline?(inline.paused?inline.play():inline.pause()):playInline(list[cur]);
vmute.onclick=()=>{if(inline){inline.muted=!inline.muted;inline.play()}};
const scrub=e=>{if(!inline?.duration)return;const r=frames.getBoundingClientRect();inline.pause();inline.currentTime=Math.max(0,Math.min(1,(e.clientX-r.x)/r.width))*inline.duration};
frames.onpointerdown=e=>{frames.setPointerCapture(e.pointerId);scrub(e)};frames.onpointermove=e=>e.buttons&&scrub(e);
async function strip28(p){
  let set=shots.get(p.id);
  if(!set){set=[];const v=document.createElement('video'),u=URL.createObjectURL(p.blob),ev=n=>new Promise((y,no)=>{v['on'+n]=y;v.onerror=no;setTimeout(no,4000)});
    try{v.muted=true;v.preload='auto';const a=ev('loadeddata');v.src=u;await a;for(let i=0;i<8&&cur>=0&&list[cur]===p;i++){const s=ev('seeked');v.currentTime=(isFinite(v.duration)?v.duration:1)*(i+.5)/8;await s;const c=mk(48,48),m=Math.min(v.videoWidth,v.videoHeight);c.getContext('2d').drawImage(v,(v.videoWidth-m)/2,(v.videoHeight-m)/2,m,m,0,0,48,48);set.push(c)}}catch{}finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(u)}
    if(set.length===8){shots.set(p.id,set);if(shots.size>6)shots.delete(shots.keys().next().value)}}
  if(cur>=0&&list[cur]===p)frames.replaceChildren(...set,head28);
}
const o28=open;open=function(i,from,scrub2){o28(i,from,scrub2);if(cur<0)return;const p=list[cur],v=p.type.startsWith('video');vbar.hidden=!v;strip.hidden=v;if(v){frames.replaceChildren(head28);shown28='';cancelAnimationFrame(raf28);raf28=requestAnimationFrame(tick28);setTimeout(()=>cur>=0&&list[cur]===p&&!$('.vp')&&strip28(p),600)}};
refresh();

;mark20.innerHTML=svg('M4 20l4-1 11-11-3-3L5 16zM14 7l3 3');

;function hit(m,u,v,R,ar){const P=[u,v*ar],p=m.p.map(([x,y])=>[x,y*ar]),a=p[0],z=p.at(-1),tol=R+m.w*(m.t==='Marker'?2:.5);
  if(m.t==='Text'){const h=m.w*7;return u>a[0]-R&&u<a[0]+h*.6*m.s.length+R&&P[1]>a[1]-h-R&&P[1]<a[1]+R}
  const q=m.t==='Box'?[a,[z[0],a[1]],z,[a[0],z[1]],a]:m.t==='Oval'?Array.from({length:33},(_,i)=>[(a[0]+z[0])/2+Math.abs(z[0]-a[0])/2*Math.cos(i*Math.PI/16),(a[1]+z[1])/2+Math.abs(z[1]-a[1])/2*Math.sin(i*Math.PI/16)]):m.t==='Line'||m.t==='Arrow'?[a,z]:p;
  return q.some((s,i)=>{const t=q[i+1]||s,dx=t[0]-s[0],dy=t[1]-s[1],k=Math.max(0,Math.min(1,((P[0]-s[0])*dx+(P[1]-s[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(P[0]-s[0]-k*dx,P[1]-s[1]-k*dy)<tol})}
