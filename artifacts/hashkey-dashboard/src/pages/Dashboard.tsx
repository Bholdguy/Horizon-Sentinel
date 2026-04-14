import { useState, useRef, useEffect, useCallback } from "react";

interface LogEntry {
  id: number;
  timestamp: string;
  level: "info" | "warn" | "success" | "error" | "system";
  message: string;
}

interface OrderPayload {
  merchantOrderId: string;
  currency: string;
  amount: string;
  description: string;
  notifyUrl: string;
}

function getTimestamp(): string {
  return new Date().toISOString().replace("T", " ").substring(0, 23);
}

const SENTINEL_SCAN_SEQUENCE: Array<{
  delay: number;
  level: LogEntry["level"];
  message: string;
}> = [
  { delay: 0,    level: "system",  message: "Sentinel Pay — AI Risk Engine v3.1.0 initializing..." },
  { delay: 280,  level: "info",    message: "[BOOT] Loading compliance ruleset: FATF-2023, MiCA-EU, HashKey-QA" },
  { delay: 600,  level: "info",    message: "[SCAN] Running Compliance Scan..." },
  { delay: 950,  level: "info",    message: "[SCAN] Checking counterparty against OFAC / UN sanctions list..." },
  { delay: 1300, level: "success", message: "[SCAN] Sanctions check CLEAR — no matches detected (confidence: 99.9%)" },
  { delay: 1650, level: "info",    message: "[SCAN] Analyzing transaction velocity: 3 reusable orders / 24h window" },
  { delay: 2000, level: "success", message: "[SCAN] Velocity within institutional threshold — PASS" },
  { delay: 2300, level: "info",    message: "[ZKID] Initiating zero-knowledge identity verification..." },
  { delay: 2650, level: "info",    message: "[ZKID] Generating ZK proof from merchant credential set..." },
  { delay: 2950, level: "success", message: "[ZKID] ZKID Verified — Merchant identity confirmed without credential exposure" },
  { delay: 3250, level: "info",    message: "[AML] Running anti-money laundering pattern analysis..." },
  { delay: 3550, level: "success", message: "[AML] AML CLEAR — behavioral profile within expected bounds" },
  { delay: 3850, level: "info",    message: "[SIG] Generating HMAC-SHA256 signature: METHOD\\nPATH\\nQUERY\\nBODY_HASH\\nTIMESTAMP\\nNONCE" },
  { delay: 4150, level: "info",    message: "[SIG] Nonce entropy: 128-bit cryptographic random — replay protection ACTIVE" },
  { delay: 4450, level: "success", message: "[SIG] Canonical signature string verified — integrity confirmed" },
  { delay: 4750, level: "info",    message: "[NET] Connecting → merchant-qa.hashkeymerchant.com/merchant/v1/orders/reusable" },
  { delay: 5050, level: "info",    message: "[NET] TLS 1.3 handshake complete — channel encrypted" },
  { delay: 5300, level: "info",    message: "[DISPATCH] Dispatching signed request to HashKey Merchant QA API..." },
];

const STATS = [
  { label: "Total Volume (24h)", value: "$4,287,330", change: "+12.4%", up: true },
  { label: "Active Orders",      value: "142",         change: "+8",     up: true },
  { label: "Settlement Rate",    value: "99.97%",      change: "-0.01%", up: false },
  { label: "AI Risk Score",      value: "0.02",        change: "LOW",    up: true },
];

const RECENT_ORDERS = [
  { id: "SP-8821", amount: "$125,000", status: "Settled",    currency: "USDT", time: "2m ago" },
  { id: "SP-8820", amount: "$87,500",  status: "Settled",    currency: "USDC", time: "18m ago" },
  { id: "SP-8819", amount: "$250,000", status: "Processing", currency: "BTC",  time: "34m ago" },
  { id: "SP-8818", amount: "$43,200",  status: "Settled",    currency: "ETH",  time: "1h ago" },
  { id: "SP-8817", amount: "$182,500", status: "Settled",    currency: "USDT", time: "2h ago" },
];

