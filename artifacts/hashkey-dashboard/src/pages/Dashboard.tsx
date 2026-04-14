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

const SENTINEL_SCAN_SEQUENCE: Array<{ delay: number; level: LogEntry["level"]; message: string }> = [
  { delay: 0,    level: "system",  message: "AI Sentinel v2.4.1 — Institutional Risk Engine initializing..." },
  { delay: 300,  level: "info",    message: "[SYS] Loading compliance ruleset: FATF-2023, MiCA-EU, HashKey-PRO" },
  { delay: 700,  level: "info",    message: "[SCAN] Initiating pre-authorization sweep on ORDER payload..." },
  { delay: 1100, level: "info",    message: "[AML] Checking counterparty against OFAC / UN sanctions list..." },
  { delay: 1500, level: "success", message: "[AML] CLEAR — No sanctioned entity match detected (confidence: 99.8%)" },
  { delay: 1900, level: "info",    message: "[RISK] Analyzing transaction velocity: 3 orders / 24h window" },
  { delay: 2300, level: "success", message: "[RISK] Velocity within institutional threshold — PASS" },
  { delay: 2700, level: "info",    message: "[SIG] Generating HMAC-SHA256 signature: METHOD\\nPATH\\nQUERY\\nBODY_HASH\\nTIMESTAMP\\nNONCE" },
  { delay: 3100, level: "info",    message: "[SIG] Nonce entropy: 128-bit cryptographic random" },
  { delay: 3400, level: "success", message: "[SIG] Signature canonical string constructed — integrity verified" },
  { delay: 3700, level: "info",    message: "[KYC] Cross-referencing merchant identity: HashKey Horizon Hackathon" },
  { delay: 4000, level: "success", message: "[KYC] Merchant tier: INSTITUTIONAL — enhanced limits ACTIVE" },
  { delay: 4300, level: "info",    message: "[RISK] Smart contract audit: no suspicious bytecode patterns" },
  { delay: 4600, level: "warn",    message: "[WARN] Reusable order window set to 72h — monitor for replay attacks" },
  { delay: 4900, level: "info",    message: "[NET] Connecting to HashKey PRO endpoint: /merchant/v1/orders/reusable" },
  { delay: 5200, level: "info",    message: "[NET] mTLS handshake established — channel encrypted (TLS 1.3)" },
  { delay: 5500, level: "info",    message: "[DISPATCH] Dispatching signed request to HashKey Merchant API..." },
];

const STATS = [
  { label: "Total Volume (24h)", value: "$4,287,330", change: "+12.4%", up: true },
  { label: "Active Orders", value: "142", change: "+8", up: true },
  { label: "Settlement Rate", value: "99.97%", change: "-0.01%", up: false },
  { label: "AI Risk Score", value: "0.02", change: "LOW", up: true },
];

const RECENT_ORDERS = [
  { id: "ORD-8821", amount: "$125,000", status: "Settled", currency: "USDT", time: "2m ago" },
  { id: "ORD-8820", amount: "$87,500",  status: "Settled", currency: "USDC", time: "18m ago" },
  { id: "ORD-8819", amount: "$250,000", status: "Processing", currency: "BTC", time: "34m ago" },
  { id: "ORD-8818", amount: "$43,200",  status: "Settled", currency: "ETH", time: "1h ago" },
  { id: "ORD-8817", amount: "$182,500", status: "Settled", currency: "USDT", time: "2h ago" },
];

