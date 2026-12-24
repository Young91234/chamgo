'use strict';
// 그림 참고첩: 내 드롭박스 앱 폴더의 그림을 받아 보여 준다. 읽기만 하고, 드롭박스에 아무것도 쓰지 않는다.
// 앱 폴더에는 list.json(목록)과 묶음(.bin, webp 그림을 이어 붙인 것)이 있다. 이 파일에는 그림도 인물 이름도 없다.
const APP_KEY='9svz3covfd58cuf';       // 드롭박스 앱 키(비밀 아님)
const $=i=>document.getElementById(i), esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'), now=()=>Date.now();
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}}, put_=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const KIND={s:'스탠딩',f:'표정',c:'컷씬 얼굴'};
const FLAG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4h12l-3 4.5 3 4.5H6z"/></svg>';
const PC=matchMedia('(min-width:820px) and (min-height:480px)');

/* ---------- 드롭박스 ---------- */
// 근거: developers.dropbox.com/oauth-guide (PKCE, 돌아올 주소 없이 코드를 보여 주는 방식), HTTP API files/download
let X=get('cg_dbx',{});
const SAY={off:'인터넷이 없어 받지 못했습니다. 받아 둔 그림은 볼 수 있습니다.',auth:'드롭박스 연결이 끊겼습니다. 다시 연결해 주세요.',scope:'드롭박스 앱의 권한이 모자랍니다. 권한 탭에서 files.content.read를 켠 뒤 다시 연결해 주세요.',
  gone:'드롭박스에 그림이 없습니다. PC에서 그림을 넣었는지 확인해 주세요.',mix:'그림이 드롭박스에 올라가는 중입니다. 조금 뒤 다시 받아 주세요.',busy:'드롭박스가 잠시 받지 않습니다. 조금 뒤 다시 해 주세요.'};