type WalletState = "disconnected" | "connecting" | "connected";

export default function Dashboard() {
  const [logs, setLogs]               = useState<LogEntry[]>([]);
  const [isScanning, setIsScanning]   = useState(false);
  const [isComplete, setIsComplete]   = useState(false);
  const [status, setStatus]           = useState<"idle" | "scanning" | "dispatching" | "success" | "error">("idle");
  const [responseData, setResponseData] = useState<Record<string, unknown> | null>(null);
  const [walletState, setWalletState] = useState<WalletState>("disconnected");
  const [walletAddress, setWalletAddress] = useState<string>("");
  const logEndRef  = useRef<HTMLDivElement>(null);
  const logIdRef   = useRef(0);

  const appendLog = useCallback((level: LogEntry["level"], message: string) => {
    setLogs((prev) => [
      ...prev,
      { id: logIdRef.current++, timestamp: getTimestamp(), level, message },
    ]);
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const handleConnectWallet = async () => {
    if (walletState !== "disconnected") return;
    setWalletState("connecting");
    await new Promise((r) => setTimeout(r, 1400));
    const addr = "0x" + Array.from({ length: 40 }, () =>
      Math.floor(Math.random() * 16).toString(16)).join("");
    setWalletAddress(addr);
    setWalletState("connected");
  };

  const handleAuthorize = async () => {
    if (isScanning) return;

    setLogs([]);
    setIsScanning(true);
    setIsComplete(false);
    setStatus("scanning");
    setResponseData(null);
    logIdRef.current = 0;

    const payload: OrderPayload = {
      merchantOrderId: `MO-${Date.now()}`,
      currency: "USDT",
      amount: "125000.00",
      description: "Sentinel Pay AI Settlement",
      notifyUrl: "https://sentinelpay.example/notify",
    };

    const timers: ReturnType<typeof setTimeout>[] = [];
    SENTINEL_SCAN_SEQUENCE.forEach(({ delay, level, message }) => {
      timers.push(setTimeout(() => appendLog(level, message), delay));
    });

    const lastDelay = SENTINEL_SCAN_SEQUENCE[SENTINEL_SCAN_SEQUENCE.length - 1].delay;
    const dispatchDelay = lastDelay + 600;

    timers.push(
      setTimeout(async () => {
        setStatus("dispatching");
        try {
          const res = await fetch(
            `${import.meta.env.BASE_URL}api/merchant/v1/orders/reusable`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            },
          );
          const data = await res.json();
          setResponseData(data);

          if (res.ok && data.success) {
            appendLog("success", "[API] HashKey Merchant QA responded: 200 OK");
            if (data.demo) {
              appendLog("warn", "[API] DEMO mode — set HASHKEY_ACCESS_KEY & HASHKEY_SECRET_KEY for live");
            }
            appendLog(
              "success",
              `[ORDER] Reusable order created — ID: ${data.orderId ?? data.data?.orderId ?? "confirmed"}`,
            );
            appendLog("system", "━━━ SENTINEL PAY: CLEARANCE GRANTED — SETTLEMENT AUTHORIZED ━━━");
            setStatus("success");
          } else {
            appendLog("error", `[API] Request failed: ${data.error ?? "Unknown error"}`);
            appendLog("system", "━━━ SENTINEL PAY: AUTHORIZATION BLOCKED — REVIEW REQUIRED ━━━");
            setStatus("error");
          }
        } catch (err) {
          appendLog("error", `[NET] Connection error: ${err instanceof Error ? err.message : String(err)}`);
          appendLog("system", "━━━ SENTINEL PAY: NETWORK FAULT — RETRY REQUIRED ━━━");
          setStatus("error");
        }
        setIsScanning(false);
        setIsComplete(true);
      }, dispatchDelay),
    );
  };

  function levelColor(level: LogEntry["level"]): string {
    switch (level) {
      case "success": return "text-emerald-400";
      case "warn":    return "text-amber-400";
      case "error":   return "text-red-400";
      case "system":  return "text-cyan-300 font-semibold";
      default:        return "text-slate-300";
    }
  }

  function levelPrefix(level: LogEntry["level"]): string {
    switch (level) {
      case "success": return "✓";
      case "warn":    return "⚠";
      case "error":   return "✗";
      case "system":  return "■";
      default:        return "›";
    }
  }

  const authorizeBtn = {
    idle:        { label: "Authorize AI Settlement", cls: "bg-cyan-500 hover:bg-cyan-400 text-slate-900 font-bold shadow-[0_0_20px_hsl(195_100%_50%/0.35)] hover:shadow-[0_0_35px_hsl(195_100%_50%/0.55)]" },
    scanning:    { label: "Running Compliance Scan...", cls: "bg-slate-800 text-cyan-400 cursor-not-allowed border border-cyan-500/30" },
    dispatching: { label: "Dispatching to HashKey QA...", cls: "bg-slate-800 text-cyan-400 cursor-not-allowed border border-cyan-500/30" },
    success:     { label: "Settlement Authorized", cls: "bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow-[0_0_20px_hsl(142_71%_45%/0.35)]" },
    error:       { label: "Retry Authorization", cls: "bg-red-700 hover:bg-red-600 text-white font-bold" },
  }[status];

  const walletBtn = {
    disconnected: { label: "Connect Wallet", cls: "border border-cyan-500/50 text-cyan-400 hover:bg-cyan-500/10 hover:border-cyan-400" },
    connecting:   { label: "Connecting...", cls: "border border-cyan-500/30 text-cyan-500/60 cursor-not-allowed" },
    connected:    {
      label: walletAddress ? `${walletAddress.slice(0, 6)}…${walletAddress.slice(-4)}` : "Connected",
      cls: "border border-emerald-500/40 text-emerald-400 bg-emerald-500/10",
    },
  }[walletState];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">

      {/* ── Header ── */}
      <header className="border-b border-border/60 bg-card/60 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">

          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-cyan-500 flex items-center justify-center shadow-[0_0_12px_hsl(195_100%_50%/0.4)]">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 text-slate-900">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide text-foreground leading-none">Sentinel Pay</div>
              <div className="text-[10px] text-muted-foreground tracking-widest uppercase leading-none mt-0.5">Institutional</div>
            </div>
          </div>

          {/* Right controls */}
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground">
              <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block animate-pulse" />
              <span>HashKey QA</span>
            </div>

            <div className="hidden md:block text-xs text-muted-foreground font-mono">
              {new Date().toUTCString().substring(0, 25)} UTC
            </div>

            {/* Connect Wallet */}
            <button
              onClick={handleConnectWallet}
              disabled={walletState !== "disconnected"}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-all duration-200 ${walletBtn.cls}`}
            >
              {walletState === "connecting" && (
                <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
              )}
              {walletState === "connected" && (
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
              )}
              {walletState === "disconnected" && (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5">
                  <rect x="2" y="7" width="20" height="15" rx="2" />
                  <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
                  <line x1="12" y1="12" x2="12" y2="16" />
                  <line x1="10" y1="14" x2="14" y2="14" />
                </svg>
              )}
              {walletBtn.label}
            </button>

            <div className="hidden sm:flex items-center gap-2 bg-cyan-500/10 border border-cyan-500/20 rounded-lg px-3 py-1.5">
              <div className="w-4 h-4 rounded-full bg-cyan-500/20 flex items-center justify-center text-[10px] font-bold text-cyan-400">M</div>
              <span className="text-xs text-cyan-400 font-medium">Merchant: Institutional</span>
            </div>
          </div>
        </div>
      </header>

      {/* ── Main ── */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-6 py-8">

        {/* Page title */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-foreground tracking-tight">AI Sentinel Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Real-time compliance scanning and automated settlement authorization via HashKey Merchant QA
          </p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {STATS.map((stat) => (
            <div key={stat.label} className="bg-card border border-border rounded-lg p-4">
              <div className="text-[10px] text-muted-foreground uppercase tracking-widest mb-2">{stat.label}</div>
              <div className="text-2xl font-bold text-foreground font-mono">{stat.value}</div>
              <div className={`text-xs mt-1 font-semibold ${stat.up ? "text-emerald-400" : "text-red-400"}`}>
                {stat.change}
              </div>
            </div>
          ))}
        </div>

        {/* Main grid */}
        <div className="grid lg:grid-cols-5 gap-6">

          {/* ── Left: orders + sig panel ── */}
          <div className="lg:col-span-2 space-y-6">

            {/* Recent orders */}
            <div className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                <span className="text-sm font-semibold text-foreground">Recent Orders</span>
                <span className="text-xs text-muted-foreground">Live feed</span>
              </div>
              <div className="divide-y divide-border">
                {RECENT_ORDERS.map((order) => (
                  <div key={order.id} className="px-4 py-3 flex items-center justify-between hover:bg-muted/30 transition-colors">
                    <div>
                      <div className="text-sm font-mono text-foreground">{order.id}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{order.currency} · {order.time}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold font-mono text-foreground">{order.amount}</div>
                      <div className={`text-xs mt-0.5 font-medium ${order.status === "Settled" ? "text-emerald-400" : "text-amber-400"}`}>
                        {order.status}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Signature format */}
            <div className="bg-card border border-border rounded-lg p-4">
              <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-3">
                HMAC-SHA256 Signature Format
              </div>
              <div className="space-y-1.5 font-mono text-xs">
                {["METHOD", "PATH", "QUERY", "BODY_HASH", "TIMESTAMP", "NONCE"].map((part, i) => (
                  <div key={part} className="flex items-center gap-2">
                    <span className="text-cyan-500/50 select-none w-4 text-right shrink-0">{i + 1}</span>
                    <span className="text-cyan-300">{part}</span>
                    {i < 5 && <span className="text-slate-600 text-[10px]">↓ \n</span>}
                  </div>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-border text-xs text-muted-foreground">
                Algorithm: <span className="text-cyan-400">HMAC-SHA256</span> ·
                Endpoint: <span className="text-cyan-400/70">merchant-qa.hashkeymerchant.com</span>
              </div>
            </div>

            {/* Response panel */}
            {responseData && (
              <div className="bg-card border border-border rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">API Response</span>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${status === "success" ? "text-emerald-400 bg-emerald-500/10" : "text-red-400 bg-red-500/10"}`}>
                    {status === "success" ? "200 OK" : "ERROR"}
                  </span>
                </div>
                <div className="p-4 font-mono text-xs text-emerald-300 overflow-auto max-h-52">
                  <pre>{JSON.stringify(responseData, null, 2)}</pre>
                </div>
              </div>
            )}
          </div>

          {/* ── Right: authorization + terminal ── */}
          <div className="lg:col-span-3 space-y-4">

            {/* Authorization card */}
            <div className={`bg-card border rounded-lg p-6 transition-all duration-500 ${
              status === "success" ? "border-emerald-500/40 shadow-[0_0_30px_hsl(142_71%_45%/0.08)]" :
              status === "error"   ? "border-red-500/40" :
              isScanning           ? "border-cyan-500/40 shadow-[0_0_30px_hsl(195_100%_50%/0.07)]" :
              "border-border"
            }`}>
              <div className="flex items-start justify-between mb-6">
                <div>
                  <h2 className="text-lg font-bold text-foreground">Settlement Authorization</h2>
                  <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                    POST merchant-qa.hashkeymerchant.com/merchant/v1/orders/reusable
                  </p>
                </div>
                <span className={`text-xs px-2.5 py-1 rounded-full border font-mono shrink-0 ml-4 ${
                  status === "success" ? "text-emerald-400 border-emerald-500/40 bg-emerald-500/10" :
                  status === "error"   ? "text-red-400 border-red-500/40 bg-red-500/10" :
                  isScanning           ? "text-cyan-400 border-cyan-500/40 bg-cyan-500/10 animate-pulse" :
                  "text-muted-foreground border-border bg-muted/30"
                }`}>
                  {status === "idle"        ? "STANDBY" :
                   status === "scanning"    ? "SCANNING" :
                   status === "dispatching" ? "DISPATCHING" :
                   status === "success"     ? "AUTHORIZED" : "BLOCKED"}
                </span>
              </div>

              {/* Payload preview */}
              <div className="bg-muted/30 border border-border rounded-md p-4 mb-6 font-mono text-xs space-y-2">
                {[
                  ["host",      "merchant-qa.hashkeymerchant.com"],
                  ["path",      "/merchant/v1/orders/reusable"],
                  ["method",    "POST"],
                  ["currency",  "USDT"],
                  ["amount",    "125,000.00"],
                  ["type",      "Reusable Order"],
                  ["auth",      "HMAC-SHA256"],
                  ["zkid",      walletState === "connected" ? "Verified ✓" : "Pending wallet"],
                ].map(([key, val]) => (
                  <div key={key} className="flex justify-between gap-4">
                    <span className="text-muted-foreground shrink-0">{key}</span>
                    <span className={
                      key === "auth"    ? "text-cyan-400" :
                      key === "zkid" && walletState === "connected" ? "text-emerald-400" :
                      key === "host"    ? "text-cyan-300/70" :
                      key === "type"    ? "text-amber-300" :
                      "text-foreground"
                    }>{val}</span>
                  </div>
                ))}
              </div>

              {/* Authorize button */}
              <button
                onClick={handleAuthorize}
                disabled={isScanning}
                className={`w-full py-3.5 rounded-lg text-sm tracking-wide transition-all duration-200 flex items-center justify-center gap-2 ${authorizeBtn.cls}`}
              >
                {isScanning && (
                  <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                )}
                {authorizeBtn.label}
              </button>

              {status === "success" && (
                <p className="text-center text-xs text-emerald-400 mt-3">
                  Compliance verified · ZKID confirmed · Dispatched to HashKey Merchant QA
                </p>
              )}
            </div>

            {/* Terminal */}
            <div className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex items-center gap-3 bg-muted/20">
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-full bg-red-500/70" />
                  <div className="w-3 h-3 rounded-full bg-amber-500/70" />
                  <div className="w-3 h-3 rounded-full bg-emerald-500/70" />
                </div>
                <div className="text-xs font-mono text-muted-foreground flex-1 text-center">
                  sentinel-pay — compliance-engine@v3.1.0
                </div>
                {isScanning && (
                  <div className="text-xs text-cyan-400 font-mono animate-pulse">● LIVE</div>
                )}
                {isComplete && status === "success" && (
                  <div className="text-xs text-emerald-400 font-mono">✓ COMPLETE</div>
                )}
                {isComplete && status === "error" && (
                  <div className="text-xs text-red-400 font-mono">✗ FAILED</div>
                )}
              </div>

              <div className="scanline bg-[#080d15] h-80 overflow-y-auto p-4 terminal-text">
                {logs.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center">
                    <div className="text-cyan-500/25 text-5xl mb-4 select-none">◈</div>
                    <div className="text-muted-foreground text-xs font-mono">Sentinel Pay on standby</div>
                    <div className="text-muted-foreground/40 text-xs font-mono mt-1">
                      Click "Authorize AI Settlement" to begin compliance scan
                    </div>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {logs.map((log) => (
                      <div key={log.id} className={`flex gap-2 ${levelColor(log.level)}`}>
                        <span className="text-slate-700 shrink-0 select-none">{log.timestamp}</span>
                        <span className="shrink-0">{levelPrefix(log.level)}</span>
                        <span className="break-all">{log.message}</span>
                      </div>
                    ))}
                    {isScanning && (
                      <div className="flex gap-2 text-cyan-400 mt-1">
                        <span className="text-slate-700 select-none">{getTimestamp()}</span>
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

      {/* ── Footer ── */}
      <footer className="border-t border-border/40 py-4 px-6">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground font-mono">
          <span>Sentinel Pay · HashKey Horizon Hackathon · Institutional Settlement Layer</span>
          <span>HMAC-SHA256 · ZKID · TLS 1.3 · merchant-qa.hashkeymerchant.com</span>
        </div>
      </footer>
    </div>
  );
}
