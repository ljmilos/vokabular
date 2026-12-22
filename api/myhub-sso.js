// Server-only, optional telemetry. Never replace existing authorization or logout.
async function reportVokabularSession(action,idToken,{env=process.env,fetcher=fetch}={}){
 if(env.MYHUB_APP_SESSION_TELEMETRY_ENABLED!=='1')return {reported:false,reason:'disabled'};
 if(!['register','heartbeat','close'].includes(action)||typeof idToken!=='string'||idToken.length>3500)return {reported:false,reason:'invalid'};
 const secret=env.MYHUB_APP_SESSION_SECRET_VOKABULAR;
 if(typeof secret!=='string'||secret.length<43)return {reported:false,reason:'not_configured'};
 let u;try{u=new URL(env.MYHUB_APP_SESSION_REGISTRY_URL??'');}catch{return {reported:false,reason:'not_configured'};}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.pathname!=='/api/portal'||u.search!=='?op=app_sessions'||u.hostname!=='myhub-neon.vercel.app')return {reported:false,reason:'invalid_target'};
 try{const r=await fetcher(u,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(1500),headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({app:'vokabular',action,id_token:idToken})});return {reported:r.ok,reason:r.ok?'accepted':'not_confirmed'};}catch{return {reported:false,reason:'unavailable'};}
}

