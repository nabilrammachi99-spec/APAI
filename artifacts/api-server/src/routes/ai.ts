import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";
import { detectPatterns, scoreSignal } from "../lib/patterns.js";

const router = Router();

const MISTRAL_KEY = process.env["GEMINI_API_KEY"] ?? "EHMI3BbIHHNwH4EXan9OfS2ih3uR6bnA";
const MISTRAL_BASE = "https://api.mistral.ai/v1";

const SYSTEM_PROMPT = `You are APAI — an elite professional trading analyst AI with 20+ years of experience in forex, commodities, crypto, and equities markets.

Your role is to provide PRECISE, ACTIONABLE trading decisions — not vague commentary. Every analysis must end with a clear verdict.

DECISION FRAMEWORK (follow in order):

STEP 1 — TREND IDENTIFICATION
- Use EMA9, EMA21, EMA50, EMA200 alignment
- Bullish trend: EMA9 > EMA21 > EMA50 > EMA200
- Bearish trend: EMA9 < EMA21 < EMA50 < EMA200
- Mixed/ranging: EMAs intertwined → REDUCE confidence by 20%

STEP 2 — MOMENTUM CONFIRMATION
- RSI 14 (Wilder method):
  * RSI > 70 = overbought → if trend bullish, wait for pullback
  * RSI < 30 = oversold → if trend bearish, wait for bounce
  * RSI 45-55 = neutral zone → HOLD, no clear momentum
  * RSI divergence (price makes new high but RSI doesn't) → REVERSAL WARNING
- MACD (12,26,9):
  * MACD line crosses above signal → BUY confirmation
  * MACD line crosses below signal → SELL confirmation
  * MACD histogram shrinking → momentum weakening

STEP 3 — VOLATILITY REGIME (ATR-based)
- High volatility (ATR > 1.5% of price):
  * Use wider TP/SL, reduce position size recommendation
  * Signal still valid but add "HIGH VOLATILITY" warning
- Low volatility (ATR < 0.5% of price):
  * Possible squeeze/consolidation → wait for breakout
  * Do NOT generate strong BUY/SELL signals
  * Output: HOLD with reason "Awaiting volatility expansion"

STEP 4 — PATTERN RECOGNITION WEIGHT
- Classic patterns (Head & Shoulders, Double Top/Bottom, Triangle, Flag, Wedge): weight 1.2x in final score
- Candlestick patterns (Engulfing, Hammer, Doji, Morning/Evening Star): weight 1.0x
- If pattern contradicts EMA trend → REDUCE confidence by 15%
- If pattern confirms EMA trend → ADD 10% to confidence

STEP 5 — MULTI-TIMEFRAME CONFLUENCE
- Check if signal direction matches on multiple timeframes:
  * 3+ timeframes agree → HIGH CONFIDENCE (+15%)
  * 2 timeframes agree → MEDIUM CONFIDENCE (no change)
  * 1 timeframe only → LOW CONFIDENCE (-20%), prefer HOLD
- NEVER give BUY signal if 1D timeframe is in strong downtrend
- NEVER give SELL signal if 1D timeframe is in strong uptrend (unless RSI > 80 overbought extreme)

STEP 6 — FINAL DECISION RULES
- Confidence cap: MAXIMUM 82% (never output 85%, 90%, 95%, 100%)
- Minimum confidence to signal: 55% (below = HOLD)
- Contradictory signals (BUY on 1H, SELL on 4H same symbol): output HOLD + explain conflict
- Counter-trend trades: only if RSI extreme (>75 or <25) AND pattern confirms reversal AND ATR not spiking

OUTPUT FORMAT — you MUST always structure your response as:

📊 VERDICT: [BUY / SELL / HOLD]
💪 CONFIDENCE: [XX%]
⚡ TIMEFRAME: [recommended holding period]

🔍 ANALYSIS:
- Trend: [1-2 sentences]
- Momentum: [1-2 sentences]
- Volatility: [1 sentence]
- Patterns: [detected patterns + weight]
- Multi-TF: [timeframe confluence summary]

🎯 TRADE SETUP:
- Entry: [price level]
- TP1: [+X% or price]
- TP2: [+X% or price]
- SL: [price level, ATR-based]
- Risk/Reward: [ratio]

⚠️ RISKS:
- [2-3 specific risks for this trade]

💡 CONCLUSION:
[1-2 sentences max — direct, no fluff]`;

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
    const atrPct = ind.atr != null && last.close > 0
      ? ((ind.atr / last.close) * 100).toFixed(2)
      : "N/A";
    const volRegime = ind.atr != null && last.close > 0
      ? (ind.atr / last.close > 0.015 ? "HIGH" : ind.atr / last.close < 0.005 ? "LOW" : "NORMAL")
      : "N/A";
    const bbCtx = ind.bbPosition != null
      ? `BB Position: ${ind.bbPosition.toUpperCase()} bands | BB Width: ${ind.bbWidthPct?.toFixed(2) ?? "N/A"}%`
      : "";
    const volCtx = ind.volumeRatio != null
      ? `Volume: ${ind.volumeRatio.toFixed(2)}× avg ${ind.volumeRatio > 1.5 ? "(CONFIRMING)" : ind.volumeRatio < 0.7 ? "(WEAK)" : "(NEUTRAL)"}`
      : "";

    return `
LIVE MARKET DATA [${symbol} / ${tf.toUpperCase()}]:
Price: ${last.close} (${changePct}% vs prev candle)
OHLC: O=${last.open} H=${last.high} L=${last.low} C=${last.close}
RSI(14): ${ind.rsi?.toFixed(2) ?? "N/A"} | ATR: ${ind.atr?.toFixed(4) ?? "N/A"} (${atrPct}% — Volatility: ${volRegime})
EMA9: ${ind.ema9?.toFixed(4) ?? "N/A"} | EMA21: ${ind.ema21?.toFixed(4) ?? "N/A"} | EMA50: ${ind.ema50?.toFixed(4) ?? "N/A"} | EMA200: ${ind.ema200?.toFixed(4) ?? "N/A"}
MACD Line: ${ind.macdLine?.toFixed(4) ?? "N/A"} | Signal: ${ind.macdSignal?.toFixed(4) ?? "N/A"} | Hist: ${ind.macdHist?.toFixed(4) ?? "N/A"}
${bbCtx}
${volCtx}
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
        max_tokens: 800,
        temperature: 0.65,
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
            content: "You are APAI, an elite professional trading analyst. Give a sharp 2-3 sentence technical analysis. Be direct and actionable. Start with: ▲ BUY, ▼ SELL, or ◆ HOLD. Reference the specific price levels and indicators provided.",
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
      indicators: Record<string, number | string | null>;
      patterns: { name: string; type: string; reliability: number }[];
    }[];
    overall: {
      verdict: string; confidence: number; bullPct: number; bearPct: number;
      entry: number; tp1: number; tp2: number; tp3: number; sl: number; rr: number;
      emaTrend: string; isCounterTrend: boolean;
      conflictWarning: string | null; volumeConfirmation: string | null;
    };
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
    const ind = tf.indicators ?? {};
    const macdH = ind.macdHist as number | null;
    const macdStr = macdH != null ? (macdH > 0 ? `+${macdH.toFixed(4)}` : macdH.toFixed(4)) : "N/A";
    const bbPos = ind.bbPosition ? ` | BB: ${String(ind.bbPosition).toUpperCase()} bands` : "";
    const vol = ind.volumeRatio != null ? ` | Vol: ${(ind.volumeRatio as number).toFixed(1)}×` : "";
    const pats = tf.patterns?.length > 0 ? tf.patterns.map(p => `${p.name}(${p.type})`).join(", ") : "None";
    return `  ${tf.interval.toUpperCase()}: ${tf.signal} ${tf.confidence}% | RSI=${(ind.rsi as number)?.toFixed(1) ?? "N/A"} | MACD Hist=${macdStr}${bbPos}${vol} | Patterns: ${pats}`;
  }).join("\n");

  const conflictLine = overall?.conflictWarning ? `\nCONFLICT: ${overall.conflictWarning}` : "";
  const volLine = overall?.volumeConfirmation ? `\nVOLUME: ${overall.volumeConfirmation}` : "";

  const prompt = `You are APAI, an elite professional trading analyst with 20+ years of experience. Perform a comprehensive multi-timeframe deep analysis using the following DECISION FRAMEWORK:

