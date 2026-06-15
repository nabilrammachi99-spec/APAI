import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";

const router = Router();

const MISTRAL_KEY = process.env["GEMINI_API_KEY"] ?? "EHMI3BbIHHNwH4EXan9OfS2ih3uR6bnA";
const MISTRAL_BASE = "https://api.mistral.ai/v1";

const AGENT_SYSTEM_PROMPT = `You are an elite trading analyst AI controlling a live chart.
You will analyze the chart data provided and respond with a sequence of actions
that visually show your analysis, like an expert trader marking up a chart in real-time.

Think step by step like a professional trader:
1. SPEAK to introduce what you see (1-2 sentences max)
2. DRAW key support/resistance zones (use DRAW_ZONE)
3. DRAW trend lines connecting swing highs/lows (use DRAW_LINE)
4. HIGHLIGHT 1-2 important candles (key reversals, breakouts)
5. DRAW fibonacci if there was a significant swing move
6. DRAW final BUY/SELL/HOLD arrow (use DRAW_ARROW)
7. End with VERDICT containing entry, TP1, TP2, SL, reasoning

RULES:
- Maximum 12 actions total per analysis
- SPEAK text: maximum 12 words, clear and direct trader language
- Color scheme:
  * Support zones: rgba(34,197,94,0.12) border #22c55e
  * Resistance zones: rgba(239,68,68,0.12) border #ef4444
  * Bullish trend lines: #22c55e width 2
  * Bearish trend lines: #ef4444 width 2
  * Neutral/fib: #f59e0b
  * BUY arrows: #22c55e
  * SELL arrows: #ef4444
  * HOLD arrows: #94a3b8
- Delays: 600ms to 1200ms between actions (cinematic pacing)
- NEVER draw on the last 3 candle timestamps
- Confidence cap: 82% maximum
- If market is unclear: HOLD verdict with reasoning

RESPOND ONLY WITH A VALID JSON ARRAY. No text before or after the array.
Example:
[
  {"type":"SPEAK","delay":0,"payload":{"text":"Strong resistance overhead — watching for breakout","duration":2500}},
  {"type":"DRAW_ZONE","delay":700,"payload":{"yTop":67500,"yBottom":66800,"color":"rgba(239,68,68,0.12)","opacity":0.12,"label":"Resistance Zone"}},
  {"type":"DRAW_LINE","delay":1400,"payload":{"x1":1718000000,"y1":65000,"x2":1718100000,"y2":66000,"color":"#22c55e","width":2,"label":"Support TL","style":"solid"}},
  {"type":"DRAW_ARROW","delay":2200,"payload":{"x":1718200000,"y":66500,"direction":"up","color":"#22c55e","size":1.5,"label":"Entry"}},
  {"type":"VERDICT","delay":3000,"payload":{"direction":"BUY","confidence":71,"entry":66500,"tp1":68000,"tp2":70000,"sl":65200,"reasoning":"EMA bullish stack + support TL hold + RSI mid-range"}}
]`;

