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
