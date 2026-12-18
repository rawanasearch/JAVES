"use client";
import { useEffect, useRef, useState } from "react";
import { trade } from "@/lib/trading";
// Trading Lab UI: price lookup, strategy backtests (simulated history) and a PAPER (simulated-money) account + bot.
// This never places a real order or touches real money — see the warning below and in lib/trading.ts.
export default function Trading() {
  const [open, setOpen] = useState(false), [tab, setTab] = useState<"back" | "paper" | "bot">("back");
  const [symbol, setSymbol] = useState("BTCUSDT"), [interval, setInterval_] = useState("1h"), [strategy, setStrategy] = useState("sma_cross");
  const [busy, setBusy] = useState(false), [out, setOut] = useState<any>(null), [err, setErr] = useState("");
  const [usd, setUsd] = useState(200), [pct, setPct] = useState(100), [status, setStatus] = useState<any>(null), [botOut, setBotOut] = useState<any>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;

  async function call(a: any) { setBusy(true); setErr(""); try { const r = await trade(a); return r; } catch (e: any) { setErr(e?.message || String(e)); return null; } finally { setBusy(false); } }
  async function runBacktest() { const r = await call({ do: "backtest", symbol, interval, strategy }); if (r) { try { setOut(JSON.parse(r)); } catch { setErr(r); } } }
  async function refreshStatus() { const r = await call({ do: "paper_status" }); if (r) try { setStatus(JSON.parse(r)); } catch { setErr(r); } }
  async function refreshBot() { const r = await call({ do: "bot_status" }); if (r) try { setBotOut(JSON.parse(r)); } catch { setBotOut(r); } }
  useEffect(() => { if (open && tab === "paper") refreshStatus(); if (open && tab === "bot") refreshBot(); }, [open, tab]);

  useEffect(() => {
    const c = cv.current; if (!c || !out?.equityCurve?.length) return;
    const x = c.getContext("2d")!, w = c.width, h = c.height, eq: number[] = out.equityCurve;
    const lo = Math.min(...eq), hi = Math.max(...eq), span = hi - lo || 1;
    x.clearRect(0, 0, w, h); x.strokeStyle = "#22d3ee"; x.lineWidth = 2; x.beginPath();
    eq.forEach((v, i) => { const px = (i / (eq.length - 1)) * w, py = h - ((v - lo) / span) * (h - 10) - 5; i ? x.lineTo(px, py) : x.moveTo(px, py); });
    x.stroke();
  }, [out]);

  return (
    <>
      <button style={{ ...btn, position: "fixed", left: 8, bottom: 396, zIndex: 50, fontSize: 14, opacity: 0.85 }} title="Trading Lab (simulated money only)" aria-label="Trading Lab" onClick={() => setOpen((o) => !o)}>📈</button>
      {open && (
        <div className="glass" style={{ position: "fixed", left: 8, bottom: 436, width: "min(420px,calc(100% - 16px))", maxHeight: "70vh", overflowY: "auto", zIndex: 50, padding: 10, borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 13 }}>Trading Lab</b><button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
          <div style={{ fontSize: 11, color: "#f87171" }}>⚠️ Simulated money only, no real broker is connected. Markets are risky; a strategy that backtests well can still lose money going forward (overfitting, fees, slippage). This is not financial advice.</div>
          <div style={{ display: "flex", gap: 6 }}>
            {(["back", "paper", "bot"] as const).map((t) => <button key={t} style={{ ...btn, outline: tab === t ? "2px solid #22d3ee" : "none" }} onClick={() => setTab(t)}>{t === "back" ? "Backtest" : t === "paper" ? "Paper account" : "Paper bot"}</button>)}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <input className="inp" style={{ width: 110 }} placeholder="BTCUSDT" value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} />
            <select className="inp" value={interval} onChange={(e) => setInterval_(e.target.value)}>{["1m", "5m", "15m", "1h", "4h", "1d"].map((i) => <option key={i}>{i}</option>)}</select>
            {tab !== "paper" && <select className="inp" value={strategy} onChange={(e) => setStrategy(e.target.value)}><option value="sma_cross">SMA cross</option><option value="rsi">RSI</option><option value="breakout">Breakout</option></select>}
          </div>
          {err && <div style={{ fontSize: 12, color: "#f87171" }}>{err}</div>}

          {tab === "back" && (<>
            <button style={btn} disabled={busy} onClick={runBacktest}>{busy ? "Running…" : "Run backtest"}</button>
            {out && (<div style={{ fontSize: 12 }}>
              <div>Strategy return: <b>{out.returnPct}%</b> vs buy-and-hold <b>{out.buyAndHoldPct}%</b></div>
              <div>Max drawdown: {out.maxDrawdownPct}% · Trades: {out.closedTrades} · Win rate: {out.winRatePct ?? "—"}%</div>
              <canvas ref={cv} width={380} height={100} style={{ width: "100%", background: "#030712", borderRadius: 8, marginTop: 4 }} />
              <div style={{ opacity: 0.6, marginTop: 4 }}>{out.warning}</div>
            </div>)}
          </>)}

          {tab === "paper" && (<>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input className="inp" style={{ width: 90 }} type="number" value={usd} onChange={(e) => setUsd(+e.target.value)} />
              <button style={btn} disabled={busy} onClick={async () => { const r = await call({ do: "paper_buy", symbol, usd }); if (r) { setErr(r.startsWith("PAPER") ? "" : r); refreshStatus(); } }}>Paper Buy</button>
              <input className="inp" style={{ width: 70 }} type="number" value={pct} onChange={(e) => setPct(+e.target.value)} />%
              <button style={btn} disabled={busy} onClick={async () => { const r = await call({ do: "paper_sell", symbol, pct }); if (r) { setErr(r.startsWith("PAPER") ? "" : r); refreshStatus(); } }}>Paper Sell</button>
            </div>
            <button style={btn} onClick={refreshStatus}>Refresh</button>
            {status && (<div style={{ fontSize: 12 }}>
              <div>Cash: {status.cashUSDT} USDT · Equity: {status.equityUSDT} USDT (<span style={{ color: status.vsStartPct >= 0 ? "#4ade80" : "#f87171" }}>{status.vsStartPct}%</span> vs 10,000 start)</div>
              {status.positions.map((p: string, i: number) => <div key={i}>{p}</div>)}
              <div style={{ opacity: 0.6, marginTop: 4 }}>{status.recent.map((l: string, i: number) => <div key={i}>{l}</div>)}</div>
            </div>)}
            <button style={{ ...btn, opacity: 0.7 }} onClick={async () => { if (confirm("Reset the simulated paper account to 10,000 USDT?")) { await call({ do: "paper_reset" }); refreshStatus(); } }}>Reset paper account</button>
          </>)}

          {tab === "bot" && (<>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}><span style={{ fontSize: 12 }}>USDT per entry</span><input className="inp" style={{ width: 90 }} type="number" value={usd} onChange={(e) => setUsd(+e.target.value)} /></div>
            <div style={{ display: "flex", gap: 6 }}>
              <button style={btn} disabled={busy} onClick={async () => { await call({ do: "bot_start", symbol, interval, strategy, usd }); refreshBot(); }}>Start paper bot</button>
              <button style={btn} disabled={busy} onClick={async () => { await call({ do: "bot_stop" }); refreshBot(); }}>Stop</button>
              <button style={btn} onClick={refreshBot}>Refresh</button>
            </div>
            <div style={{ fontSize: 11, opacity: 0.7 }}>Runs only while this tab is open; checks once a candle closes and trades only the simulated account above, never real money.</div>
            {botOut && typeof botOut === "object" && (<div style={{ fontSize: 12 }}><div>{botOut.symbol} {botOut.interval} {botOut.strategy}</div>{botOut.log?.map((l: string, i: number) => <div key={i}>{l}</div>)}</div>)}
            {typeof botOut === "string" && <div style={{ fontSize: 12 }}>{botOut}</div>}
          </>)}
        </div>
      )}
    </>
  );
}
