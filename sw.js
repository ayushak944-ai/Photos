const C='photos-v28',F=['./','index.html','styles.css','app.js','render.js','player.html','manifest.json','icon.svg','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>Promise.allSettled(F.map(u=>c.add(new Request(u,{cache:'reload'}))))))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.pathname.endsWith('/sw.js')||![location.host,'cdn.jsdelivr.net','fonts.googleapis.com','fonts.gstatic.com'].includes(u.host))return;
  const own=u.host===location.host,put=r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(e.request,c))}return r};
  e.respondWith(caches.open(C).then(c=>c.match(e.request,{ignoreSearch:own})).then(hit=>{
    if(hit&&!own)return hit;
    const net=fetch(e.request,own?{cache:'no-cache'}:{}).then(put);
    if(!hit)return net;e.waitUntil(net.catch(()=>{}));return hit;
  }));
});
