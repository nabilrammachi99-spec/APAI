import { useEffect, useRef } from "react";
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

interface Candle {
  time: number; open: number; high: number; low: number; close: number; volume: number;
}

export type ChartType = "candlestick" | "heikin-ashi" | "line" | "area";

interface Props {
  candles: Candle[];
  symbol: string;
  interval: string;
  chartType?: ChartType;
}

// ── Indicator math ────────────────────────────────────────────────────────────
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
  if (avgLoss === 0) { out[period] = 100; }
  else out[period] = 100 - (100 / (1 + avgGain / avgLoss));
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const gain = d >= 0 ? d : 0;
    const loss = d < 0 ? Math.abs(d) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss));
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
  const firstMacdIdx = macd.findIndex(v => v !== null);
  const signal = sig9.map((v, i) => (i < firstMacdIdx + 8 ? null : v));
  const hist = macd.map((m, i) => m !== null && signal[i] !== null ? m - signal[i]! : null);
  return { macd, signal, hist };
}

// Heikin Ashi transformation
function toHeikinAshi(candles: Candle[]): Candle[] {
  const ha: Candle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen = i === 0
      ? (c.open + c.close) / 2
      : (ha[i - 1].open + ha[i - 1].close) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    ha.push({ time: c.time, open: haOpen, high: haHigh, low: haLow, close: haClose, volume: c.volume });
  }
  return ha;
}

