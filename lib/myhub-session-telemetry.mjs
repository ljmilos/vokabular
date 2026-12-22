// Server-only, optional telemetry. Never replace existing authorization or logout.
export async function reportVokabularSession(action,idToken,{env=process.env,fetcher=fetch}={}){
 if(env.MYHUB_APP_SESSION_TELEMETRY_ENABLED!=='1')return {reported:false,reason:'disabled'};
 if(!['register','heartbeat','close'].includes(action)||typeof idToken!=='string'||idToken.length>3500)return {reported:false,reason:'invalid'};
 const secret=env.MYHUB_APP_SESSION_SECRET_VOKABULAR;
 if(typeof secret!=='string'||secret.length<43)return {reported:false,reason:'not_configured'};
 let u;try{u=new URL(env.MYHUB_APP_SESSION_REGISTRY_URL??'');}catch{return {reported:false,reason:'not_configured'};}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.pathname!=='/api/portal'||u.search!=='?op=app_sessions'||!(u.hostname==='myhub-e2e-qa.vercel.app'))return {reported:false,reason:'invalid_target'};
 try{const r=await fetcher(u,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json',...(env.MYHUB_VERCEL_PROTECTION_BYPASS?{'x-vercel-protection-bypass':env.MYHUB_VERCEL_PROTECTION_BYPASS}:{})},body:JSON.stringify({app:'vokabular',action,id_token:idToken})});if(!r.ok){let code='UNCLASSIFIED';try{const j=await r.json();if(['APP_SESSION_REGISTRY_DISABLED','APP_SESSION_REGISTRY_NOT_CONFIGURED','SERVER_REQUEST_REQUIRED','INVALID_APP_CREDENTIAL','INVALID_APP_SESSION','INVALID_REGISTRY_REQUEST','APP_SESSION_NOT_ALLOWED','APP_SESSION_NOT_REGISTERED_OR_CLOSED','QA_RUNTIME_ISOLATION_REQUIRED','UPSTREAM_UNAVAILABLE'].includes(j?.error))code=j.error;}catch{}console.warn('qa_registry_result',{action,status:r.status,code});}return {reported:r.ok,reason:r.ok?'accepted':'not_confirmed'};}catch(e){console.warn('qa_registry_unavailable',{action,kind:['TimeoutError','AbortError','TypeError'].includes(e?.name)?e.name:'Error'});return {reported:false,reason:'unavailable'};}
}
