import { useEffect, useRef, useState } from "react";
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  AreaSeries,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type CandlestickSeriesOptions,
  type LineSeriesOptions,
  type AreaSeriesOptions,
  type HistogramSeriesOptions,
  type Time,
  type LogicalRange,
} from "lightweight-charts";
import type { DrawingType } from "./hooks/useChartAgent";

interface Candle {
  time: number; open: number; high: number; low: number; close: number; volume: number;
}

export type ChartType = "candlestick" | "heikin-ashi" | "line" | "area";

interface Props {
  candles: Candle[];
  symbol: string;
  interval: string;
  chartType?: ChartType;
  price?: number | null;
  agentDrawings?: DrawingType[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function symDecimals(sym: string): number {
  if (["BTCUSD"].includes(sym)) return 2;
  if (["ETHUSD","XAUUSD","XAGUSD","AAPL","MSFT","TSLA","NVDA","AMZN","SPY","QQQ"].includes(sym)) return 2;
  if (sym === "USDJPY") return 3;
  return 5;
}

function ema(values: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let val = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = val;
  for (let i = period; i < values.length; i++) {
    val = values[i] * k + val * (1 - k);
    out[i] = val;
  }
  return out;
}

function computeRSI(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length < period + 1) return out;
  let avgGain = 0, avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) avgGain += d; else avgLoss += Math.abs(d);
  }
  avgGain /= period; avgLoss /= period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const gain = d >= 0 ? d : 0;
    const loss = d < 0 ? Math.abs(d) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function computeMACD(closes: number[]): {
  macd: (number | null)[]; signal: (number | null)[]; hist: (number | null)[];
} {
  const ema12 = ema(closes, 12);
  const ema26 = ema(closes, 26);
  const macd: (number | null)[] = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? ema12[i]! - ema26[i]! : null
  );
  const macdNonNull = macd.map(v => v ?? 0);
  const sig9 = ema(macdNonNull, 9);
  const firstIdx = macd.findIndex(v => v !== null);
  const signal = sig9.map((v, i) => (i < firstIdx + 8 ? null : v));
  const hist = macd.map((m, i) => m !== null && signal[i] !== null ? m - signal[i]! : null);
  return { macd, signal, hist };
}

// ── NEW: Bollinger Bands ──────────────────────────────────────────────────────
function computeBB(closes: number[], period = 20, mult = 2): {
  upper: (number | null)[]; middle: (number | null)[]; lower: (number | null)[];
} {
  const upper: (number | null)[] = new Array(closes.length).fill(null);
  const middle: (number | null)[] = new Array(closes.length).fill(null);
  const lower: (number | null)[] = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const slice = closes.slice(i - period + 1, i + 1);
    const avg = slice.reduce((a, b) => a + b, 0) / period;
    const std = Math.sqrt(slice.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / period);
    middle[i] = avg;
    upper[i] = avg + mult * std;
    lower[i] = avg - mult * std;
  }
  return { upper, middle, lower };
}

// ── NEW: Signal detection (RSI oversold/overbought crossings) ─────────────────
function detectSignals(closes: number[], times: number[]): {
  buySignals: { time: number; value: number }[];
  sellSignals: { time: number; value: number }[];
} {
  const rsi = computeRSI(closes, 14);
  const buySignals: { time: number; value: number }[] = [];
  const sellSignals: { time: number; value: number }[] = [];
  for (let i = 1; i < rsi.length; i++) {
    if (rsi[i] !== null && rsi[i - 1] !== null) {
      // RSI crosses above 30 → BUY signal
      if (rsi[i - 1]! <= 30 && rsi[i]! > 30) {
        buySignals.push({ time: times[i], value: closes[i] });
      }
      // RSI crosses below 70 → SELL signal
      if (rsi[i - 1]! >= 70 && rsi[i]! < 70) {
        sellSignals.push({ time: times[i], value: closes[i] });
      }
    }
  }
  return { buySignals, sellSignals };
}

function toHeikinAshi(candles: Candle[]): Candle[] {
  const ha: Candle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen = i === 0 ? (c.open + c.close) / 2 : (ha[i - 1].open + ha[i - 1].close) / 2;
    ha.push({ time: c.time, open: haOpen, high: Math.max(c.high, haOpen, haClose), low: Math.min(c.low, haOpen, haClose), close: haClose, volume: c.volume });
  }
  return ha;
}

