import { useState, useEffect, useRef } from "react";

interface TFResult {
  interval: string;
  signal: "BUY" | "SELL" | "HOLD";
  confidence: number;
  patterns: { name: string; type: string; reliability: number }[];
  indicators: { rsi: number | null; macdHist: number | null; ema9: number | null; ema200: number | null };
  entryPrice: number;
  tp1: number; tp2: number; tp3: number; sl: number;
}

interface DeepResult {
  symbol: string;
  timeframes: TFResult[];
  overall: {
    verdict: string;
    bullPct: number; bearPct: number; rr: number;
    entry: number; tp1: number; tp2: number; tp3: number; sl: number;
  };
}

interface Props {
  symbol: string;
  display: string;
  decimals: number;
  lang?: "en" | "fr" | "ar";
  onClose: () => void;
}

const VERDICT_COLOR: Record<string, string> = {
  "STRONG BUY": "#00e676", "BUY": "#26a69a",
  "NEUTRAL": "#64748b",
  "SELL": "#ef5350", "STRONG SELL": "#f44336",
};

function sigColor(sig: string) {
  return sig === "BUY" ? "#26a69a" : sig === "SELL" ? "#ef5350" : "#64748b";
}
function sigIcon(sig: string) {
  return sig === "BUY" ? "▲" : sig === "SELL" ? "▼" : "◆";
}

