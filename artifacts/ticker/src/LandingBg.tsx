import { useEffect, useRef } from "react";

/* ── Signal badges ── */
const SIGNALS = [
  { text: "▲ BUY  XAU/USD  78%", color: "#00FF88", left: "4%",  top: "28%", delay: 0,   dur: 9  },
  { text: "▼ SELL BTC/USD  65%", color: "#FF4444", left: "70%", top: "52%", delay: 2.5, dur: 11 },
  { text: "◆ HOLD ETH/USD  71%", color: "#FFB300", left: "13%", top: "62%", delay: 1,   dur: 13 },
  { text: "▲ BUY  EUR/USD  82%", color: "#00FF88", left: "62%", top: "18%", delay: 4,   dur: 8  },
  { text: "▼ SELL AAPL     58%", color: "#FF4444", left: "6%",  top: "44%", delay: 6.5, dur: 10 },
  { text: "▲ BUY  NVDA     89%", color: "#00FF88", left: "78%", top: "72%", delay: 3,   dur: 12 },
  { text: "◆ HOLD SPY      66%", color: "#FFB300", left: "55%", top: "83%", delay: 5,   dur: 15 },
];

/* ── Neural network node layout (3 layers) ── */
const NN_NODES = [
  // layer 0
  { cx: 30, cy: 80  },
  { cx: 30, cy: 170 },
  { cx: 30, cy: 260 },
  // layer 1
  { cx: 120, cy: 55  },
  { cx: 120, cy: 135 },
  { cx: 120, cy: 215 },
  { cx: 120, cy: 295 },
  // layer 2
  { cx: 210, cy: 100 },
  { cx: 210, cy: 190 },
  { cx: 210, cy: 280 },
];
const NN_EDGES: [number, number][] = [
  [0,3],[0,4],[0,5],
  [1,3],[1,4],[1,5],[1,6],
  [2,4],[2,5],[2,6],
  [3,7],[3,8],
  [4,7],[4,8],[4,9],
  [5,7],[5,8],[5,9],
  [6,8],[6,9],
];

interface Particle { x: number; y: number; vx: number; vy: number; r: number; a: number; }
interface Candle   { x: number; y: number; w: number; h: number; wt: number; wb: number; green: boolean; vy: number; a: number; }

function mkCandle(W: number, H: number, initial?: boolean): Candle {
  const h = 22 + Math.random() * 65;
  return {
    x: 8 + Math.random() * (W - 16),
    y: initial ? Math.random() * H : H + h + 30,
    w: 7 + Math.random() * 11,
    h,
    wt: 6 + Math.random() * 18,
    wb: 4 + Math.random() * 14,
    green: Math.random() > 0.42,
    vy: 0.28 + Math.random() * 0.42,
    a: 0.06 + Math.random() * 0.11,
  };
}