// TradingView color scheme
const TV = {
  bg:         "#131722",
  bgPanel:    "#0e1117",
  grid:       "rgba(42,46,57,0.5)",
  text:       "#787b86",
  border:     "#2a2e39",
  upCandle:   "#26a69a",
  downCandle: "#ef5350",
  upWick:     "#26a69a",
  downWick:   "#ef5350",
  crosshair:  "#758696",
  labelBg:    "#1c2130",
};

const CHART_BASE = {
  layout: { background: { color: TV.bg }, textColor: TV.text, fontSize: 10 },
  grid: { vertLines: { color: TV.grid }, horzLines: { color: TV.grid } },
  crosshair: {
    mode: 1,
    vertLine: { color: TV.crosshair, labelBackgroundColor: TV.labelBg, style: 3 },
    horzLine: { color: TV.crosshair, labelBackgroundColor: TV.labelBg, style: 3 },
  },
  handleScroll: true,
  handleScale: true,
} as const;

// ── Component ──────────────────────────────────────────────────────────────────
export default function CandleChart({ candles, symbol, interval, chartType = "candlestick", price, agentDrawings = [] }: Props) {
  const [indMode, setIndMode] = useState<"rsi" | "macd" | "bb">("rsi");
  const [_svgTick, setSvgTick] = useState(0); // increments on chart scroll/zoom to re-render SVG overlay

  const mainRef = useRef<HTMLDivElement>(null);
  const volRef  = useRef<HTMLDivElement>(null);
  const indRef  = useRef<HTMLDivElement>(null);
  const ohlcRef = useRef<HTMLDivElement>(null);

  const mainChartRef = useRef<IChartApi | null>(null);
  const volChartRef  = useRef<IChartApi | null>(null);
  const indChartRef  = useRef<IChartApi | null>(null);
  const syncingRef   = useRef(false);

  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const lineSeriesRef   = useRef<ISeriesApi<"Line"> | null>(null);
  const areaSeriesRef   = useRef<ISeriesApi<"Area"> | null>(null);
  const ema9Ref         = useRef<ISeriesApi<"Line"> | null>(null);
  const ema21Ref        = useRef<ISeriesApi<"Line"> | null>(null);
  const ema50Ref        = useRef<ISeriesApi<"Line"> | null>(null);
  const ema200Ref       = useRef<ISeriesApi<"Line"> | null>(null);

  const volSeriesRef  = useRef<ISeriesApi<"Histogram"> | null>(null);

  const rsiLineRef = useRef<ISeriesApi<"Line"> | null>(null);
  const rsiOBRef   = useRef<ISeriesApi<"Line"> | null>(null);
  const rsiOSRef   = useRef<ISeriesApi<"Line"> | null>(null);
  const macdLineRef = useRef<ISeriesApi<"Line"> | null>(null);
  const macdSigRef  = useRef<ISeriesApi<"Line"> | null>(null);
  const macdHistRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  // ── NEW: Bollinger Bands series refs ─────────────────────────────────────
  const bbUpperRef  = useRef<ISeriesApi<"Line"> | null>(null);
  const bbMiddleRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbLowerRef  = useRef<ISeriesApi<"Line"> | null>(null);

  // ── NEW: Signal arrow series refs ────────────────────────────────────────
  const buySignalRef  = useRef<ISeriesApi<"Line"> | null>(null);
  const sellSignalRef = useRef<ISeriesApi<"Line"> | null>(null);

  // ── Create charts once ───────────────────────────────────────────────────
  useEffect(() => {
    if (!mainRef.current || !volRef.current || !indRef.current) return;

    const removeWatermark = (el: HTMLElement) => {
      const obs = new MutationObserver(() => {
        el.querySelectorAll("a").forEach(a => { a.style.display = "none"; });
      });
      obs.observe(el, { childList: true, subtree: true });
      el.querySelectorAll("a").forEach(a => { a.style.display = "none"; });
      return obs;
    };

    // ── Main chart ─────────────────────────────────────────────────────────
    const main = createChart(mainRef.current, {
      ...CHART_BASE,
      rightPriceScale: {
        borderColor: TV.border,
        scaleMargins: { top: 0.08, bottom: 0.04 },
      },
      timeScale: { borderColor: TV.border, timeVisible: true, secondsVisible: false, visible: false },
    });
    mainChartRef.current = main;
    const obsMain = removeWatermark(mainRef.current);

    candleSeriesRef.current = main.addSeries(CandlestickSeries, {
      upColor: TV.upCandle, downColor: TV.downCandle,
      borderVisible: false,
      wickUpColor: TV.upWick, wickDownColor: TV.downWick,
    } as CandlestickSeriesOptions);

    lineSeriesRef.current = main.addSeries(LineSeries, {
      color: "#38bdf8", lineWidth: 2,
      priceLineVisible: true, lastValueVisible: true,
    } as unknown as LineSeriesOptions);

    areaSeriesRef.current = main.addSeries(AreaSeries, {
      lineColor: "#38bdf8", topColor: "#38bdf820", bottomColor: "#38bdf800",
      lineWidth: 2, priceLineVisible: true, lastValueVisible: true,
    } as AreaSeriesOptions);

    ema9Ref.current   = main.addSeries(LineSeries, { color: "#2196f3",   lineWidth: 1, priceLineVisible: false, lastValueVisible: false } as unknown as LineSeriesOptions);
    ema21Ref.current  = main.addSeries(LineSeries, { color: "#ff9800",   lineWidth: 1, priceLineVisible: false, lastValueVisible: false } as unknown as LineSeriesOptions);
    ema50Ref.current  = main.addSeries(LineSeries, { color: "#9c27b0",   lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false } as unknown as LineSeriesOptions);
    ema200Ref.current = main.addSeries(LineSeries, { color: "#f44336",   lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false } as unknown as LineSeriesOptions);

    // ── NEW: Bollinger Bands on main chart ───────────────────────────────
    bbUpperRef.current  = main.addSeries(LineSeries, {
      color: "#5c6bc088", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, lineStyle: 2,
    } as unknown as LineSeriesOptions);
    bbMiddleRef.current = main.addSeries(LineSeries, {
      color: "#5c6bc0cc", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, lineStyle: 0,
    } as unknown as LineSeriesOptions);
    bbLowerRef.current  = main.addSeries(LineSeries, {
      color: "#5c6bc088", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, lineStyle: 2,
    } as unknown as LineSeriesOptions);

    // ── NEW: Buy/Sell signal markers ─────────────────────────────────────
    buySignalRef.current = main.addSeries(LineSeries, {
      color: "#00e676", lineWidth: 0, priceLineVisible: false, lastValueVisible: false,
      pointMarkersVisible: true,
    } as unknown as LineSeriesOptions);
    sellSignalRef.current = main.addSeries(LineSeries, {
      color: "#ff1744", lineWidth: 0, priceLineVisible: false, lastValueVisible: false,
      pointMarkersVisible: true,
    } as unknown as LineSeriesOptions);

    // ── Volume chart ───────────────────────────────────────────────────────
    const volChart = createChart(volRef.current, {
      ...CHART_BASE,
      rightPriceScale: {
        borderColor: TV.border, scaleMargins: { top: 0.1, bottom: 0 },
        visible: true, autoScale: true,
      },
      timeScale: { borderColor: TV.border, timeVisible: true, secondsVisible: false, visible: false },
    });
    volChartRef.current = volChart;
    const obsVol = removeWatermark(volRef.current);

    volSeriesRef.current = volChart.addSeries(HistogramSeries, {
      color: "#26a69a50",
      priceFormat: { type: "volume" },
      priceScaleId: "right",
    } as HistogramSeriesOptions);

    // ── Indicator chart (RSI / MACD / BB) ────────────────────────────────
    const indChart = createChart(indRef.current, {
      ...CHART_BASE,
      rightPriceScale: {
        borderColor: TV.border, scaleMargins: { top: 0.1, bottom: 0.1 }, autoScale: true,
      },
      timeScale: { borderColor: TV.border, timeVisible: true, secondsVisible: false, visible: true },
    });
    indChartRef.current = indChart;
    const obsInd = removeWatermark(indRef.current);

    // RSI series
    rsiLineRef.current = indChart.addSeries(LineSeries, {
      color: "#b39ddb", lineWidth: 1.5,
      priceLineVisible: false, lastValueVisible: true,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    } as unknown as LineSeriesOptions);
    rsiOBRef.current = indChart.addSeries(LineSeries, {
      color: "#ef535050", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, lineStyle: 2,
    } as unknown as LineSeriesOptions);
    rsiOSRef.current = indChart.addSeries(LineSeries, {
      color: "#26a69a50", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, lineStyle: 2,
    } as unknown as LineSeriesOptions);

    // MACD series
    macdHistRef.current = indChart.addSeries(HistogramSeries, {
      priceFormat: { type: "price", precision: 5 }, priceScaleId: "right",
    } as HistogramSeriesOptions);
    macdLineRef.current = indChart.addSeries(LineSeries, {
      color: "#2196f3", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true,
      priceFormat: { type: "price", precision: 5, minMove: 0.00001 },
    } as unknown as LineSeriesOptions);
    macdSigRef.current = indChart.addSeries(LineSeries, {
      color: "#ff9800", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true,
      priceFormat: { type: "price", precision: 5, minMove: 0.00001 },
    } as unknown as LineSeriesOptions);

    // ── Crosshair OHLC display ─────────────────────────────────────────────
    const dec = symDecimals(symbol);
    main.subscribeCrosshairMove(param => {
      if (!ohlcRef.current) return;
      if (!param.time || !candleSeriesRef.current) {
        ohlcRef.current.innerHTML = "";
        return;
      }
      type OHLCData = { open?: number; high?: number; low?: number; close?: number; value?: number };
      const d = param.seriesData.get(candleSeriesRef.current) as OHLCData | undefined;
      if (!d || d.open === undefined) {
        const ld = param.seriesData.get(lineSeriesRef.current!) as OHLCData | undefined
          || param.seriesData.get(areaSeriesRef.current!) as OHLCData | undefined;
        if (ld?.value !== undefined) {
          ohlcRef.current.innerHTML = `<span style="color:#aaa">C</span> <b style="color:#e2e8f0">${ld.value.toFixed(dec)}</b>`;
        }
        return;
      }
      const col = (d.close ?? 0) >= (d.open ?? 0) ? TV.upCandle : TV.downCandle;
      ohlcRef.current.innerHTML = [
        `<span style="color:#758696">O</span>&nbsp;<b style="color:${col}">${(d.open ?? 0).toFixed(dec)}</b>`,
        `<span style="color:#758696">H</span>&nbsp;<b style="color:${TV.upCandle}">${(d.high ?? 0).toFixed(dec)}</b>`,
        `<span style="color:#758696">L</span>&nbsp;<b style="color:${TV.downCandle}">${(d.low ?? 0).toFixed(dec)}</b>`,
        `<span style="color:#758696">C</span>&nbsp;<b style="color:${col}">${(d.close ?? 0).toFixed(dec)}</b>`,
      ].join("&nbsp;&nbsp;");
    });

    // ── Time-scale sync ────────────────────────────────────────────────────
    const charts = [main, volChart, indChart];
    charts.forEach((src, si) => {
      src.timeScale().subscribeVisibleLogicalRangeChange((range: LogicalRange | null) => {
        if (syncingRef.current || !range) return;
        syncingRef.current = true;
        charts.forEach((tgt, ti) => { if (ti !== si) tgt.timeScale().setVisibleLogicalRange(range); });
        syncingRef.current = false;
      });
    });

    // ── SVG overlay: re-render on scroll / zoom ────────────────────────────
    const onRangeChange = () => setSvgTick(t => t + 1);
    main.timeScale().subscribeVisibleTimeRangeChange(onRangeChange);

    // ── Resize ─────────────────────────────────────────────────────────────
    const obs = new ResizeObserver(() => {
      if (mainRef.current) main.applyOptions({ width: mainRef.current.clientWidth, height: mainRef.current.clientHeight });
      if (volRef.current)  volChart.applyOptions({ width: volRef.current.clientWidth, height: volRef.current.clientHeight });
      if (indRef.current)  indChart.applyOptions({ width: indRef.current.clientWidth, height: indRef.current.clientHeight });
    });
    if (mainRef.current) obs.observe(mainRef.current);

    return () => {
      obs.disconnect(); obsMain.disconnect(); obsVol.disconnect(); obsInd.disconnect();
      main.timeScale().unsubscribeVisibleTimeRangeChange(onRangeChange);
      main.remove(); volChart.remove(); indChart.remove();
      mainChartRef.current = volChartRef.current = indChartRef.current = null;
      candleSeriesRef.current = lineSeriesRef.current = areaSeriesRef.current = null;
      ema9Ref.current = ema21Ref.current = ema50Ref.current = ema200Ref.current = null;
      volSeriesRef.current = null;
      rsiLineRef.current = rsiOBRef.current = rsiOSRef.current = null;
      macdLineRef.current = macdSigRef.current = macdHistRef.current = null;
      // NEW cleanup
      bbUpperRef.current = bbMiddleRef.current = bbLowerRef.current = null;
      buySignalRef.current = sellSignalRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Push data ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!candleSeriesRef.current || candles.length === 0) return;

    const sorted = [...candles].sort((a, b) => a.time - b.time);
    const seen = new Set<number>();
    const unique = sorted.filter(c => { if (seen.has(c.time)) return false; seen.add(c.time); return true; });
    const times  = unique.map(c => c.time as Time);
    const closes = unique.map(c => c.close);
    const rawTimes = unique.map(c => c.time);

    const toLine = (vals: (number | null)[]) =>
      vals.map((v, i) => ({ time: times[i], value: v ?? undefined }))
        .filter((d): d is { time: Time; value: number } => d.value !== undefined);

    // ── Main series ────────────────────────────────────────────────────────
    const isCandle = chartType === "candlestick" || chartType === "heikin-ashi";
    const displayCandles = chartType === "heikin-ashi" ? toHeikinAshi(unique) : unique;

    if (isCandle) {
      candleSeriesRef.current?.setData(
        displayCandles.map(c => ({ time: c.time as Time, open: c.open, high: c.high, low: c.low, close: c.close }))
      );
      lineSeriesRef.current?.setData([]);
      areaSeriesRef.current?.setData([]);
    } else if (chartType === "line") {
      candleSeriesRef.current?.setData([]);
      areaSeriesRef.current?.setData([]);
      lineSeriesRef.current?.setData(toLine(closes));
    } else {
      candleSeriesRef.current?.setData([]);
      lineSeriesRef.current?.setData([]);
      areaSeriesRef.current?.setData(unique.map(c => ({ time: c.time as Time, value: c.close })));
    }

    // EMAs
    ema9Ref.current?.setData(toLine(ema(closes, 9)));
    ema21Ref.current?.setData(toLine(ema(closes, 21)));
    ema50Ref.current?.setData(toLine(ema(closes, 50)));
    ema200Ref.current?.setData(toLine(ema(closes, 200)));

    // ── NEW: Bollinger Bands always computed, shown on main chart ─────────
    const { upper, middle, lower } = computeBB(closes, 20, 2);
    bbUpperRef.current?.setData(toLine(upper));
    bbMiddleRef.current?.setData(toLine(middle));
    bbLowerRef.current?.setData(toLine(lower));

    // ── NEW: Buy/Sell signal markers ──────────────────────────────────────
    const { buySignals, sellSignals } = detectSignals(closes, rawTimes);
    buySignalRef.current?.setData(
      buySignals.map(s => ({ time: s.time as Time, value: s.value * 0.998 }))
    );
    sellSignalRef.current?.setData(
      sellSignals.map(s => ({ time: s.time as Time, value: s.value * 1.002 }))
    );

    // ── Volume ─────────────────────────────────────────────────────────────
    volSeriesRef.current?.setData(
      unique.map(c => ({
        time: c.time as Time,
        value: c.volume,
        color: c.close >= c.open ? "#26a69a55" : "#ef535055",
      }))
    );

    // ── Indicator ──────────────────────────────────────────────────────────
    if (indMode === "rsi") {
      macdHistRef.current?.setData([]);
      macdLineRef.current?.setData([]);
      macdSigRef.current?.setData([]);
      const rsiVals = computeRSI(closes, 14);
      rsiLineRef.current?.setData(toLine(rsiVals));
      rsiOBRef.current?.setData(times.map(t => ({ time: t, value: 70 })));
      rsiOSRef.current?.setData(times.map(t => ({ time: t, value: 30 })));
    } else if (indMode === "macd") {
      rsiLineRef.current?.setData([]);
      rsiOBRef.current?.setData([]);
      rsiOSRef.current?.setData([]);
      const { macd, signal, hist } = computeMACD(closes);
      macdLineRef.current?.setData(toLine(macd));
      macdSigRef.current?.setData(toLine(signal));
      macdHistRef.current?.setData(
        hist.map((v, i) => ({ time: times[i], value: v ?? 0, color: (v ?? 0) >= 0 ? "#26a69a88" : "#ef535088" }))
          .filter((_, i) => hist[i] !== null)
      );
    } else {
      // ── NEW: BB mode in indicator panel — show %B oscillator ─────────
      rsiLineRef.current?.setData([]);
      rsiOBRef.current?.setData([]);
      rsiOSRef.current?.setData([]);
      macdHistRef.current?.setData([]);
      macdLineRef.current?.setData([]);
      macdSigRef.current?.setData([]);
      // %B = (price - lower) / (upper - lower) * 100
      const pctB = closes.map((c, i) => {
        if (upper[i] === null || lower[i] === null) return null;
        const range = upper[i]! - lower[i]!;
        return range === 0 ? 50 : ((c - lower[i]!) / range) * 100;
      });
      rsiLineRef.current?.setData(toLine(pctB));
      rsiOBRef.current?.setData(times.map(t => ({ time: t, value: 100 })));
      rsiOSRef.current?.setData(times.map(t => ({ time: t, value: 0 })));
    }

    // Show the most recent ~200 candles by default (TradingView style).
    // Historical candles are still loaded — scroll left to see them.
    // fitContent() would squish all 1000 bars into the width, leaving a blank left area.
    const totalBars = unique.length;
    const visibleBars = Math.min(200, totalBars);
    const ts = mainChartRef.current?.timeScale();
    if (ts && totalBars > 0) {
      ts.setVisibleLogicalRange({
        from: totalBars - visibleBars,
        to: totalBars + 3, // small right-side padding
      });
    }
  }, [candles, symbol, interval, chartType, indMode]);

  // ── Prix synchronized avec dernière candle ────────────────────────────────
  const dec = symDecimals(symbol);
  const lastCandle = candles.length > 0
    ? [...candles].sort((a, b) => a.time - b.time).at(-1)
    : null;
  const lastPrice = lastCandle?.close ?? price ?? null;
  const spread = lastPrice != null ? Math.max(lastPrice * 0.00015, Math.pow(10, -dec)) : 0;
  const bid = lastPrice;
  const ask = lastPrice != null ? lastPrice + spread : null;

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: TV.bg }}>

      {/* Main chart */}
      <div style={{ flex: "0 0 60%", position: "relative", minHeight: 0 }}>
        <div ref={mainRef} style={{ width: "100%", height: "100%" }} />

        {/* ── Agent Drawing Overlay ──────────────────────────────────────── */}
        {agentDrawings.length > 0 && (() => {
          const ts = mainChartRef.current?.timeScale();
          const series = candleSeriesRef.current ?? lineSeriesRef.current ?? areaSeriesRef.current;
          if (!ts || !series) return null;
          const tx = (t: number) => ts.timeToCoordinate(t as Time);
          const ty = (p: number) => series.priceToCoordinate(p);

          return (
            <svg style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none", overflow: "hidden" }}>
              {agentDrawings.map((d, i) => {
                if (d.type === "DRAW_LINE") {
                  const x1 = tx(d.x1); const y1 = ty(d.y1);
                  const x2 = tx(d.x2); const y2 = ty(d.y2);
                  if (x1 === null || y1 === null || x2 === null || y2 === null) return null;
                  const da = d.style === "dashed" ? "7 4" : d.style === "dotted" ? "2 4" : undefined;
                  return (
                    <g key={d.id}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={d.color} strokeWidth={d.width ?? 1.5} strokeDasharray={da} />
                      {d.label && <text x={(x1+x2)/2} y={(y1+y2)/2 - 5} fill={d.color} fontSize={9} fontFamily="monospace">{d.label}</text>}
                    </g>
                  );
                }
                if (d.type === "DRAW_ZONE") {
                  const y1 = ty(d.yTop); const y2 = ty(d.yBottom);
                  if (y1 === null || y2 === null) return null;
                  const yMin = Math.min(y1, y2); const h = Math.max(Math.abs(y2 - y1), 2);
                  const bdrColor = d.color.replace(/rgba?\((\d+),\s*(\d+),\s*(\d+)[^)]*\)/, "rgba($1,$2,$3,0.7)");
                  return (
                    <g key={d.id}>
                      <rect x={0} y={yMin} width="100%" height={h} fill={d.color} />
                      <line x1={0} y1={yMin} x2="100%" y2={yMin} stroke={bdrColor} strokeWidth={1} />
                      <line x1={0} y1={yMin+h} x2="100%" y2={yMin+h} stroke={bdrColor} strokeWidth={1} />
                      {d.label && <text x={8} y={yMin + Math.min(13, h*0.6)} fill={bdrColor} fontSize={9} fontFamily="monospace" fontWeight="bold">{d.label}</text>}
                    </g>
                  );
                }
                if (d.type === "DRAW_ARROW") {
                  const x = tx(d.x); const y = ty(d.y);
                  if (x === null || y === null) return null;
                  const s = (d.size ?? 1) * 11;
                  const isUp = d.direction === "up";
                  const pts = isUp
                    ? `${x},${y} ${x-s*0.65},${y+s} ${x+s*0.65},${y+s}`
                    : `${x},${y} ${x-s*0.65},${y-s} ${x+s*0.65},${y-s}`;
                  return (
                    <g key={d.id}>
                      <polygon points={pts} fill={d.color} opacity={0.92} />
                      {d.label && <text x={x} y={isUp ? y - 6 : y + s + 13} fill={d.color} fontSize={9} fontFamily="monospace" textAnchor="middle">{d.label}</text>}
                    </g>
                  );
                }
                if (d.type === "HIGHLIGHT_CANDLE") {
                  const x = tx(d.x);
                  if (x === null) return null;
                  return <rect key={d.id} x={x - 7} y={0} width={14} height="100%" fill={d.color} opacity={0.22} />;
                }
                if (d.type === "DRAW_FIB") {
                  const fibLevels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
                  const range = d.highPrice - d.lowPrice;
                  const fibColors: Record<number, string> = { 0: "#94a3b8", 0.236: "#f59e0b", 0.382: "#22c55e", 0.5: "#38bdf8", 0.618: "#22c55e", 0.786: "#f59e0b", 1: "#94a3b8" };
                  return (
                    <g key={`fib-${i}`}>
                      {fibLevels.map(lvl => {
                        const price = d.highPrice - range * lvl;
                        const yy = ty(price);
                        if (yy === null) return null;
                        const fc = fibColors[lvl] ?? d.color;
                        return (
                          <g key={lvl}>
                            <line x1={0} y1={yy} x2="100%" y2={yy} stroke={fc} strokeWidth={1} strokeDasharray="5 3" opacity={0.75} />
                            <text x={10} y={yy - 3} fill={fc} fontSize={8} fontFamily="monospace" opacity={0.9}>
                              {(lvl * 100).toFixed(1)}% — {price.toFixed(2)}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  );
                }
                return null;
              })}
            </svg>
          );
        })()}

        {/* OHLC overlay — top left */}
        <div
          ref={ohlcRef}
          style={{
            position: "absolute", top: 6, left: 8,
            fontSize: 11, fontFamily: "monospace", pointerEvents: "none",
            zIndex: 10, color: "#787b86", letterSpacing: 0.5,
            display: "flex", alignItems: "center", gap: 2,
          }}
        />

        {/* BID / ASK boxes */}
        {bid !== null && (
          <div style={{ position: "absolute", top: 6, right: 56, display: "flex", gap: 4, pointerEvents: "none", zIndex: 10 }}>
            <div style={{
              background: "#ef535020", border: "1px solid #ef535066",
              borderRadius: 3, padding: "2px 7px", fontSize: 10, fontWeight: 700,
              color: "#ef5350", fontFamily: "monospace", letterSpacing: 0.5,
            }}>
              SELL&nbsp;{bid.toFixed(dec)}
            </div>
            <div style={{
              background: "#26a69a20", border: "1px solid #26a69a66",
              borderRadius: 3, padding: "2px 7px", fontSize: 10, fontWeight: 700,
              color: "#26a69a", fontFamily: "monospace", letterSpacing: 0.5,
            }}>
              BUY&nbsp;{ask!.toFixed(dec)}
            </div>
          </div>
        )}

        {/* APAI brand */}
        <div style={{
          position: "absolute", bottom: 6, left: 8,
          fontFamily: "monospace", fontSize: 11, fontWeight: 700, letterSpacing: 3,
          color: "rgba(120,123,134,0.3)", pointerEvents: "none", zIndex: 10, userSelect: "none",
        }}>
          APAI
        </div>

        {/* NEW: Signal legend — bottom right */}
        <div style={{
          position: "absolute", bottom: 6, right: 56,
          display: "flex", gap: 8, pointerEvents: "none", zIndex: 10,
        }}>
          <span style={{ fontSize: 9, fontFamily: "monospace", color: "#00e676", letterSpacing: 1 }}>▲ BUY</span>
          <span style={{ fontSize: 9, fontFamily: "monospace", color: "#ff1744", letterSpacing: 1 }}>▼ SELL</span>
        </div>
      </div>

      {/* Volume panel */}
      <div style={{ flex: "0 0 14%", borderTop: `1px solid ${TV.border}`, minHeight: 0, display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "1px 8px", fontSize: 9, fontWeight: 700, color: "#475569", letterSpacing: 1.5, flexShrink: 0 }}>
          VOLUME
        </div>
        <div ref={volRef} style={{ flex: 1, minHeight: 0 }} />
      </div>

      {/* Indicator panel — RSI / MACD / BB toggle */}
      <div style={{ flex: "1 1 0", borderTop: `1px solid ${TV.border}`, minHeight: 0, display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "2px 8px", flexShrink: 0 }}>
          <button
            onClick={() => setIndMode("rsi")}
            style={{
              background: indMode === "rsi" ? "#1e2a3a" : "transparent",
              border: `1px solid ${indMode === "rsi" ? "#2196f3" : "#2a2e39"}`,
              color: indMode === "rsi" ? "#2196f3" : "#475569",
              fontFamily: "monospace", fontSize: 9, fontWeight: 700, letterSpacing: 1,
              padding: "2px 8px", borderRadius: 3, cursor: "pointer",
            }}
          >RSI 14</button>
          <button
            onClick={() => setIndMode("macd")}
            style={{
              background: indMode === "macd" ? "#1e2a3a" : "transparent",
              border: `1px solid ${indMode === "macd" ? "#ff9800" : "#2a2e39"}`,
              color: indMode === "macd" ? "#ff9800" : "#475569",
              fontFamily: "monospace", fontSize: 9, fontWeight: 700, letterSpacing: 1,
              padding: "2px 8px", borderRadius: 3, cursor: "pointer",
            }}
          >MACD 12·26·9</button>
          {/* NEW: BB %B button */}
          <button
            onClick={() => setIndMode("bb")}
            style={{
              background: indMode === "bb" ? "#1e2a3a" : "transparent",
              border: `1px solid ${indMode === "bb" ? "#5c6bc0" : "#2a2e39"}`,
              color: indMode === "bb" ? "#7986cb" : "#475569",
              fontFamily: "monospace", fontSize: 9, fontWeight: 700, letterSpacing: 1,
              padding: "2px 8px", borderRadius: 3, cursor: "pointer",
            }}
          >BB %B</button>
        </div>
        <div ref={indRef} style={{ flex: 1, minHeight: 0 }} />
      </div>
    </div>
  );
}