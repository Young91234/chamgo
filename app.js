'use strict';
// 그림 참고첩: 내 드롭박스 앱 폴더의 그림을 받아 보여 준다. 읽기만 하고, 드롭박스에 아무것도 쓰지 않는다.
// 앱 폴더에는 list.json(목록)과 묶음(.bin, webp 그림을 이어 붙인 것)이 있다. 이 파일에는 그림도 인물 이름도 없다.
// '내 그림' 폴더에 넣은 그림은 그대로 보여 주고, 거기서 지우면 여기서도 뺀다.
const APP_KEY='9svz3covfd58cuf';       // 드롭박스 앱 키(비밀 아님)
const $=i=>document.getElementById(i), esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'), now=()=>Date.now();
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}}, put_=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const KIND={s:'스탠딩',f:'표정',c:'컷씬 얼굴'};
const FLAG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4h12l-3 4.5 3 4.5H6z"/></svg>';
const PC=matchMedia('(min-width:820px) and (min-height:480px)');

/* ---------- 드롭박스 ---------- */
// 근거: developers.dropbox.com/oauth-guide (PKCE, 돌아올 주소 없이 코드를 보여 주는 방식), HTTP API files/download
let X=get('cg_dbx',{});
const SAY={off:'인터넷이 없어 받지 못했습니다. 받아 둔 그림은 볼 수 있습니다.',auth:'드롭박스 연결이 끊겼습니다. 다시 연결해 주세요.',scope:'드롭박스 앱의 권한이 모자랍니다. 권한 탭에서 files.content.read와 files.metadata.read를 켠 뒤 다시 연결해 주세요.',
  gone:'드롭박스에 그림이 없습니다. PC에서 그림을 넣었는지 확인해 주세요.',mix:'그림이 드롭박스에 올라가는 중입니다. 조금 뒤 다시 받아 주세요.',busy:'드롭박스가 잠시 받지 않습니다. 조금 뒤 다시 해 주세요.',pic:'열 수 없는 그림이 있습니다. jpg나 png로 바꿔 넣어 주세요.'};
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
// raw = 파일 내용을 받는 요청(설명은 머리말에, 한글은 \\u로 바꿔 싣는다). 아니면 목록 요청
async function api(path,arg,raw,retry=true){
  if(!X.refresh)throw fail('auth');
  const t=await token(), a=JSON.stringify(arg);let r;
  try{r=await fetch(`https://${raw?'content':'api'}.dropboxapi.com/2/files/${path}`,{method:'POST',...raw?{headers:{Authorization:'Bearer '+t,'Dropbox-API-Arg':a.replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))}}
    :{headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:a}});if(r.ok)return raw?await r.blob():await r.json()}catch{throw fail('off')}
  const s=await r.text().catch(()=>'');
  if(r.status===401){if(/missing_scope/.test(s))throw fail('scope',s);if(retry){if(X.at===t)X.exp=0;return api(path,arg,raw,false)}throw fail('auth',s)}
  throw fail(r.status===409?/not_found/.test(s)?'gone':/reset/.test(s)?'reset':/unsupported|conversion/.test(s)?'pic':'busy':/scope/.test(s)?'scope':'busy',s);
}
const download=path=>api('download',{path},true);

