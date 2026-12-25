const key='gbp-public-v3'
self.addEventListener('install',e=>e.waitUntil(caches.open(key).then(c=>c.addAll(['./','./index.html','./style.css','./app.js','./office.js','./office.css','./gbp/portrait.png','./gbp/lotus.svg','./gbp/Eczar-Bold.ttf','./gbp/NotoSansDevanagari-Bold.ttf']))))
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==location.origin||e.request.method!=='GET'||!/^\/(gbp\/[^/]+|home.html|index.html|style.css|office.css|office.js|app.js)?$/.test(u.pathname))return;e.respondWith(fetch(e.request).then(r=>{if(r.ok&&!r.redirected){let copy=r.clone();caches.open(key).then(c=>c.put(e.request,copy))}return r}).catch(()=>caches.match(e.request)))})
self.addEventListener('activate',e=>e.waitUntil(caches.delete('gbp-public-v2').then(()=>clients.claim())))
