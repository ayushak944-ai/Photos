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