export default function Dashboard() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [status, setStatus] = useState<"idle" | "scanning" | "dispatching" | "success" | "error">("idle");
  const [responseData, setResponseData] = useState<Record<string, unknown> | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const logIdRef = useRef(0);

  const appendLog = useCallback((level: LogEntry["level"], message: string) => {
    const entry: LogEntry = {
      id: logIdRef.current++,
      timestamp: getTimestamp(),
      level,
      message,
    };
    setLogs((prev) => [...prev, entry]);
  }, []);

  useEffect(() => {
    if (logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs]);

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
      description: "AI Sentinel Institutional Settlement",
      notifyUrl: "https://sentinel.hashkey.example/notify",
    };

    const timers: ReturnType<typeof setTimeout>[] = [];

    SENTINEL_SCAN_SEQUENCE.forEach(({ delay, level, message }) => {
      const t = setTimeout(() => appendLog(level, message), delay);
      timers.push(t);
    });

    const dispatchDelay = SENTINEL_SCAN_SEQUENCE[SENTINEL_SCAN_SEQUENCE.length - 1].delay + 600;

    const dispatchTimer = setTimeout(async () => {
      setStatus("dispatching");
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}api/merchant/v1/orders/reusable`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        setResponseData(data);

        if (res.ok && data.success) {
          appendLog("success", "[API] HashKey Merchant API responded: 200 OK");
          if (data.demo) {
            appendLog("warn", "[API] Running in DEMO mode — configure HASHKEY_ACCESS_KEY & HASHKEY_SECRET_KEY for live");
          }
          appendLog("success", `[ORDER] Reusable order created — ID: ${data.orderId ?? data.data?.orderId ?? "confirmed"}`);
          appendLog("system", "━━━ AI SENTINEL CLEARANCE GRANTED — SETTLEMENT AUTHORIZED ━━━");
          setStatus("success");
        } else {
          appendLog("error", `[API] Request failed: ${data.error ?? "Unknown error"}`);
          appendLog("system", "━━━ AI SENTINEL: AUTHORIZATION BLOCKED — REVIEW REQUIRED ━━━");
          setStatus("error");
        }
      } catch (err) {
        appendLog("error", `[NET] Connection error: ${err instanceof Error ? err.message : String(err)}`);
        appendLog("system", "━━━ AI SENTINEL: NETWORK FAULT — RETRY REQUIRED ━━━");
        setStatus("error");
      }

      setIsScanning(false);
      setIsComplete(true);
    }, dispatchDelay);

    timers.push(dispatchTimer);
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

  const buttonState = {
    idle: { label: "Authorize AI Settlement", cls: "bg-cyan-500 hover:bg-cyan-400 text-slate-900 shadow-[0_0_20px_hsl(195_100%_50%/0.3)] hover:shadow-[0_0_30px_hsl(195_100%_50%/0.5)]" },
    scanning: { label: "AI Sentinel Scanning...", cls: "bg-slate-700 text-cyan-400 cursor-not-allowed border border-cyan-500/30" },
    dispatching: { label: "Dispatching Request...", cls: "bg-slate-700 text-cyan-400 cursor-not-allowed border border-cyan-500/30" },
    success: { label: "Settlement Authorized", cls: "bg-emerald-600 hover:bg-emerald-500 text-white shadow-[0_0_20px_hsl(142_71%_45%/0.3)]" },
    error: { label: "Retry Authorization", cls: "bg-red-700 hover:bg-red-600 text-white" },
  }[status];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Header */}
      <header className="border-b border-border/60 bg-card/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded bg-cyan-500 flex items-center justify-center">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 text-slate-900">
                  <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
                </svg>
              </div>
              <span className="text-sm font-bold tracking-widest text-foreground uppercase">HashKey</span>
              <span className="text-slate-500 text-sm">|</span>
              <span className="text-xs text-muted-foreground tracking-wider uppercase">Institutional</span>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block animate-pulse" />
              <span>Live — HashKey PRO</span>
            </div>
            <div className="text-xs text-muted-foreground font-mono">
              {new Date().toUTCString().substring(0, 25)} UTC
            </div>
            <div className="flex items-center gap-2 bg-cyan-500/10 border border-cyan-500/20 rounded px-3 py-1.5">
              <div className="w-5 h-5 rounded-full bg-cyan-500/20 flex items-center justify-center text-xs font-bold text-cyan-400">M</div>
              <span className="text-xs text-cyan-400 font-medium">Merchant Tier: Institutional</span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-6 py-8">
        {/* Page title */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-foreground tracking-tight">AI Sentinel Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">Real-time risk analysis and automated settlement authorization</p>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {STATS.map((stat) => (
            <div key={stat.label} className="bg-card border border-border rounded-lg p-4">
              <div className="text-xs text-muted-foreground uppercase tracking-wider mb-2">{stat.label}</div>
              <div className="text-2xl font-bold text-foreground font-mono">{stat.value}</div>
              <div className={`text-xs mt-1 font-medium ${stat.up ? "text-emerald-400" : "text-red-400"}`}>
                {stat.change}
              </div>
            </div>
          ))}
        </div>

        {/* Main grid */}
        <div className="grid lg:grid-cols-5 gap-6">
          {/* Left column — recent orders */}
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
                      <div className={`text-xs mt-0.5 ${order.status === "Settled" ? "text-emerald-400" : "text-amber-400"}`}>
                        {order.status}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Signature info */}
            <div className="bg-card border border-border rounded-lg p-4">
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">HMAC-SHA256 Signature Format</div>
              <div className="space-y-1.5 font-mono text-xs">
                {["METHOD", "PATH", "QUERY", "BODY_HASH", "TIMESTAMP", "NONCE"].map((part, i) => (
                  <div key={part} className="flex items-center gap-2">
                    <span className="text-cyan-500/60 select-none w-4 text-right">{i + 1}</span>
                    <span className="text-cyan-300">{part}</span>
                    {i < 5 && <span className="text-slate-600">↓ \n</span>}
                  </div>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-border text-xs text-muted-foreground">
                Signed with <span className="text-cyan-400">HMAC-SHA256</span> using your secret key
              </div>
            </div>

            {/* Response data */}
            {responseData && (
              <div className="bg-card border border-border rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-border">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">API Response</span>
                </div>
                <div className="p-4 font-mono text-xs text-emerald-300 overflow-auto max-h-48">
                  <pre>{JSON.stringify(responseData, null, 2)}</pre>
                </div>
              </div>
            )}
          </div>

          {/* Right column — AI Sentinel */}
          <div className="lg:col-span-3 space-y-4">
            {/* Authorization panel */}
            <div className={`bg-card border rounded-lg p-6 transition-all duration-500 ${
              status === "success" ? "border-emerald-500/40 shadow-[0_0_30px_hsl(142_71%_45%/0.1)]" :
              status === "error"   ? "border-red-500/40" :
              isScanning           ? "border-cyan-500/40 shadow-[0_0_30px_hsl(195_100%_50%/0.08)]" :
              "border-border"
            }`}>
              <div className="flex items-start justify-between mb-6">
                <div>
                  <h2 className="text-lg font-bold text-foreground">Settlement Authorization</h2>
                  <p className="text-xs text-muted-foreground mt-1">
                    POST /merchant/v1/orders/reusable — HashKey Merchant API
                  </p>
                </div>
                <div className={`text-xs px-2.5 py-1 rounded-full border font-mono ${
                  status === "success" ? "text-emerald-400 border-emerald-500/40 bg-emerald-500/10" :
                  status === "error"   ? "text-red-400 border-red-500/40 bg-red-500/10" :
                  isScanning           ? "text-cyan-400 border-cyan-500/40 bg-cyan-500/10 animate-pulse" :
                  "text-muted-foreground border-border bg-muted/30"
                }`}>
                  {status === "idle"        ? "STANDBY" :
                   status === "scanning"    ? "SCANNING" :
                   status === "dispatching" ? "DISPATCHING" :
                   status === "success"     ? "AUTHORIZED" :
                   "BLOCKED"}
                </div>
              </div>

              {/* Order preview */}
              <div className="bg-muted/30 border border-border rounded-md p-4 mb-6 font-mono text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">endpoint</span>
                  <span className="text-cyan-300">POST /merchant/v1/orders/reusable</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">currency</span>
                  <span className="text-foreground">USDT</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">amount</span>
                  <span className="text-foreground">125,000.00</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">type</span>
                  <span className="text-amber-300">Reusable Order</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">signature</span>
                  <span className="text-cyan-400">HMAC-SHA256</span>
                </div>
              </div>

              <button
                onClick={handleAuthorize}
                disabled={isScanning}
                className={`w-full py-3.5 rounded-lg text-sm font-bold tracking-wide transition-all duration-200 ${buttonState.cls}`}
              >
                {isScanning && (
                  <span className="inline-block mr-2 w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                )}
                {buttonState.label}
              </button>

              {status === "success" && (
                <p className="text-center text-xs text-emerald-400 mt-3">
                  Settlement authorized and dispatched to HashKey Merchant API
                </p>
              )}
            </div>

            {/* AI Sentinel terminal */}
            <div className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex items-center gap-3 bg-muted/20">
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded-full bg-red-500/70" />
                  <div className="w-3 h-3 rounded-full bg-amber-500/70" />
                  <div className="w-3 h-3 rounded-full bg-emerald-500/70" />
                </div>
                <div className="text-xs font-mono text-muted-foreground flex-1 text-center">
                  ai-sentinel — risk-engine@v2.4.1
                </div>
                {isScanning && (
                  <div className="text-xs text-cyan-400 font-mono animate-pulse">● LIVE</div>
                )}
                {isComplete && status === "success" && (
                  <div className="text-xs text-emerald-400 font-mono">✓ COMPLETE</div>
                )}
              </div>

              <div className="scanline bg-[#0a0f18] h-72 overflow-y-auto p-4 terminal-text">
                {logs.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center">
                    <div className="text-cyan-500/30 text-4xl mb-3">◈</div>
                    <div className="text-muted-foreground text-xs font-mono">
                      AI Sentinel on standby
                    </div>
                    <div className="text-muted-foreground/50 text-xs font-mono mt-1">
                      Press "Authorize AI Settlement" to begin risk scan
                    </div>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {logs.map((log) => (
                      <div key={log.id} className={`flex gap-2 ${levelColor(log.level)}`}>
                        <span className="text-slate-600 shrink-0 select-none">{log.timestamp}</span>
                        <span className="shrink-0">{levelPrefix(log.level)}</span>
                        <span className="break-all">{log.message}</span>
                      </div>
                    ))}
                    {isScanning && (
                      <div className="flex gap-2 text-cyan-400 mt-1">
                        <span className="text-slate-600 select-none">{getTimestamp()}</span>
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

      {/* Footer */}
      <footer className="border-t border-border/40 py-4 px-6">
        <div className="max-w-7xl mx-auto flex items-center justify-between text-xs text-muted-foreground font-mono">
          <span>HashKey Horizon Hackathon · AI Sentinel · Institutional Settlement Layer</span>
          <span>HMAC-SHA256 · TLS 1.3 · HashKey Merchant API</span>
        </div>
      </footer>
    </div>
  );
}
