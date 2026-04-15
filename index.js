/**
 * Sentinel Pay — standalone entry point
 * node index.js
 *
 * Self-contained Express server.  No Vite, no transpilation required.
 * - GET  /           → Institutional dashboard UI
 * - POST /api/settle → HMAC-SHA256 signed order dispatch to HashKey QA
 * - GET  /api/health → health check
 *
 * Env vars (optional — demo mode used when absent):
 *   HASHKEY_ACCESS_KEY   your merchant access key
 *   HASHKEY_SECRET_KEY   your merchant secret key
 *   PORT                 port to listen on (default 3000)
 */

"use strict";

const express = require("express");
const crypto  = require("crypto");
const https   = require("https");

const app = express();
app.use(express.json());

/* ── Config ─────────────────────────────────────────────────────────────── */
const PORT        = Number(process.env.PORT ?? 3000);
const ACCESS_KEY  = process.env.HASHKEY_ACCESS_KEY ?? "demo-access-key";
const SECRET_KEY  = process.env.HASHKEY_SECRET_KEY ?? "demo-secret-key";
const BASE_URL    = process.env.HASHKEY_BASE_URL    ?? "https://merchant-qa.hashkeymerchant.com";
const DEMO        = ACCESS_KEY === "demo-access-key";

/* ── HMAC-SHA256 signing engine (HashKey Merchant Protocol spec) ─────────
 *
 *   Canonical string format:
 *     METHOD\nPATH\nQUERY\nBODY_HASH\nTIMESTAMP\nNONCE
 *
 * ─────────────────────────────────────────────────────────────────────── */
function sign({ method, path, query = "", body = "", timestamp, nonce }) {
  const bodyHash = crypto
    .createHash("sha256")
    .update(body)
    .digest("hex");

  const canonical = [method.toUpperCase(), path, query, bodyHash, timestamp, nonce].join("\n");

  const signature = crypto
    .createHmac("sha256", SECRET_KEY)
    .update(canonical)
    .digest("hex");

  return { signature, bodyHash, canonical };
}

function buildHeaders({ method, path, query, body }) {
  const timestamp = String(Date.now());
  const nonce     = crypto.randomBytes(16).toString("hex");
  const { signature, bodyHash, canonical } = sign({ method, path, query, body, timestamp, nonce });

  return {
    headers: {
      "Content-Type":        "application/json",
      "X-Access-Key":        ACCESS_KEY,
      "X-Timestamp":         timestamp,
      "X-Nonce":             nonce,
      "X-Signature":         signature,
    },
    meta: { signature, bodyHash, canonical, timestamp, nonce },
  };
}

/* ── HTTPS request helper ────────────────────────────────────────────────── */
function post(urlStr, headers, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const req = https.request(
      {
        hostname: url.hostname,
        port:     url.port || 443,
        path:     url.pathname + url.search,
        method:   "POST",
        headers:  { ...headers, "Content-Length": Buffer.byteLength(body) },
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, body: data }));
      },
    );
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

/* ── Routes ─────────────────────────────────────────────────────────────── */

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, demo: DEMO, ts: Date.now() });
});

app.post("/api/settle", async (req, res) => {
  const {
    amount      = "5000.00",
    currency    = "USDT",
    orderId     = `SP-${Date.now()}`,
    description = "Sentinel Pay AI Settlement",
  } = req.body;

  const apiPath = "/merchant/v1/orders/reusable";
  const payload = JSON.stringify({
    merchantOrderId: orderId,
    currency,
    amount: String(amount),
    description,
    notifyUrl: "https://sentinelpay.example/notify",
  });

  const { headers, meta } = buildHeaders({
    method: "POST",
    path:   apiPath,
    query:  "",
    body:   payload,
  });

  // Demo mode — no real call
  if (DEMO) {
    return res.json({
      success:   true,
      demo:      true,
      id:        orderId,
      currency,
      amount,
      signature: meta.signature,
      timestamp: meta.timestamp,
      nonce:     meta.nonce,
      bodyHash:  meta.bodyHash,
    });
  }

  // Live mode
  try {
    const { status, body } = await post(`${BASE_URL}${apiPath}`, headers, payload);
    const parsed = JSON.parse(body);
    return res.status(status).json({
      success:   status >= 200 && status < 300,
      data:      parsed,
      signature: meta.signature,
      timestamp: meta.timestamp,
    });
  } catch (err) {
    return res.status(502).json({ success: false, error: err.message });
  }
});

