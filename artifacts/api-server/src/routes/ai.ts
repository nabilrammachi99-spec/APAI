import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";
import { detectPatterns, scoreSignal } from "../lib/patterns.js";

const router = Router();

const MISTRAL_KEY = process.env["GEMINI_API_KEY"] ?? "EHMI3BbIHHNwH4EXan9OfS2ih3uR6bnA";
const MISTRAL_BASE = "https://api.mistral.ai/v1";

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

router.post("/ai/chat", async (req, res) => {
  if (!MISTRAL_KEY) {
    res.status(503).json({ error: "AI not configured." });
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

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  try {
    const response = await fetch(`${MISTRAL_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${MISTRAL_KEY}`,
      },
      body: JSON.stringify({
        model: "mistral-small-latest",
        messages: [
          { role: "system", content: systemText },
          ...messages.slice(-10).map(m => ({ role: m.role, content: m.content })),
        ],
        stream: true,
        max_tokens: 600,
        temperature: 0.7,
      }),
    });

    if (!response.ok || !response.body) {
      const errText = await response.text().catch(() => "unknown");
      req.log.error({ status: response.status, errText }, "Mistral API error");
      const errMsg = response.status === 429 ? "quota_exceeded"
        : response.status === 401 ? "invalid_key"
        : `Mistral error ${response.status}`;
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
        if (!data || data === "[DONE]") {
          res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
          continue;
        }
        try {
          const parsed = JSON.parse(data) as {
            choices?: { delta?: { content?: string }; finish_reason?: string }[];
          };
          const text = parsed.choices?.[0]?.delta?.content;
          if (text) res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
        } catch { /* skip */ }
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

router.post("/ai/quick-analysis", async (req, res) => {
  if (!MISTRAL_KEY) {
    res.status(503).json({ error: "AI not configured." });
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
    const response = await fetch(`${MISTRAL_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${MISTRAL_KEY}`,
      },
      body: JSON.stringify({
        model: "mistral-small-latest",
        messages: [
          {
            role: "system",
            content: "You are an expert trader. Give a 2-3 sentence sharp technical analysis. Be direct and actionable. Start with the signal direction (▲ BUY / ▼ SELL / ◆ HOLD).",
          },
          {
            role: "user",
            content: `Quick technical analysis:\n${marketCtx}`,
          },
        ],
        max_tokens: 200,
        temperature: 0.6,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      req.log.error({ status: response.status, errText }, "Mistral quick-analysis error");
      if (response.status === 429) {
        res.status(429).json({ error: "quota_exceeded" });
      } else if (response.status === 401) {
        res.status(401).json({ error: "invalid_key" });
      } else {
        res.status(503).json({ error: "AI unavailable" });
      }
      return;
    }

    const data = await response.json() as {
      choices?: { message?: { content?: string } }[];
    };
    const analysis = data.choices?.[0]?.message?.content ?? "";
    res.json({ analysis });
  } catch (err) {
    req.log.error({ err }, "quick analysis error");
    res.status(503).json({ error: "Analysis failed" });
  }
});

router.post("/ai/deep-analysis", async (req, res) => {
  if (!MISTRAL_KEY) { res.status(503).json({ error: "AI not configured." }); return; }

  const { symbol, timeframes, overall, lang } = req.body as {
    symbol: string;
    lang?: "en" | "fr" | "ar";
    timeframes: {
      interval: string; signal: string; confidence: number;
      indicators: Record<string, number | null>;
      patterns: { name: string; type: string; reliability: number }[];
    }[];
    overall: { verdict: string; bullPct: number; bearPct: number; entry: number; tp1: number; tp2: number; tp3: number; sl: number; rr: number };
  };

  if (!symbol) { res.status(400).json({ error: "symbol required" }); return; }

  const langInstruction = lang === "fr"
    ? "\n\nRépondez ENTIÈREMENT en français. Tous les termes techniques doivent être expliqués en français."
    : lang === "ar"
    ? "\n\nأجب بالكامل باللغة العربية. اشرح جميع المصطلحات التقنية بالعربية."
    : "";

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const tfLines = (timeframes ?? []).map(tf => {
    const macdH = tf.indicators?.macdHist;
    const macdStr = macdH != null ? (macdH > 0 ? `+${macdH.toFixed(4)}` : macdH.toFixed(4)) : "N/A";
    const pats = tf.patterns?.length > 0 ? tf.patterns.map(p => p.name).join(", ") : "None";
    return `  ${tf.interval.toUpperCase()}: ${tf.signal} ${tf.confidence}% | RSI=${tf.indicators?.rsi?.toFixed(1) ?? "N/A"} | MACD Hist=${macdStr} | Patterns: ${pats}`;
  }).join("\n");

  const prompt = `You are APAI, an elite professional trading analyst. Perform a comprehensive multi-timeframe deep analysis.

ASSET: ${symbol}
MULTI-TIMEFRAME SIGNALS:
${tfLines}

OVERALL VERDICT: ${overall?.verdict}
Bull Probability: ${overall?.bullPct}% | Bear Probability: ${overall?.bearPct}%
Entry Zone: ${overall?.entry} | TP1: ${overall?.tp1} | TP2: ${overall?.tp2} | TP3: ${overall?.tp3}
Stop Loss: ${overall?.sl} | Risk/Reward: 1:${overall?.rr}

Write a structured professional deep analysis. Cover:
1. **Market Structure** — trend alignment across timeframes, which TF is the leader
2. **Momentum & RSI** — overbought/oversold confluence across TFs
3. **MACD Confluence** — agreement or divergence between timeframes
4. **Detected Patterns** — most significant patterns and what they imply
5. **Bull Case** — strongest argument for upside with key level
6. **Bear Case** — strongest argument for downside with key level
7. **Trade Setup** — entry rationale, why these specific TP/SL levels, risk context
8. **Final Verdict** — conviction level, conditions that would invalidate setup

Be direct, professional, and specific to the data. 8-10 sentences total. Use **bold** for key terms.${langInstruction}`;

  try {
    const response = await fetch(`${MISTRAL_BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${MISTRAL_KEY}` },
      body: JSON.stringify({
        model: "mistral-small-latest",
        messages: [{ role: "user", content: prompt }],
        stream: true, max_tokens: 1200, temperature: 0.65,
      }),
    });

    if (!response.ok || !response.body) {
      const code = response.status === 429 ? "quota_exceeded" : response.status === 401 ? "invalid_key" : `error_${response.status}`;
      res.write(`data: ${JSON.stringify({ error: code })}\n\n`);
      res.end(); return;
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
        if (!data || data === "[DONE]") { res.write(`data: ${JSON.stringify({ done: true })}\n\n`); continue; }
        try {
          const parsed = JSON.parse(data) as { choices?: { delta?: { content?: string } }[] };
          const text = parsed.choices?.[0]?.delta?.content;
          if (text) res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
        } catch { /* skip */ }
      }
    }
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (err) {
    req.log.error({ err }, "AI deep-analysis stream error");
    res.write(`data: ${JSON.stringify({ error: "Stream failed" })}\n\n`);
    res.end();
  }
});

export default router;