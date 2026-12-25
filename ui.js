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
  toast.remove();await dates();refresh();if(bad.length)alert('Could not import: '+bad.slice(0,8).join(', '));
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
