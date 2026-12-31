import React, { useEffect, useState } from "react";
import { getLocalAISettings, saveLocalAISettings, testLocalAIConnection, type LocalStatus } from "../services/localAIService";

export function LocalAIRuntimeSettings() {
  const initial = getLocalAISettings();
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl);
  const [model, setModel] = useState(initial.model);
  const [apiKey, setApiKey] = useState(initial.apiKey);
  const [status, setStatus] = useState<LocalStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    testLocalAIConnection().then((s) => { if (active) setStatus(s); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const save = () => {
    saveLocalAISettings({ baseUrl, model, apiKey });
    setMessage("Local runtime settings saved in this browser session.");
  };

  const test = async () => {
    setBusy(true); setMessage("");
    saveLocalAISettings({ baseUrl, model, apiKey });
    try {
      const result = await testLocalAIConnection();
      setStatus(result);
      setMessage("Qwen local runtime connected. No cloud AI fallback is configured.");
    } catch (error) {
      setStatus(null);
      setMessage(error instanceof Error ? error.message : "Local runtime unavailable.");
    } finally { setBusy(false); }
  };

  return (
    <main style={{ maxWidth: 860, margin: "0 auto", padding: 28, color: "#e7f5ff" }}>
      <header style={{ marginBottom: 24 }}>
        <p style={{ color: "#00d4ff", letterSpacing: ".18em", fontSize: 11 }}>ARCHITECT AI / LOCAL INTELLIGENCE</p>
        <h1 style={{ fontSize: 28, fontWeight: 800 }}>Local Qwen Runtime</h1>
        <p style={{ color: "#9fb3c8" }}>Run Qwen3.5:4B on this computer. The app will not send prompts to a hosted AI service when the local runtime is unavailable.</p>
      </header>
      <section style={{ background: "rgba(13,27,52,.92)", border: "1px solid rgba(0,212,255,.25)", borderRadius: 16, padding: 22, display: "grid", gap: 16 }}>
        <label style={{ display: "grid", gap: 6 }}>Local server URL
          <input value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="http://127.0.0.1:9931" style={fieldStyle} />
        </label>
        <label style={{ display: "grid", gap: 6 }}>Model ID
          <input value={model} onChange={e => setModel(e.target.value)} placeholder="qwen3.5-4b-local" style={fieldStyle} />
        </label>
        <label style={{ display: "grid", gap: 6 }}>Local API key (session only)
          <input type="password" autoComplete="off" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="Same key passed to llama-server" style={fieldStyle} />
        </label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <button onClick={save} style={buttonStyle}>Save settings</button>
          <button onClick={test} disabled={busy} style={{ ...buttonStyle, background: "#007e91" }}>{busy ? "Testing…" : "Test local connection"}</button>
        </div>
        <div role="status" aria-live="polite" style={{ color: status?.online ? "#68e6ad" : "#ffc36b", fontSize: 13 }}>
          {status?.online ? `CONNECTED · ${status.modelName} · ${status.activeEndpoint}` : "NOT CONNECTED · Local inference unavailable"}
        </div>
        {message && <p style={{ color: "#c6d8e8", fontSize: 13 }}>{message}</p>}
      </section>
      <p style={{ color: "#91a5ba", fontSize: 12, marginTop: 16 }}>The API key is stored in session storage, not local storage. Only loopback URLs are accepted. Qwen inference is local; external breach checks and account-provider sync still require internet access.</p>
    </main>
  );
}

const fieldStyle: React.CSSProperties = { width: "100%", padding: "12px 14px", color: "#e7f5ff", background: "#071326", border: "1px solid rgba(0,212,255,.28)", borderRadius: 8 };
const buttonStyle: React.CSSProperties = { padding: "11px 16px", color: "white", background: "#075b83", border: 0, borderRadius: 8, cursor: "pointer", fontWeight: 700 };
