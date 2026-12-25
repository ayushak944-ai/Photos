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
