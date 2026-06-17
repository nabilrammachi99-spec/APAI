import { useEffect, useState } from "react";
import type { UseChartAgentReturn, VerdictPayload } from "./hooks/useChartAgent";

interface Props {
  symbol: string;
  timeframe: string;
  agent: UseChartAgentReturn;
  onClose: () => void;
  mode?: "overlay" | "fullscreen";
}

// ── Typewriter text hook ───────────────────────────────────────────────────────
function useTypewriter(text: string | null, speed = 28): string {
  const [displayed, setDisplayed] = useState("");
  useEffect(() => {
    if (!text) { setDisplayed(""); return; }
    setDisplayed("");
    let i = 0;
    const id = setInterval(() => {
      i++;
      setDisplayed(text.slice(0, i));
      if (i >= text.length) clearInterval(id);
    }, speed);
    return () => clearInterval(id);
  }, [text, speed]);
  return displayed;
}

// ── Robot avatar SVG ───────────────────────────────────────────────────────────
function RobotAvatar({ state, direction }: {
  state: "idle" | "analyzing" | "speaking";
  direction?: "BUY" | "SELL" | "HOLD" | null;
}) {
  const eyeColor = direction === "BUY" ? "#22c55e"
    : direction === "SELL" ? "#ef4444"
    : direction === "HOLD" ? "#f59e0b"
    : state === "analyzing" ? "#3b82f6"
    : "#94a3b8";
  const isSpeaking = state === "speaking";
  const isAnalyzing = state === "analyzing";

  return (
    <svg width="72" height="72" viewBox="0 0 72 72" style={{ filter: `drop-shadow(0 0 8px ${eyeColor}44)` }}>
      {/* Body */}
      <rect x="14" y="22" width="44" height="38" rx="10" fill="#0f172a" stroke={eyeColor} strokeWidth="1.5" />
      {/* Screen scanlines */}
      {[28, 34, 40, 46, 52].map(y => (
        <line key={y} x1="18" y1={y} x2="54" y2={y} stroke={eyeColor} strokeWidth="0.3" opacity="0.2" />
      ))}
      {/* Left eye */}
      <circle cx="27" cy="36" r="6" fill={eyeColor} opacity="0.15" />
      <circle cx="27" cy="36" r="4.5" fill={eyeColor} />
      {isAnalyzing ? (
        <g style={{ transformOrigin: "27px 36px", animation: "spin 1s linear infinite" }}>
          <circle cx="27" cy="31.5" r="1.5" fill="white" opacity="0.9" />
        </g>
      ) : (
        <circle cx="27" cy="36" r="2" fill="white" opacity="0.9" />
      )}
      {/* Right eye */}
      <circle cx="45" cy="36" r="6" fill={eyeColor} opacity="0.15" />
      <circle cx="45" cy="36" r="4.5" fill={eyeColor} />
      {isAnalyzing ? (
        <g style={{ transformOrigin: "45px 36px", animation: "spin 1.2s linear infinite reverse" }}>
          <circle cx="45" cy="31.5" r="1.5" fill="white" opacity="0.9" />
        </g>
      ) : (
        <circle cx="45" cy="36" r="2" fill="white" opacity="0.9" />
      )}
      {/* Mouth */}
      {isSpeaking ? (
        <rect x="24" y="47" width="24" height="7" rx="3.5" fill={eyeColor} opacity="0.9" />
      ) : (
        <rect x="26" y="49" width="20" height="4" rx="2" fill={eyeColor} opacity="0.35" />
      )}
      {/* Antenna */}
      <line x1="36" y1="22" x2="36" y2="11" stroke={eyeColor} strokeWidth="2" />
      <circle cx="36" cy="9" r="4" fill={eyeColor} opacity={isAnalyzing ? 1 : 0.5}
        style={isAnalyzing ? { animation: "pulse 0.8s ease-in-out infinite" } : undefined}
      />
      {/* Side vents */}
      <line x1="14" y1="35" x2="10" y2="35" stroke={eyeColor} strokeWidth="2" opacity="0.5" />
      <line x1="14" y1="40" x2="10" y2="40" stroke={eyeColor} strokeWidth="2" opacity="0.5" />
      <line x1="58" y1="35" x2="62" y2="35" stroke={eyeColor} strokeWidth="2" opacity="0.5" />
      <line x1="58" y1="40" x2="62" y2="40" stroke={eyeColor} strokeWidth="2" opacity="0.5" />
    </svg>
  );
}

