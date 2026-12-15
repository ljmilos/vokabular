// Server-only, optional telemetry. Never replace existing authorization or logout.
export async function reportVokabularSession(action,idToken,{env=process.env,fetcher=fetch}={}){
 if(env.MYHUB_APP_SESSION_TELEMETRY_ENABLED!=='1')return {reported:false,reason:'disabled'};
 if(!['register','heartbeat','close'].includes(action)||typeof idToken!=='string'||idToken.length>3500)return {reported:false,reason:'invalid'};
 const secret=env.MYHUB_APP_SESSION_SECRET_VOKABULAR;
 if(typeof secret!=='string'||secret.length<43)return {reported:false,reason:'not_configured'};
 let u;try{u=new URL(env.MYHUB_APP_SESSION_REGISTRY_URL??'');}catch{return {reported:false,reason:'not_configured'};}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.pathname!=='/api/portal'||u.search!=='?op=app_sessions'||!(u.hostname==='myhub-neon.vercel.app'||/^myhub-[a-z0-9-]+-milos-ljevaja-s-projects\.vercel\.app$/.test(u.hostname)))return {reported:false,reason:'invalid_target'};
 try{const r=await fetcher(u,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(1500),headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({app:'vokabular',action,id_token:idToken})});return {reported:r.ok,reason:r.ok?'accepted':'not_confirmed'};}catch{return {reported:false,reason:'unavailable'};}
}
