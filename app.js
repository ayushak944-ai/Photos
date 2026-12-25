const $=s=>document.querySelector(s),DAY=864e5;
let db,all=[],list=[],rows=[],tab='lib',group='a',folder=null,cols=3,picked=new Set,selecting=false,cur=-1;
const urls=new Map,els=new Map;
const req=r=>new Promise((y,n)=>{r.onsuccess=()=>y(r.result);r.onerror=()=>n(r.error)});
const store=(s,m='readonly')=>db.transaction(s,m).objectStore(s);
const save=p=>req(store('originals','readwrite').put(p));
const month=d=>new Date(d).toLocaleDateString('en',{month:'long',year:'numeric'});

async function init(){
  const o=indexedDB.open('photos',1);
  o.onupgradeneeded=()=>['originals','thumbnails'].forEach(s=>o.result.createObjectStore(s,{keyPath:'id'}));
  db=await req(o);
  all=await req(store('originals').getAll());
  for(const p of all.filter(p=>p.deletedAt&&Date.now()-p.deletedAt>30*DAY))await destroy(p);
  navigator.storage?.persist?.();
  refresh();
}
async function destroy(p){
  await req(store('originals','readwrite').delete(p.id));await req(store('thumbnails','readwrite').delete(p.id));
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
  const m=document.createElement(video?'video':'img');m.src=full;m.draggable=false;if(video){m.controls=true;m.playsInline=true}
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