const fail=(kind,d)=>Object.assign(new Error(d||kind),{kind});
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const sha=b=>crypto.subtle.digest('SHA-256',b);
async function ask4(form){       // 연결 코드나 갱신 표를 짧은 열쇠로 바꾼다
  let r;try{r=await fetch('https://api.dropboxapi.com/oauth2/token',{method:'POST',body:new URLSearchParams({...form,client_id:APP_KEY})})}catch{throw fail('off')}
  const j=await r.json().catch(()=>({}));if(r.ok)return j;throw fail(r.status===429||r.status>=500?'busy':'auth',String(j.error_description||j.error||''));
}
let asking;       // 여러 묶음을 함께 받을 때도 열쇠는 한 번만 바꾼다
async function token(){
  if(X.at&&X.exp>now()+60000)return X.at;
  return asking??=ask4({grant_type:'refresh_token',refresh_token:X.refresh}).then(j=>{X.at=j.access_token;X.exp=now()+j.expires_in*1000;put_('cg_dbx',X);return X.at}).finally(()=>asking=null);
}
async function download(path,retry=true){
  if(!X.refresh)throw fail('auth');
  const t=await token();let r;
  try{r=await fetch('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{Authorization:'Bearer '+t,'Dropbox-API-Arg':JSON.stringify({path})}});if(r.ok)return await r.blob()}catch{throw fail('off')}
  const s=await r.text().catch(()=>'');
  if(r.status===401){if(/missing_scope/.test(s))throw fail('scope',s);if(retry){if(X.at===t)X.exp=0;return download(path,false)}throw fail('auth',s)}
  throw fail(r.status===409&&/not_found/.test(s)?'gone':/scope/.test(s)?'scope':'busy',s);
}

/* ---------- 목록과 묶음 ---------- */
// 받은 그림은 이 기기의 'chamgo-data'에 담아 두어 다음부터는 바로 나오고 인터넷이 없어도 보인다
const box=()=>caches.open('chamgo-data'), at=k=>new URL('data/'+k,location.href.split(/[?#]/)[0]).href;
let DB=null, P={}, WHO={}, packs={};
function setDB(j){
  const old=P, was=DB?.files||{};DB=j;P={};WHO={};
  for(const w of j.who){WHO[w.id]=w;for(const k in KIND)for(const [id,name,raw,W,H,off,len] of w[k]){const n=w.id+'-'+k;
    P[id]={id,w:w.id,k,n,name,raw,W,H,off,len,src:old[id]&&was[n]?.h===j.files[n].h?old[id].src:''}}}
  for(const n in packs)if(was[n]?.h!==j.files[n]?.h)delete packs[n];
  S.pins=S.pins.filter(i=>P[i]);if(!WHO[S.w])S.w=j.who[0].id;
  if(V&&!V.p.every(p=>P[p.id]&&p.L.every(i=>P[i])))V=null;
  document.documentElement.style.setProperty('--g',j.bg);
  $('who').innerHTML=j.who.map(w=>`<button data-w="${esc(w.id)}"><i></i>${esc(w.name)}</button>`).join('');
  for(const b of $('who').children)b.firstChild.style.backgroundImage=`url(${WHO[b.dataset.w].face})`;
}
async function refresh(){       // 목록을 새로 받는다. 바뀌었으면 true
  const b=await download('/list.json'), t=await b.text(), j=JSON.parse(t);if(j.v!==1||!j.who?.length)throw fail('mix');
  asked=now();if(DB&&JSON.stringify(DB)===JSON.stringify(j))return false;
  const c=await box();await c.put(at('list'),new Response(t));setDB(j);
  for(const r of await c.keys()){const m=r.url.match(/data\/([^/@]+)@(\w+)$/);if(m&&j.files[m[1]]?.h!==m[2])await c.delete(r)}       // 바뀐 묶음의 옛것
  return true;
}
const load=n=>packs[n]??=grab(n).catch(e=>{delete packs[n];throw e});
async function grab(n,again){
  const f=DB.files[n], c=await box(), key=at(n+'@'+f.h), hit=await c.match(key);let b=hit&&await hit.blob();
  if(!b||b.size!==f.size){
    b=await download('/'+n+'.bin');
    const h=[...new Uint8Array(await sha(await b.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
    if(b.size!==f.size||!h.startsWith(f.h)){if(!again&&await refresh()&&DB.files[n]){home();show();return grab(n,true)}throw fail('mix')}       // 목록이 옛것이면 새 목록으로 한 번 더
    await c.put(key,new Response(b)).catch(()=>{});
  }
  for(const i in P)if(P[i].n===n&&!P[i].src)P[i].src=URL.createObjectURL(b.slice(P[i].off,P[i].off+P[i].len,'image/webp'));
}
let said=0;       // 한 화면의 그림 여러 장이 함께 실패해도 한 번만 알린다
const oops=e=>{if(now()-said<1500)return;said=now();if(!e.kind)console.error(e);const k=SAY[e.kind]?e.kind:'busy';
  k==='auth'||k==='scope'?toast(SAY[k],'연결하기',link):toast(SAY[k],'다시 받기',()=>{said=0;home();shown='';draw()})};
const fill=(img,i)=>{if(P[i].src)img.src=P[i].src;else load(P[i].n).then(()=>{if(img.dataset.id===i&&P[i]?.src)img.src=P[i].src},oops)};

/* ---------- 고르는 화면 ---------- */
let S={w:'',k:'f',tab:0,pins:[],tip2:0,last:'',...get('cg_set',{})}, V=null, picking=false, asked=0;       // V = 보는 칸 {p:[칸…], on:고른 칸}
const save=()=>put_('cg_set',S);
const kind=()=>WHO[S.w][S.k].length?S.k:'s';       // 그 인물에 없는 종류면 스탠딩을 보여 주고, 고른 종류는 다음 인물에서 이어 간다
const list=()=>S.tab?S.pins:WHO[S.w][kind()].map(r=>r[0]);
function home(){
  start();if(!DB)return;
  const L=list(), mine=!!S.tab, k=kind();
  $('bar').hidden=mine;$('head').hidden=!mine||!L.length;$('empty').hidden=!mine||L.length>0;$('pick').hidden=!picking;
  $('cnt').textContent=S.pins.length;
  for(const b of $('who').children){const on=b.dataset.w===S.w;b.setAttribute('aria-pressed',on);
    if(on&&!mine&&$('who').scrollWidth>$('who').clientWidth){const w=$('who'),l=b.offsetLeft-w.offsetLeft;if(l<w.scrollLeft||l+b.offsetWidth>w.scrollLeft+w.clientWidth)w.scrollLeft=l-(w.clientWidth-b.offsetWidth)/2}}
  for(const b of $('nav').children){b.setAttribute('aria-pressed',mine?!b.dataset.k:b.dataset.k===k);b.disabled=!mine&&!!b.dataset.k&&!WHO[S.w][b.dataset.k].length}
  $('grid').className=!mine&&k==='f'?'f3':'f2';
  $('grid').innerHTML=L.map(i=>{const p=P[i],full=WHO[p.w].name+' '+p.name,n=mine?full:p.name;
    return `<div class="cell ${p.k}"><button data-open="${i}" title="${esc(p.k==='f'?p.raw:'')}"><img data-id="${i}" width="${p.W}" height="${p.H}" decoding="async" alt="${esc(full)}"><small>${esc(n)}</small></button><button class="pin" data-pin="${i}" aria-pressed="${S.pins.includes(i)}" aria-label="${esc(n)} 모으기">${FLAG}</button></div>`}).join('');
  for(const m of $('grid').querySelectorAll('img'))fill(m,m.dataset.id);
  mark();
}
const mark=()=>{for(const b of $('grid').querySelectorAll('[data-open]'))b.parentNode.classList.toggle('now',PC.matches&&!!V&&V.p.some(p=>p.id===b.dataset.open))};
const spread=v=>{$('bar').classList.toggle('open',v);$('all').textContent=v?'접기':'모두';$('all').setAttribute('aria-expanded',v)};
$('all').onclick=()=>{spread(!$('bar').classList.contains('open'));home()};
$('who').onclick=e=>{const b=e.target.closest('[data-w]');if(b){S.w=b.dataset.w;save();spread(false);home();$('scroll').scrollTop=0}};
$('nav').onclick=e=>{const b=e.target.closest('[data-k]');if(!b)return;S.tab=b.dataset.k?0:1;if(b.dataset.k)S.k=b.dataset.k;save();home();$('scroll').scrollTop=0};
$('go').onclick=()=>{S.tab=0;save();home()};
$('clear').onclick=()=>{const old=S.pins;S.pins=[];save();home();toast('모두 뺐습니다','되돌리기',()=>{S.pins=old;save();home()})};
$('nopick').onclick=()=>{picking=false;home();show()};
$('grid').onclick=e=>{
  const p=e.target.closest('[data-pin]'), o=e.target.closest('[data-open]');
  if(p)pin(p.dataset.pin);
  else if(o){const q=pane(o.dataset.open,list());
    if(picking){picking=false;V.p[1]=q;V.on=1;home()}
    else if(PC.matches&&V)V.p[V.on]={...q,flip:cur().flip,gray:cur().gray};
    else V={p:[q],on:0};
    enter();show()}
};
function pin(i){
  const n=S.pins.indexOf(i), was=[...S.pins];
  if(n<0)S.pins.push(i);else S.pins.splice(n,1);
  save();
  if(S.tab&&n>=0){home();toast('모은 그림에서 뺐습니다','되돌리기',()=>{S.pins=was;save();home();if(V)tools()})}
  else{for(const b of document.querySelectorAll(`[data-pin="${i}"]`))b.setAttribute('aria-pressed',n<0);$('cnt').textContent=S.pins.length}
  if(V)tools();
}

/* ---------- 보는 화면 ---------- */
const pane=(id,L)=>({id,L:[...L],z:1,x:0,y:0,flip:false,gray:false});
const cur=()=>V.p[V.on];
// 폰의 뒤로 가기로도 목록에 돌아오게 한다
const enter=()=>{if(!PC.matches&&!history.state?.v)try{history.pushState({v:1},'')}catch{}};
const shut=()=>{if(PC.matches)return;V=null;picking=false;$('app').classList.remove('bare');show();home()};
const leave=()=>history.state?.v?history.back():shut();
addEventListener('popstate',()=>{if(V)shut()});
function show(){
  if(!V&&PC.matches&&DB){const p=P[S.last]||P[list()[0]]||Object.values(P)[0];V={p:[pane(p.id,WHO[p.w][p.k].map(r=>r[0]))],on:0}}
  $('view').hidden=!V||picking&&!PC.matches;if(!V)return;
  $('panes').innerHTML=V.p.map((p,i)=>`<div class="pane" data-i="${i}"><img alt=""><div class="name"></div></div>`).join('');
  for(const el of $('panes').children)gesture(el);
  draw();
  if(!S.tip2){S.tip2=1;save();toast(PC.matches?'휠로 확대, 끌어서 옮기기, 화살표 키로 다음 그림':'한 번 톡 치면 그림만, 두 번은 확대')}
}
let shown='';
function strip(){       // 긴 화면에서 그림 아래 남는 자리에 같은 묶음의 그림을 깐다
  const s=$('strip'), p=cur(), L=p.L, w=$('view').clientWidth, h=$('view').clientHeight-$('tools').offsetHeight, c=Math.floor(w/5);
  if(V.p.length>1||L.length<2||PC.matches){s.hidden=true;return}
  s.hidden=false;
  const need=w*Math.max(...L.map(i=>P[i].H/P[i].W)), rows=Math.max(1,Math.min(Math.ceil(L.length/5),Math.floor((h-need)/c)));
  s.className=rows===1?'row':'';s.style.height=rows*c+'px';s.style.setProperty('--c',c+'px');
  if(shown!==L.join()){shown=L.join();
    s.innerHTML=L.map(i=>`<button data-go="${i}" aria-label="${esc(P[i].name)}"><img data-id="${i}" alt=""${P[i].k==='f'&&WHO[P[i].w].mid?` style="transform:scale(1.8);transform-origin:${esc(WHO[P[i].w].mid)}"`:''}></button>`).join('');
    for(const m of s.querySelectorAll('img'))fill(m,m.dataset.id)}
  for(const b of s.children){const on=b.dataset.go===p.id;b.setAttribute('aria-pressed',on);
    if(on){if(rows===1)s.scrollLeft=b.offsetLeft-s.offsetLeft-2*c;else{const t=b.offsetTop-s.offsetTop;if(t<s.scrollTop||t+c>s.scrollTop+rows*c)s.scrollTop=t-c}}}
}
$('strip').onclick=e=>{const b=e.target.closest('[data-go]');if(b){Object.assign(cur(),{id:b.dataset.go,z:1,x:0,y:0});draw()}};
function draw(){
  if(!V||$('view').hidden)return;
  strip();
  const box=$('panes'), W=box.clientWidth, H=box.clientHeight, two=V.p.length>1;
  // 두 장을 놓을 때는 좌우와 위아래 가운데 그림이 더 크게 나오는 쪽을 고른다
  const fit=(p,w,h)=>Math.min(w/P[p.id].W,h/P[p.id].H)**2*P[p.id].W*P[p.id].H;
  const sum=(w,h)=>V.p.reduce((a,p)=>a+fit(p,w,h),0);
  box.className=(two?'two':'')+(two&&sum(W,H/2)>sum(W/2,H)?' col':'');
  V.p.forEach((p,i)=>{const el=box.children[i], q=P[p.id], img=el.firstChild, full=WHO[q.w].name+' '+q.name;
    el.classList.toggle('on',i===V.on);
    if(img.dataset.id!==p.id||!img.getAttribute('src')){img.dataset.id=p.id;img.removeAttribute('src');fill(img,p.id);img.alt=full}
    el.lastChild.innerHTML=`${esc(full)} <span>${p.L.indexOf(p.id)+1}/${p.L.length}</span>`;
    put(el,p)});
  tools();mark();S.last=cur().id;save();
}
function put(el,p){
  const q=P[p.id], w=el.clientWidth, h=el.clientHeight, s=Math.min(w/q.W,h/q.H)*p.z, iw=q.W*s, ih=q.H*s;
  const mx=Math.max(0,(iw-w)/2), my=Math.max(0,(ih-h)/2);
  p.x=Math.max(-mx,Math.min(mx,p.x));p.y=Math.max(-my,Math.min(my,p.y));
  const img=el.firstChild, l=(w-iw)/2+p.x+(p.d||0), t=(h-ih)/2+p.y;
  img.style.width=q.W+'px';img.style.height=q.H+'px';
  img.style.transform=`translate(${p.flip?l+iw:l}px,${t}px) scale(${p.flip?-s:s},${s})`;
  img.style.filter=p.gray?'grayscale(1)':'';
}
function tools(){const p=cur();
  for(const [i,v] of [['flip',p.flip],['gray',p.gray],['two',V.p.length>1],['keep',S.pins.includes(p.id)],['wake',!!lock]])$(i).setAttribute('aria-pressed',v)}
function step(n){const p=cur(), i=p.L.indexOf(p.id)+n;if(i<0||i>=p.L.length)return;Object.assign(p,{id:p.L[i],z:1,x:0,y:0});draw()}
function zoom(el,p,z,cx,cy){z=Math.max(1,Math.min(8,z));const r=z/p.z;p.x=cx-(cx-p.x)*r;p.y=cy-(cy-p.y)*r;p.z=z;put(el,p)}
let one;
function gesture(el){
  const pt=new Map(), p=()=>V.p[+el.dataset.i], mid=e=>{const r=el.getBoundingClientRect();return[e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2]};
  let sx=0,sy=0,moved=false,pinched=false,last=0,gap=0,was=false;
  const span=()=>{const[a,b]=[...pt.values()];return{d:Math.hypot(a[0]-b[0],a[1]-b[1]),x:(a[0]+b[0])/2,y:(a[1]+b[1])/2}};
  el.onpointerdown=e=>{try{el.setPointerCapture(e.pointerId)}catch{}
    if(!pt.size)was=V.on===+el.dataset.i;
    if(V.on!==+el.dataset.i){V.on=+el.dataset.i;for(const c of $('panes').children)c.classList.toggle('on',c===el);tools()}
    pt.set(e.pointerId,mid(e));if(pt.size===1){[sx,sy]=mid(e);moved=pinched=false}else{pinched=true;p().d=0;gap=span().d}};
  el.onpointermove=e=>{if(!pt.has(e.pointerId))return;const o=pt.get(e.pointerId),n=mid(e),q=p();
    if(pt.size===2){const a=span();pt.set(e.pointerId,n);const b=span();q.x+=b.x-a.x;q.y+=b.y-a.y;zoom(el,q,q.z*b.d/(gap||b.d),b.x,b.y);gap=b.d;return}
    pt.set(e.pointerId,n);if(Math.hypot(n[0]-sx,n[1]-sy)>8)moved=true;if(!moved||pinched&&q.z===1)return;
    if(q.z>1){q.x+=n[0]-o[0];q.y+=n[1]-o[1]}else q.d=(n[0]-sx)*.6;put(el,q)};
  el.onpointerup=el.onpointercancel=e=>{if(!pt.has(e.pointerId))return;const n=mid(e),q=p();pt.delete(e.pointerId);if(pt.size)return;
    const dx=n[0]-sx;q.d=0;
    if(e.type==='pointercancel'){put(el,q);return}
    if(!pinched&&moved&&q.z===1&&Math.abs(dx)>45&&Math.abs(dx)>Math.abs(n[1]-sy)){step(dx<0?1:-1);draw();return}
    if(!moved&&!pinched){const t=e.timeStamp;clearTimeout(one);if(t-last<320){last=0;if(q.z>1)Object.assign(q,{z:1,x:0,y:0}),put(el,q);else zoom(el,q,2.6,n[0],n[1]);return}last=t;
      if(was&&!PC.matches)one=setTimeout(()=>{if(V){$('app').classList.toggle('bare');draw()}},330)}
    put(el,q)};
  el.addEventListener('wheel',e=>{e.preventDefault();zoom(el,p(),p().z*Math.exp(-e.deltaY*.0016),...mid(e))},{passive:false});
}
$('list').onclick=leave;
$('flip').onclick=()=>{const p=cur();p.flip=!p.flip;p.x=-p.x;draw()};
$('gray').onclick=()=>{const p=cur();p.gray=!p.gray;draw()};
$('keep').onclick=()=>{const i=cur().id,has=S.pins.includes(i);pin(i);if(!has)toast('모은 그림에 넣었습니다')};
$('two').onclick=()=>{if(V.p.length>1){V.p=[cur()];V.on=0;show()}else{picking=true;$('app').classList.remove('bare');if(!PC.matches)$('view').hidden=true;home()}};
addEventListener('keydown',e=>{
  if(!$('shade').hidden){if(e.key==='Escape')close_();return}
  if(!V||e.ctrlKey||e.metaKey||e.altKey||$('view').hidden)return;
  const go={ArrowRight:()=>step(1),ArrowLeft:()=>step(-1),Escape:()=>picking?$('nopick').click():leave(),KeyF:()=>$('flip').click(),KeyG:()=>$('gray').click(),KeyD:()=>$('two').click(),KeyS:()=>$('keep').click()}[e.code];
  if(go){e.preventDefault();go()}});

/* 화면 안 꺼지게: 브라우저가 막으면 막혔다고 말한다 */
let lock=null, want=false;
async function hold(){try{lock=await navigator.wakeLock.request('screen');lock.addEventListener('release',()=>{lock=null;if(V)tools()});return true}catch{lock=null;return false}}
$('wake').onclick=async()=>{if(lock){want=false;await lock.release();toast('화면이 평소처럼 꺼집니다')}
  else{want=await hold();toast(want?'보는 동안 화면이 안 꺼집니다':'지금은 화면을 계속 켜 둘 수 없습니다. 절전 모드인지 확인해 주세요.')}
  if(V)tools()};

/* ---------- 처음 화면, 연결, 설정 ---------- */
let state='';       // 목록이 아직 없을 때: '' 받는 중, 또는 못 받은 까닭
function start(){
  const s=$('start');s.hidden=!!DB;if(DB)return;
  s.innerHTML='<h1>그림 참고첩</h1>'+(!X.refresh?'<p>드롭박스에 한 번 연결하면 그림이 나옵니다. 이 앱은 자기 폴더 하나만 읽고, 아무것도 고치지 않습니다.</p><button class="big" id="lk">드롭박스 연결하기</button>'
    :state?`<p>${esc(SAY[state]||SAY.busy)}</p><button class="big" id="re">다시 받기</button><button class="big lite" id="lk">드롭박스 다시 연결하기</button>`:'<p>그림 목록을 받고 있습니다.</p>');
  if($('lk'))$('lk').onclick=link;if($('re'))$('re').onclick=()=>{state='';start();first()};
}
async function first(){       // 목록이 없을 때 처음 받기
  try{await refresh();state=''}catch(e){if(!e.kind)console.error(e);state=e.kind||'busy'}
  home();show();
}
const sheet=h=>{$('sheet').innerHTML=h;$('shade').hidden=false}, close_=()=>{$('shade').hidden=true;$('sheet').innerHTML=''};
$('shade').onclick=e=>{if(e.target===$('shade')&&!$('code'))close_()};
async function link(){
  if(!APP_KEY)return toast('드롭박스 앱 키가 아직 없습니다');
  // 드롭박스 화면에 간 사이 폰이 앱을 닫아도 받은 코드가 맞게, 짝이 되는 값을 30분 동안 기억해 둔다
  let v=get('cg_link',{});if(!v.ver||now()-v.at>18e5){v={ver:b64(crypto.getRandomValues(new Uint8Array(48))),at:now()};put_('cg_link',v)}
  const chal=b64(await sha(new TextEncoder().encode(v.ver)));
  const url='https://www.dropbox.com/oauth2/authorize?'+new URLSearchParams({client_id:APP_KEY,response_type:'code',code_challenge:chal,code_challenge_method:'S256',token_access_type:'offline'});
  sheet(`<h2>드롭박스 연결</h2><p>한 번만 하면 됩니다.</p><a class="big" href="${esc(url)}" target="_blank" rel="noopener">드롭박스에서 허용하기</a><p>허용을 누르면 드롭박스가 코드를 보여 줍니다. 복사해서 돌아와 붙여 넣으세요.</p>
    <label for="code">받은 코드</label><input id="code" autocapitalize="off" autocomplete="off" spellcheck="false"><p class="err" id="lerr" hidden></p><button class="big" id="ok">연결하기</button><button class="big lite" id="no">닫기</button>`);
  $('no').onclick=close_;
  $('ok').onclick=async()=>{
    const err=t=>{if($('lerr')){$('lerr').textContent=t;$('lerr').hidden=false;$('ok').disabled=false}}, code=$('code').value.trim();
    if(!code)return err('받은 코드를 붙여 넣어 주세요.');
    $('ok').disabled=true;
    try{
      const j=await ask4({grant_type:'authorization_code',code,code_verifier:v.ver});
      if(j.scope&&!(' '+j.scope+' ').includes(' files.content.read '))throw fail('scope');
      X={refresh:j.refresh_token,at:j.access_token,exp:now()+j.expires_in*1000};put_('cg_dbx',X);localStorage.removeItem('cg_link');navigator.storage?.persist?.().catch(()=>{});
      close_();toast('드롭박스에 연결했습니다');state='';said=0;home();await first();
    }catch(e){if(e.kind!=='off'&&$('code'))$('code').value='';       // 한 번 쓴 코드는 다시 못 쓴다
      err(e.kind==='scope'?SAY.scope:e.kind==='off'?'인터넷 연결을 확인해 주세요.':'코드가 맞지 않거나 시간이 지났습니다. ‘드롭박스에서 허용하기’부터 다시 해 주세요.')}
  };
}
const have=async()=>{const c=await box(), k=new Set((await c.keys()).map(r=>r.url));return Object.keys(DB.files).filter(n=>!k.has(at(n+'@'+DB.files[n].h)))};       // 아직 안 받은 묶음
const mb=L=>(L.reduce((a,n)=>a+DB.files[n].size,0)/1e6).toFixed(1).replace('.0','')+'MB';
$('set').onclick=async()=>{
  const need=await have();
  sheet(`<h2>받아 두기·연결</h2><p>${need.length?'본 그림은 이 기기에 저절로 남습니다. 모두 받아 두면 인터넷이 없어도 볼 수 있습니다.':'그림을 모두 받아 두었습니다. 인터넷이 없어도 볼 수 있습니다.'}</p>${need.length?`<button class="big" id="dl">모두 받아 두기 (${mb(need)})</button>`:''}
    <button class="big lite" id="up">새 그림 있는지 보기</button>${X.refresh?'<button class="big lite" id="un">연결 끊고 받은 그림 지우기</button>':'<button class="big lite" id="lk2">드롭박스 연결하기</button>'}<button class="big lite" id="no">닫기</button>`);
  $('no').onclick=close_;if($('lk2'))$('lk2').onclick=link;
  if($('dl'))$('dl').onclick=async()=>{const b=$('dl'), all=need.length;let done=0;b.disabled=true;b.textContent=`받는 중 0/${all}`;
    const run=async()=>{for(let n;n=need.shift();){await load(n);done++;b.textContent=`받는 중 ${done}/${all}`}};
    try{await Promise.all([run(),run(),run()]);if(b.isConnected)close_();toast('모두 받아 두었습니다')}catch(e){need.length=0;if(b.isConnected)close_();oops(e)}};
  $('up').onclick=async()=>{close_();toast('확인하는 중입니다');try{const n=await refresh();if(n){home();show()}toast(n?'새 그림 목록을 받았습니다':'새 그림이 없습니다')}catch(e){said=0;oops(e)}};
  if($('un'))$('un').onclick=async()=>{sheet('<h2>연결을 끊을까요?</h2><p>이 기기에 받아 둔 그림을 지웁니다. 드롭박스의 그림은 그대로입니다.</p><button class="big" id="yes">연결 끊기</button><button class="big lite" id="no">그만두기</button>');
    $('no').onclick=close_;$('yes').onclick=async()=>{X={};localStorage.removeItem('cg_dbx');await caches.delete('chamgo-data');close_();for(const i in P)if(P[i].src)URL.revokeObjectURL(P[i].src);DB=null;P={};packs={};V=null;shown='';state='';for(const i of ['grid','panes','strip'])$(i).innerHTML='';show();home();toast('연결을 끊었습니다')}};
};

let tt;function toast(s,b,f){const t=$('toast');t.textContent=s;t.hidden=false;clearTimeout(tt);
  if(b){const k=document.createElement('button');k.textContent=b;k.onclick=()=>{t.hidden=true;f()};t.append(k)}
  tt=setTimeout(()=>t.hidden=true,b?6000:2600)}
const sized=new ResizeObserver(()=>draw());sized.observe($('view'));sized.observe($('panes'));
PC.addEventListener('change',()=>{picking=false;$('app').classList.remove('bare');home();show()});
async function check(){       // 켤 때와 다시 돌아왔을 때 새 목록이 있는지 조용히 본다
  if(!X.refresh||!DB||now()-asked<6e5)return;asked=now();
  try{if(await refresh()){picking=false;home();show();toast('새 그림 목록을 받았습니다')}}catch(e){if(e.kind==='auth'||e.kind==='scope')oops(e)}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;if(want)hold().then(()=>V&&tools());check()});

(async()=>{
  try{const r=await(await box()).match(at('list'));if(r)setDB(await r.json())}catch(e){console.error(e);DB=null}
  home();show();
  if(DB)check();else if(X.refresh)first();
  if('serviceWorker' in navigator&&!window.TEST)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