const reportRegistry=async(action,token)=>{try{return await reportVokabularSession(action,token);}catch{return {reported:false};}};
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto');
let joseModule,dbPool;
async function joseLib(){return joseModule??=await import('jose');}
async function getPool(){if(!process.env.MYHUB_SSO_DATABASE_URL)throw Error('Mapping service not configured');if(!dbPool){const mod=await import('pg');const Pool=mod.Pool||mod.default?.Pool;if(!Pool)throw Error('DB driver unavailable');dbPool=new Pool({connectionString:process.env.MYHUB_SSO_DATABASE_URL,max:2,connectionTimeoutMillis:7000,statement_timeout:7000});}return dbPool;}
const origin='https://vokabular-jade.vercel.app', issuer='https://ep-summer-block-bg0ngh7q.neonauth.c-9.eu-central-1.aws.neon.tech/myhub/auth',client='qqMGhGzwubRBZObWKSMjzVwKCwIfIaCE',endpoint=origin+'/api/myhub-sso',redirect=endpoint+'?op=callback';
const cookie=(n,v,age)=>'__Host-vocab_mh_'+n+'='+v+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age;
const get=(req,n)=>String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-vocab_mh_'+n+'='))?.slice(('__Host-vocab_mh_'+n+'=').length);
const clearTx=()=>['state','nonce','verifier'].map(n=>cookie(n,'',0)),clearAll=()=>[...clearTx(),cookie('id','',0)];
const random=()=>randomBytes(32).toString('base64url');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let meta,jwks;
async function discovery(){
 if(meta)return meta;
 let m;
 for(let attempt=0;attempt<2;attempt++){
  try{
   const r=await fetch(issuer+'/.well-known/openid-configuration',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4500)});
   if(!r.ok){if(r.status>=500||r.status===429)throw fail('OIDC_DISCOVERY_UNAVAILABLE',503);throw fail('OIDC_DISCOVERY_HTTP_ERROR',503);}
   try{m=await r.json()}catch{throw fail('OIDC_DISCOVERY_INVALID',503)}
   break;
  }catch(e){
   if(e.status&&e.message!=='OIDC_DISCOVERY_UNAVAILABLE')throw e;
   if(attempt===1)throw fail('OIDC_DISCOVERY_UNAVAILABLE',503);
   await new Promise(resolve=>setTimeout(resolve,300));
  }
 }
 if(!m||m.issuer!==issuer)throw fail('OIDC_DISCOVERY_ISSUER_MISMATCH',503);
 for(const k of ['authorization_endpoint','token_endpoint','jwks_uri','userinfo_endpoint']){
  try{if(typeof m[k]!=='string'||new URL(m[k]).origin!==new URL(issuer).origin||new URL(m[k]).protocol!=='https:')throw Error()}
  catch{throw fail('OIDC_DISCOVERY_ENDPOINT_INVALID',503)}
 }
 return meta=m;
}
async function validate(t){if(typeof t!=='string'||t.length>3500||! /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t))throw fail('INVALID_SESSION',401);const m=await discovery();const {createRemoteJWKSet,jwtVerify}=await joseLib();jwks??=createRemoteJWKSet(new URL(m.jwks_uri));let p;try{p=(await jwtVerify(t,jwks,{issuer,audience:client,requiredClaims:['sub','iat','exp'],algorithms:['RS256','ES256','EdDSA']})).payload;}catch{throw fail('INVALID_SESSION',401);}const now=Math.floor(Date.now()/1000);if(typeof p.sub!=='string'||!Number.isInteger(p.iat)||p.iat>now+5||p.iat+300<=now||((Array.isArray(p.aud)&&p.aud.length>1||p.azp)&&p.azp!==client))throw fail('INVALID_SESSION',401);return p;}
async function mapping(p){if(!process.env.MYHUB_SSO_DATABASE_URL)throw Error('Mapping service not configured');const {rows:[r]}=await (await getPool()).query('select external_user_id,revoked_before from myhub_vokabular.allowed_identity where subject=$1',[p.sub]);if(!r){const {rows:[pending]}=await (await getPool()).query('select exists(select 1 from myhub_vokabular.password_change_required where subject=$1) as required',[p.sub]);if(pending?.required===true)throw fail('PASSWORD_CHANGE_REQUIRED',403);throw fail('NO_LINK_OR_ASSIGNMENT',403);}if(p.iat<=Number(r.revoked_before))throw fail('SESSION_REVOKED',401);return r;}
async function supabaseMagicLink(uuid){
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(typeof key!=='string'||key.length<40)throw fail('SUPABASE_SSO_NOT_CONFIGURED',503);
 const base=process.env.SUPABASE_URL||'https://evajlksybjhnqvrykimf.supabase.co';
 let userResponse;
 try{
  userResponse=await fetch(base+'/auth/v1/admin/users/'+encodeURIComponent(uuid),{headers:{apikey:key,Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(8000)});
 }catch{throw fail('SUPABASE_SSO_USER_LOOKUP_FAILED',503);}
 if(!userResponse.ok)throw fail('SUPABASE_SSO_USER_LOOKUP_FAILED',503);
 const user=await userResponse.json().catch(()=>null);
 if(!user?.email)throw fail('SUPABASE_SSO_USER_LOOKUP_FAILED',503);
 let linkResponse;
 try{
  linkResponse=await fetch(base+'/auth/v1/admin/generate_link',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({type:'magiclink',email:user.email,options:{redirect_to:origin+'/?myhub_sso=1'}}),redirect:'error',signal:AbortSignal.timeout(8000)});
 }catch{throw fail('SUPABASE_SSO_LINK_FAILED',503);}
 if(!linkResponse.ok)throw fail('SUPABASE_SSO_LINK_FAILED',503);
 const link=await linkResponse.json().catch(()=>null);
 if(typeof link?.action_link!=='string'||!link.action_link.startsWith(origin+'/'))throw fail('SUPABASE_SSO_LINK_FAILED',503);
 return link.action_link;
}
let dataPool;
async function getDataPool(){
 const value=process.env.MYHUB_VOCABULAR_READ_DATABASE_URL;
 if(!value)throw fail('DATA_CONNECTION_NOT_CONFIGURED',503);
 if(!dataPool){
  const u=new URL(value);
  const allowedHost=u.hostname==='db.evajlksybjhnqvrykimf.supabase.co'||/^aws-[0-9]+-eu-west-1\.pooler\.supabase\.com$/.test(u.hostname);
  const username=decodeURIComponent(u.username);
  if(!['postgres:','postgresql:'].includes(u.protocol)||!allowedHost||!['vokabular_myhub_reader','vokabular_myhub_reader.evajlksybjhnqvrykimf'].includes(username)||u.pathname!=='/postgres'||!u.password||![...u.searchParams.keys()].every(k=>k==='sslmode')||![5432,6543].includes(Number(u.port||5432)))throw fail('DATA_CONNECTION_INVALID',503);
  const pg=await import('pg'),Pool=pg.Pool||pg.default?.Pool;
  dataPool=new Pool({host:u.hostname,port:Number(u.port||5432),user:username,password:decodeURIComponent(u.password),database:'postgres',ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:7000,statement_timeout:7000});
 }
 return dataPool;
}
async function loadOwnData(uuid){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid))throw fail('INVALID_MAPPING',403);
 const db=await (await getDataPool()).connect();let bad=false;
 try{
  await db.query('BEGIN READ ONLY');
  const {rows:[role]}=await db.query("select current_user as name,session_user as login,rolsuper,rolbypassrls,rolinherit from pg_roles where rolname=current_user");
  if(role?.name!=='vokabular_myhub_reader'||role.login!==role.name||role.rolsuper||role.rolbypassrls||role.rolinherit)throw fail('DATA_ROLE_INVALID',503);
  await db.query("select set_config('request.jwt.claims','',true),set_config('request.jwt.claim.sub',$1,true)",[uuid]);
  const {rows:[counts]}=await db.query(`select (select count(*) from public.vocabulary where user_id=$1) as words,(select count(*) from public.vocab_srs_schedule where user_id=$1) as srs,(select count(*) from public.vocab_review_history where user_id=$1) as reviews,(select count(*) from public.vocab_test_attempts where user_id=$1) as tests,(select count(*) from public.vocab_tags where user_id=$1) as tags,(select count(*) from public.vocab_word_tags where user_id=$1) as word_tags,(select count(*) from public.vocab_saved_stories where user_id=$1) as stories,(select count(*) from public.vocab_ai_usage_events where user_id=$1) as ai_events`,[uuid]);
  const {rows:words}=await db.query("select id,word,coalesce(word_sr,translation,'') as translation,status from public.vocabulary where user_id=$1 order by added_at desc nulls last,id desc limit 100",[uuid]);
  await db.query('COMMIT');return {counts,words};
 }catch(e){try{await db.query('ROLLBACK')}catch{bad=true}throw e}finally{db.release(bad)}
}
function dataView(data){
 const titles={words:'Reči',srs:'SRS raspored',reviews:'Istorija vežbanja',tests:'Rezultati testova',tags:'Tagovi',word_tags:'Tagovi reči',stories:'Sačuvane priče',ai_events:'AI evidencija'};
 const stats=Object.entries(data.counts).map(([k,v])=>'<div class="metric"><small>'+esc(titles[k]||k)+'</small><strong>'+esc(v)+'</strong></div>').join('');
 const rows=data.words.map(w=>'<tr><td>'+esc(w.word)+'</td><td>'+esc(w.translation)+'</td><td>'+esc(w.status||'new')+'</td></tr>').join('');
 return '<p class="ok">MyHub SSO i pristup postojećim Supabase podacima su potvrđeni.</p><p class="warning">Read-only pilot: izmene, SRS vežbanje i AI pozivi još koriste postojeću prijavu.</p><div class="metrics">'+stats+'</div><h2>Moje reči</h2><p>Prikaz do 100 najnovijih reči.</p><table><thead><tr><th>Reč</th><th>Prevod</th><th>Status</th></tr></thead><tbody>'+rows+'</tbody></table><a href="'+endpoint+'?op=data">Osveži</a><a href="'+endpoint+'?op=session">SSO identitet</a><a href="https://myhub-neon.vercel.app">MyHub</a><form action="'+endpoint+'?op=logout" method="post"><button>Odjavi SSO sesiju</button></form>';
}
function page(res,status,title,body){return res.status(status).send('<!doctype html><html lang="sr-Latn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>body{font:16px system-ui;background:#111827;color:#e5e7eb;margin:0;padding:24px}main{max-width:650px;margin:7vh auto;background:#1f2937;border:1px solid #374151;border-radius:16px;padding:26px}h1{font-size:26px}p,dd{overflow-wrap:anywhere;line-height:1.5}dt{font-size:13px;color:#a5b4fc;margin-top:14px}dd{margin:4px 0 0}a,button{display:inline-block;padding:10px 14px;margin:6px 6px 0 0;background:#4f46e5;color:white;border:0;border-radius:8px;text-decoration:none;font:inherit;cursor:pointer}small{color:#a5b4fc}form{display:inline}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:10px}.metric{background:#111827;padding:12px;border-radius:8px}.metric strong{display:block;font-size:24px;margin-top:5px}table{width:100%;border-collapse:collapse;text-align:left;table-layout:fixed}td,th{padding:9px;border-bottom:1px solid #374151;overflow-wrap:anywhere}.ok{color:#86efac}.warning{color:#fde68a}</style></head><body><main><small>VOKABULAR · MYHUB v0.4.3 · READ-ONLY PILOT</small><h1>'+esc(title)+'</h1>'+body+'</main></body></html>');}
const messages={SUPABASE_SSO_NOT_CONFIGURED:'Vokabular SSO nije podešen: nedostaje server-side Supabase credential.',SUPABASE_SSO_USER_LOOKUP_FAILED:'Postojeći Vokabular nalog nije pronađen.',SUPABASE_SSO_LINK_FAILED:'Nije moguće otvoriti sigurnu Vokabular sesiju.',OIDC_DISCOVERY_UNAVAILABLE:'Neon Auth OIDC servis trenutno nije dostupan. Pokušaj ponovo. (OIDC_DISCOVERY_UNAVAILABLE)',OIDC_DISCOVERY_HTTP_ERROR:'Neon Auth nije prihvatio discovery zahtev. (OIDC_DISCOVERY_HTTP_ERROR)',OIDC_DISCOVERY_INVALID:'Neon Auth je vratio neispravan discovery odgovor. (OIDC_DISCOVERY_INVALID)',OIDC_DISCOVERY_ISSUER_MISMATCH:'OIDC issuer se ne podudara sa konfiguracijom.',OIDC_DISCOVERY_ENDPOINT_INVALID:'OIDC endpoint nije validan.',INVALID_SESSION:'Sesija je istekla ili nije validna.',SESSION_REVOKED:'MyHub sesija je opozvana.',NO_LINK_OR_ASSIGNMENT:'Nalog nije povezan ili Vokabular nije dodeljen.',INVALID_CALLBACK:'OIDC zahtev nije validan.',OIDC_DENIED:'Prijava je odbijena.'};
module.exports=async function handler(req,res){res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");res.setHeader('Content-Type','text/html; charset=utf-8');const op=req.query?.op;
if(req.headers.host!==new URL(origin).host)return page(res,403,'SSO nije dostupno','<p>Prijava je dostupna samo na produkcionom URL-u.</p>');
try{
if(op==='start'&&req.method==='GET'){const m=await discovery(),state=random(),nonce=random(),verifier=random();res.setHeader('Set-Cookie',[...clearAll(),cookie('state',state,300),cookie('nonce',nonce,300),cookie('verifier',verifier,300)]);const u=new URL(m.authorization_endpoint);u.search=new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:'code',scope:'openid profile email',state,nonce,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',resource:origin});if(req.query.reauth==='1')u.searchParams.set('prompt','login');return res.redirect(302,u.href);}
if(op==='callback'&&req.method==='GET'){res.setHeader('Set-Cookie',clearAll());const {code,state,error}=req.query;const nonce=get(req,'nonce'),verifier=get(req,'verifier');if(error)throw fail('OIDC_DENIED');if(typeof code!=='string'||code.length>4096||!nonce||!verifier||!equal(state,get(req,'state')))throw fail('INVALID_CALLBACK');const m=await discovery();const r=await fetch(m.token_endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:client,redirect_uri:redirect,code,code_verifier:verifier,resource:origin}),redirect:'error',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Token exchange failed');const t=await r.json();const p=await validate(t.id_token);if(!equal(p.nonce,nonce)||typeof t.access_token!=='string')throw fail('INVALID_CALLBACK');const u=await fetch(m.userinfo_endpoint,{headers:{Authorization:'Bearer '+t.access_token},redirect:'error',signal:AbortSignal.timeout(8000)});if(!u.ok||!equal((await u.json()).sub,p.sub))throw fail('INVALID_SESSION',401);const row=await mapping(p);const actionLink=await supabaseMagicLink(row.external_user_id);const age=Math.min(p.exp,p.iat+300)-Math.floor(Date.now()/1000);if(age<=0)throw fail('INVALID_SESSION',401);await reportRegistry('register',t.id_token);res.setHeader('Set-Cookie',[...clearTx(),cookie('id',t.id_token,age),cookie('reauth','',0)]);return res.redirect(303,actionLink);}
if((op==='data'||op==='data-json')&&req.method==='GET'){
 const p=await validate(get(req,'id'));const row=await mapping(p);
 try{const data=await loadOwnData(row.external_user_id);await mapping(p);if(op==='data-json'){res.setHeader('Content-Type','application/json');return res.status(200).json(data)}return page(res,200,'Moj Vokabular',dataView(data));}
 catch(e){console.error('myhub_data_read_failed',{code:e.code||e.message&&['DATA_CONNECTION_NOT_CONFIGURED','DATA_CONNECTION_INVALID','DATA_ROLE_INVALID'].includes(e.message)&&e.message||'DATA_READ_FAILED'});const msg=e.message==='DATA_CONNECTION_NOT_CONFIGURED'?'Serverska konekcija ka Supabase bazi nije podešena.':e.message==='DATA_ROLE_INVALID'?'Namenska DB uloga nije validirana.':'Pristup podacima trenutno nije dostupan.';if(op==='data-json'){res.setHeader('Content-Type','application/json');return res.status(503).json({error:'DATA_READ_UNAVAILABLE'})}return page(res,503,'Pristup podacima nije dostupan','<p>'+esc(msg)+'</p><a href="'+endpoint+'?op=session">SSO identitet</a><a href="'+origin+'/">Postojeći login</a>');}
}
if(op==='session'&&req.method==='GET'){const p=await validate(get(req,'id'));const row=await mapping(p);return page(res,200,'MyHub SSO – prijava uspešna','<p class="ok">OIDC identitet validiran. MyHub je odobrio pristup Vokabularu i pronašao postojeći nalog.</p><dl><dt>MyHub subject</dt><dd>'+esc(p.sub)+'</dd><dt>Postojeći Supabase UUID</dt><dd>'+esc(row.external_user_id)+'</dd><dt>Lokalna SSO sesija ističe</dt><dd>'+esc(new Date(Math.min(p.exp,p.iat+300)*1000).toISOString())+'</dd></dl><p class="warning">Read-only pilot: pristup rečima i statistici preko namenske DB uloge. Izmene i AI funkcije još koriste postojeći login. Podaci nisu migrirani.</p><a href="'+endpoint+'?op=data">Otvori moje podatke (read-only)</a><a href="'+endpoint+'?op=session">Proveri sesiju</a><a href="'+origin+'/">Otvori postojeći Vokabular</a><a href="https://myhub-neon.vercel.app">MyHub</a><form action="'+endpoint+'?op=logout" method="post"><button>Odjavi SSO sesiju</button></form>');}
if(op==='logout'&&req.method==='POST'){
 const requestOrigin=req.headers.origin,site=req.headers['sec-fetch-site'];
 const sameHost=req.headers.host===new URL(origin).host;
 const trusted=sameHost&&(!site||site==='same-origin')&&(requestOrigin===origin||((requestOrigin===undefined||requestOrigin==='null')&&site==='same-origin'));
 if(!trusted)return page(res,403,'Odjava nije dozvoljena','<p>Nevažeće poreklo zahteva.</p><a href="'+endpoint+'?op=session">Nazad na sesiju</a>');
 await reportRegistry('close',get(req,'id'));
 res.setHeader('Set-Cookie',[...clearAll(),cookie('reauth','1',86400)]);
 return res.redirect(303,endpoint+'?op=logged_out');
}
if(op==='logged_out'&&req.method==='GET')return page(res,200,'Odjavljeni ste iz Vokabulara','<p>SSO sesija je zatvorena.</p><a href="'+endpoint+'?op=start&amp;reauth=1">Ponovo se prijavi</a><a href="https://myhub-neon.vercel.app">MyHub</a>');
return page(res,405,'Nevažeća operacija','<a href="'+endpoint+'?op=start">Pokreni SSO</a>');
}catch(e){res.setHeader('Set-Cookie',e.message==='SESSION_REVOKED'?[...clearAll(),cookie('reauth','1',86400)]:clearAll());if(e.status===403&&e.message==='PASSWORD_CHANGE_REQUIRED'){if(op==='data-json'){res.setHeader('Content-Type','application/json');return res.status(403).json({error:'PASSWORD_CHANGE_REQUIRED'});}return res.redirect(303,'https://myhub-neon.vercel.app/api/portal?op=start');}if(!e.status)console.error('myhub_sso_failed',{code:e.code||'UPSTREAM_OR_DB',name:e.name||'Error',operation:typeof op==='string'?op:'unknown'});return page(res,e.status||503,'SSO prijava nije završena','<p>'+esc(messages[e.message]||'Provera identiteta ili pristupa nije uspela.')+'</p><a href="'+endpoint+'?op=start&amp;reauth=1">Pokušaj ponovo</a><a href="'+origin+'/">Postojeći login</a>');}}
