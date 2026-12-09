import { createHmac } from "node:crypto";

const ORIGIN="https://vokabular-jade.vercel.app";
const AUTH_URL="https://evajlksybjhnqvrykimf.supabase.co";
const APPROVAL_URL="https://myhub-neon.vercel.app/api/link-approval";
const CODE=/^[A-Za-z0-9_-]{43}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Existing Vokabular authentication remains unchanged. This is a narrowly
// scoped same-origin operation, like the existing authenticated Claude API.
// The legacy session is validated only by its own Supabase Auth service.
// MyHub receives a signed application approval containing the UUID, not a session.
export default async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="POST")return res.status(405).json({error:"METHOD_NOT_ALLOWED"});
  if(req.headers.origin!==ORIGIN)return res.status(403).json({error:"ORIGIN_MISMATCH"});
  const secret=process.env.VOKABULAR_LINK_SECRET;
  const configuredUrl=process.env.SUPABASE_URL?.replace(/\/$/,"");
  if(!secret||secret.length<32||configuredUrl!==AUTH_URL||!process.env.SUPABASE_KEY)
    return res.status(503).json({error:"LINK_NOT_CONFIGURED"});
  const body=typeof req.body==="string"?null:req.body;
  if(body?.confirm!==true||typeof body?.code!=="string"||!CODE.test(body.code))
    return res.status(400).json({error:"INVALID_CODE_OR_CONFIRMATION"});
  const authorization=req.headers.authorization;
  if(typeof authorization!=="string"||!authorization.startsWith("Bearer ")||authorization.length>12000)
    return res.status(401).json({error:"SESSION_REQUIRED"});
  try{
    const verified=await fetch(AUTH_URL+"/auth/v1/user",{
      headers:{apikey:process.env.SUPABASE_KEY,Authorization:authorization},
      redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)
    });
    if(!verified.ok)return res.status([401,403].includes(verified.status)?401:503).json({error:"SESSION_NOT_VERIFIED"});
    const user=await verified.json();
    if(!UUID.test(user?.id||"")||user.is_anonymous||!user.email_confirmed_at)
      return res.status(403).json({error:"VERIFIED_ACCOUNT_REQUIRED"});
    const approval={code:body.code,user_id:user.id.toLowerCase(),time:Math.floor(Date.now()/1000)};
    const signature=createHmac("sha256",secret).update("v1\n"+approval.code+"\n"+approval.user_id+"\n"+approval.time).digest("hex");
    const upstream=await fetch(APPROVAL_URL,{method:"POST",headers:{"Content-Type":"application/json","X-MyHub-Link-Signature":signature},body:JSON.stringify(approval),redirect:"error",signal:AbortSignal.timeout(12000)});
    const result=await upstream.json().catch(()=>null);
    if(upstream.ok&&result?.approved===true)return res.json({approved:true});
    const known=["LINK_CODE_INVALID_OR_EXPIRED","LINK_CODE_ALREADY_APPROVED","IDENTITY_ALREADY_LINKED","LINK_SESSION_EXPIRED","APP_ACCESS_DENIED"];
    return res.status(known.includes(result?.error)?409:503).json({error:known.includes(result?.error)?result.error:"LINK_APPROVAL_FAILED"});
  }catch{return res.status(503).json({error:"LINK_SERVICE_UNAVAILABLE"});}
}
