const mk=(w,h)=>typeof document==='undefined'?new OffscreenCanvas(w,h):Object.assign(document.createElement('canvas'),{width:w,height:h});
const KEYS=['Exposure','Contrast','Brightness','Saturation','Warmth','Highlights','Shadows','Sharpness','Vignette'];
function draw0(img,e,max){
  const turn=e.rot%2,W=turn?img.height:img.width,H=turn?img.width:img.height,ratio=e.crop==='Original'?W/H:{'1:1':1,'16:9':16/9,'4:3':4/3}[e.crop];
  let cw=W,ch=H;if(W/H>ratio)cw=H*ratio;else ch=W/ratio;
  if(e.zoom){cw*=1-e.zoom/100;ch*=1-e.zoom/100}
  const k=Math.min(1,max/Math.max(cw,ch)),c=mk(Math.round(cw*k),Math.round(ch*k));
  const x=c.getContext('2d',{willReadFrequently:true});x.translate(c.width/2,c.height/2);x.scale((e.fx?-1:1)*k,(e.fy?-1:1)*k);x.rotate(e.rot*Math.PI/2);x.drawImage(img,-img.width/2,-img.height/2);
  const v=n=>(e.v[n]||0)/100,[ex,co,br,sa,wa,hi,sh,sp,vg]=KEYS.map(v);
  if(!KEYS.some(n=>e.v[n]))return c;
  const im=x.getImageData(0,0,c.width,c.height),d=im.data,src=sp?d.slice():d,row=c.width*4,m=2**ex,cf=1+co;
  for(let i=0;i<d.length;i+=4){
    const l=(src[i]*.3+src[i+1]*.59+src[i+2]*.11)/255,tone=(sh*(1-l)**2+hi*l**2)*80;
    let vig=1;if(vg){const a=(i%row)/row-.5,b=(i/row)/c.height-.5;vig=1-vg*(a*a+b*b)*2}
    for(let j=0;j<3;j++){
      let q=src[i+j];if(sp)q+=sp*(4*q-(src[i+j-4]??q)-(src[i+j+4]??q)-(src[i+j-row]??q)-(src[i+j+row]??q));
      q=l*255+(q-l*255)*(1+sa);q=(q*m-128)*cf+128+br*100+tone+(j===0?wa*40:j===2?-wa*40:0);d[i+j]=q*vig;
    }
  }
  x.putImageData(im,0,0);return c;
}

function draw2(img,e,max){
  const b=e.box;if(!b)return draw0(img,e,max);
  const g=draw0(img,{...e,v:{}},Math.min(8192,max/Math.max(b.w,b.h))),c=mk(Math.max(1,Math.round(g.width*b.w)),Math.max(1,Math.round(g.height*b.h)));
  c.getContext('2d').drawImage(g,b.x*g.width,b.y*g.height,c.width,c.height,0,0,c.width,c.height);
  return draw0(c,{v:e.v,rot:0,crop:'Original'},max);
}
let bmId,bm;
async function work({id,blob,e,max,type,quality}){
  let b=id&&id===bmId?bm:await createImageBitmap(blob);
  if(id&&id!==bmId){bm?.close();bm=b;bmId=id}
  let c;if(e)c=draw2(b,e,max);else{c=mk(320,Math.max(1,Math.round(320*b.height/b.width)));c.getContext('2d').drawImage(b,0,0,c.width,c.height)}
  const out=c.convertToBlob?await c.convertToBlob({type,quality}):await new Promise(y=>c.toBlob(y,type,quality));
  const r={blob:out,w:b.width,h:b.height};if(!id)b.close();return r;
}
async function readExif(file){
  const v=new DataView(await file.slice(0,/hei[cf]/.test(file.type)?file.size:524288).arrayBuffer()),out={};
  try{
    let o=0;while(!(v.getUint32(o)===0x45786966&&v.getUint16(o+4)===0))o++;
    const t=o+6,le=v.getUint16(t)===0x4949,u16=a=>v.getUint16(a,le),u32=a=>v.getUint32(a,le);
    const names={271:'Make',272:'Model',33434:'Exposure',33437:'Aperture',34855:'ISO',36867:'Taken',37386:'Focal length'};
    const read=d=>{for(let i=0,n=u16(d);i<n;i++){
      const a=d+2+i*12,tag=u16(a),type=u16(a+2),count=u32(a+4);
      if(tag===34665){read(t+u32(a+8));continue}if(!names[tag])continue;
      if(type===2){const s=count>4?t+u32(a+8):a+8;out[names[tag]]=String.fromCharCode(...new Uint8Array(v.buffer,s,count-1))}
      else if(type===3)out[names[tag]]=u16(a+8);
      else if(type===5){const s=t+u32(a+8),x=u32(s)/u32(s+4);out[names[tag]]=tag===33434&&x<1?`1/${Math.round(1/x)} s`:tag===33437?'f/'+x.toFixed(1):tag===37386?x.toFixed(1)+' mm':x+' s'}
    }};
    read(t+u32(t+4));
    const q=out.Taken?.match(/\d+/g);if(q&&+q[0]>1900)out.date=new Date(q[0],q[1]-1,q[2],q[3],q[4],q[5]).getTime();
  }catch{}
  return out;
}
if(typeof document==='undefined')onmessage=async({data})=>{try{postMessage({n:data.n,...await work(data)})}catch(x){postMessage({n:data.n,error:String(x)})}};
