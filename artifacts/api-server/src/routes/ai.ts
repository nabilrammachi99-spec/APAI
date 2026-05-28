import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";
import { detectPatterns, scoreSignal } from "../lib/patterns.js";

const router = Router();

const GEMINI_KEY = process.env["GEMINI_API_KEY"] ?? "";
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const GEMINI_MODEL = "gemini-1.5-flash";

const SYSTEM_PROMPT = `You are TradeAI, an expert trading analyst embedded in a professional trading terminal.
You have deep knowledge of technical analysis, candlestick patterns, price action, and risk management.
You communicate concisely and professionally like an experienced trader.
Use ▲ for bullish, ▼ for bearish signals. Keep responses focused and actionable (2-4 sentences max).
When asked about a symbol, reference its current data provided in context.
Never give financial advice — frame as technical analysis only.`;

async function buildMarketContext(symbol: string, tf: string): Promise<string> {
  try {
    const candles = await getCandles(symbol, tf, 100);
    if (candles.length < 3) return "";
    const ind = computeAll(candles);
    const patterns = detectPatterns(candles);
    const { signal, confidence } = scoreSignal(patterns, ind);
    const last = candles[candles.length - 1];
    const prev = candles[candles.length - 2];
    const changePct = ((last.close - prev.close) / prev.close * 100).toFixed(3);
    const trend = ind.ema9 != null && ind.ema21 != null && ind.ema50 != null
      ? (ind.ema9 > ind.ema21 && ind.ema21 > ind.ema50 ? "BULLISH"
        : ind.ema9 < ind.ema21 && ind.ema21 < ind.ema50 ? "BEARISH" : "MIXED")
      : "N/A";

    return `
LIVE MARKET DATA [${symbol} / ${tf.toUpperCase()}]:
Price: ${last.close} (${changePct}% vs prev candle)
OHLC: O=${last.open} H=${last.high} L=${last.low} C=${last.close}
RSI(14): ${ind.rsi?.toFixed(2) ?? "N/A"} | ATR: ${ind.atr?.toFixed(4) ?? "N/A"}
EMA9: ${ind.ema9?.toFixed(4) ?? "N/A"} | EMA21: ${ind.ema21?.toFixed(4) ?? "N/A"} | EMA50: ${ind.ema50?.toFixed(4) ?? "N/A"}
MACD: ${ind.macdLine?.toFixed(4) ?? "N/A"} | Hist: ${ind.macdHist?.toFixed(4) ?? "N/A"}
EMA Trend: ${trend} | AI Signal: ${signal} (${confidence}% confidence)
Patterns: ${patterns.length === 0 ? "None" : patterns.map(p => `${p.name} [${p.type}, ${p.reliability}%]`).join(", ")}
`;
  } catch {
    return "";
  }
}

// Convert chat history to Gemini contents format
function toGeminiContents(messages: { role: string; content: string }[]) {
  return messages.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
}

// POST /api/ai/chat — SSE streaming chat
router.post("/ai/chat", async (req, res) => {
  if (!GEMINI_KEY) {
    res.status(503).json({ error: "AI not configured. GEMINI_API_KEY missing." });
    return;
  }

  const { messages, symbol, interval } = req.body as {
    messages: { role: string; content: string }[];
    symbol?: string;
    interval?: string;
  };

  if (!Array.isArray(messages)) {
    res.status(400).json({ error: "messages array required" });
    return;
  }

  const marketCtx = symbol && SUPPORTED_SYMBOLS.includes(symbol)
    ? await buildMarketContext(symbol, interval ?? "1h")
    : "";

  const systemText = SYSTEM_PROMPT + (marketCtx ? `\n\n${marketCtx}` : "");

  // SSE
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  try {
    const url = `${GEMINI_BASE}/${GEMINI_MODEL}:streamGenerateContent?key=${GEMINI_KEY}&alt=sse`;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemText }] },
        contents: toGeminiContents(messages.slice(-10)),
        generationConfig: { maxOutputTokens: 600, temperature: 0.7 },
      }),
    });

    if (!response.ok || !response.body) {
      const errText = await response.text().catch(() => "unknown");
      req.log.error({ status: response.status, errText }, "Gemini API error");
      const errMsg = response.status === 429 ? "quota_exceeded" : response.status === 400 ? "invalid_key" : `Gemini error ${response.status}`;
      res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
      res.end();
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        try {
          const parsed = JSON.parse(data) as {
            candidates?: { content?: { parts?: { text?: string }[] } }[];
          };
          const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
        } catch { /* skip malformed */ }
      }
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (err) {
    req.log.error({ err }, "AI chat stream error");
    res.write(`data: ${JSON.stringify({ error: "Stream failed" })}\n\n`);
    res.end();
  }
});

// POST /api/ai/quick-analysis — non-streaming, for chart AI icon
router.post("/ai/quick-analysis", async (req, res) => {
  if (!GEMINI_KEY) {
    res.status(503).json({ error: "AI not configured. GEMINI_API_KEY missing." });
    return;
  }

  const { symbol, interval } = req.body as { symbol: string; interval: string };
  if (!symbol || !SUPPORTED_SYMBOLS.includes(symbol)) {
    res.status(400).json({ error: "Valid symbol required" });
    return;
  }

  try {
    const tf = interval ?? "1h";
    const marketCtx = await buildMarketContext(symbol, tf);
    if (!marketCtx) {
      res.status(503).json({ error: "Not enough market data" });
      return;
    }

    const url = `${GEMINI_BASE}/${GEMINI_MODEL}:generateContent?key=${GEMINI_KEY}`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: "You are an expert trader. Give a 2-3 sentence sharp technical analysis. Be direct and actionable. Start with the signal direction (▲ BUY / ▼ SELL / ◆ HOLD)." }],
        },
        contents: [{
          role: "user",
          parts: [{ text: `Quick technical analysis:\n${marketCtx}` }],
        }],
        generationConfig: { maxOutputTokens: 200, temperature: 0.6 },
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      req.log.error({ status: response.status, errText }, "Gemini quick-analysis error");
      if (response.status === 429) {
        res.status(429).json({ error: "quota_exceeded" });
      } else if (response.status === 400) {
        res.status(401).json({ error: "invalid_key" });
      } else {
        res.status(503).json({ error: "AI unavailable" });
      }
      return;
    }

    const data = await response.json() as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const analysis = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    res.json({ analysis });
  } catch (err) {
    req.log.error({ err }, "quick analysis error");
    res.status(503).json({ error: "Analysis failed" });
  }
});

export default router;