// ── Chart component ───────────────────────────────────────────────────────────
export default function CandleChart({ candles, symbol, interval, chartType = "candlestick" }: Props) {
  const mainRef = useRef<HTMLDivElement>(null);
  const rsiRef  = useRef<HTMLDivElement>(null);
  const macdRef = useRef<HTMLDivElement>(null);

  const mainChartRef   = useRef<IChartApi | null>(null);
  const rsiChartRef    = useRef<IChartApi | null>(null);
  const macdChartRef   = useRef<IChartApi | null>(null);
  const syncingRef     = useRef(false);

  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const lineSeriesRef   = useRef<ISeriesApi<"Line"> | null>(null);
  const areaSeriesRef   = useRef<ISeriesApi<"Area"> | null>(null);
  const ema9Ref         = useRef<ISeriesApi<"Line"> | null>(null);
  const ema21Ref        = useRef<ISeriesApi<"Line"> | null>(null);
  const ema50Ref        = useRef<ISeriesApi<"Line"> | null>(null);
  const ema200Ref       = useRef<ISeriesApi<"Line"> | null>(null);
  const volRef          = useRef<ISeriesApi<"Histogram"> | null>(null);
  const rsiLineRef      = useRef<ISeriesApi<"Line"> | null>(null);
  const rsiOBRef        = useRef<ISeriesApi<"Line"> | null>(null);
  const rsiOSRef        = useRef<ISeriesApi<"Line"> | null>(null);
  const macdLineRef     = useRef<ISeriesApi<"Line"> | null>(null);
  const macdSigRef      = useRef<ISeriesApi<"Line"> | null>(null);
  const macdHistRef     = useRef<ISeriesApi<"Histogram"> | null>(null);

  const CHART_OPTS = {
    layout: { background: { color: "#0a0f1c" }, textColor: "#4a5568", fontSize: 10 },
    grid: { vertLines: { color: "#0f1925" }, horzLines: { color: "#0f1925" } },
    crosshair: {
      vertLine: { color: "#2d4a6b", labelBackgroundColor: "#1e2d40" },
      horzLine: { color: "#2d4a6b", labelBackgroundColor: "#1e2d40" },
    },
    handleScroll: true,
    handleScale: true,
  };

  // ── Create all 3 charts ────────────────────────────────────────────────────
  useEffect(() => {
    if (!mainRef.current || !rsiRef.current || !macdRef.current) return;

    // MAIN chart
    const main = createChart(mainRef.current, {
      ...CHART_OPTS,
      rightPriceScale: { borderColor: "#1a2535", scaleMargins: { top: 0.08, bottom: 0.22 } },
      timeScale: { borderColor: "#1a2535", timeVisible: true, secondsVisible: false, visible: false },
    });
    mainChartRef.current = main;

    // Candlestick series (used for candlestick + heikin-ashi)
    candleSeriesRef.current = main.addSeries(CandlestickSeries, {
      upColor: "#00e676", downColor: "#f44336",
      borderVisible: false,
      wickUpColor: "#00e676", wickDownColor: "#f44336",
    } as CandlestickSeriesOptions);

    // Line series (used for "line" type)
    lineSeriesRef.current = main.addSeries(LineSeries, {
      color: "#38bdf8", lineWidth: 2,
      priceLineVisible: true, lastValueVisible: true,
    } as LineSeriesOptions);

    // Area series (used for "area" type)
    areaSeriesRef.current = main.addSeries(AreaSeries, {
      lineColor: "#38bdf8", topColor: "#38bdf820", bottomColor: "#38bdf800",
      lineWidth: 2, priceLineVisible: true, lastValueVisible: true,
    } as AreaSeriesOptions);

    volRef.current = main.addSeries(HistogramSeries, {
      color: "#1e3a5f", priceFormat: { type: "volume" }, priceScaleId: "vol",
    } as HistogramSeriesOptions);
    main.priceScale("vol").applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });

    ema9Ref.current   = main.addSeries(LineSeries, { color: "#38bdf8", lineWidth: 1, priceLineVisible: false, lastValueVisible: false } as LineSeriesOptions);
    ema21Ref.current  = main.addSeries(LineSeries, { color: "#f59e0b", lineWidth: 1, priceLineVisible: false, lastValueVisible: false } as LineSeriesOptions);
    ema50Ref.current  = main.addSeries(LineSeries, { color: "#a78bfa", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false } as LineSeriesOptions);
    ema200Ref.current = main.addSeries(LineSeries, { color: "#ef4444", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false } as LineSeriesOptions);

    // RSI chart
    const rsi = createChart(rsiRef.current, {
      ...CHART_OPTS,
      rightPriceScale: {
        borderColor: "#1a2535",
        scaleMargins: { top: 0.08, bottom: 0.08 },
        autoScale: true,
      },
      timeScale: { borderColor: "#1a2535", timeVisible: true, secondsVisible: false, visible: false },
    });
    rsiChartRef.current = rsi;

    rsiLineRef.current = rsi.addSeries(LineSeries, {
      color: "#06b6d4", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    } as LineSeriesOptions);

    rsiOBRef.current = rsi.addSeries(LineSeries, {
      color: "#f4433640", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, lineStyle: 2,
    } as LineSeriesOptions);
    rsiOSRef.current = rsi.addSeries(LineSeries, {
      color: "#00e67640", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, lineStyle: 2,
    } as LineSeriesOptions);

    // MACD chart
    const macd = createChart(macdRef.current, {
      ...CHART_OPTS,
      rightPriceScale: { borderColor: "#1a2535", scaleMargins: { top: 0.1, bottom: 0.1 } },
      timeScale: { borderColor: "#1a2535", timeVisible: true, secondsVisible: false, visible: true },
    });
    macdChartRef.current = macd;

    macdHistRef.current = macd.addSeries(HistogramSeries, {
      color: "#3b82f6", priceFormat: { type: "price", precision: 4 }, priceScaleId: "right",
    } as HistogramSeriesOptions);
    macdLineRef.current = macd.addSeries(LineSeries, {
      color: "#38bdf8", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true,
      priceFormat: { type: "price", precision: 4, minMove: 0.0001 },
    } as LineSeriesOptions);
    macdSigRef.current = macd.addSeries(LineSeries, {
      color: "#f59e0b", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true,
      priceFormat: { type: "price", precision: 4, minMove: 0.0001 },
    } as LineSeriesOptions);

    // ── Sync time ranges ─────────────────────────────────────────────────────
    const syncRange = (source: IChartApi, ...targets: IChartApi[]) => {
      source.timeScale().subscribeVisibleLogicalRangeChange((range: LogicalRange | null) => {
        if (syncingRef.current || !range) return;
        syncingRef.current = true;
        for (const t of targets) t.timeScale().setVisibleLogicalRange(range);
        syncingRef.current = false;
      });
    };

    syncRange(main, rsi, macd);
    syncRange(rsi, main, macd);
    syncRange(macd, main, rsi);

    // ── Sync crosshair ───────────────────────────────────────────────────────
    const chartSeriesPairs: [IChartApi, ISeriesApi<"Candlestick"> | ISeriesApi<"Line"> | ISeriesApi<"Histogram">][] = [
      [main, candleSeriesRef.current!],
      [rsi,  rsiLineRef.current!],
      [macd, macdHistRef.current!],
    ];
    chartSeriesPairs.forEach(([src, _]) => {
      src.subscribeCrosshairMove(param => {
        if (!param.time) return;
        for (const [tgt, tgtSeries] of chartSeriesPairs) {
          if (tgt !== src && tgtSeries) {
            try {
              tgt.setCrosshairPosition(
                (param.seriesData.values().next().value as { value?: number } | undefined)?.value ?? 0,
                param.time,
                tgtSeries as ISeriesApi<"Line">,
              );
            } catch { /* ignore */ }
          }
        }
      });
    });

    // ── Resize observer ──────────────────────────────────────────────────────
    const resize = (container: HTMLDivElement, chart: IChartApi) => {
      chart.applyOptions({ width: container.clientWidth, height: container.clientHeight });
    };
    const obs = new ResizeObserver(() => {
      if (mainRef.current) resize(mainRef.current, main);
      if (rsiRef.current)  resize(rsiRef.current, rsi);
      if (macdRef.current) resize(macdRef.current, macd);
    });
    if (mainRef.current) obs.observe(mainRef.current);

    return () => {
      obs.disconnect();
      main.remove(); rsi.remove(); macd.remove();
      mainChartRef.current = rsiChartRef.current = macdChartRef.current = null;
      candleSeriesRef.current = null; lineSeriesRef.current = null; areaSeriesRef.current = null;
      ema9Ref.current = null; ema21Ref.current = null; ema50Ref.current = null; ema200Ref.current = null;
      volRef.current = null;
      rsiLineRef.current = null; rsiOBRef.current = null; rsiOSRef.current = null;
      macdLineRef.current = null; macdSigRef.current = null; macdHistRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Push data when candles / chartType change ──────────────────────────────
  useEffect(() => {
    if (!candleSeriesRef.current || candles.length === 0) return;

    const sorted = [...candles].sort((a, b) => a.time - b.time);
    const seen = new Set<number>();
    const unique = sorted.filter(c => { if (seen.has(c.time)) return false; seen.add(c.time); return true; });
    const times  = unique.map(c => c.time as Time);
    const closes = unique.map(c => c.close);

    const toLine = (vals: (number | null)[]) =>
      vals.map((v, i) => ({ time: times[i], value: v ?? undefined }))
        .filter((d): d is { time: Time; value: number } => d.value !== undefined);

    // ── Choose what to show based on chartType ─────────────────────────────
    const isCandle = chartType === "candlestick" || chartType === "heikin-ashi";
    const isLine   = chartType === "line";
    const isArea   = chartType === "area";

    // Apply Heikin Ashi transformation if needed
    const displayCandles = chartType === "heikin-ashi" ? toHeikinAshi(unique) : unique;

    if (isCandle) {
      candleSeriesRef.current?.setData(
        displayCandles.map(c => ({ time: c.time as Time, open: c.open, high: c.high, low: c.low, close: c.close }))
      );
      lineSeriesRef.current?.setData([]);
      areaSeriesRef.current?.setData([]);
    } else if (isLine) {
      candleSeriesRef.current?.setData([]);
      areaSeriesRef.current?.setData([]);
      lineSeriesRef.current?.setData(toLine(closes));
    } else if (isArea) {
      candleSeriesRef.current?.setData([]);
      lineSeriesRef.current?.setData([]);
      areaSeriesRef.current?.setData(unique.map(c => ({ time: c.time as Time, value: c.close })));
    }

    // Volume (always show)
    volRef.current?.setData(
      unique.map(c => ({ time: c.time as Time, value: c.volume, color: c.close >= c.open ? "#1e4a3f" : "#4a1e1e" }))
    );

    // EMAs
    ema9Ref.current?.setData(toLine(ema(closes, 9)));
    ema21Ref.current?.setData(toLine(ema(closes, 21)));
    ema50Ref.current?.setData(toLine(ema(closes, 50)));
    ema200Ref.current?.setData(toLine(ema(closes, 200)));

    // RSI
    const rsiVals = computeRSI(closes, 14);
    rsiLineRef.current?.setData(toLine(rsiVals));
    rsiOBRef.current?.setData(times.map(t => ({ time: t, value: 70 })));
    rsiOSRef.current?.setData(times.map(t => ({ time: t, value: 30 })));
    rsiChartRef.current?.priceScale("right").applyOptions({ autoScale: true });

    // MACD
    const { macd, signal, hist } = computeMACD(closes);
    macdLineRef.current?.setData(toLine(macd));
    macdSigRef.current?.setData(toLine(signal));
    macdHistRef.current?.setData(
      hist.map((v, i) => ({ time: times[i], value: v ?? 0, color: v !== null && v >= 0 ? "#00e67666" : "#f4433666" }))
        .filter((_, i) => hist[i] !== null)
    );

    mainChartRef.current?.timeScale().fitContent();
  }, [candles, symbol, interval, chartType]);

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Main chart */}
      <div ref={mainRef} style={{ flex: "0 0 58%", minHeight: 0 }} />
      {/* RSI divider */}
      <div style={{ height: 1, background: "#1a2535", flexShrink: 0 }}>
        <span style={{ fontSize: 9, color: "#334155", fontFamily: "monospace", paddingLeft: 6, letterSpacing: 1 }}>
          RSI 14
        </span>
      </div>
      {/* RSI chart */}
      <div ref={rsiRef} style={{ flex: "0 0 20%", minHeight: 0 }} />
      {/* MACD divider */}
      <div style={{ height: 1, background: "#1a2535", flexShrink: 0 }}>
        <span style={{ fontSize: 9, color: "#334155", fontFamily: "monospace", paddingLeft: 6, letterSpacing: 1 }}>
          MACD 12·26·9
        </span>
      </div>
      {/* MACD chart */}
      <div ref={macdRef} style={{ flex: "1 1 0", minHeight: 0 }} />
    </div>
  );
}
