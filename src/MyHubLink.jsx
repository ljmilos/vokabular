import {useState} from "react";

const labels={
  LINK_CODE_INVALID_OR_EXPIRED:"Kod je nevažeći ili je istekao. Kreiraj novi zahtev u MyHub-u.",
  LINK_CODE_ALREADY_APPROVED:"Kod je već odobren.",
  IDENTITY_ALREADY_LINKED:"Ovaj nalog je već povezan.",
  LINK_SESSION_EXPIRED:"MyHub sesija je istekla.",
  APP_ACCESS_DENIED:"Vokabular više nije dodeljen tom MyHub nalogu.",
  SESSION_REQUIRED:"Prijavi se u Vokabular.",
  SESSION_NOT_VERIFIED:"Sesija Vokabulara nije potvrđena. Prijavi se ponovo.",
  VERIFIED_ACCOUNT_REQUIRED:"Potreban je potvrđen Vokabular nalog.",
};
export default function MyHubLink({token,user}){
  const [open,setOpen]=useState(false),[code,setCode]=useState(""),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const reset=()=>{setCode("");setConsent(false);setMessage("");setOpen(false);};
  const approve=async e=>{
    e.preventDefault();
    if(busy||!consent||!token||!/^[A-Za-z0-9_-]{43}$/.test(code.trim()))return;
    setBusy(true);setMessage("Provera zahteva...");
    try{
      const r=await fetch("/api/myhub-link",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({code:code.trim(),confirm:true})});
      const d=await r.json();
      if(!r.ok||!d.approved){setMessage(labels[d.error]||"Povezivanje trenutno nije dostupno.");return;}
      setCode("");setConsent(false);setMessage("Odobreno. Vrati se u MyHub, proveri potvrdu i potvrdi povezivanje.");
    }catch{setMessage("Povezivanje trenutno nije dostupno.");}finally{setBusy(false);}
  };
  return <div style={{position:"relative"}}>
    <button type="button" onClick={()=>open?reset():setOpen(true)} style={{background:"none",border:"1px solid var(--v-border)",color:"var(--v-text)",padding:"7px 11px",borderRadius:8,cursor:"pointer",fontSize:12}}>Poveži MyHub</button>
    {open&&<div role="dialog" aria-label="Poveži MyHub" style={{position:"fixed",inset:0,zIndex:5000,display:"grid",placeItems:"center",background:"rgba(0,0,0,.55)",padding:16}}>
      <form onSubmit={approve} style={{width:"min(100%,480px)",boxSizing:"border-box",background:"var(--v-panel)",color:"var(--v-text)",border:"1px solid var(--v-border)",borderRadius:14,padding:22}}>
        <h2 style={{marginTop:0}}>Poveži Vokabular sa MyHub-om</h2>
        <p>Trenutni nalog: <strong>{user?.email||user?.id}</strong></p>
        <p>Unesi samo jednokratni kod koji si sam kreirao u svom MyHub portalu. Nikada ne odobravaj kod koji ti je poslala druga osoba.</p>
        <label style={{display:"block"}}>Jednokratni kod
          <input value={code} onChange={e=>setCode(e.target.value)} autoComplete="off" spellCheck={false} maxLength={43} required style={{display:"block",width:"100%",boxSizing:"border-box",margin:"8px 0 14px",padding:10,borderRadius:6,border:"1px solid var(--v-border)",background:"var(--v-elevated)",color:"var(--v-text)"}}/>
        </label>
        <label style={{display:"flex",gap:8,alignItems:"start",marginBottom:14}}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> Želim da ovaj postojeći Vokabular nalog povežem sa svojim MyHub nalogom.</label>
        <p style={{fontSize:12,color:"var(--v-muted)"}}>Ne šalju se lozinke niti sesije u MyHub. Baza, reči i postojeći način prijave ostaju nepromenjeni.</p>
        <div role="status" style={{margin:"10px 0",overflowWrap:"anywhere"}}>{message}</div>
        <button disabled={busy||!consent||!token||!/^[A-Za-z0-9_-]{43}$/.test(code.trim())} type="submit" style={{padding:"9px 14px",borderRadius:8,cursor:"pointer",border:0,background:"var(--v-accent)",color:"var(--v-accentText)"}}>Odobri povezivanje</button>
        <button disabled={busy} type="button" onClick={reset} style={{marginLeft:8,padding:"9px 14px",borderRadius:8,background:"var(--v-elevated)",color:"var(--v-text)",border:"1px solid var(--v-border)"}}>Zatvori</button>
      </form>
    </div>}
  </div>;
}
