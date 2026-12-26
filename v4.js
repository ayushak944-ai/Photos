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
