import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";
import { detectPatterns, scoreSignal } from "../lib/patterns.js";

const router = Router();

const OPENAI_BASE = process.env["AI_INTEGRATIONS_OPENAI_BASE_URL"] ?? "https://api.openai.com/v1";
const OPENAI_KEY  = process.env["AI_INTEGRATIONS_OPENAI_API_KEY"] ?? process.env["OPENAI_API_KEY"] ?? "";

const SYSTEM_PROMPT = `You are TradeAI, an expert trading analyst embedded in a professional trading terminal.
You have deep knowledge of technical analysis, candlestick patterns, price action, and risk management.
You communicate concisely and professionally like an experienced trader.
Use ▲ for bullish, ▼ for bearish signals. Keep responses focused and actionable.
When asked about a symbol, reference its current data that will be provided in the context.
Never give financial advice — frame as technical analysis only.`;

router.post("/ai/chat", async (req, res) => {
  if (!OPENAI_KEY) {
    res.status(503).json({ error: "AI not configured. Please set OPENAI_API_KEY." });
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

  // Build market context
  let marketContext = "";
  if (symbol && SUPPORTED_SYMBOLS.includes(symbol)) {
    try {
      const tf = interval ?? "1h";
      const candles = await getCandles(symbol, tf, 100);
      if (candles.length >= 3) {
        const ind = computeAll(candles);
        const patterns = detectPatterns(candles);
        const { signal, confidence } = scoreSignal(patterns, ind);
        const last = candles[candles.length - 1];
        const prev = candles[candles.length - 2];
        const changePct = ((last.close - prev.close) / prev.close * 100).toFixed(3);

        marketContext = `
CURRENT MARKET DATA [${symbol} / ${tf.toUpperCase()}]:
Price: ${last.close} (${changePct}% vs prev candle)
OHLC: O=${last.open} H=${last.high} L=${last.low} C=${last.close}
Volume: ${last.volume.toLocaleString()}
RSI(14): ${ind.rsi?.toFixed(2) ?? "N/A"}
EMA9: ${ind.ema9?.toFixed(4) ?? "N/A"} | EMA21: ${ind.ema21?.toFixed(4) ?? "N/A"} | EMA50: ${ind.ema50?.toFixed(4) ?? "N/A"} | EMA200: ${ind.ema200?.toFixed(4) ?? "N/A"}
MACD: ${ind.macdLine?.toFixed(4) ?? "N/A"} | Signal: ${ind.macdSignal?.toFixed(4) ?? "N/A"} | Hist: ${ind.macdHist?.toFixed(4) ?? "N/A"}
ATR(14): ${ind.atr?.toFixed(4) ?? "N/A"}
AI Signal: ${signal} (${confidence}% confidence)
Detected Patterns: ${patterns.length === 0 ? "None" : patterns.map(p => `${p.name} [${p.type}, ${p.reliability}%]`).join(", ")}
`;
      }
    } catch { /* best-effort */ }
  }

  const systemWithContext = SYSTEM_PROMPT + (marketContext ? `\n\n${marketContext}` : "");

  // SSE streaming
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  try {
    const response = await fetch(`${OPENAI_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENAI_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        max_tokens: 600,
        stream: true,
        messages: [
          { role: "system", content: systemWithContext },
          ...messages.slice(-10),
        ],
      }),
    });

    if (!response.ok || !response.body) {
      const err = await response.text();
      res.write(`data: ${JSON.stringify({ error: `OpenAI error: ${response.status}` })}\n\n`);
      req.log.error({ err, status: response.status }, "OpenAI request failed");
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
        if (data === "[DONE]") { res.write(`data: ${JSON.stringify({ done: true })}\n\n`); continue; }
        try {
          const parsed = JSON.parse(data);
          const content = parsed.choices?.[0]?.delta?.content;
          if (content) res.write(`data: ${JSON.stringify({ content })}\n\n`);
        } catch { /* skip malformed chunk */ }
      }
    }
    res.end();
  } catch (err) {
    req.log.error({ err }, "AI chat stream error");
    res.write(`data: ${JSON.stringify({ error: "Stream failed" })}\n\n`);
    res.end();
  }
});

// Quick analysis endpoint (non-streaming, for chart AI icon)
router.post("/ai/quick-analysis", async (req, res) => {
  if (!OPENAI_KEY) {
    res.status(503).json({ error: "AI not configured" });
    return;
  }

  const { symbol, interval } = req.body as { symbol: string; interval: string };
  if (!symbol || !SUPPORTED_SYMBOLS.includes(symbol)) {
    res.status(400).json({ error: "Valid symbol required" });
    return;
  }

  try {
    const tf = interval ?? "1h";
    const candles = await getCandles(symbol, tf, 100);
    if (candles.length < 3) {
      res.status(503).json({ error: "Not enough data" });
      return;
    }

    const ind = computeAll(candles);
    const patterns = detectPatterns(candles);
    const { signal, confidence } = scoreSignal(patterns, ind);
    const last = candles[candles.length - 1];

    const context = `${symbol} / ${tf.toUpperCase()}
Price: ${last.close}, RSI: ${ind.rsi?.toFixed(1)}, MACD hist: ${ind.macdHist?.toFixed(4)}
EMA trend: ${ind.ema9 != null && ind.ema21 != null && ind.ema50 != null ? (ind.ema9 > ind.ema21 && ind.ema21 > ind.ema50 ? "bullish" : ind.ema9 < ind.ema21 && ind.ema21 < ind.ema50 ? "bearish" : "mixed") : "N/A"}
Signal: ${signal} (${confidence}%), Patterns: ${patterns.map(p => p.name).join(", ") || "None"}`;

    const response = await fetch(`${OPENAI_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENAI_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        max_tokens: 200,
        messages: [
          { role: "system", content: "You are an expert trader. Give a 2-3 sentence sharp technical analysis of the chart. Be direct and specific. Start with the signal direction." },
          { role: "user", content: `Quick analysis: ${context}` },
        ],
      }),
    });

    if (!response.ok) {
      res.status(503).json({ error: "AI unavailable" });
      return;
    }

    const data = await response.json() as { choices: { message: { content: string } }[] };
    res.json({ analysis: data.choices[0]?.message?.content ?? "" });
  } catch (err) {
    req.log.error({ err }, "quick analysis error");
    res.status(503).json({ error: "Analysis failed" });
  }
});

export default router;
