const C='photos-v12',F=['./','index.html','styles.css','app.js','render.js','player.html','manifest.json','icon.svg','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>Promise.allSettled(F.map(u=>c.add(new Request(u,{cache:'reload'}))))))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||![location.host,'cdn.jsdelivr.net'].includes(new URL(e.request.url).host))return;
  const own=new URL(e.request.url).origin===location.origin;
  e.respondWith(own?fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(e.request,c))}return r.ok?r:caches.match(e.request,{ignoreSearch:true}).then(m=>m||r)}).catch(()=>caches.match(e.request,{ignoreSearch:true}))
    :caches.match(e.request).then(m=>m||fetch(e.request).then(r=>{const c=r.clone();caches.open(C).then(x=>x.put(e.request,c));return r})));
});