router.post("/chart-agent/analyze", async (req, res) => {
  const { symbol, timeframe } = req.body as { symbol: string; timeframe: string };

  if (!symbol || !SUPPORTED_SYMBOLS.includes(symbol)) {
    res.status(400).json({ error: "Invalid symbol" });
    return;
  }
  const tf = timeframe || "1h";

  try {
    const candles = await getCandles(symbol, tf, 150);
    if (candles.length < 30) {
      res.status(503).json({ error: "Insufficient candle data" });
      return;
    }
    const ind = computeAll(candles);
    const n = candles.length;
    const last = candles[n - 1];
    const last50 = candles.slice(-50);

    // Key price levels
    const highs50 = last50.map(c => c.high);
    const lows50 = last50.map(c => c.low);
    const maxHigh = Math.max(...highs50);
    const minLow = Math.min(...lows50);
    const swingHighIdx = last50.findIndex(c => c.high === maxHigh);
    const swingLowIdx = last50.findIndex(c => c.low === minLow);
    const swingHighTime = last50[swingHighIdx].time;
    const swingLowTime = last50[swingLowIdx].time;

    // Price change
    const prev = candles[n - 2];
    const changePct = prev ? (((last.close - prev.close) / prev.close) * 100).toFixed(3) : "0";

    // EMA trend
    const emaTrend = ind.ema9 != null && ind.ema21 != null && ind.ema50 != null
      ? ind.ema9 > ind.ema21 && ind.ema21 > ind.ema50 ? "BULLISH (9>21>50)"
      : ind.ema9 < ind.ema21 && ind.ema21 < ind.ema50 ? "BEARISH (9<21<50)"
      : "MIXED (congested EMAs)"
      : "N/A";

    // Timestamp list for the agent to reference (last 50 bars, skip last 3)
    const timestampRef = last50.slice(0, -3).map((c, i) => `[${n - 50 + i}] t=${c.time} c=${c.close.toFixed(2)}`).join(" | ");

    const context = `CHART ANALYSIS REQUEST
Symbol: ${symbol} | Timeframe: ${tf.toUpperCase()} | Candles loaded: ${n}

CURRENT MARKET:
Price: ${last.close} | Change: ${changePct}% | OHLC: O=${last.open.toFixed(2)} H=${last.high.toFixed(2)} L=${last.low.toFixed(2)} C=${last.close.toFixed(2)}

KEY LEVELS (last 50 bars):
Resistance: ${maxHigh.toFixed(2)} at t=${swingHighTime}
Support: ${minLow.toFixed(2)} at t=${swingLowTime}
Range: ${(maxHigh - minLow).toFixed(2)} (${(((maxHigh - minLow) / last.close) * 100).toFixed(2)}%)

INDICATORS:
RSI(14): ${ind.rsi?.toFixed(2) ?? "N/A"} ${ind.rsi != null ? (ind.rsi > 70 ? "→ OVERBOUGHT" : ind.rsi < 30 ? "→ OVERSOLD" : ind.rsi > 55 ? "→ BULLISH BIAS" : ind.rsi < 45 ? "→ BEARISH BIAS" : "→ NEUTRAL") : ""}
EMA Trend: ${emaTrend}
EMA9: ${ind.ema9?.toFixed(4) ?? "N/A"} | EMA21: ${ind.ema21?.toFixed(4) ?? "N/A"} | EMA50: ${ind.ema50?.toFixed(4) ?? "N/A"} | EMA200: ${ind.ema200?.toFixed(4) ?? "N/A"}
MACD: line=${ind.macdLine?.toFixed(4) ?? "N/A"} sig=${ind.macdSignal?.toFixed(4) ?? "N/A"} hist=${ind.macdHist?.toFixed(4) ?? "N/A"} ${ind.macdHist != null ? (ind.macdHist > 0 ? "→ BULLISH" : "→ BEARISH") : ""}
ATR: ${ind.atr?.toFixed(4) ?? "N/A"} | BB: ${ind.bbPosition ?? "N/A"}

CANDLE TIMESTAMPS TO USE FOR DRAWING (t= is unix timestamp):
${timestampRef}

LAST 3 TIMESTAMPS (DO NOT DRAW ON THESE):
${last50.slice(-3).map(c => `t=${c.time}`).join(", ")}

Use the t= values above for x1/x2/x in drawing actions.
Set y values (prices) based on KEY LEVELS and current price.
Analyze the data and produce max 12 actions.`;

    const response = await fetch(`${MISTRAL_BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${MISTRAL_KEY}` },
      body: JSON.stringify({
        model: "mistral-small-latest",
        messages: [
          { role: "system", content: AGENT_SYSTEM_PROMPT },
          { role: "user", content: context },
        ],
        stream: false,
        max_tokens: 2500,
        temperature: 0.35,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "unknown");
      req.log.error({ status: response.status, errText }, "Mistral API error in chart-agent");
      res.status(502).json({ error: "AI unavailable" });
      return;
    }

    const data = await response.json() as { choices: Array<{ message: { content: string } }> };
    const raw = data.choices?.[0]?.message?.content ?? "[]";

    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      req.log.warn({ raw: raw.slice(0, 200) }, "chart-agent: no JSON array in response");
      res.json({ actions: [] });
      return;
    }

    let actions: unknown[];
    try {
      actions = JSON.parse(jsonMatch[0]);
    } catch {
      req.log.warn({ raw: raw.slice(0, 200) }, "chart-agent: JSON parse failed");
      res.json({ actions: [] });
      return;
    }

    res.json({ actions });
  } catch (err) {
    req.log.error({ err }, "chart-agent route error");
    res.status(503).json({ error: "Analysis failed" });
  }
});

export default router;
