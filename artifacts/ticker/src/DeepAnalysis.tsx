import { useState, useEffect, useRef } from "react";

interface TFResult {
  interval: string;
  signal: "BUY" | "SELL" | "HOLD";
  confidence: number;
  counterTrend: boolean;
  emaTrend: "bullish" | "bearish" | "neutral";
  patterns: { name: string; type: string; reliability: number }[];
  indicators: {
    rsi: number | null;
    macdHist: number | null;
    ema9: number | null;
    ema200: number | null;
    bbPosition: "above" | "below" | "inside" | null;
    bbWidthPct: number | null;
    volumeRatio: number | null;
  };
  entryPrice: number;
  tp1: number; tp2: number; tp3: number; sl: number;
}

interface DeepResult {
  symbol: string;
  timeframes: TFResult[];
  overall: {
    verdict: string;
    bullPct: number; bearPct: number; rr: number;
    confidence: number;
    entry: number; tp1: number; tp2: number; tp3: number; sl: number;
    emaTrend: "bullish" | "bearish" | "neutral";
    isCounterTrend: boolean;
    positionSize: string;
    slPct: number;
    riskColor: "green" | "orange" | "red";
    invalidation: string;
    conflictWarning: string | null;
    volumeConfirmation: string | null;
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
  "STRONG BUY":        "#00e676",
  "BUY":               "#26a69a",
  "COUNTER-TREND BUY": "#f59e0b",
  "NEUTRAL":           "#64748b",
  "COUNTER-TREND SELL":"#f59e0b",
  "SELL":              "#ef5350",
  "STRONG SELL":       "#f44336",
};

function sigColor(sig: string) {
  return sig === "BUY" ? "#26a69a" : sig === "SELL" ? "#ef5350" : "#64748b";
}
function sigIcon(sig: string) {
  return sig === "BUY" ? "▲" : sig === "SELL" ? "▼" : "◆";
}
function bbChipColor(pos: string | null) {
  if (pos === "above") return "chip-red";
  if (pos === "below") return "chip-green";
  return "chip-gray";
}
function bbChipLabel(pos: string | null) {
  if (pos === "above") return "BB↑OB";
  if (pos === "below") return "BB↓OS";
  return "BB mid";
}
function volChipColor(ratio: number | null) {
  if (ratio == null) return "chip-gray";
  if (ratio > 1.5) return "chip-green";
  if (ratio < 0.7) return "chip-red";
  return "chip-gray";
}

const RISK_LABELS = {
  en: {
    title: "RISK MANAGEMENT",
    posSize: "RECOMMENDED POSITION SIZE",
    riskPer: "RISK PER TRADE",
    riskCaption: "1% of capital",
    invalidate: "INVALIDATION CONDITION",
    capped: "* Confidence capped at 82% — no signal is 100% certain",
    counterBuy: "⚠ Counter-trend signal — EMA alignment is bearish. Reduce position size. TP1 only recommended.",
    counterSell: "⚠ Counter-trend signal — EMA alignment is bullish. Reduce position size. TP1 only recommended.",
  },
  fr: {
    title: "GESTION DU RISQUE",
    posSize: "TAILLE DE POSITION RECOMMANDÉE",
    riskPer: "RISQUE PAR TRADE",
    riskCaption: "1% du capital",
    invalidate: "CONDITION D'INVALIDATION",
    capped: "* Confiance plafonnée à 82% — aucun signal n'est certain à 100%",
    counterBuy: "⚠ Signal contre-tendance — Alignement EMA baissier. Réduire la position. TP1 seulement recommandé.",
    counterSell: "⚠ Signal contre-tendance — Alignement EMA haussier. Réduire la position. TP1 seulement recommandé.",
  },
  ar: {
    title: "إدارة المخاطر",
    posSize: "حجم المركز الموصى به",
    riskPer: "المخاطرة لكل صفقة",
    riskCaption: "1% من رأس المال",
    invalidate: "شرط الإلغاء",
    capped: "* الثقة محدودة بـ 82% — لا توجد إشارة مؤكدة 100%",
    counterBuy: "⚠ إشارة عكس الاتجاه — المتوسطات هابطة. قلل حجم المركز. يُوصى بـ TP1 فقط.",
    counterSell: "⚠ إشارة عكس الاتجاه — المتوسطات صاعدة. قلل حجم المركز. يُوصى بـ TP1 فقط.",
  },
};

export default function DeepAnalysis({ symbol, display, decimals, lang = "en", onClose }: Props) {
  const [loading, setLoading]     = useState(true);
  const [result, setResult]       = useState<DeepResult | null>(null);
  const [error, setError]         = useState<string | null>(null);
  const [aiText, setAiText]       = useState("");
  const [aiDone, setAiDone]       = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const aiRef = useRef<HTMLDivElement>(null);

  const L = RISK_LABELS[lang] ?? RISK_LABELS.en;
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
            const p = JSON.parse(line.slice(5).trim()) as { content?: string; done?: boolean };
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
            <div className="da-loading-sub">15M · 30M · 1H · 4H · 1D</div>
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

            {/* Timeframe conflict warning */}
            {result.overall.conflictWarning && (
              <div className="da-counter-trend-banner" style={{ background: "rgba(239,83,80,0.12)", borderColor: "#ef535044" }}>
                {result.overall.conflictWarning}
              </div>
            )}

            {/* Counter-trend warning */}
            {result.overall.isCounterTrend && !result.overall.conflictWarning && (
              <div className="da-counter-trend-banner">
                {result.overall.verdict.includes("BUY") ? L.counterBuy : L.counterSell}
              </div>
            )}

            {/* Volume confirmation badge */}
            {result.overall.volumeConfirmation && (
              <div style={{
                fontSize: 10, padding: "4px 10px", marginBottom: 8,
                borderRadius: 4, background: "rgba(30,41,59,0.7)",
                color: result.overall.volumeConfirmation.startsWith("✅") ? "#26a69a"
                  : result.overall.volumeConfirmation.startsWith("⚠️") ? "#f59e0b"
                  : "#64748b",
                border: "1px solid #1e293b",
              }}>
                {result.overall.volumeConfirmation}
              </div>
            )}

            {/* Multi-TF table */}
            <div className="da-section-label">MULTI-TIMEFRAME SIGNALS</div>
            <div className="da-tf-rows">
              {result.timeframes.map(tf => (
                <div key={tf.interval} className={`da-tf-row ${tf.counterTrend ? "da-tf-counter" : ""}`}>
                  <div className="da-tf-label">{tf.interval.toUpperCase()}</div>

                  <div className="da-tf-sig" style={{ color: tf.counterTrend ? "#f59e0b" : sigColor(tf.signal) }}>
                    {sigIcon(tf.signal)} {tf.signal}
                    {tf.counterTrend && <span className="da-ct-tag">CT</span>}
                  </div>

                  <div className="da-conf-wrap">
                    <div className="da-conf-track">
                      <div className="da-conf-fill" style={{
                        width: `${tf.confidence}%`,
                        background: tf.counterTrend ? "#f59e0b" : sigColor(tf.signal),
                      }} />
                    </div>
                    <span className="da-conf-pct" style={{ color: tf.counterTrend ? "#f59e0b" : sigColor(tf.signal) }}>
                      {tf.confidence}%
                    </span>
                  </div>

                  <div className="da-tf-inds">
                    <span className={`da-ind-chip ${tf.indicators.rsi != null ? (tf.indicators.rsi > 70 ? "chip-red" : tf.indicators.rsi < 30 ? "chip-green" : "chip-gray") : "chip-gray"}`}>
                      RSI {tf.indicators.rsi?.toFixed(0) ?? "N/A"}
                    </span>
                    <span className={`da-ind-chip ${tf.indicators.macdHist != null ? (tf.indicators.macdHist > 0 ? "chip-green" : "chip-red") : "chip-gray"}`}>
                      MACD {tf.indicators.macdHist != null ? (tf.indicators.macdHist > 0 ? "▲" : "▼") : "—"}
                    </span>
                    {tf.indicators.bbPosition != null && (
                      <span className={`da-ind-chip ${bbChipColor(tf.indicators.bbPosition)}`}>
                        {bbChipLabel(tf.indicators.bbPosition)}
                      </span>
                    )}
                    {tf.indicators.volumeRatio != null && (
                      <span className={`da-ind-chip ${volChipColor(tf.indicators.volumeRatio)}`}>
                        V {tf.indicators.volumeRatio.toFixed(1)}×
                      </span>
                    )}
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
                {["STRONG BUY","BUY","COUNTER-TREND BUY"].includes(result.overall.verdict) ? "▲"
                  : ["STRONG SELL","SELL","COUNTER-TREND SELL"].includes(result.overall.verdict) ? "▼" : "◆"}
                &nbsp;{result.overall.verdict}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div className="da-rr-badge">R/R 1:{result.overall.rr}</div>
                {result.overall.confidence != null && (
                  <div className="da-rr-badge" style={{
                    background: "rgba(30,41,59,0.8)",
                    color: result.overall.confidence >= 65 ? "#26a69a" : result.overall.confidence >= 55 ? "#f59e0b" : "#64748b",
                  }}>
                    {result.overall.confidence}% conf
                  </div>
                )}
              </div>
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

            {/* ── Risk Management Panel ── */}
            <div className="da-section-label" style={{ marginTop: 16 }}>{L.title}</div>
            <div className="da-risk-panel">
              <div className="da-risk-row">
                <div className="da-risk-lbl">{L.posSize}</div>
                <div className={`da-risk-val ${result.overall.positionSize.includes("100") ? "risk-green" : "risk-orange"}`}>
                  {result.overall.positionSize}
                </div>
              </div>
              <div className="da-risk-row">
                <div className="da-risk-lbl">{L.riskPer} ({L.riskCaption})</div>
                <div className={`da-risk-val risk-${result.overall.riskColor}`}>
                  {result.overall.slPct}%
                  <span className={`da-risk-dot risk-dot-${result.overall.riskColor}`} />
                </div>
              </div>
              <div className="da-risk-row da-risk-row-full">
                <div className="da-risk-lbl">{L.invalidate}</div>
                <div className="da-risk-invalidation">{result.overall.invalidation}</div>
              </div>
              <div className="da-risk-note">{L.capped}</div>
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