// ── Verdict card ──────────────────────────────────────────────────────────────
function VerdictCard({ v, symbol }: { v: VerdictPayload; symbol: string }) {
  const isBuy  = v.direction === "BUY";
  const isSell = v.direction === "SELL";
  const color  = isBuy ? "#22c55e" : isSell ? "#ef4444" : "#f59e0b";
  const bg     = isBuy ? "rgba(34,197,94,0.06)" : isSell ? "rgba(239,68,68,0.06)" : "rgba(245,158,11,0.06)";

  const dec = symbol === "BTCUSD" ? 2 : symbol === "ETHUSD" ? 2 : symbol === "XAUUSD" ? 2 : symbol === "XAGUSD" ? 3 : 2;
  const pct = (v2: number) => v.entry > 0 ? `${(((v2 - v.entry) / v.entry) * 100).toFixed(2)}%` : "";
  const rrRaw = v.entry > 0 && v.sl !== v.entry
    ? Math.abs(v.tp1 - v.entry) / Math.abs(v.entry - v.sl)
    : null;

  return (
    <div style={{ background: bg, border: `1px solid ${color}33`, borderRadius: 8, padding: "10px 12px", marginTop: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <div style={{
          padding: "3px 12px", borderRadius: 4, fontSize: 13, fontWeight: 800,
          background: `${color}22`, color, fontFamily: "monospace", letterSpacing: 1.5,
        }}>
          {isBuy ? "▲ BUY" : isSell ? "▼ SELL" : "◆ HOLD"}
        </div>
        <span style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace" }}>
          {v.confidence}% conf.
        </span>
        {rrRaw && <span style={{ fontSize: 10, color, marginLeft: "auto", fontFamily: "monospace" }}>R/R {rrRaw.toFixed(2)}</span>}
      </div>

      {/* Confidence bar */}
      <div style={{ height: 4, background: "#1e293b", borderRadius: 2, marginBottom: 10, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${Math.min(v.confidence, 100)}%`, background: color, borderRadius: 2, transition: "width 1s ease" }} />
      </div>

      {v.entry > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "auto 1fr auto", gap: "4px 8px", fontSize: 11, fontFamily: "monospace" }}>
          <span style={{ color: "#475569" }}>Entry</span>
          <span style={{ color: "#94a3b8" }}>{v.entry.toFixed(dec)}</span>
          <span />
          <span style={{ color: "#475569" }}>TP1</span>
          <span style={{ color: "#22c55e" }}>{v.tp1.toFixed(dec)}</span>
          <span style={{ color: "#22c55e", fontSize: 10 }}>{pct(v.tp1)}</span>
          <span style={{ color: "#475569" }}>TP2</span>
          <span style={{ color: "#22c55e" }}>{v.tp2.toFixed(dec)}</span>
          <span style={{ color: "#22c55e", fontSize: 10 }}>{pct(v.tp2)}</span>
          <span style={{ color: "#475569" }}>SL</span>
          <span style={{ color: "#ef4444" }}>{v.sl.toFixed(dec)}</span>
          <span style={{ color: "#ef4444", fontSize: 10 }}>{pct(v.sl)}</span>
        </div>
      )}

      {v.reasoning && (
        <div style={{
          marginTop: 8, padding: "6px 8px", background: "#0f172a", borderRadius: 4,
          fontSize: 10, color: "#94a3b8", fontFamily: "monospace", lineHeight: 1.5,
          borderLeft: `2px solid ${color}`,
        }}>
          {v.reasoning}
        </div>
      )}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────
export default function ChartAgent({ symbol, timeframe, agent, onClose, mode = "overlay" }: Props) {
  const { isAnalyzing, isPlaying, currentSpeech, verdict, drawings, startAnalysis, stopAnalysis, clearDrawings } = agent;

  const speechText = useTypewriter(currentSpeech);
  const busy = isAnalyzing || isPlaying;

  const avatarState = isAnalyzing ? "analyzing"
    : currentSpeech ? "speaking"
    : "idle";

  const handleAnalyze = () => {
    startAnalysis(symbol, timeframe);
  };

  return (
    <div style={mode === "fullscreen" ? {
      position: "relative",
      width: "100%", flex: 1,
      background: "#0d1117",
      display: "flex", flexDirection: "column",
      fontFamily: "monospace",
      overflow: "hidden",
    } : {
      position: "absolute", right: 0, top: 0, bottom: 0,
      width: 280,
      background: "#0d1117",
      border: "1px solid #1e2d3d",
      borderRadius: "0 0 0 8px",
      display: "flex", flexDirection: "column",
      fontFamily: "monospace",
      zIndex: 50,
      boxShadow: "-8px 0 32px rgba(0,0,0,0.5)",
      overflow: "hidden",
    }}>
      {/* Header */}
      <div style={{
        display: "flex", alignItems: "center", gap: 8,
        padding: "10px 12px",
        borderBottom: "1px solid #1e2d3d",
        background: "#0a0f1a",
      }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: "#38bdf8", letterSpacing: 1.5, flex: 1 }}>
          ⬡ AI CHART AGENT
        </span>
        <button onClick={onClose} style={{
          background: "none", border: "none", color: "#475569",
          cursor: "pointer", fontSize: 16, padding: "0 4px", lineHeight: 1,
        }}>✕</button>
      </div>

      {/* Avatar + speech area */}
      <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10, borderBottom: "1px solid #1e293b" }}>
        <RobotAvatar state={avatarState} direction={verdict?.direction} />

        {/* Speech bubble */}
        {speechText ? (
          <div style={{
            background: "#1e293b", border: "1px solid #334155", borderRadius: 8,
            padding: "8px 12px", fontSize: 11, color: "#e2e8f0", textAlign: "center",
            maxWidth: "100%", lineHeight: 1.5, minHeight: 32,
            boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
          }}>
            "{speechText}<span style={{ opacity: 0.5, animation: "blink 0.7s step-end infinite" }}>|</span>"
          </div>
        ) : isAnalyzing ? (
          <div style={{ fontSize: 11, color: "#64748b", display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ display: "inline-block", animation: "spin 1s linear infinite" }}>⟳</span>
            Analyzing {symbol} {timeframe.toUpperCase()}…
          </div>
        ) : isPlaying ? (
          <div style={{ fontSize: 11, color: "#3b82f6" }}>
            ▶ Executing analysis…
          </div>
        ) : verdict ? (
          <div style={{ fontSize: 11, color: "#64748b" }}>Analysis complete</div>
        ) : (
          <div style={{ fontSize: 11, color: "#475569", textAlign: "center", lineHeight: 1.5 }}>
            Click ANALYZE to start<br/>AI chart markup
          </div>
        )}
      </div>

      {/* Stats / drawings count */}
      {drawings.length > 0 && (
        <div style={{ padding: "6px 12px", borderBottom: "1px solid #1e293b", display: "flex", gap: 8, flexWrap: "wrap" }}>
          {["DRAW_LINE", "DRAW_ZONE", "DRAW_ARROW", "HIGHLIGHT_CANDLE", "DRAW_FIB"].map(type => {
            const count = drawings.filter(d => d.type === type).length;
            if (!count) return null;
            const label: Record<string, string> = {
              DRAW_LINE: "Lines", DRAW_ZONE: "Zones", DRAW_ARROW: "Arrows",
              HIGHLIGHT_CANDLE: "Candles", DRAW_FIB: "Fib",
            };
            return (
              <span key={type} style={{ fontSize: 9, color: "#475569", background: "#1e293b", padding: "2px 6px", borderRadius: 3 }}>
                {count} {label[type]}
              </span>
            );
          })}
        </div>
      )}

      {/* Verdict */}
      {verdict && (
        <div style={{ padding: "0 12px", overflow: "auto", flex: 1 }}>
          <VerdictCard v={verdict} symbol={symbol} />
        </div>
      )}

      {/* Spacer */}
      {!verdict && <div style={{ flex: 1 }} />}

      {/* Buttons */}
      <div style={{ padding: "12px", borderTop: "1px solid #1e2d3d", display: "flex", flexDirection: "column", gap: 6 }}>
        {!busy && verdict && (
          <button onClick={handleAnalyze} style={{
            width: "100%", padding: "8px 0", borderRadius: 5, border: "1px solid #334155",
            background: "#1e293b", color: "#94a3b8", fontSize: 11, fontWeight: 700,
            cursor: "pointer", letterSpacing: 1, fontFamily: "monospace",
          }}>
            🔄 RE-ANALYZE
          </button>
        )}
        <button
          onClick={busy ? stopAnalysis : handleAnalyze}
          disabled={false}
          style={{
            width: "100%", padding: "9px 0", borderRadius: 5, border: "none",
            background: busy ? "#1c2a1c" : "linear-gradient(135deg, #065f46, #047857)",
            color: busy ? "#4ade80" : "#fff",
            fontSize: 12, fontWeight: 800, cursor: "pointer",
            letterSpacing: 1.5, fontFamily: "monospace",
            boxShadow: busy ? "none" : "0 2px 12px rgba(34,197,94,0.3)",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          }}
        >
          {isAnalyzing ? (
            <><span style={{ animation: "spin 1s linear infinite" }}>⟳</span> ANALYZING…</>
          ) : isPlaying ? (
            <><span>⏹</span> STOP</>
          ) : (
            <><span>⬡</span> ANALYZE</>
          )}
        </button>
        {drawings.length > 0 && (
          <button onClick={clearDrawings} style={{
            width: "100%", padding: "7px 0", borderRadius: 5,
            border: "1px solid #1e293b", background: "transparent",
            color: "#475569", fontSize: 10, fontWeight: 700,
            cursor: "pointer", letterSpacing: 1, fontFamily: "monospace",
          }}>
            🗑 CLEAR DRAWINGS
          </button>
        )}
      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
        @keyframes pulse { 0%,100% { opacity:0.4 } 50% { opacity:1 } }
        @keyframes blink { 0%,100% { opacity:1 } 50% { opacity:0 } }
      `}</style>
    </div>
  );
}
