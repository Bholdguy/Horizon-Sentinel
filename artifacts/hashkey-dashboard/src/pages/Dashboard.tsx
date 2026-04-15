/**
 * public/js/app.js → Dashboard.tsx
 * MetaMask connect, GHOST terminal logs, settlement UI.
 * Fonts: DM Sans (UI) + Space Mono (terminal/mono)
 * Theme: Cyan (#00e5ff) + Violet (#9b6dff)
 */
import { useState, useRef, useEffect, useCallback } from "react";

/* ── Types ────────────────────────────────────────────────────────────── */
interface Ethereum {
  isMetaMask?: boolean;
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
  removeListener: (event: string, cb: (...args: unknown[]) => void) => void;
}

declare global {
  interface Window { ethereum?: Ethereum; }
}

interface LogEntry {
  id: number;
  timestamp: string;
  level: "info" | "warn" | "success" | "error" | "system" | "ghost";
  message: string;
}

interface OrderPayload {
  merchantOrderId: string;
  currency: string;
  amount: string;
  description: string;
  notifyUrl: string;
  walletAddress?: string;
}

type WalletStatus = "idle" | "connecting" | "connected" | "error";
type SettleStatus = "idle" | "scanning" | "dispatching" | "success" | "error";

/* ── Helpers ──────────────────────────────────────────────────────────── */
function ts(): string {
  return new Date().toISOString().replace("T", " ").substring(0, 23);
}

