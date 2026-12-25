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
strip.onscroll=()=>requestAnimationFrame(()=>{if(cur<0)return;film();const i=Math.round(strip.scrollLeft/44);if(Date.now()>quiet&&i!==cur&&list[i])open(i,null,true)});
const baseOpen=open;
open=function(i,from,scrub){
  baseOpen(i,from);if(cur<0)return;
  $('#vedit').hidden=list[cur].type.startsWith('video')||!!list[cur].deletedAt;
  if(!scrub){quiet=Date.now()+200;film();strip.scrollLeft=cur*44;film()}
  exif(list[cur]);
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