export default function DeepAnalysis({ symbol, display, decimals, lang = "en", onClose }: Props) {
  const [loading, setLoading]     = useState(true);
  const [result, setResult]       = useState<DeepResult | null>(null);
  const [error, setError]         = useState<string | null>(null);
  const [aiText, setAiText]       = useState("");
  const [aiDone, setAiDone]       = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const aiRef = useRef<HTMLDivElement>(null);

  const fmt = (n: number | null | undefined) =>
    n == null ? "—" : n.toFixed(decimals);

  useEffect(() => { run(); }, [symbol]);

  useEffect(() => {
    aiRef.current?.scrollTo({ top: aiRef.current.scrollHeight, behavior: "smooth" });
  }, [aiText]);

  async function run() {
    setLoading(true); setError(null); setResult(null);
    setAiText(""); setAiDone(false); setAiLoading(false);
    try {
      const res = await fetch(`/api/deep-analysis/${symbol}`);
      if (!res.ok) throw new Error("analysis failed");
      const data: DeepResult = await res.json();
      setResult(data);
      setLoading(false);
      streamAI(data);
    } catch {
      setError("Deep analysis failed. Check connection and try again.");
      setLoading(false);
    }
  }

  async function streamAI(data: DeepResult) {
    setAiLoading(true);
    try {
      const res = await fetch("/api/ai/deep-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: data.symbol, timeframes: data.timeframes, overall: data.overall, lang }),
      });
      if (!res.ok || !res.body) { setAiLoading(false); return; }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          try {
            const p = JSON.parse(line.slice(5).trim()) as { content?: string; done?: boolean; error?: string };
            if (p.content) setAiText(t => t + p.content!);
            if (p.done) setAiDone(true);
          } catch { /* skip */ }
        }
      }
    } catch { /* silent */ }
    setAiLoading(false);
  }

  function renderText(text: string) {
    return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**")
        ? <strong key={i} style={{ color: "#e2e8f0" }}>{part.slice(2, -2)}</strong>
        : <span key={i}>{part}</span>
    );
  }

  return (
    <div className="da-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="da-panel">

        {/* ── Header ── */}
        <div className="da-header">
          <div className="da-header-left">
            <span style={{ fontSize: 22 }}>🔬</span>
            <div>
              <div className="da-title">DEEP ANALYSIS</div>
              <div className="da-sub">{display} · ALL TIMEFRAMES · AI POWERED</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {!loading && (
              <button className="da-refresh-btn" onClick={run}>↺ RESCAN</button>
            )}
            <button className="da-close-btn" onClick={onClose}>✕</button>
          </div>
        </div>

        {/* ── Loading ── */}
        {loading && (
          <div className="da-loading">
            <div className="da-spinner" />
            <div className="da-loading-text">Scanning all timeframes…</div>
            <div className="da-loading-sub">15M · 1H · 4H · 1D · 1W</div>
          </div>
        )}

        {/* ── Error ── */}
        {error && !loading && (
          <div className="da-error">
            <span>⚠</span> {error}
            <button className="da-refresh-btn" onClick={run} style={{ marginLeft: 12 }}>Retry</button>
          </div>
        )}

        {/* ── Results ── */}
        {result && !loading && (
          <div className="da-content">

            {/* Multi-TF table */}
            <div className="da-section-label">MULTI-TIMEFRAME SIGNALS</div>
            <div className="da-tf-rows">
              {result.timeframes.map(tf => (
                <div key={tf.interval} className="da-tf-row">
                  <div className="da-tf-label">{tf.interval.toUpperCase()}</div>

                  <div className="da-tf-sig" style={{ color: sigColor(tf.signal) }}>
                    {sigIcon(tf.signal)} {tf.signal}
                  </div>

                  <div className="da-conf-wrap">
                    <div className="da-conf-track">
                      <div className="da-conf-fill" style={{ width: `${tf.confidence}%`, background: sigColor(tf.signal) }} />
                    </div>
                    <span className="da-conf-pct" style={{ color: sigColor(tf.signal) }}>{tf.confidence}%</span>
                  </div>

                  <div className="da-tf-inds">
                    <span className={`da-ind-chip ${tf.indicators.rsi != null ? (tf.indicators.rsi > 70 ? "chip-red" : tf.indicators.rsi < 30 ? "chip-green" : "chip-gray") : "chip-gray"}`}>
                      RSI {tf.indicators.rsi?.toFixed(0) ?? "—"}
                    </span>
                    <span className={`da-ind-chip ${tf.indicators.macdHist != null ? (tf.indicators.macdHist > 0 ? "chip-green" : "chip-red") : "chip-gray"}`}>
                      MACD {tf.indicators.macdHist != null ? (tf.indicators.macdHist > 0 ? "▲" : "▼") : "—"}
                    </span>
                  </div>

                  <div className="da-tf-patterns">
                    {tf.patterns.length === 0 ? (
                      <span style={{ color: "#334155", fontSize: 9 }}>No patterns</span>
                    ) : tf.patterns.slice(0, 2).map(p => (
                      <span key={p.name} className={`da-pat-chip ${p.type === "bullish" ? "chip-green" : p.type === "bearish" ? "chip-red" : "chip-gray"}`}>
                        {p.name}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Bull / Bear bar */}
            <div className="da-section-label" style={{ marginTop: 16 }}>BULL vs BEAR PROBABILITY</div>
            <div className="da-bb-bar">
              {result.overall.bullPct > 0 && (
                <div className="da-bb-bull" style={{ flex: result.overall.bullPct }}>
                  ▲ {result.overall.bullPct}%
                </div>
              )}
              {result.overall.bearPct > 0 && (
                <div className="da-bb-bear" style={{ flex: result.overall.bearPct }}>
                  {result.overall.bearPct}% ▼
                </div>
              )}
            </div>

            {/* Verdict */}
            <div className="da-verdict-box" style={{ borderColor: (VERDICT_COLOR[result.overall.verdict] ?? "#64748b") + "55" }}>
              <div className="da-verdict-label">FINAL VERDICT</div>
              <div className="da-verdict-text" style={{ color: VERDICT_COLOR[result.overall.verdict] ?? "#64748b" }}>
                {["STRONG BUY","BUY"].includes(result.overall.verdict) ? "▲" : ["STRONG SELL","SELL"].includes(result.overall.verdict) ? "▼" : "◆"}
                &nbsp;{result.overall.verdict}
              </div>
              <div className="da-rr-badge">R/R 1:{result.overall.rr}</div>
            </div>

            {/* Key levels */}
            <div className="da-section-label" style={{ marginTop: 16 }}>KEY LEVELS</div>
            <div className="da-levels-grid">
              <div className="da-level-item da-level-entry">
                <div className="da-level-lbl">ENTRY</div>
                <div className="da-level-val">{fmt(result.overall.entry)}</div>
              </div>
              <div className="da-level-item da-level-sl">
                <div className="da-level-lbl">STOP LOSS</div>
                <div className="da-level-val">{fmt(result.overall.sl)}</div>
              </div>
              <div className="da-level-item da-level-tp">
                <div className="da-level-lbl">TP1</div>
                <div className="da-level-val">{fmt(result.overall.tp1)}</div>
                <div className="da-level-pct">{result.overall.entry ? `${(((result.overall.tp1 - result.overall.entry) / result.overall.entry) * 100).toFixed(2)}%` : ""}</div>
              </div>
              <div className="da-level-item da-level-tp">
                <div className="da-level-lbl">TP2</div>
                <div className="da-level-val">{fmt(result.overall.tp2)}</div>
                <div className="da-level-pct">{result.overall.entry ? `${(((result.overall.tp2 - result.overall.entry) / result.overall.entry) * 100).toFixed(2)}%` : ""}</div>
              </div>
              <div className="da-level-item da-level-tp">
                <div className="da-level-lbl">TP3</div>
                <div className="da-level-val">{fmt(result.overall.tp3)}</div>
                <div className="da-level-pct">{result.overall.entry ? `${(((result.overall.tp3 - result.overall.entry) / result.overall.entry) * 100).toFixed(2)}%` : ""}</div>
              </div>
            </div>

            {/* AI Analysis */}
            <div className="da-section-label" style={{ marginTop: 16 }}>
              AI EXPERT ANALYSIS
              {aiLoading && <span className="da-ai-spinning"> ⟳</span>}
              {aiDone && <span style={{ color: "#26a69a", fontSize: 9, marginLeft: 6 }}>✓ COMPLETE</span>}
            </div>
            <div ref={aiRef} className="da-ai-box">
              {aiText ? renderText(aiText) : (
                aiLoading ? (
                  <span className="ai-typing"><span /><span /><span /></span>
                ) : null
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
