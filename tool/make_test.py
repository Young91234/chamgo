"""시험용 사본을 만든다: 앱 + 가짜 드롭박스(mock.js) + 내 드롭박스의 그림 묶음. 진짜 드롭박스에는 요청하지 않는다.
사용법: python tool/make_test.py [그림 묶음 폴더]      안 적으면 내 드롭박스의 Chamgo 폴더를 읽는다(읽기만 한다)
그다음: python -m http.server 8812 --bind 127.0.0.1 --directory test      연결 코드 자리에는 good 을 넣는다
브라우저 콘솔의 MOCK으로 상황을 바꾼다: off 인터넷 끊김, meta=false 권한 없음, gone 그림 없음, expire=1 표 만료, reset 목록 표 만료,
  mine=[{id,name,path_display,path_lower,rev,size,url}] '내 그림'(바꾼 뒤 ver+=1)
test 폴더에는 그림이 들어가므로 저장소에 올리지 않는다(.gitignore).
"""
import glob,json,os,shutil,sys
sys.stdout.reconfigure(encoding='utf-8')
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T=ROOT+'/test'
def packs():
    for b in ('LOCALAPPDATA','APPDATA'):
        p=os.path.join(os.environ.get(b,''),'Dropbox','info.json')
        if os.path.isfile(p):
            for v in json.load(open(p,encoding='utf-8')).values():
                for d in glob.glob(os.path.join(glob.escape(v['path']),'*','Chamgo')): return d
    sys.exit('Chamgo 폴더를 찾지 못했습니다. 그림 묶음 폴더를 적어 주세요.')
SRC=sys.argv[1] if len(sys.argv)>1 else packs()
shutil.rmtree(T,ignore_errors=True); os.makedirs(T+'/dbx')
for f in os.listdir(ROOT):
    if os.path.splitext(f)[1] in ('.html','.css','.js','.webmanifest','.png'): shutil.copyfile(f'{ROOT}/{f}',f'{T}/{f}')
for f in glob.glob(glob.escape(SRC)+'/*.bin')+[SRC+'/list.json']: shutil.copyfile(f,T+'/dbx/'+os.path.basename(f))
r=lambda f:open(f,encoding='utf-8').read(); w=lambda f,s:open(f,'w',encoding='utf-8',newline='\n').write(s)
import re; j=r(T+'/app.js'); j2=re.sub(r"const APP_KEY='\w*'","const APP_KEY='testkey'",j,count=1); assert 'testkey' in j2; w(T+'/app.js',j2)
w(T+'/mock.js',r'''
window.TEST=1;window.MOCK={off:false,log:[],bad:0,scope:'account_info.read files.content.read',expire:0,gone:false,mix:{},mine:null,ver:1,meta:true,reset:false};
{const real=window.fetch.bind(window), J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'Content-Type':'application/json'}});
window.fetch=async(u,o={})=>{u=String(u.url||u);if(!/dropboxapi/.test(u))return real(u,o);
  await new Promise(r=>setTimeout(r,30));if(MOCK.off)throw new TypeError('Failed to fetch');
  if(/oauth2\/token/.test(u)){const f=Object.fromEntries(o.body);MOCK.log.push('token '+f.grant_type+' '+f.client_id+(f.code_verifier?' v'+f.code_verifier.length:''));
    if(f.grant_type==='authorization_code'&&f.code!=='good')return J({error:'invalid_grant'},400);
    if(f.grant_type==='refresh_token'&&f.refresh_token!=='R1')return J({error:'invalid_grant'},400);
    return J({access_token:'A'+(++MOCK.bad),refresh_token:'R1',expires_in:14400,scope:MOCK.scope})}
  if(/list_folder/.test(u)){const b=JSON.parse(o.body), cont=/continue/.test(u);MOCK.log.push(cont?'more':'list '+b.path);
    if(!MOCK.meta)return J({error_summary:'missing_scope/',error:{'.tag':'missing_scope',required_scope:'files.metadata.read'}},401);
    if(cont&&MOCK.reset){MOCK.reset=false;return J({error_summary:'reset/'},409)}
    if(!MOCK.mine)return J({error_summary:'path/not_found/'},409);
    return J({entries:cont?b.cursor==='c'+MOCK.ver?[]:[{'.tag':'deleted',name:'x'}]:MOCK.mine.map(f=>({'.tag':'file',...f})),cursor:'c'+MOCK.ver,has_more:false})}
  const a=JSON.parse(o.headers['Dropbox-API-Arg']), thumb=/thumbnail/.test(u), p=thumb?a.resource.path:a.path;MOCK.log.push((thumb?'thumb '+a.format['.tag']+' ':'get ')+p);
  if(p.startsWith('id:')){const f=(MOCK.mine||[]).find(f=>f.id===p);if(!f)return J({error_summary:'path/not_found/'},409);if(f.bad)return thumb?J({error_summary:'unsupported_image/'},409):new Response(new Blob(['x']));return real(f.url)}
  if(MOCK.expire>0){MOCK.expire--;return J({error_summary:'expired_access_token/'},401)}
  if(MOCK.gone)return J({error_summary:'path/not_found/'},409);
  if(MOCK.mix[p])return new Response(new Blob([MOCK.mix[p]]));
  return real('dbx'+p)}}
''')
h=r(T+'/index.html'); t='<script src="app.js"></script>'; assert t in h; w(T+'/index.html',h.replace(t,'<script src="mock.js"></script>\n'+t))
print('시험 사본',sum(len(f) for _,_,f in os.walk(T)),'개')
