interface TickerItem {
  symbol: string;
  display: string;
  price: number | null;
  changePct: number | null;
}

interface Props {
  items: TickerItem[];
  onSelect: (symbol: string) => void;
}

function fmt(p: number | null, sym: string): string {
  if (p === null) return "—";
  if (sym === "BTCUSD" || sym === "ETHUSD" || sym === "XAUUSD" || sym.startsWith("AAPL") || sym.startsWith("MSFT") || sym.startsWith("TSLA") || sym.startsWith("AMZN") || sym.startsWith("NVDA") || sym.startsWith("SPY") || sym.startsWith("QQQ")) return p.toFixed(2);
  if (sym === "USDJPY") return p.toFixed(3);
  if (sym === "XAGUSD") return p.toFixed(3);
  return p.toFixed(5);
}

export default function TickerBar({ items, onSelect }: Props) {
  const validItems = items.filter(i => i.price !== null);
  if (validItems.length === 0) return null;

  const tickerContent = validItems.map(item => {
    const up = (item.changePct ?? 0) >= 0;
    const arrow = up ? "▲" : "▼";
    const pct = item.changePct !== null ? `${arrow}${Math.abs(item.changePct).toFixed(2)}%` : "";
    return (
      <span
        key={item.symbol}
        className="ticker-item"
        onClick={() => onSelect(item.symbol)}
      >
        <span className="ticker-sym">{item.display}</span>
        <span className="ticker-price">{fmt(item.price, item.symbol)}</span>
        {pct && (
          <span className={`ticker-pct ${up ? "ticker-up" : "ticker-down"}`}>{pct}</span>
        )}
      </span>
    );
  });

  return (
    <div className="ticker-bar" aria-label="Live price ticker">
      <div className="ticker-track">
        {tickerContent}
        {tickerContent}
      </div>
    </div>
  );
}