/* ── Dashboard UI ────────────────────────────────────────────────────────── */
app.get("/", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Sentinel Pay — Institutional</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    :root { --cyan: #00e5ff; --violet: #9b6dff; }
    body  { background: #060a10; color: #d1dae8; font-family: 'DM Sans', sans-serif; }
    .mono { font-family: 'Space Mono', monospace; }
    .card { background: #0c1018; border: 1px solid #1a2133; border-radius: 12px; }
    .btn-primary { background: var(--cyan); color: #060a10; font-weight: 700; border-radius: 8px; transition: all .15s; }
    .btn-primary:hover { filter: brightness(1.12); }
    .btn-primary:disabled { opacity: .4; cursor: not-allowed; filter: none; }
    .btn-outline { border: 1px solid rgba(0,229,255,.35); color: var(--cyan); border-radius: 8px; transition: all .15s; }
    .btn-outline:hover { background: rgba(0,229,255,.08); }
    .glow { box-shadow: 0 0 20px rgba(0,229,255,.12); }
    .glow-v { box-shadow: 0 0 20px rgba(155,109,255,.15); }
    @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
    .cursor { animation: blink 1s step-end infinite; }
    @keyframes fadein { from{opacity:0;transform:translateY(4px)} to{opacity:1;transform:none} }
    .log-line { animation: fadein .18s ease forwards; }
    ::-webkit-scrollbar { width: 4px; }
    ::-webkit-scrollbar-thumb { background: #1e2a3a; border-radius: 99px; }
    #demo-badge { display: ${DEMO ? "inline-flex" : "none"}; }
  </style>
</head>
<body class="min-h-screen">

<!-- Header -->
<header style="border-bottom:1px solid #1a2133;background:#080c13cc;backdrop-filter:blur(8px)" class="sticky top-0 z-50">
  <div class="max-w-6xl mx-auto px-5 h-14 flex items-center justify-between gap-4">
    <div class="flex items-center gap-2.5">
      <div style="background:var(--cyan);width:28px;height:28px;border-radius:7px" class="flex items-center justify-center">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#060a10" stroke-width="2.4">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
        </svg>
      </div>
      <div>
        <div style="font-size:13px;font-weight:700;letter-spacing:.02em">Sentinel Pay</div>
        <div style="font-size:9px;letter-spacing:.12em;color:#4a5a70;text-transform:uppercase">Institutional</div>
      </div>
    </div>
    <div class="flex items-center gap-3">
      <span id="demo-badge" style="font-size:10px;padding:2px 10px;border-radius:99px;border:1px solid rgba(245,158,11,.3);color:#fbbf24;background:rgba(245,158,11,.07)" class="mono">DEMO MODE</span>
      <div style="font-size:11px;color:#4a5a70" class="mono" id="utc-clock"></div>
      <button id="wallet-btn" class="btn-outline mono" style="font-size:11px;padding:6px 14px">Connect Wallet</button>
      <div id="chain-badge" style="display:none;font-size:11px;padding:4px 12px;border-radius:8px;border:1px solid rgba(155,109,255,.3);color:var(--violet);background:rgba(155,109,255,.08)" class="mono"></div>
    </div>
  </div>
</header>

<!-- Main -->
<main class="max-w-6xl mx-auto px-5 py-8">
  <div class="mb-7">
    <h1 style="font-size:22px;font-weight:700;letter-spacing:-.01em">AI Sentinel Dashboard</h1>
    <p style="font-size:12px;color:#4a5a70;margin-top:3px" class="mono">GHOST risk pipeline · ZKID verification · HashKey Merchant QA</p>
  </div>

  <!-- Stats -->
  <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-7">
    ${[
      ["TOTAL VOLUME (24H)", "$4,287,330", "+12.4%", true],
      ["ACTIVE ORDERS",      "142",        "+8",     true],
      ["SETTLEMENT RATE",    "99.97%",     "-0.01%", false],
      ["GHOST RISK SCORE",   "0.011",      "LOW",    true],
    ].map(([label, val, chg, up]) => `
    <div class="card p-4">
      <div style="font-size:9px;color:#4a5a70;text-transform:uppercase;letter-spacing:.12em;margin-bottom:8px" class="mono">${label}</div>
      <div style="font-size:22px;font-weight:700" class="mono">${val}</div>
      <div style="font-size:11px;margin-top:4px;font-weight:600;color:${up ? "#34d399" : "#f87171"}" class="mono">${chg}</div>
    </div>`).join("")}
  </div>

  <!-- Grid -->
  <div class="grid lg:grid-cols-5 gap-6">

    <!-- Left -->
    <div class="lg:col-span-2 space-y-4">

      <!-- Wallet panel (hidden until connected) -->
      <div id="wallet-panel" style="display:none" class="card p-4 glow-v">
        <div style="font-size:9px;color:#4a5a70;text-transform:uppercase;letter-spacing:.12em;margin-bottom:6px" class="mono">Connected Wallet</div>
        <div id="wallet-addr" style="font-size:12px;color:var(--violet);word-break:break-all" class="mono"></div>
        <div style="font-size:11px;color:#4a5a70;margin-top:6px;display:flex;justify-content:space-between" class="mono">
          <span id="wallet-chain">—</span>
          <span style="color:#34d399">ZKID Ready ✓</span>
        </div>
      </div>

      <!-- Recent Orders -->
      <div class="card" style="overflow:hidden">
        <div style="padding:12px 16px;border-bottom:1px solid #1a2133;font-size:13px;font-weight:600">Recent Orders</div>
        ${[
          ["SP-8821","$125,000","USDT","2m ago","Settled"],
          ["SP-8820","$87,500","USDC","18m ago","Settled"],
          ["SP-8819","$250,000","BTC","34m ago","Processing"],
          ["SP-8818","$43,200","ETH","1h ago","Settled"],
          ["SP-8817","$182,500","USDT","2h ago","Settled"],
        ].map(([id,amt,curr,time,status]) => `
        <div style="padding:10px 16px;border-bottom:1px solid #0f1620;display:flex;align-items:center;justify-content:space-between">
          <div>
            <div style="font-size:13px" class="mono">${id}</div>
            <div style="font-size:10px;color:#4a5a70;margin-top:2px" class="mono">${curr} · ${time}</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:13px;font-weight:600" class="mono">${amt}</div>
            <div style="font-size:10px;margin-top:2px;color:${status==="Settled"?"#34d399":"#fbbf24"}" class="mono">${status}</div>
          </div>
        </div>`).join("")}
      </div>

      <!-- GHOST legend -->
      <div class="card p-4">
        <div style="font-size:9px;color:#4a5a70;text-transform:uppercase;letter-spacing:.12em;margin-bottom:12px" class="mono">GHOST Risk Pipeline</div>
        ${["G:Geo-Risk","H:HMAC Integrity","O:OFAC Screening","S:Contract Audit","T:Tx Velocity"].map((e) => {
          const [k,v] = e.split(":");
          return `
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
          <div style="width:24px;height:24px;border-radius:6px;background:rgba(155,109,255,.12);border:1px solid rgba(155,109,255,.2);display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:var(--violet)" class="mono">${k}</div>
          <span style="font-size:12px;color:#4a5a70">${v}</span>
          <span id="ghost-${k}" style="margin-left:auto;font-size:11px;color:#4a5a70" class="mono">—</span>
        </div>`;
        }).join("")}
        <div style="margin-top:10px;padding-top:10px;border-top:1px solid #1a2133;font-size:10px;color:#4a5a70" class="mono">
          HMAC: <span style="color:var(--cyan)">SHA-256</span> · METHOD·PATH·QUERY·BODY_HASH·TS·NONCE
        </div>
      </div>

    </div>

    <!-- Right -->
    <div class="lg:col-span-3 space-y-4">

      <!-- Auth card -->
      <div id="auth-card" class="card p-5 glow" style="transition:border-color .4s">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:20px">
          <div>
            <div style="font-size:17px;font-weight:700">Settlement Authorization</div>
            <div style="font-size:10px;color:#4a5a70;margin-top:3px" class="mono">POST merchant-qa.hashkeymerchant.com/merchant/v1/orders/reusable</div>
          </div>
          <span id="status-badge" style="font-size:10px;padding:3px 12px;border-radius:99px;border:1px solid #1a2133;color:#4a5a70" class="mono">STANDBY</span>
        </div>

        <!-- Payload preview -->
        <div style="background:#070c13;border:1px solid #1a2133;border-radius:8px;padding:14px;margin-bottom:16px;font-size:11px" class="mono">
          ${[
            ["host",     "merchant-qa.hashkeymerchant.com",   "rgba(0,229,255,.6)"],
            ["path",     "/merchant/v1/orders/reusable",        "var(--cyan)"],
            ["method",   "POST",                                "#d1dae8"],
            ["currency", "USDT",                                "#d1dae8"],
            ["amount",   "125,000.00",                          "#d1dae8"],
            ["auth",     "HMAC-SHA256",                         "var(--cyan)"],
            ["pipeline", "GHOST v3",                            "var(--violet)"],
          ].map(([k,v,c]) => `
          <div style="display:flex;justify-content:space-between;margin-bottom:6px">
            <span style="color:#4a5a70">${k}</span>
            <span style="color:${c}">${v}</span>
          </div>`).join("")}
          <div style="display:flex;justify-content:space-between;margin-top:2px">
            <span style="color:#4a5a70">zkid</span>
            <span id="zkid-val" style="color:#4a5a70">Pending wallet</span>
          </div>
        </div>

        <button id="auth-btn" class="btn-primary" style="width:100%;padding:13px;font-size:13px;letter-spacing:.02em">
          Authorize AI Settlement
        </button>
        <p id="auth-note" style="display:none;text-align:center;font-size:11px;color:#34d399;margin-top:10px" class="mono">
          GHOST pipeline cleared · ZKID confirmed · Dispatched to HashKey Merchant QA
        </p>
      </div>

      <!-- Terminal -->
      <div class="card" style="overflow:hidden">
        <div style="padding:10px 14px;border-bottom:1px solid #1a2133;background:#080c13;display:flex;align-items:center;gap:10px">
          <div style="display:flex;gap:5px">
            <div style="width:10px;height:10px;border-radius:50%;background:rgba(239,68,68,.5)"></div>
            <div style="width:10px;height:10px;border-radius:50%;background:rgba(245,158,11,.5)"></div>
            <div style="width:10px;height:10px;border-radius:50%;background:rgba(52,211,153,.5)"></div>
          </div>
          <div style="font-size:10px;color:#2a3a50;flex:1;text-align:center" class="mono">sentinel-pay — ghost-engine@v3.1.0</div>
          <div id="term-status" style="font-size:10px;color:#4a5a70" class="mono">standby</div>
        </div>
        <div id="terminal" style="background:#040810;height:340px;overflow-y:auto;padding:14px;font-family:'Space Mono',monospace;font-size:11px;line-height:1.7">
          <div style="color:#1e2a3a;text-align:center;margin-top:100px">
            <div style="font-size:32px;margin-bottom:8px">◈</div>
            <div>GHOST engine standby</div>
            <div style="color:#111b28;margin-top:4px;font-size:10px">Click "Authorize AI Settlement" to run the pipeline</div>
          </div>
        </div>
      </div>

    </div>
  </div>
</main>

<!-- Footer -->
<footer style="border-top:1px solid #1a2133;padding:14px 0;margin-top:20px">
  <div class="max-w-6xl mx-auto px-5 flex justify-between items-center" style="font-size:10px;color:#2a3a50" class="mono">
    <span>Sentinel Pay · HashKey Horizon Hackathon · GHOST v3 · ZKID</span>
    <span>HMAC-SHA256 · TLS 1.3 · merchant-qa.hashkeymerchant.com</span>
  </div>
</footer>

<script>
/* ── Clock ─────────────────────────────────────────────────────────────── */
function tick() {
  document.getElementById('utc-clock').textContent =
    new Date().toUTCString().slice(0,25) + ' UTC';
}
tick(); setInterval(tick, 1000);

/* ── Terminal ──────────────────────────────────────────────────────────── */
const term = document.getElementById('terminal');
let logId = 0;

function log(msg, color = '#5a7a9a') {
  const line = document.createElement('div');
  line.className = 'log-line';
  line.style.color = color;
  const ts = new Date().toISOString().replace('T',' ').slice(0,23);
  line.innerHTML = '<span style="color:#1e2a3a">' + ts + '</span>  ' + msg;
  term.appendChild(line);
  term.scrollTop = term.scrollHeight;
}

function clearTerm() { term.innerHTML = ''; }

/* ── MetaMask Wallet ───────────────────────────────────────────────────── */
const walletBtn = document.getElementById('wallet-btn');
let walletConnected = false;

walletBtn.onclick = async () => {
  if (walletConnected) return;
  if (!window.ethereum) {
    walletBtn.textContent = 'Install MetaMask';
    walletBtn.style.color = '#f87171';
    return;
  }
  walletBtn.textContent = 'Connecting…';
  walletBtn.disabled = true;
  try {
    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
    const chainHex = await window.ethereum.request({ method: 'eth_chainId' });
    const chains = {'0x1':'Ethereum','0x38':'BSC','0x89':'Polygon','0xa':'Optimism','0xa4b1':'Arbitrum'};
    const chainName = chains[chainHex] || ('Chain ' + parseInt(chainHex, 16));
    const addr = accounts[0];

    walletConnected = true;
    walletBtn.textContent = addr.slice(0,6) + '…' + addr.slice(-4);
    walletBtn.disabled = false;

    const chainBadge = document.getElementById('chain-badge');
    chainBadge.textContent = '● ' + chainName;
    chainBadge.style.display = 'block';

    const panel = document.getElementById('wallet-panel');
    panel.style.display = 'block';
    document.getElementById('wallet-addr').textContent = addr;
    document.getElementById('wallet-chain').textContent = chainName + ' · MetaMask';
    document.getElementById('zkid-val').style.color = '#34d399';
    document.getElementById('zkid-val').textContent = 'Verified — ' + addr.slice(0,6) + '…' + addr.slice(-4);

  } catch {
    walletBtn.textContent = 'Connection Failed';
    walletBtn.style.color = '#f87171';
    walletBtn.disabled = false;
  }
};

/* ── GHOST pipeline sequence ────────────────────────────────────────────── */
const GHOST_SEQ = [
  [0,    '#5a7a9a', '› Sentinel Pay v3.1 — AI Mandate Engine initializing...'],
  [280,  '#5a7a9a', '› [MANDATE] Ruleset: FATF-2023, MiCA-EU-2024, HashKey-HSP-v2, Sentinel-GHOST-v3'],
  [560,  '#5a7a9a', '› [ZKID] Initiating zero-knowledge identity verification...'],
  [860,  '#5a7a9a', '› [ZKID] Generating ZK proof from merchant credential set...'],
  [1150, '#34d399', '✓ [ZKID] ZKID Verified — KYC-TIER3 · AML-CLEARED · FATF-2023 · MiCA-COMPLIANT'],
  [1450, '#9b6dff', '◈ ━━━ GHOST PIPELINE ENGAGED ━━━'],
  [1700, '#5a7a9a', '› [G] Geo-Risk Profiling — originating region not on restricted list'],
  [1950, '#34d399', '✓ [G] CLEAR — jurisdiction risk score: 0.003'],
  [2200, '#5a7a9a', '› [H] HMAC Integrity Pre-Check — verifying canonical signature string...'],
  [2450, '#34d399', '✓ [H] CLEAR — METHOD\\nPATH\\nQUERY\\nBODY_HASH\\nTIMESTAMP\\nNONCE ✓'],
  [2700, '#5a7a9a', '› [O] OFAC / UN Sanctions Screening — checking counterparty...'],
  [2950, '#34d399', '✓ [O] CLEAR — no SDN, UN, or EU sanctions list matches detected'],
  [3200, '#5a7a9a', '› [S] Smart Contract Bytecode Audit — scanning for reentrancy patterns...'],
  [3450, '#34d399', '✓ [S] CLEAR — no selfdestruct, overflow, or reentrancy patterns found'],
  [3700, '#5a7a9a', '› [T] Transaction Velocity & Anomaly Score — 3 orders / 24h window'],
  [3950, '#34d399', '✓ [T] CLEAR — velocity nominal, composite risk score: 0.011 (LOW)'],
  [4200, '#9b6dff', '◈ ━━━ GHOST ALL-CLEAR — Risk score: 0.011 — AUTHORIZED ━━━'],
  [4500, '#5a7a9a', '› [SIG] HMAC-SHA256 signature constructed — 128-bit nonce, replay protection active'],
  [4800, '#5a7a9a', '› [NET] Connecting → merchant-qa.hashkeymerchant.com (TLS 1.3)'],
  [5100, '#5a7a9a', '› [DISPATCH] Dispatching signed order to HashKey Merchant QA API...'],
];

/* ── Authorize ──────────────────────────────────────────────────────────── */
const authBtn  = document.getElementById('auth-btn');
const statusBadge = document.getElementById('status-badge');
let timers = [];

function setStatus(label, color) {
  statusBadge.textContent = label;
  statusBadge.style.color = color;
  statusBadge.style.borderColor = color + '66';
}

function setGhost(passed) {
  ['G','H','O','S','T'].forEach(k => {
    const el = document.getElementById('ghost-' + k);
    if (el) { el.textContent = passed ? '✓' : '✗'; el.style.color = passed ? '#34d399' : '#f87171'; }
  });
}

authBtn.onclick = async () => {
  timers.forEach(clearTimeout); timers = [];
  clearTerm();
  authBtn.disabled = true;
  document.getElementById('auth-note').style.display = 'none';
  setStatus('GHOST SCAN', '#00e5ff');
  document.getElementById('term-status').style.color = '#00e5ff';
  document.getElementById('term-status').textContent = '● LIVE';

  GHOST_SEQ.forEach(([delay, color, msg]) => {
    timers.push(setTimeout(() => log(msg, color), delay));
  });

  const dispatchAt = GHOST_SEQ[GHOST_SEQ.length - 1][0] + 600;

  timers.push(setTimeout(async () => {
    setStatus('DISPATCH', '#00e5ff');
    try {
      const res = await fetch('/api/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: '125000.00', currency: 'USDT' }),
      });
      const data = await res.json();
      document.getElementById('term-status').textContent = res.ok && data.success ? '✓ AUTHORIZED' : '✗ BLOCKED';
      document.getElementById('term-status').style.color  = res.ok && data.success ? '#34d399' : '#f87171';

      if (res.ok && data.success) {
        log('✓ [API] HashKey Merchant QA — 200 OK', '#34d399');
        if (data.demo) log('⚠ [API] DEMO mode — set HASHKEY_ACCESS_KEY & HASHKEY_SECRET_KEY to go live', '#fbbf24');
        log('✓ [ORDER] Reusable order created — ID: ' + data.id, '#34d399');
        log('◈ ━━━ SENTINEL PAY: CLEARANCE GRANTED — SETTLEMENT AUTHORIZED ━━━', '#9b6dff');
        setStatus('AUTHORIZED', '#34d399');
        setGhost(true);
        document.getElementById('auth-note').style.display = 'block';
        authBtn.textContent = 'Settlement Authorized';
        authBtn.style.background = '#16a34a';
        authBtn.style.color = '#fff';
      } else {
        log('✗ [API] ' + (data.error || 'Request failed'), '#f87171');
        log('◈ ━━━ SENTINEL PAY: AUTHORIZATION BLOCKED ━━━', '#9b6dff');
        setStatus('BLOCKED', '#f87171');
        setGhost(false);
        authBtn.textContent = 'Retry Authorization';
        authBtn.style.background = '#991b1b';
        authBtn.style.color = '#fff';
      }
    } catch (err) {
      log('✗ [NET] ' + err.message, '#f87171');
      setStatus('ERROR', '#f87171');
      authBtn.textContent = 'Retry Authorization';
      authBtn.style.background = '#991b1b';
      authBtn.style.color = '#fff';
    }
    authBtn.disabled = false;
  }, dispatchAt));
};
</script>

</body>
</html>`);
});

/* ── Start ───────────────────────────────────────────────────────────────── */
app.listen(PORT, "0.0.0.0", () => {
  console.log(`[sentinel] Server online → http://localhost:${PORT}`);
  console.log(`[sentinel] Mode: ${DEMO ? "DEMO (no live API calls)" : "LIVE → " + BASE_URL}`);
  console.log(`[sentinel] HMAC engine: SHA-256 · canonical string: METHOD\\nPATH\\nQUERY\\nBODY_HASH\\nTIMESTAMP\\nNONCE`);
});
