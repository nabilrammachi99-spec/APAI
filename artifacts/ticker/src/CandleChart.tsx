import { useEffect, useRef, useMemo } from "react";
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type CandlestickSeriesOptions,
  type LineSeriesOptions,
  type HistogramSeriesOptions,
  type Time,
} from "lightweight-charts";

interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface Props {
  candles: Candle[];
  symbol: string;
  interval: string;
}

function computeEMA(values: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return result;
  let val = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result[period - 1] = val;
  for (let i = period; i < values.length; i++) {
    val = values[i] * k + val * (1 - k);
    result[i] = val;
  }
  return result;
}

export default function CandleChart({ candles, symbol, interval }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef     = useRef<IChartApi | null>(null);
  const candleRef    = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const ema9Ref      = useRef<ISeriesApi<"Line"> | null>(null);
  const ema21Ref     = useRef<ISeriesApi<"Line"> | null>(null);
  const ema50Ref     = useRef<ISeriesApi<"Line"> | null>(null);
  const volRef       = useRef<ISeriesApi<"Histogram"> | null>(null);

  // Create chart once
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { color: "#0a0f1c" },
        textColor:  "#6b7a99",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#111927" },
        horzLines: { color: "#111927" },
      },
      rightPriceScale: {
        borderColor: "#1a2535",
        scaleMargins: { top: 0.1, bottom: 0.2 },
      },
      timeScale: {
        borderColor:     "#1a2535",
        timeVisible:     true,
        secondsVisible:  false,
        fixLeftEdge:     false,
        fixRightEdge:    false,
      },
      crosshair: {
        vertLine: { color: "#334155", labelBackgroundColor: "#1e293b" },
        horzLine: { color: "#334155", labelBackgroundColor: "#1e293b" },
      },
      handleScroll: true,
      handleScale:  true,
    });

    chartRef.current = chart;

    candleRef.current = chart.addSeries(CandlestickSeries, {
      upColor:      "#00e676",
      downColor:    "#f44336",
      borderVisible: false,
      wickUpColor:  "#00e676",
      wickDownColor: "#f44336",
    } as CandlestickSeriesOptions);

    volRef.current = chart.addSeries(HistogramSeries, {
      color:       "#1e3a5f",
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
    } as HistogramSeriesOptions);

    chart.priceScale("vol").applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    ema9Ref.current  = chart.addSeries(LineSeries, { color: "#38bdf8", lineWidth: 1, priceLineVisible: false, lastValueVisible: false } as LineSeriesOptions);
    ema21Ref.current = chart.addSeries(LineSeries, { color: "#f59e0b", lineWidth: 1, priceLineVisible: false, lastValueVisible: false } as LineSeriesOptions);
    ema50Ref.current = chart.addSeries(LineSeries, { color: "#a78bfa", lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false } as LineSeriesOptions);

    const obs = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width:  containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    });
    obs.observe(containerRef.current);

    return () => {
      obs.disconnect();
      chart.remove();
      chartRef.current  = null;
      candleRef.current = null;
      ema9Ref.current   = null;
      ema21Ref.current  = null;
      ema50Ref.current  = null;
      volRef.current    = null;
    };
  }, []);

  // Update data when candles change
  useEffect(() => {
    if (!candleRef.current || candles.length === 0) return;

    const sortedCandles = [...candles].sort((a, b) => a.time - b.time);
    const seen = new Set<number>();
    const unique = sortedCandles.filter((c) => {
      if (seen.has(c.time)) return false;
      seen.add(c.time);
      return true;
    });

    candleRef.current.setData(
      unique.map((c) => ({ time: c.time as Time, open: c.open, high: c.high, low: c.low, close: c.close }))
    );

    if (volRef.current) {
      volRef.current.setData(
        unique.map((c) => ({
          time:  c.time as Time,
          value: c.volume,
          color: c.close >= c.open ? "#1e4a3f" : "#4a1e1e",
        }))
      );
    }

    const closes  = unique.map((c) => c.close);
    const times   = unique.map((c) => c.time as Time);
    const ema9v   = computeEMA(closes, 9);
    const ema21v  = computeEMA(closes, 21);
    const ema50v  = computeEMA(closes, 50);

    const toLineData = (vals: (number | null)[]) =>
      vals.map((v, i) => ({ time: times[i], value: v ?? undefined }))
          .filter((d): d is { time: Time; value: number } => d.value !== undefined);

    ema9Ref.current?.setData(toLineData(ema9v));
    ema21Ref.current?.setData(toLineData(ema21v));
    ema50Ref.current?.setData(toLineData(ema50v));

    chartRef.current?.timeScale().fitContent();
  }, [candles, symbol, interval]);

  return <div ref={containerRef} style={{ width: "100%", height: "100%" }} />;
}
