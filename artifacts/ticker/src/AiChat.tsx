import { useState, useRef, useEffect, useCallback } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
  pending?: boolean;
}

interface Props {
  symbol: string;
  interval: string;
  onClose: () => void;
}

const QUICK_CHIPS = [
  "Is this a good entry?",
  "What does RSI say?",
  "Best stop loss level?",
  "Explain the pattern",
  "Risk of this trade?",
  "What's the trend?",
];

export default function AiChat({ symbol, interval, onClose }: Props) {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content: `APAI ready. I have live market data for **${symbol}** on the **${interval.toUpperCase()}** timeframe. Ask me anything about this chart — patterns, signals, entry/exit levels, or risk management.`,
    },
  ]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const send = useCallback(async (text?: string) => {
    const msgText = (text ?? input).trim();
    if (!msgText || streaming) return;
    setInput("");
    setStreaming(true);

    const userMsg: Message = { role: "user", content: msgText };
    const assistantMsg: Message = { role: "assistant", content: "", pending: true };
    setMessages(prev => [...prev, userMsg, assistantMsg]);

    abortRef.current = new AbortController();

    try {
      const history = [...messages, userMsg].map(m => ({
        role: m.role,
        content: m.content,
      }));

      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history,
          symbol,
          interval,
        }),
        signal: abortRef.current.signal,
      });

      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: "AI unavailable" })) as { error?: string };
        setMessages(prev => {
          const copy = [...prev];
          copy[copy.length - 1] = { role: "assistant", content: err.error ?? "AI unavailable." };
          return copy;
        });
        setStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (!data) continue;
          try {
            const parsed = JSON.parse(data) as {
              content?: string;
              done?: boolean;
              error?: string;
            };
            if (parsed.error) {
              setMessages(prev => {
                const copy = [...prev];
                copy[copy.length - 1] = { role: "assistant", content: `⚠ ${parsed.error}` };
                return copy;
              });
              break;
            }
            if (parsed.content) {
              accumulated += parsed.content;
              setMessages(prev => {
                const copy = [...prev];
                copy[copy.length - 1] = { role: "assistant", content: accumulated, pending: true };
                return copy;
              });
            }
            if (parsed.done) {
              setMessages(prev => {
                const copy = [...prev];
                copy[copy.length - 1] = { ...copy[copy.length - 1], pending: false };
                return copy;
              });
            }
          } catch { /* skip */ }
        }
      }

    } catch (e: unknown) {
      if (e instanceof Error && e.name === "AbortError") return;
      setMessages(prev => {
        const copy = [...prev];
        copy[copy.length - 1] = { role: "assistant", content: "Connection error. Please try again." };
        return copy;
      });
    } finally {
      setStreaming(false);
    }
  }, [input, streaming, messages, symbol, interval]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  };

  const renderContent = (text: string) => {
    return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**")
        ? <strong key={i} style={{ color: "#e2e8f0" }}>{part.slice(2, -2)}</strong>
        : <span key={i}>{part}</span>
    );
  };

  return (
    <div className="ai-chat-panel">
      <div className="ai-chat-header">
        <div className="ai-chat-header-left">
          <div className="ai-chat-orb" />
          <div>
            <div className="ai-chat-title">APAI</div>
            <div className="ai-chat-sub">{symbol} · {interval.toUpperCase()}</div>
          </div>
        </div>
        <button className="ai-chat-close" onClick={onClose}>✕</button>
      </div>

      <div className="ai-chat-messages">
        {messages.map((msg, i) => (
          <div key={i} className={`ai-msg ai-msg-${msg.role}`}>
            {msg.role === "assistant" && (
              <div className="ai-msg-avatar">⬡</div>
            )}
            <div className={`ai-msg-bubble ai-msg-bubble-${msg.role}`}>
              {renderContent(msg.content)}
              {msg.pending && msg.content === "" && (
                <span className="ai-typing">
                  <span />
                  <span />
                  <span />
                </span>
              )}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Quick action chips */}
      {messages.length <= 2 && !streaming && (
        <div className="ai-quick-chips">
          {QUICK_CHIPS.map(chip => (
            <button
              key={chip}
              className="ai-quick-chip"
              onClick={() => send(chip)}
              disabled={streaming}
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      <div className="ai-chat-input-row">
        <input
          ref={inputRef}
          className="ai-chat-input"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask about this chart..."
          disabled={streaming}
        />
        <button
          className={`ai-chat-send ${streaming ? "ai-chat-send-busy" : ""}`}
          onClick={() => send()}
          disabled={streaming || !input.trim()}
        >
          {streaming ? "⟳" : "↑"}
        </button>
      </div>
    </div>
  );
}