/* ---------- 목록과 묶음 ---------- */
// 받은 그림은 이 기기의 'chamgo-data'에 담아 두어 다음부터는 바로 나오고 인터넷이 없어도 보인다
const box=()=>caches.open('chamgo-data'), at=k=>new URL('data/'+k,location.href.split(/[?#]/)[0]).href;
let DB=null, P={}, WHO={}, packs={};
function setDB(j){
  const old=P, was=DB?.files||{};DB=j;P={};WHO={};
  for(const w of j.who){WHO[w.id]=w;for(const k in KIND)for(const [id,name,raw,W,H,off,len] of w[k]){const n=w.id+'-'+k;
    P[id]={id,w:w.id,k,n,name,raw,W,H,off,len,src:old[id]&&was[n]?.h===j.files[n].h?old[id].src:''}}}
  for(const n in packs)if(was[n]?.h!==j.files[n]?.h)delete packs[n];
  putMine(old);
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
  k==='pic'?toast(SAY[k]):k==='auth'||k==='scope'?toast(SAY[k],'연결하기',link):toast(SAY[k],'다시 받기',()=>{said=0;home();shown='';draw()})};
const fill=(img,i)=>{if(P[i].src)img.src=P[i].src;else(P[i].m?loadM(P[i]):load(P[i].n)).then(()=>{if(img.dataset.id===i&&P[i]?.src)img.src=P[i].src},oops)};

/* ---------- 내 그림 ---------- */
// 드롭박스의 '내 그림' 폴더. 이 칸을 보고 있는 동안 10초마다 바뀐 것이 있는지 본다
const DIR='/내 그림', PIC=/\.(jpe?g|png|webp|gif|bmp|tiff?)$/i, WEB={jpg:'jpeg',jpeg:'jpeg',png:'png',webp:'webp',gif:'gif',bmp:'bmp'};
let ROWS=[], MINE=[], M={cursor:'',busy:false,seen:false,err:'',skip:0};       // ROWS = [{id,rev,name,size,W,H}…] 최근에 넣은 것부터
const keyM=r=>at('m/'+r.id.slice(3)+'@'+r.rev), saveM=async()=>{try{await(await box()).put(at('mine'),new Response(JSON.stringify(ROWS)))}catch{}};
function putMine(old){
  WHO.mine={id:'mine',name:'내 그림',s:[],f:[],c:[]};
  for(const i of MINE)delete P[i];
  MINE=ROWS.map(r=>{const id='m-'+r.id.slice(3), o=old[id], same=o?.m.rev===r.rev;if(o?.src&&!same)URL.revokeObjectURL(o.src);
    P[id]={id,w:'mine',k:'s',m:r,name:r.name.replace(/\.\w+$/,''),raw:'',W:r.W||3,H:r.H||4,src:same?o.src:''};return id});
}
async function setMine(E){       // 드롭박스에서 본 목록으로 바꾼다. 달라졌으면 true
  const F=E.filter(e=>e['.tag']==='file'&&!/^(\.|desktop\.ini$|thumbs\.db$)/i.test(e.name)), G=F.filter(e=>PIC.test(e.name)), had=new Map(ROWS.map(r=>[r.id,r])), skip=F.length-G.length;
  const next=G.sort((a,b)=>b.server_modified.localeCompare(a.server_modified)||a.name.localeCompare(b.name)).map(e=>{const o=had.get(e.id);return{id:e.id,rev:e.rev,name:e.name,size:e.size,...o?.rev===e.rev&&o.W?{W:o.W,H:o.H}:{}}});
  if(JSON.stringify(next)===JSON.stringify(ROWS)&&skip===M.skip)return false;
  const old={...P}, gone=new Set(next.filter(r=>had.has(r.id)&&had.get(r.id).rev!==r.rev).map(r=>'m-'+r.id.slice(3)));
  M.skip=skip;ROWS=next;putMine(old);
  for(const i in old)if(old[i].m&&!P[i]&&old[i].src)URL.revokeObjectURL(old[i].src);
  S.pins=S.pins.filter(i=>P[i]);save();
  if(V){for(const p of V.p){const i=p.L.indexOf(p.id);p.L=p.tab===2?[...MINE]:p.L.filter(i=>P[i]);if(!p.L.includes(p.id))Object.assign(p,{id:p.L[Math.min(i,p.L.length-1)],z:1,x:0,y:0})}
    if(!V.p.every(p=>p.id))V=null}
  for(const m of document.querySelectorAll('img[data-id]'))if(gone.has(m.dataset.id))m.removeAttribute('src');       // 같은 이름으로 덮어쓴 그림
  shown='';await saveM();
  const c=await box(), keep=new Set(ROWS.map(keyM));for(const r of await c.keys())if(/data\/m\//.test(r.url)&&!keep.has(r.url))await c.delete(r);
  return true;
}
async function mine(){
  if(M.busy||!X.refresh||!DB)return;M.busy=true;const was=M.err+M.seen;let hit=false;
  try{
    let j=M.cursor?await api('list_folder/continue',{cursor:M.cursor}):null;
    if(!j||j.entries.length||j.has_more){
      j=await api('list_folder',{path:DIR,recursive:true});let E=j.entries;
      while(j.has_more){j=await api('list_folder/continue',{cursor:j.cursor});E=E.concat(j.entries)}
      hit=await setMine(E)}
    M.cursor=j.cursor;M.err='';M.seen=true;
  }catch(e){if(!e.kind)console.error(e);M.cursor='';
    if(e.kind==='gone'){hit=await setMine([]);M.err='';M.seen=true}else if(e.kind!=='reset')M.err=e.kind||'busy'}
  M.busy=false;
  if(hit){home();show()}else if(S.tab===2&&was!==M.err+M.seen)home();
}
let going=0;const line=[], turn=async f=>{if(going>=3)await new Promise(r=>line.push(r));going++;try{return await f()}finally{going--;line.shift()?.()}};       // 그림은 한 번에 세 장씩 받는다
const run={}, bad=new Set(), tag=r=>r.id+r.rev;       // bad = 못 여는 그림. 한 번만 알리고 다시 받지 않는다
const loadM=p=>bad.has(tag(p.m))?Promise.resolve():run[tag(p.m)]??=turn(()=>grabM(p.id,p.m)).catch(e=>{delete run[tag(p.m)];if(e.kind==='pic')bad.add(tag(p.m));throw e});
async function grabM(id,r){
  const c=await box(), hit=await c.match(keyM(r));let b=hit&&await hit.blob();
  if(!b)b=await pull(r);
  let W,H;try{const m=await createImageBitmap(b);[W,H]=[m.width,m.height];m.close()}catch{throw fail('pic')}
  if(!hit)await c.put(keyM(r),new Response(b)).catch(()=>{});
  delete run[tag(r)];
  const p=P[id];if(!p||p.m.rev!==r.rev)return;
  if(!p.src)p.src=URL.createObjectURL(b);
  if(p.m.W!==W||p.m.H!==H){Object.assign(p.m,{W,H});saveM()}
  p.W=W;p.H=H;if(V)draw();
}
async function pull(r){       // 작은 것은 원본 그대로, 큰 것은 드롭박스가 줄여 준 것으로, 드롭박스가 못 줄이는 아주 큰 것은 받아서 줄인다
  const x=r.name.split('.').pop().toLowerCase(), web=WEB[x], path=r.id, typed=b=>new Blob([b],{type:'image/'+web});
  if(web&&r.size<=4e6)return typed(await download(path));
  if(r.size<=2e7){const f=x==='png'?'png':'jpeg';return new Blob([await api('get_thumbnail_v2',{resource:{'.tag':'path',path},format:{'.tag':f},size:{'.tag':'w2048h1536'},mode:{'.tag':'bestfit'}},true)],{type:'image/'+f})}
  if(!web)throw fail('pic');
  let m;try{m=await createImageBitmap(typed(await download(path)))}catch(e){throw e.kind?e:fail('pic')}
  const s=Math.min(1,2400/Math.max(m.width,m.height)), v=document.createElement('canvas');v.width=Math.round(m.width*s);v.height=Math.round(m.height*s);
  v.getContext('2d').drawImage(m,0,0,v.width,v.height);m.close();return new Promise((y,n)=>v.toBlob(b=>b?y(b):n(fail('pic')),'image/webp',.9));
}
setInterval(()=>{if(S.tab===2&&!document.hidden)mine()},1e4);

/* ---------- 고르는 화면 ---------- */
let S={w:'',k:'f',tab:0,pins:[],tip2:0,last:'',...get('cg_set',{})}, V=null, picking=false, asked=0;       // V = 보는 칸 {p:[칸…], on:고른 칸}
const save=()=>put_('cg_set',S);
const kind=()=>WHO[S.w][S.k].length?S.k:'s';       // 그 인물에 없는 종류면 스탠딩을 보여 주고, 고른 종류는 다음 인물에서 이어 간다
const list=()=>S.tab===2?MINE:S.tab?S.pins:WHO[S.w][kind()].map(r=>r[0]);       // S.tab: 0 인물, 1 모음, 2 내 그림
const full=p=>p.m?p.name:WHO[p.w].name+' '+p.name;
function home(){
  start();if(!DB)return;
  const L=list(), mine=!!S.tab, k=kind();
  $('bar').hidden=mine;$('head').hidden=!mine||!L.length;$('empty').hidden=!mine||L.length>0;$('pick').hidden=!picking;
  const my=S.tab===2, how='드롭박스의 앱 › Chamgo › 내 그림 폴더에 그림을 넣으면 여기에 나오고, 지우면 여기서도 사라집니다.', skip=M.skip?` 그림이 아닌 파일 ${M.skip}개는 뺐습니다.`:'', no=my&&M.err&&(M.err!=='off'||!L.length);
  $('ttl').textContent=my?'내 그림':'모은 그림';$('clear').hidden=my;$('note').hidden=!my||!L.length;$('note').textContent=no?SAY[M.err]:how+skip;
  $('why').textContent=!my?'이번 컷에 볼 그림을 모아 두는 곳입니다. 그림의 깃발을 누르면 여기로 옵니다.':no?SAY[M.err]:M.seen?how+skip:'드롭박스를 보고 있습니다.';
  $('go').hidden=my&&!no;$('go').textContent=!my?'인물에서 고르기':M.err==='auth'||M.err==='scope'?'다시 연결하기':'다시 보기';
  $('cnt').textContent=S.pins.length;
  for(const b of $('who').children){const on=b.dataset.w===S.w;b.setAttribute('aria-pressed',on);
    if(on&&!mine&&$('who').scrollWidth>$('who').clientWidth){const w=$('who'),l=b.offsetLeft-w.offsetLeft;if(l<w.scrollLeft||l+b.offsetWidth>w.scrollLeft+w.clientWidth)w.scrollLeft=l-(w.clientWidth-b.offsetWidth)/2}}
  for(const b of $('nav').children){const v=b.dataset.k;b.setAttribute('aria-pressed',v===(my?'m':mine?'':k));b.disabled=!mine&&v in KIND&&!WHO[S.w][v].length}
  $('grid').className=!mine&&k==='f'?'f3':'f2';
  $('grid').innerHTML=L.map(i=>{const p=P[i],n=S.tab===1?full(p):p.name;
    return `<div class="cell ${p.k}"><button data-open="${i}" title="${esc(p.k==='f'?p.raw:'')}"><img data-id="${i}" width="${p.W}" height="${p.H}" decoding="async" alt="${esc(full(p))}"><small>${esc(n)}</small></button><button class="pin" data-pin="${i}" aria-pressed="${S.pins.includes(i)}" aria-label="${esc(n)} 모으기">${FLAG}</button></div>`}).join('');
  for(const m of $('grid').querySelectorAll('img'))fill(m,m.dataset.id);
  mark();
}
const mark=()=>{for(const b of $('grid').querySelectorAll('[data-open]'))b.parentNode.classList.toggle('now',PC.matches&&!!V&&V.p.some(p=>p.id===b.dataset.open))};
const spread=v=>{$('bar').classList.toggle('open',v);$('all').textContent=v?'접기':'모두';$('all').setAttribute('aria-expanded',v)};
$('all').onclick=()=>{spread(!$('bar').classList.contains('open'));home()};
$('who').onclick=e=>{const b=e.target.closest('[data-w]');if(b){S.w=b.dataset.w;save();spread(false);home();$('scroll').scrollTop=0}};
$('nav').onclick=e=>{const b=e.target.closest('[data-k]');if(!b)return;const k=b.dataset.k;S.tab=k==='m'?2:k?0:1;if(!S.tab)S.k=k;save();home();$('scroll').scrollTop=0;if(k==='m')mine()};
$('go').onclick=()=>{if(S.tab===1){S.tab=0;save();home()}else if(M.err==='auth'||M.err==='scope')link();else{M.err='';M.seen=false;home();mine()}};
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
  if(S.tab===1&&n>=0){home();toast('모은 그림에서 뺐습니다','되돌리기',()=>{S.pins=was;save();home();if(V)tools()})}
  else{for(const b of document.querySelectorAll(`[data-pin="${i}"]`))b.setAttribute('aria-pressed',n<0);$('cnt').textContent=S.pins.length}
  if(V)tools();
}

/* ---------- 보는 화면 ---------- */
const pane=(id,L,tab=S.tab)=>({id,L:[...L],tab,z:1,x:0,y:0,flip:false,gray:false});
const cur=()=>V.p[V.on];
// 폰의 뒤로 가기로도 목록에 돌아오게 한다
const enter=()=>{if(!PC.matches&&!history.state?.v)try{history.pushState({v:1},'')}catch{}};
const shut=()=>{if(PC.matches)return;V=null;picking=false;$('app').classList.remove('bare');show();home()};
const leave=()=>history.state?.v?history.back():shut();
addEventListener('popstate',()=>{if(V)shut()});
function show(){
  if(!V&&PC.matches&&DB){const p=P[S.last]||P[list()[0]]||Object.values(P)[0];V={p:[p.m?pane(p.id,MINE,2):pane(p.id,WHO[p.w][p.k].map(r=>r[0]),0)],on:0}}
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
  V.p.forEach((p,i)=>{const el=box.children[i], q=P[p.id], img=el.firstChild, n=full(q);
    el.classList.toggle('on',i===V.on);
    if(img.dataset.id!==p.id||!img.getAttribute('src')){img.dataset.id=p.id;img.removeAttribute('src');fill(img,p.id);img.alt=n}
    el.lastChild.innerHTML=`${esc(n)} <span>${p.L.indexOf(p.id)+1}/${p.L.length}</span>`;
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
      close_();toast('드롭박스에 연결했습니다');state='';said=0;M.err='';home();await first();mine();
    }catch(e){if(e.kind!=='off'&&$('code'))$('code').value='';       // 한 번 쓴 코드는 다시 못 쓴다
      err(e.kind==='scope'?SAY.scope:e.kind==='off'?'인터넷 연결을 확인해 주세요.':'코드가 맞지 않거나 시간이 지났습니다. ‘드롭박스에서 허용하기’부터 다시 해 주세요.')}
  };
}
const have=async()=>{const c=await box(), k=new Set((await c.keys()).map(r=>r.url));return Object.keys(DB.files).filter(n=>!k.has(at(n+'@'+DB.files[n].h)))};       // 아직 안 받은 묶음
const mb=L=>(L.reduce((a,n)=>a+DB.files[n].size,0)/1e6).toFixed(1).replace('.0','')+'MB';
$('set').onclick=async()=>{
  const need=await have(), c=await box(), my=[];for(const i of MINE)if(!bad.has(tag(P[i].m))&&!await c.match(keyM(P[i].m)))my.push(i);
  const left=need.length+my.length, size=my.length?'약 '+Math.ceil((need.reduce((a,n)=>a+DB.files[n].size,0)+my.reduce((a,i)=>a+Math.min(P[i].m.size,2e6),0))/1e6)+'MB':mb(need);
  sheet(`<h2>받아 두기·연결</h2><p>${left?'본 그림은 이 기기에 저절로 남습니다. 모두 받아 두면 인터넷이 없어도 볼 수 있습니다.':'그림을 모두 받아 두었습니다. 인터넷이 없어도 볼 수 있습니다.'}</p>${left?`<button class="big" id="dl">모두 받아 두기 (${size})</button>`:''}
    <button class="big lite" id="up">새 그림 있는지 보기</button>${X.refresh?'<button class="big lite" id="un">연결 끊고 받은 그림 지우기</button>':'<button class="big lite" id="lk2">드롭박스 연결하기</button>'}<button class="big lite" id="no">닫기</button>`);
  $('no').onclick=close_;if($('lk2'))$('lk2').onclick=link;
  if($('dl'))$('dl').onclick=async()=>{const b=$('dl'), all=left;let done=0;b.disabled=true;b.textContent=`받는 중 0/${all}`;
    const go=async()=>{for(let n;n=need.shift()||my.shift();){await(P[n]?loadM(P[n]):load(n));done++;b.textContent=`받는 중 ${done}/${all}`}};
    try{await Promise.all([go(),go(),go()]);if(b.isConnected)close_();toast('모두 받아 두었습니다')}catch(e){need.length=my.length=0;if(b.isConnected)close_();oops(e)}};
  $('up').onclick=async()=>{close_();toast('확인하는 중입니다');try{const n=await refresh();if(n){home();show()}toast(n?'새 그림 목록을 받았습니다':'새 그림이 없습니다')}catch(e){said=0;oops(e)}};
  if($('un'))$('un').onclick=async()=>{sheet('<h2>연결을 끊을까요?</h2><p>이 기기에 받아 둔 그림을 지웁니다. 드롭박스의 그림은 그대로입니다.</p><button class="big" id="yes">연결 끊기</button><button class="big lite" id="no">그만두기</button>');
    $('no').onclick=close_;$('yes').onclick=async()=>{X={};localStorage.removeItem('cg_dbx');await caches.delete('chamgo-data');close_();for(const i in P)if(P[i].src)URL.revokeObjectURL(P[i].src);DB=null;P={};packs={};V=null;shown='';state='';ROWS=[];MINE=[];M={cursor:'',busy:false,seen:false,err:'',skip:0};for(const i of ['grid','panes','strip'])$(i).innerHTML='';show();home();toast('연결을 끊었습니다')}};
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
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;if(want)hold().then(()=>V&&tools());check();if(S.tab===2)mine()});

(async()=>{
  try{const c=await box(), m=await c.match(at('mine')), r=await c.match(at('list'));if(m)ROWS=await m.json();if(r)setDB(await r.json())}catch(e){console.error(e);DB=null}
  home();show();
  if(DB){check();if(S.tab===2)mine()}else if(X.refresh)first().then(()=>S.tab===2&&mine());
  if('serviceWorker' in navigator&&!window.TEST)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