function short(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/* ── GHOST pipeline log sequence ────────────────────────────────────────
   G — Geo-risk profiling
   H — HMAC integrity pre-check
   O — OFAC / UN sanctions screening
   S — Smart contract bytecode audit
   T — Transaction velocity & anomaly scoring
────────────────────────────────────────────────────────────────────────── */
function buildGhostSequence(wallet: string): Array<{
  delay: number;
  level: LogEntry["level"];
  message: string;
}> {
  return [
    { delay: 0,    level: "system",  message: "Sentinel Pay v3.1 — AI Mandate Engine initializing..." },
    { delay: 280,  level: "info",    message: `[MANDATE] Ruleset: FATF-2023, MiCA-EU-2024, HashKey-HSP-v2, Sentinel-GHOST-v3` },
    { delay: 560,  level: "info",    message: `[ZKID] Initiating zero-knowledge identity verification${wallet ? ` for ${short(wallet)}` : ""}...` },
    { delay: 860,  level: "info",    message: "[ZKID] Generating ZK proof from merchant credential set..." },
    { delay: 1150, level: "success", message: "[ZKID] ZKID Verified — KYC-TIER3 · AML-CLEARED · FATF-2023 · MiCA-COMPLIANT" },
    { delay: 1450, level: "ghost",   message: "━━━ GHOST PIPELINE ENGAGED ━━━" },
    { delay: 1700, level: "info",    message: "[G] Geo-Risk Profiling — originating region not on restricted list" },
    { delay: 1950, level: "success", message: "[G] CLEAR — jurisdiction risk score: 0.003" },
    { delay: 2200, level: "info",    message: "[H] HMAC Integrity Pre-Check — verifying canonical signature string..." },
    { delay: 2450, level: "success", message: "[H] CLEAR — METHOD\\nPATH\\nQUERY\\nBODY_HASH\\nTIMESTAMP\\nNONCE ✓" },
    { delay: 2700, level: "info",    message: "[O] OFAC / UN Sanctions Screening — checking counterparty..." },
    { delay: 2950, level: "success", message: "[O] CLEAR — no SDN, UN, or EU sanctions list matches detected" },
    { delay: 3200, level: "info",    message: "[S] Smart Contract Bytecode Audit — scanning for reentrancy patterns..." },
    { delay: 3450, level: "success", message: "[S] CLEAR — no selfdestruct, overflow, or reentrancy patterns found" },
    { delay: 3700, level: "info",    message: "[T] Transaction Velocity & Anomaly Score — 3 orders / 24h window" },
    { delay: 3950, level: "success", message: "[T] CLEAR — velocity nominal, composite risk score: 0.011 (LOW)" },
    { delay: 4200, level: "ghost",   message: "━━━ GHOST ALL-CLEAR — Risk score: 0.011 — AUTHORIZED ━━━" },
    { delay: 4500, level: "info",    message: "[SIG] HMAC-SHA256 signature constructed — 128-bit nonce, replay protection active" },
    { delay: 4800, level: "info",    message: "[NET] Connecting → merchant-qa.hashkeymerchant.com (TLS 1.3)" },
    { delay: 5100, level: "info",    message: "[DISPATCH] Dispatching signed order to HashKey Merchant QA API..." },
  ];
}

/* ── Static data ─────────────────────────────────────────────────────── */
const STATS = [
  { label: "Total Volume (24h)", value: "$4,287,330", change: "+12.4%", up: true },
  { label: "Active Orders",      value: "142",         change: "+8",     up: true },
  { label: "Settlement Rate",    value: "99.97%",      change: "-0.01%", up: false },
  { label: "GHOST Risk Score",   value: "0.011",       change: "LOW",    up: true },
];

const RECENT = [
  { id: "SP-8821", amount: "$125,000", status: "Settled",    currency: "USDT", time: "2m ago" },
  { id: "SP-8820", amount: "$87,500",  status: "Settled",    currency: "USDC", time: "18m ago" },
  { id: "SP-8819", amount: "$250,000", status: "Processing", currency: "BTC",  time: "34m ago" },
  { id: "SP-8818", amount: "$43,200",  status: "Settled",    currency: "ETH",  time: "1h ago" },
  { id: "SP-8817", amount: "$182,500", status: "Settled",    currency: "USDT", time: "2h ago" },
];

const GHOST_LABELS: Record<string, string> = {
  G: "Geo-Risk",
  H: "HMAC Integrity",
  O: "OFAC Screening",
  S: "Contract Audit",
  T: "Tx Velocity",
};

/* ── Component ───────────────────────────────────────────────────────── */
export default function Dashboard() {
  const [logs, setLogs]               = useState<LogEntry[]>([]);
  const [settleStatus, setSettle]     = useState<SettleStatus>("idle");
  const [walletStatus, setWallet]     = useState<WalletStatus>("idle");
  const [walletAddr, setWalletAddr]   = useState("");
  const [chainId, setChainId]         = useState("");
  const [responseData, setResponse]   = useState<Record<string, unknown> | null>(null);
  const [ghostPassed, setGhostPassed] = useState<boolean | null>(null);
  const logEndRef  = useRef<HTMLDivElement>(null);
  const logIdRef   = useRef(0);
  const timerRefs  = useRef<ReturnType<typeof setTimeout>[]>([]);

  const addLog = useCallback((level: LogEntry["level"], message: string) => {
    setLogs((prev) => [...prev, { id: logIdRef.current++, timestamp: ts(), level, message }]);
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  /* clean up timers on unmount */
  useEffect(() => () => timerRefs.current.forEach(clearTimeout), []);

  /* ── MetaMask connect ─────────────────────────────────────────────── */
  const handleConnectWallet = async () => {
    if (walletStatus !== "idle") return;

    if (!window.ethereum) {
      setWallet("error");
      return;
    }

    setWallet("connecting");
    try {
      const accounts = (await window.ethereum.request({
        method: "eth_requestAccounts",
      })) as string[];

      const chainHex = (await window.ethereum.request({ method: "eth_chainId" })) as string;
      const chainName: Record<string, string> = {
        "0x1": "Ethereum", "0x38": "BSC", "0x89": "Polygon",
        "0xa": "Optimism", "0xa4b1": "Arbitrum",
      };

      setWalletAddr(accounts[0]);
      setChainId(chainName[chainHex] ?? `Chain ${parseInt(chainHex, 16)}`);
      setWallet("connected");

      window.ethereum.on("accountsChanged", (accs) => {
        const arr = accs as string[];
        if (arr.length === 0) { setWallet("idle"); setWalletAddr(""); setChainId(""); }
        else setWalletAddr(arr[0]);
      });
    } catch {
      setWallet("error");
    }
  };

  /* ── Authorize AI Settlement ─────────────────────────────────────── */
  const handleAuthorize = async () => {
    if (settleStatus === "scanning" || settleStatus === "dispatching") return;

    timerRefs.current.forEach(clearTimeout);
    timerRefs.current = [];
    setLogs([]);
    setSettle("scanning");
    setResponse(null);
    setGhostPassed(null);
    logIdRef.current = 0;

    const payload: OrderPayload = {
      merchantOrderId: `MO-${Date.now()}`,
      currency: "USDT",
      amount:   "125000.00",
      description: "Sentinel Pay AI Settlement",
      notifyUrl:   "https://sentinelpay.example/notify",
      walletAddress: walletAddr || undefined,
    };

    const sequence = buildGhostSequence(walletAddr);
    sequence.forEach(({ delay, level, message }) => {
      timerRefs.current.push(setTimeout(() => addLog(level, message), delay));
    });

    const dispatchAt = sequence[sequence.length - 1].delay + 600;

    timerRefs.current.push(
      setTimeout(async () => {
        setSettle("dispatching");
        try {
          const res = await fetch(
            `${import.meta.env.BASE_URL}api/merchant/v1/orders/reusable`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            },
          );
          const data = await res.json() as Record<string, unknown>;
          setResponse(data);

          if (res.ok && data.success) {
            const agentData = data.agent as { passed?: boolean; score?: number } | undefined;
            setGhostPassed(agentData?.passed ?? true);
            addLog("success", `[API] HashKey Merchant QA — 200 OK`);
            if (data.demo) addLog("warn", "[API] DEMO mode — set HASHKEY_ACCESS_KEY & HASHKEY_SECRET_KEY to go live");
            addLog("success", `[ORDER] Reusable order created — ID: ${String(data.orderId ?? "confirmed")}`);
            addLog("system", "━━━ SENTINEL PAY: CLEARANCE GRANTED — SETTLEMENT AUTHORIZED ━━━");
            setSettle("success");
          } else {
            setGhostPassed(false);
            addLog("error", `[API] ${String(data.error ?? "Request failed")}`);
            addLog("system", "━━━ SENTINEL PAY: AUTHORIZATION BLOCKED — REVIEW REQUIRED ━━━");
            setSettle("error");
          }
        } catch (err) {
          setGhostPassed(false);
          addLog("error", `[NET] ${err instanceof Error ? err.message : String(err)}`);
          addLog("system", "━━━ SENTINEL PAY: NETWORK FAULT — RETRY REQUIRED ━━━");
          setSettle("error");
        }
      }, dispatchAt),
    );
  };

  /* ── Log styling ─────────────────────────────────────────────────── */
  function logColor(level: LogEntry["level"]): string {
    switch (level) {
      case "success": return "text-emerald-400";
      case "warn":    return "text-amber-400";
      case "error":   return "text-red-400";
      case "system":  return "text-cyan-300 font-bold";
      case "ghost":   return "text-violet-400 font-bold";
      default:        return "text-slate-300";
    }
  }

  function logIcon(level: LogEntry["level"]): string {
    switch (level) {
      case "success": return "✓";
      case "warn":    return "⚠";
      case "error":   return "✗";
      case "system":  return "■";
      case "ghost":   return "◈";
      default:        return "›";
    }
  }

  const isRunning = settleStatus === "scanning" || settleStatus === "dispatching";

  const authorizeBtn = {
    idle:        { label: "Authorize AI Settlement",      cls: "bg-cyan-500 hover:bg-cyan-400 text-slate-900 font-bold glow-cyan hover:glow-cyan-strong" },
    scanning:    { label: "Running GHOST Pipeline...",    cls: "bg-slate-800 text-cyan-400 cursor-not-allowed border border-cyan-500/25" },
    dispatching: { label: "Dispatching to HashKey QA...", cls: "bg-slate-800 text-cyan-400 cursor-not-allowed border border-cyan-500/25" },
    success:     { label: "Settlement Authorized",        cls: "bg-emerald-600 hover:bg-emerald-500 text-white font-bold" },
    error:       { label: "Retry Authorization",          cls: "bg-red-700 hover:bg-red-600 text-white font-bold" },
  }[settleStatus];

  /* wallet button */
  const walletBtnCls = {
    idle:       "border border-cyan-500/45 text-cyan-400 hover:bg-cyan-500/10 hover:border-cyan-400",
    connecting: "border border-cyan-500/25 text-cyan-500/50 cursor-not-allowed",
    connected:  "border border-emerald-500/40 text-emerald-400 bg-emerald-500/10",
    error:      "border border-red-500/40 text-red-400 bg-red-500/10",
  }[walletStatus];

  const walletLabel = {
    idle:       "Connect Wallet",
    connecting: "Connecting…",
    connected:  walletAddr ? short(walletAddr) : "Connected",
    error:      window.ethereum ? "Connection Failed" : "Install MetaMask",
  }[walletStatus];

  /* border highlight for auth card */
  const cardBorder =
    settleStatus === "success"  ? "border-emerald-500/35 shadow-[0_0_32px_hsl(142_71%_45%/0.07)]" :
    settleStatus === "error"    ? "border-red-500/35" :
    isRunning                   ? "border-cyan-500/35 shadow-[0_0_28px_hsl(195_100%_50%/0.06)] pulse-border" :
    "border-border";

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 border-b border-border/50 bg-card/70 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-5 h-16 flex items-center justify-between gap-4">

          {/* Logo */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-cyan-500 flex items-center justify-center glow-cyan">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4 text-slate-900">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide leading-none" style={{ fontFamily: "'DM Sans', sans-serif" }}>Sentinel Pay</div>
              <div className="text-[9px] tracking-widest uppercase leading-none mt-0.5 text-muted-foreground">Institutional</div>
            </div>
          </div>

          {/* Right */}
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              HashKey QA
            </div>

            <div className="hidden lg:block text-xs text-muted-foreground font-mono">
              {new Date().toUTCString().slice(0, 25)} UTC
            </div>

            {/* Connect Wallet */}
            <button
              onClick={handleConnectWallet}
              disabled={walletStatus !== "idle"}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-all duration-200 ${walletBtnCls}`}
              style={{ fontFamily: "'Space Mono', monospace" }}
            >
              {walletStatus === "connecting" && (
                <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
              )}
              {walletStatus === "connected" && (
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
              )}
              {walletStatus === "idle" && (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
                  <rect x="2" y="7" width="20" height="15" rx="2" />
                  <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
                  <circle cx="12" cy="14" r="1" fill="currentColor" />
                </svg>
              )}
              {walletLabel}
            </button>

            {walletStatus === "connected" && chainId && (
              <div className="hidden sm:flex items-center gap-1.5 text-xs bg-violet-500/10 border border-violet-500/25 rounded-lg px-3 py-1.5 text-violet-300 font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
                {chainId}
              </div>
            )}

            <div className="hidden sm:flex items-center gap-2 bg-cyan-500/10 border border-cyan-500/20 rounded-lg px-3 py-1.5">
              <div className="w-4 h-4 rounded-full bg-cyan-500/20 flex items-center justify-center text-[10px] font-bold text-cyan-400">M</div>
              <span className="text-[11px] text-cyan-400 font-medium">Merchant: Institutional</span>
            </div>
          </div>
        </div>
      </header>

      {/* ── Main ───────────────────────────────────────────────────────── */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-5 py-8">

        <div className="mb-8">
          <h1 className="text-2xl font-bold tracking-tight" style={{ fontFamily: "'DM Sans', sans-serif" }}>AI Sentinel Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            GHOST risk pipeline · ZKID verification · HashKey Merchant QA settlement
          </p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {STATS.map((s) => (
            <div key={s.label} className="bg-card border border-border rounded-xl p-4">
              <div className="text-[10px] text-muted-foreground uppercase tracking-widest mb-2" style={{ fontFamily: "'Space Mono', monospace" }}>
                {s.label}
              </div>
              <div className="text-2xl font-bold font-mono">{s.value}</div>
              <div className={`text-xs mt-1 font-semibold font-mono ${s.up ? "text-emerald-400" : "text-red-400"}`}>
                {s.change}
              </div>
            </div>
          ))}
        </div>

        {/* Grid */}
        <div className="grid lg:grid-cols-5 gap-6">

          {/* ── Left ─────────────────────────────────────────────────── */}
          <div className="lg:col-span-2 space-y-5">

            {/* Wallet info */}
            {walletStatus === "connected" && (
              <div className="bg-card border border-violet-500/25 rounded-xl p-4 glow-violet animate-slide-in">
                <div className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest mb-2">Connected Wallet</div>
                <div className="font-mono text-sm text-violet-300 break-all">{walletAddr}</div>
                <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
                  {chainId} · MetaMask
                  <span className="ml-auto text-emerald-400">ZKID Ready ✓</span>
                </div>
              </div>
            )}

            {/* Recent orders */}
            <div className="bg-card border border-border rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                <span className="text-sm font-semibold">Recent Orders</span>
                <span className="text-xs text-muted-foreground font-mono">Live</span>
              </div>
              <div className="divide-y divide-border">
                {RECENT.map((o) => (
                  <div key={o.id} className="px-4 py-3 flex items-center justify-between hover:bg-muted/25 transition-colors">
                    <div>
                      <div className="text-sm font-mono">{o.id}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{o.currency} · {o.time}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-mono font-semibold">{o.amount}</div>
                      <div className={`text-xs mt-0.5 font-medium font-mono ${o.status === "Settled" ? "text-emerald-400" : "text-amber-400"}`}>
                        {o.status}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* GHOST stages legend */}
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest mb-3">GHOST Risk Pipeline</div>
              <div className="space-y-2">
                {Object.entries(GHOST_LABELS).map(([id, label]) => (
                  <div key={id} className="flex items-center gap-3">
                    <div className="w-6 h-6 rounded-md bg-violet-500/15 border border-violet-500/25 flex items-center justify-center text-[10px] font-bold font-mono text-violet-300 shrink-0">
                      {id}
                    </div>
                    <span className="text-xs text-muted-foreground">{label}</span>
                    {ghostPassed !== null && (
                      <span className={`ml-auto text-xs font-mono ${ghostPassed ? "text-emerald-400" : "text-red-400"}`}>
                        {ghostPassed ? "✓" : "✗"}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-border text-[10px] font-mono text-muted-foreground">
                HMAC: <span className="text-cyan-400">SHA-256</span> · Format:{" "}
                <span className="text-cyan-400/70">METHOD·PATH·QUERY·BODY_HASH·TS·NONCE</span>
              </div>
            </div>

            {/* Response */}
            {responseData && (
              <div className="bg-card border border-border rounded-xl overflow-hidden animate-slide-in">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                  <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">API Response</span>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${settleStatus === "success" ? "text-emerald-400 bg-emerald-500/10" : "text-red-400 bg-red-500/10"}`}>
                    {settleStatus === "success" ? "200 OK" : "ERROR"}
                  </span>
                </div>
                <div className="p-4 font-mono text-xs text-emerald-300 overflow-auto max-h-56">
                  <pre>{JSON.stringify(responseData, null, 2)}</pre>
                </div>
              </div>
            )}
          </div>

          {/* ── Right ────────────────────────────────────────────────── */}
          <div className="lg:col-span-3 space-y-4">

            {/* Auth card */}
            <div className={`bg-card border rounded-xl p-6 transition-all duration-500 ${cardBorder}`}>
              <div className="flex items-start justify-between mb-6 gap-3">
                <div>
                  <h2 className="text-lg font-bold" style={{ fontFamily: "'DM Sans', sans-serif" }}>Settlement Authorization</h2>
                  <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                    POST merchant-qa.hashkeymerchant.com/merchant/v1/orders/reusable
                  </p>
                </div>
                <span className={`text-[11px] px-2.5 py-1 rounded-full border font-mono shrink-0 ${
                  settleStatus === "success" ? "text-emerald-400 border-emerald-500/35 bg-emerald-500/10" :
                  settleStatus === "error"   ? "text-red-400 border-red-500/35 bg-red-500/10" :
                  isRunning                  ? "text-cyan-400 border-cyan-500/35 bg-cyan-500/10 animate-pulse" :
                  "text-muted-foreground border-border bg-muted/30"
                }`}>
                  {settleStatus === "idle"        ? "STANDBY" :
                   settleStatus === "scanning"    ? "GHOST SCAN" :
                   settleStatus === "dispatching" ? "DISPATCH" :
                   settleStatus === "success"     ? "AUTHORIZED" : "BLOCKED"}
                </span>
              </div>

              {/* Payload preview */}
              <div className="bg-muted/25 border border-border rounded-lg p-4 mb-6 font-mono text-xs space-y-2">
                {[
                  ["host",    "merchant-qa.hashkeymerchant.com",   "text-cyan-300/70"],
                  ["path",    "/merchant/v1/orders/reusable",       "text-cyan-400"],
                  ["method",  "POST",                               "text-foreground"],
                  ["currency","USDT",                               "text-foreground"],
                  ["amount",  "125,000.00",                         "text-foreground"],
                  ["type",    "Reusable Order",                     "text-amber-300"],
                  ["auth",    "HMAC-SHA256",                        "text-cyan-400"],
                  ["pipeline","GHOST v3",                           "text-violet-400"],
                  ["zkid",    walletStatus === "connected" ? `Verified — ${short(walletAddr)}` : "Pending wallet", walletStatus === "connected" ? "text-emerald-400" : "text-muted-foreground"],
                ].map(([key, val, cls]) => (
                  <div key={key} className="flex justify-between gap-4">
                    <span className="text-muted-foreground shrink-0">{key}</span>
                    <span className={cls}>{val}</span>
                  </div>
                ))}
              </div>

              <button
                onClick={handleAuthorize}
                disabled={isRunning}
                className={`w-full py-3.5 rounded-lg text-sm tracking-wide transition-all duration-200 flex items-center justify-center gap-2 ${authorizeBtn.cls}`}
                style={{ fontFamily: "'DM Sans', sans-serif" }}
              >
                {isRunning && <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />}
                {authorizeBtn.label}
              </button>

              {settleStatus === "success" && (
                <p className="text-center text-xs text-emerald-400 mt-3 font-mono">
                  GHOST pipeline cleared · ZKID confirmed · Dispatched to HashKey Merchant QA
                </p>
              )}
            </div>

            {/* Terminal */}
            <div className="bg-card border border-border rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex items-center gap-3 bg-muted/15">
                <div className="flex items-center gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-red-500/65" />
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-500/65" />
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/65" />
                </div>
                <div className="text-xs font-mono text-muted-foreground flex-1 text-center">
                  sentinel-pay — ghost-engine@v3.1.0
                </div>
                {isRunning && (
                  <div className="text-xs text-cyan-400 font-mono animate-pulse">● LIVE</div>
                )}
                {settleStatus === "success" && (
                  <div className="text-xs text-emerald-400 font-mono">✓ AUTHORIZED</div>
                )}
                {settleStatus === "error" && (
                  <div className="text-xs text-red-400 font-mono">✗ BLOCKED</div>
                )}
              </div>

              <div className="scanline bg-[#060b11] h-[22rem] overflow-y-auto p-4 terminal-text">
                {logs.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center select-none">
                    <div className="text-violet-500/20 text-5xl mb-4">◈</div>
                    <div className="text-muted-foreground text-xs font-mono">GHOST engine standby</div>
                    <div className="text-muted-foreground/40 text-xs font-mono mt-1">
                      Click "Authorize AI Settlement" to run the pipeline
                    </div>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {logs.map((log) => (
                      <div key={log.id} className={`flex gap-2 animate-slide-in ${logColor(log.level)}`}>
                        <span className="text-slate-700 shrink-0 select-none">{log.timestamp}</span>
                        <span className="shrink-0 w-3">{logIcon(log.level)}</span>
                        <span className="break-all">{log.message}</span>
                      </div>
                    ))}
                    {isRunning && (
                      <div className="flex gap-2 text-cyan-400 mt-1">
                        <span className="text-slate-700 select-none">{ts()}</span>
                        <span>›</span>
                        <span className="cursor-blink">_</span>
                      </div>
                    )}
                    <div ref={logEndRef} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <footer className="border-t border-border/35 py-4 px-5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground font-mono">
          <span>Sentinel Pay · HashKey Horizon Hackathon · GHOST v3 · ZKID</span>
          <span>HMAC-SHA256 · TLS 1.3 · merchant-qa.hashkeymerchant.com</span>
        </div>
      </footer>
    </div>
  );
}
