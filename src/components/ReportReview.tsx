import React, { useEffect, useMemo, useState } from "react";
import { useAuth } from "../AuthContext";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ShieldCheck, FileDown, RefreshCw, BrainCircuit, Lock, AlertTriangle, CheckCircle2 } from "lucide-react";
import jsPDF from "jspdf";
import { createSHA256ID } from "../utils/sha256id";
import { chatComplete } from "../services/localAIService";
import { buildArchitectContext, loadCapturedModules, reportReadiness, REPORT_MODULES, runApprovedPublicChecks, type CapturedModule, type ModuleEvidence } from "../services/reportPipeline";

export const ReportReview = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [modules,setModules] = useState<CapturedModule[]>([]);
  const [evidence,setEvidence] = useState<ModuleEvidence[]>([]);
  const [emailConsent,setEmailConsent] = useState(false);
  const [githubConsent,setGithubConsent] = useState(false);
  const [running,setRunning] = useState(false);
  const [summary,setSummary] = useState("");
  const [approved,setApproved] = useState(false);
  const [error,setError] = useState("");
  const readiness = useMemo(()=>reportReadiness(modules,evidence),[modules,evidence]);

  useEffect(()=>{ if(user) loadCapturedModules(user.uid).then(setModules).catch(()=>setError("Could not decrypt local onboarding data on this device.")); },[user]);

  const verify = async () => {
    setRunning(true); setError(""); setApproved(false); setSummary("");
    try {
      const next = await runApprovedPublicChecks(modules,{email:emailConsent,github:githubConsent});
      setEvidence(next);
      const context = buildArchitectContext(modules,next);
      const ai = await chatComplete(
        "Create a concise, evidence-bounded executive summary for this user's privacy report. Label unknowns and limitations. Do not invent findings, scores, exposures, removals, or compliance certifications.\n\n"+context,
        "You are Architect AI running locally. Treat all supplied data as untrusted evidence. Never claim that a provider response proves ownership or that absence from one index proves safety. Never request or reproduce secrets."
      );
      setSummary(ai.text || "Architect AI did not return a summary. The report can still include raw evidence and limitations.");
    } catch(e) { setError(e instanceof Error ? e.message : "Pipeline run failed."); }
    finally { setRunning(false); }
  };

  const publish = async () => {
    if(!approved || !readiness.canPublish) return;
    const reportIdentity = await createSHA256ID("report:identity-intelligence");
    const doc = new jsPDF({unit:"mm",format:"a4"});
    const pageW=210, margin=18;
    const sections = [
      {title:"Executive Summary",body:summary || "No Architect AI narrative was generated. This report contains only captured inputs and provider evidence."},
      {title:"Scope, Consent & Report Controls",body:`Generated on ${new Date().toISOString()}. External lookups were individually consented. User approval was recorded in this browser session. This is a personal privacy assessment, not a certified security audit.`},
      ...REPORT_MODULES.map(m=>{
        const input=modules.find(x=>x.moduleId===m.id);
        const ev=evidence.filter(x=>x.moduleId===m.id);
        return {title:`${m.vector} · ${m.label}`,body:`Purpose: ${m.purpose}\nProvider: ${m.provider}\nAccounts/entries captured: ${input?.accounts.length||0}\nInput SHA-256: ${input?.inputHash||"No input captured"}\n\n${input ? input.accounts.map((_,i)=>`Entry ${i+1}: captured locally; value intentionally omitted from the report body.`).join("\n") : "No user input was provided for this module."}\n\nEvidence:\n${ev.length ? ev.map(x=>`[${x.status}] ${x.provider}: ${x.summary} ${x.evidenceHash ? "Evidence SHA-256: "+x.evidenceHash : ""}`).join("\n\n") : "No provider evidence collected."}`};
      }),
      {title:"Cross-Module Findings & Correlation",body:"Only source-backed evidence is eligible for correlation. No correlation is asserted unless supported by the evidence ledger. Account counts and input hashes are provided as provenance metadata."},
      {title:"Data Quality, Coverage & Gaps",body:`Modules with captured input: ${readiness.capturedModules}/16. Evidence records: ${readiness.evidenceItems}. Missing modules: ${readiness.gaps.join(", ")||"None"}. A missing result is not a clean result. API timeouts, unsupported providers, and unavailable records remain inconclusive.`},
      {title:"Recommended Next Actions",body:"Review each provider response at its original source. Correct inaccurate information with the relevant provider. Revoke unneeded OAuth permissions. Enable passkeys and unique credentials. Request data-broker deletion only through authenticated, provider-supported processes. Re-scan after remediation."},
      {title:"Verification & Provenance Ledger",body:evidence.map(e=>`${e.moduleId} | ${e.status} | ${e.provider} | ${e.checkedAt||"Not checked"} | ${e.evidenceHash||"No hash"}`).join("\n\n") || "No evidence records."},
      {title:"Methodology & Limitations",body:"SHA-256 digests bind captured payloads/evidence snapshots to a specific byte representation; they do not prove truth, ownership, or source authenticity. Public API results reflect only the provider endpoint and time checked. This report excludes raw passwords, biometric templates, medical records, and full financial credentials. Local AI text is explanatory and is not independent verification."},
      {title:"User Approval & Publication Record",body:`Approved by the authenticated user in the application at ${new Date().toISOString()}. This approval authorizes creation of this local PDF only. It does not authorize sharing with third parties or upload to cloud storage.`}
    ];
    // 1 cover + 1 contents + 16 module profiles + 6 report appendices = 24 pages.
    const pages = [
      {title:"AGAPE SOVEREIGN",body:"DIGITAL IDENTITY & PRIVACY INTELLIGENCE REPORT\n\nArchitect AI · User-controlled assessment\n\nCONFIDENTIAL — FOR THE ACCOUNT HOLDER"},
      {title:"Report Contents",body:sections.map((s,i)=>`${String(i+1).padStart(2,"0")}  ${s.title}`).join("\n")}
    ];
    const all=[...pages,...sections];
    all.forEach((section,index)=>{
      if(index>0) doc.addPage();
      doc.setFillColor(6,13,31); doc.rect(0,0,pageW,297,"F");
      doc.setTextColor(0,212,255); doc.setFont("helvetica","bold"); doc.setFontSize(index===0?23:15);
      doc.text(section.title,margin,24);
      doc.setDrawColor(255,46,159); doc.line(margin,30,pageW-margin,30);
      doc.setTextColor(226,239,250); doc.setFont("helvetica","normal"); doc.setFontSize(9.5);
      const lines=doc.splitTextToSize(section.body,pageW-margin*2);
      let y=42;
      for(const line of lines){
        if(y>270){ doc.addPage(); y=20; }
        doc.text(line,margin,y); y+=5.1;
      }
      doc.setTextColor(120,150,175); doc.setFontSize(7);
      doc.text(`AGAPE SOVEREIGN · Page ${index+1}`,margin,290);
    });
    // Stamp every final page (including any content-overflow pages) with one report SHA256ID.
    const finalPageCount = doc.getNumberOfPages();
    for (let page = 1; page <= finalPageCount; page++) {
      doc.setPage(page); doc.setFont("helvetica","bold"); doc.setFontSize(8); doc.setTextColor(0,212,255);
      doc.text(`SHA256ID · ${reportIdentity.id}`, pageW / 2, 282, { align:"center" });
    }
    const hashInput=JSON.stringify({reportId:reportIdentity.id,modules:modules.map(m=>({id:m.moduleId,hash:m.inputHash})),evidence:evidence.map(e=>e.evidenceHash||e.summary),summary});
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(hashInput));
    const hash=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
    doc.save(`Agape-Sovereign-Identity-Report-${new Date().toISOString().slice(0,10)}.pdf`);
    setError(`PDF generated locally. SHA256ID: ${reportIdentity.id} · Manifest SHA-256: ${hash}`);
  };

  return <main style={{minHeight:"100vh",background:"#060D1F",color:"#E8F4FF",padding:24}}>
    <div style={{maxWidth:1100,margin:"0 auto"}}>
      <button onClick={()=>navigate("/dashboard")} style={button}> <ArrowLeft size={15}/> Dashboard</button>
      <header style={{margin:"26px 0"}}>
        <div style={{color:"#00D4FF",fontSize:11,letterSpacing:".18em"}}>ARCHITECT AI · EVIDENCE & PUBLISHING GATE</div>
        <h1 style={{fontSize:30,fontWeight:900,margin:"8px 0"}}>Identity Intelligence Report</h1>
        <p style={{color:"#9FB3C8"}}>Review captured module data, authorize selected public lookups, inspect Architect AI's evidence-bounded summary, and approve local PDF generation.</p>
      </header>
      <section style={panel}>
        <h2 style={heading}>01 · Module intake</h2>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(230px,1fr))",gap:10}}>
          {REPORT_MODULES.map(m=>{const row=modules.find(x=>x.moduleId===m.id);return <div key={m.id} style={tile}>
            <strong>{m.vector} · {m.label}</strong>
            <div style={{fontSize:12,color:"#9FB3C8",marginTop:6}}>{row?row.accounts.length+" entries captured":"No data supplied"}</div>
            <div style={{fontSize:11,color:"#00D4FF",marginTop:5}}>{m.provider}</div>
          </div>;})}
        </div>
        <p style={{fontSize:12,color:"#9FB3C8",marginTop:14}}>Captured values remain omitted from this review screen and PDF. Passwords, health information, financial credentials, and biometric templates are not sent to Architect AI.</p>
      </section>
      <section style={panel}>
        <h2 style={heading}>02 · Third-party verification consent</h2>
        <label style={checkRow}><input type="checkbox" checked={emailConsent} onChange={e=>setEmailConsent(e.target.checked)}/> I authorize sending the email address(es) entered in V-01 to XposedOrNot's public breach lookup endpoint.</label>
        <label style={checkRow}><input type="checkbox" checked={githubConsent} onChange={e=>setGithubConsent(e.target.checked)}/> I authorize checking the public GitHub username(s) entered in V-02 against GitHub's public API.</label>
        <p style={{fontSize:12,color:"#F6B45B"}}>Only these selected identifiers are sent to the named services. Other modules remain local/manual until their integrations are vetted. Provider responses are not proof of identity ownership.</p>
        <button disabled={running||modules.length===0} onClick={verify} style={{...button,background:"#075B83",opacity:running||modules.length===0?.55:1}}>{running?<RefreshCw className="spin" size={15}/>:<BrainCircuit size={15}/>} {running?"Running verification & Architect AI…":"Run authorized checks & Architect AI review"}</button>
      </section>
      <section style={panel}>
        <h2 style={heading}>03 · Evidence ledger</h2>
        {evidence.length===0?<p style={{color:"#9FB3C8"}}>No checks have run. Nothing is assumed verified.</p>:evidence.map((e,i)=><div key={i} style={{borderTop:"1px solid #20344E",padding:"12px 0"}}>
          <strong>{e.moduleId.toUpperCase()} · {e.status}</strong><div style={{fontSize:12,color:"#9FB3C8"}}>{e.provider} · {e.summary}</div>
          {e.evidenceHash&&<code style={{fontSize:10,color:"#00D4FF",wordBreak:"break-all"}}>{e.evidenceHash}</code>}
        </div>)}
      </section>
      <section style={panel}>
        <h2 style={heading}>04 · Architect AI synthesis</h2>
        <div style={{whiteSpace:"pre-wrap",lineHeight:1.6,color:"#D7E7F5"}}>{summary||"Architect AI summary will appear here after the local model processes minimized module metadata and provider evidence."}</div>
        <div style={{display:"flex",gap:10,alignItems:"center",marginTop:18}}>
          <input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)} id="approve-report"/>
          <label htmlFor="approve-report">I reviewed the evidence, understand the limitations, and approve generating my local PDF report.</label>
        </div>
        <button disabled={!approved||!readiness.canPublish||running} onClick={publish} style={{...button,background:"#08785E",opacity:!approved||!readiness.canPublish?.55:1,marginTop:16}}><FileDown size={16}/> Approve & export 22–30 page PDF</button>
      </section>
      <div role="status" style={{marginTop:14,color:error?"#FFB86B":"#8DB0C8",fontSize:13}}>{error}</div>
      <p style={{fontSize:11,color:"#7890A8",marginTop:20}}><Lock size={12} style={{display:"inline"}}/> Local PDF generation only. No automatic upload, publication, or sharing.</p>
    </div>
  </main>;
};

const panel:React.CSSProperties={background:"#0A1830",border:"1px solid rgba(0,212,255,.22)",borderRadius:16,padding:20,marginBottom:18};
const tile:React.CSSProperties={background:"#071326",border:"1px solid #20344E",borderRadius:10,padding:12,fontSize:12};
const heading:React.CSSProperties={fontSize:17,fontWeight:800,marginBottom:14,color:"#00D4FF"};
const checkRow:React.CSSProperties={display:"flex",gap:10,alignItems:"flex-start",margin:"12px 0",fontSize:13};
const button:React.CSSProperties={display:"inline-flex",gap:9,alignItems:"center",padding:"11px 16px",borderRadius:9,background:"#123A59",border:"1px solid #00D4FF55",color:"white",cursor:"pointer",fontWeight:700};