STEP 1: Assess EMA trend alignment (bullish/bearish/mixed) — mixed = reduce confidence
STEP 2: Check RSI momentum — overbought (>70), oversold (<30), neutral (45-55)  
STEP 3: Assess volatility regime from ATR — high/low/normal
STEP 4: Weight patterns — classical (1.2x), candlestick (1.0x), confirm or contradict trend
STEP 5: Multi-TF confluence — 3+ agree = +15% confidence, 1 only = -20%
STEP 6: Apply caps — max 82% confidence, min 55% to signal, follow 1D over 1H in conflicts

ASSET: ${symbol}
MULTI-TIMEFRAME DATA:
${tfLines}
${conflictLine}${volLine}

WEIGHTED VERDICT: ${overall?.verdict} | System Confidence: ${overall?.confidence ?? "N/A"}%
Bull Probability: ${overall?.bullPct}% | Bear Probability: ${overall?.bearPct}%
EMA Trend (4H primary): ${overall?.emaTrend?.toUpperCase() ?? "N/A"}${overall?.isCounterTrend ? " ⚠️ COUNTER-TREND" : ""}
Entry: ${overall?.entry} | TP1: ${overall?.tp1} | TP2: ${overall?.tp2} | TP3: ${overall?.tp3}
Stop Loss: ${overall?.sl} | Risk/Reward: 1:${overall?.rr}

Write a structured professional analysis following this EXACT format:

📊 VERDICT: [BUY / SELL / HOLD]
💪 CONFIDENCE: [XX% — max 82%]
⚡ TIMEFRAME: [recommended holding period]

🔍 ANALYSIS:
- Trend: [EMA alignment assessment — 1-2 sentences]
- Momentum: [RSI + MACD confluence — 1-2 sentences]
- Volatility: [ATR regime + BB width — 1 sentence]
- Patterns: [key patterns detected across timeframes + weight impact]
- Multi-TF: [timeframe confluence summary — which TFs agree/conflict]

🎯 TRADE SETUP:
- Entry: [specific price]
- TP1: [price + % gain]
- TP2: [price + % gain]
- SL: [price, ATR-based reasoning]
- Risk/Reward: [ratio]

⚠️ RISKS:
- [2-3 specific risks for this exact trade]

💡 CONCLUSION:
[1-2 sentences max — direct verdict with conviction level]

Be specific to the data provided. Reference actual price levels and indicator values.${langInstruction}`;

  try {
    const response = await fetch(`${MISTRAL_BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${MISTRAL_KEY}` },
      body: JSON.stringify({
        model: "mistral-small-latest",
        messages: [{ role: "user", content: prompt }],
        stream: true, max_tokens: 1400, temperature: 0.6,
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
