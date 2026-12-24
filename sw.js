// 앱 파일을 담아 두어 인터넷이 없어도 열리게 한다. 담아 둔 것을 먼저 보여 주고 뒤에서 새 파일을 받는다(고친 앱은 다음에 켤 때 나온다).
// 그림과 드롭박스 요청은 다루지 않는다. 같은 주소를 쓰는 다른 앱의 저장소는 건드리지 않는다.
const BOX='chamgo-app-1', FILES=['./','app.css','app.js','manifest.webmanifest','icon-192.png','icon-512.png'];
addEventListener('install',e=>{skipWaiting();e.waitUntil(caches.open(BOX).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))))});
addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==BOX&&k.startsWith('chamgo-app-')).map(k=>caches.delete(k)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const key=e.request.mode==='navigate'?'./':e.request;
  const fresh=caches.open(BOX).then(c=>fetch(u.href,{cache:'no-cache'}).then(r=>{if(r.ok)c.put(key,r.clone());return r}));
  e.waitUntil(fresh.catch(()=>{}));
  e.respondWith(caches.open(BOX).then(c=>c.match(key)).then(r=>r||fresh));
});