export default function LandingBg() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf: number;
    let W = 0, H = 0;
    const particles: Particle[] = [];
    const candles: Candle[] = [];
    // canvas and ctx are confirmed non-null above
    const c2d = ctx;
    const cv  = canvas;

    function resize() {
      W = cv.width  = window.innerWidth;
      H = cv.height = window.innerHeight;
    }
    resize();
    window.addEventListener("resize", resize);

    for (let i = 0; i < 55; i++) {
      particles.push({
        x: Math.random() * W, y: Math.random() * H,
        vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25,
        r: 1 + Math.random() * 2, a: 0.08 + Math.random() * 0.3,
      });
    }
    for (let i = 0; i < 18; i++) candles.push(mkCandle(W, H, true));

    function draw() {
      c2d.clearRect(0, 0, W, H);

      // ── Particles + connections ──────────────────────────────────────────
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0) p.x = W; if (p.x > W) p.x = 0;
        if (p.y < 0) p.y = H; if (p.y > H) p.y = 0;
        c2d.beginPath();
        c2d.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        c2d.fillStyle = `rgba(255,179,0,${p.a})`;
        c2d.fill();
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d < 110) {
            c2d.beginPath();
            c2d.moveTo(p.x, p.y); c2d.lineTo(q.x, q.y);
            c2d.strokeStyle = `rgba(255,179,0,${0.07 * (1 - d / 110)})`;
            c2d.lineWidth = 0.5;
            c2d.stroke();
          }
        }
      }

      // ── Floating candles ─────────────────────────────────────────────────
      for (let i = 0; i < candles.length; i++) {
        const cd = candles[i];
        cd.y -= cd.vy;
        if (cd.y + cd.h + cd.wb < 0) candles[i] = mkCandle(W, H);
        const clr = cd.green ? `rgba(0,255,136,${cd.a})` : `rgba(255,68,68,${cd.a})`;
        c2d.strokeStyle = clr; c2d.lineWidth = 1;
        c2d.beginPath();
        c2d.moveTo(cd.x, cd.y - cd.wt); c2d.lineTo(cd.x, cd.y + cd.h + cd.wb);
        c2d.stroke();
        c2d.fillStyle = clr;
        c2d.fillRect(cd.x - cd.w / 2, cd.y, cd.w, cd.h);
      }

      raf = requestAnimationFrame(draw);
    }
    draw();

    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);

  return (
    <>
      {/* Canvas: particles + candles */}
      <canvas ref={canvasRef} className="lp-bg-canvas" />

      {/* Floating AI signal badges */}
      {SIGNALS.map((s, i) => (
        <div
          key={i}
          className="lp-signal-badge"
          style={{
            left: s.left, top: s.top,
            color: s.color,
            borderColor: `${s.color}40`,
            boxShadow: `0 0 8px ${s.color}22`,
            animationDelay: `${s.delay}s`,
            animationDuration: `${s.dur}s`,
          }}
        >
          {s.text}
        </div>
      ))}

      {/* AI Neural Network SVG — right side */}
      <div className="lp-ai-neural" aria-hidden="true">
        <svg width="240" height="360" viewBox="0 0 240 360" fill="none" xmlns="http://www.w3.org/2000/svg">
          {/* Edges */}
          {NN_EDGES.map(([a, b], i) => (
            <line
              key={i}
              x1={NN_NODES[a].cx} y1={NN_NODES[a].cy}
              x2={NN_NODES[b].cx} y2={NN_NODES[b].cy}
              stroke="#FFB300" strokeOpacity="0.12" strokeWidth="0.8"
            />
          ))}
          {/* Nodes */}
          {NN_NODES.map((n, i) => (
            <g key={i}>
              <circle cx={n.cx} cy={n.cy} r="7" fill="#FFB300" fillOpacity="0.06"
                stroke="#FFB300" strokeOpacity="0.3" strokeWidth="0.8"
              />
              <circle cx={n.cx} cy={n.cy} r="3" fill="#FFB300" fillOpacity="0.6"
                className="lp-nn-pulse"
                style={{ animationDelay: `${i * 0.18}s` }}
              />
            </g>
          ))}
          {/* Data flow dots animated along a few edges */}
          {([0,4,9] as number[]).map((edgeIdx, i) => {
            const [a, b] = NN_EDGES[edgeIdx];
            return (
              <circle key={`flow-${i}`} r="2.5" fill="#FFB300" fillOpacity="0.7"
                className="lp-nn-flow"
                style={{ animationDelay: `${i * 1.4}s` }}
              >
                <animateMotion
                  dur={`${2.5 + i * 0.5}s`}
                  repeatCount="indefinite"
                  path={`M${NN_NODES[a].cx},${NN_NODES[a].cy} L${NN_NODES[b].cx},${NN_NODES[b].cy}`}
                />
              </circle>
            );
          })}
        </svg>
      </div>

      {/* Left-side subtle AI ring decoration */}
      <div className="lp-ai-ring-left" aria-hidden="true">
        <svg width="180" height="180" viewBox="0 0 180 180">
          <circle cx="90" cy="90" r="70" stroke="#FFB300" strokeOpacity="0.07"
            strokeWidth="1" fill="none" strokeDasharray="6 4"
          />
          <circle cx="90" cy="90" r="50" stroke="#FFB300" strokeOpacity="0.10"
            strokeWidth="0.8" fill="none"
          />
          <circle cx="90" cy="90" r="30" stroke="#0ea5e9" strokeOpacity="0.08"
            strokeWidth="0.8" fill="none" strokeDasharray="4 6"
          />
          <circle cx="90" cy="90" r="10" fill="#FFB300" fillOpacity="0.12"
            className="lp-ring-pulse"
          />
        </svg>
      </div>
    </>
  );
}
