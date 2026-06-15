import { useState, useRef, useCallback } from "react";

// ── Drawing types ──────────────────────────────────────────────────────────────
export type DrawingType =
  | { id: string; type: "DRAW_LINE";       x1: number; y1: number; x2: number; y2: number; color: string; width: number; label: string; style: string }
  | { id: string; type: "DRAW_ZONE";       yTop: number; yBottom: number; color: string; opacity: number; label: string }
  | { id: string; type: "DRAW_ARROW";      x: number; y: number; direction: "up" | "down"; color: string; size: number; label: string }
  | { id: string; type: "HIGHLIGHT_CANDLE"; x: number; color: string; label: string }
  | { id: string; type: "DRAW_FIB";        highTime: number; highPrice: number; lowTime: number; lowPrice: number; color: string };

export interface VerdictPayload {
  direction: "BUY" | "SELL" | "HOLD";
  confidence: number;
  entry: number;
  tp1: number;
  tp2: number;
  sl: number;
  reasoning: string;
}

interface AgentAction {
  type: string;
  delay: number;
  payload: Record<string, unknown>;
}

export interface UseChartAgentReturn {
  isAnalyzing: boolean;
  isPlaying: boolean;
  currentSpeech: string | null;
  verdict: VerdictPayload | null;
  drawings: DrawingType[];
  startAnalysis: (symbol: string, timeframe: string) => Promise<void>;
  stopAnalysis: () => void;
  clearDrawings: () => void;
}

export function useChartAgent(): UseChartAgentReturn {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isPlaying, setIsPlaying]     = useState(false);
  const [currentSpeech, setCurrentSpeech] = useState<string | null>(null);
  const [verdict, setVerdict]   = useState<VerdictPayload | null>(null);
  const [drawings, setDrawings] = useState<DrawingType[]>([]);

  const timersRef     = useRef<ReturnType<typeof setTimeout>[]>([]);
  const speechTimer   = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach(t => clearTimeout(t));
    timersRef.current = [];
    if (speechTimer.current) { clearTimeout(speechTimer.current); speechTimer.current = null; }
  }, []);

  const startAnalysis = useCallback(async (symbol: string, timeframe: string) => {
    clearAllTimers();
    setDrawings([]);
    setVerdict(null);
    setCurrentSpeech(null);
    setIsAnalyzing(true);
    setIsPlaying(false);

    try {
      const res = await fetch("/api/chart-agent/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, timeframe }),
      });
      if (!res.ok) throw new Error(`API error ${res.status}`);
      const data = await res.json() as { actions: AgentAction[] };
      const actions = Array.isArray(data.actions) ? data.actions : [];

      setIsAnalyzing(false);
      if (actions.length === 0) return;
      setIsPlaying(true);

      let accDelay = 0;
      actions.forEach((action, idx) => {
        accDelay += Math.max(0, action.delay ?? 800);
        const t = setTimeout(() => {
          const id = `${action.type}-${idx}-${Date.now()}`;
          const p = action.payload ?? {};

          switch (action.type) {
            case "SPEAK": {
              const text = String(p["text"] ?? "");
              const dur  = Number(p["duration"] ?? 3000);
              setCurrentSpeech(text);
              if (speechTimer.current) clearTimeout(speechTimer.current);
              speechTimer.current = setTimeout(() => setCurrentSpeech(null), dur);
              break;
            }
            case "REMOVE_ALL":
              setDrawings([]);
              break;
            case "VERDICT":
              setVerdict(p as unknown as VerdictPayload);
              setIsPlaying(false);
              break;
            case "DRAW_LINE":
            case "DRAW_ZONE":
            case "DRAW_ARROW":
            case "HIGHLIGHT_CANDLE":
            case "DRAW_FIB":
              setDrawings(prev => [...prev, { id, type: action.type, ...p } as DrawingType]);
              break;
            default:
              break;
          }
        }, accDelay);
        timersRef.current.push(t);
      });

      const endTimer = setTimeout(() => setIsPlaying(false), accDelay + 2000);
      timersRef.current.push(endTimer);
    } catch (err) {
      console.error("ChartAgent error:", err);
      setIsAnalyzing(false);
      setIsPlaying(false);
    }
  }, [clearAllTimers]);

  const stopAnalysis = useCallback(() => {
    clearAllTimers();
    setIsPlaying(false);
  }, [clearAllTimers]);

  const clearDrawings = useCallback(() => {
    setDrawings([]);
    setVerdict(null);
    setCurrentSpeech(null);
    clearAllTimers();
  }, [clearAllTimers]);

  return { isAnalyzing, isPlaying, currentSpeech, verdict, drawings, startAnalysis, stopAnalysis, clearDrawings };
}
