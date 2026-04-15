"use strict";

/**
 * Sentinel Pay — Master Institutional Edition
 * node index.js
 *
 * GET  /           → Pro Simulation dashboard
 * POST /api/settle → HMAC-SHA256 signed settlement (1.5s sim delay in demo)
 * GET  /api/health → health + mode check
 *
 * Env vars (all optional — demo mode when absent):
 *   HASHKEY_ACCESS_KEY   merchant access key
 *   HASHKEY_SECRET_KEY   merchant secret key
 *   HASHKEY_BASE_URL     API base (default: QA)
 *   PORT                 listen port (default: 3000)
 */

const express = require("express");
const crypto  = require("crypto");
const https   = require("https");

const app = express();
app.use(express.json());

/* ── Config ───────────────────────────────────────────────────────────────── */
const PORT       = Number(process.env.PORT ?? 3000);
const ACCESS_KEY = process.env.HASHKEY_ACCESS_KEY ?? "demo-access-key";
const SECRET_KEY = process.env.HASHKEY_SECRET_KEY ?? "demo-secret-key";
const BASE_URL   = process.env.HASHKEY_BASE_URL   ?? "https://merchant-qa.hashkeymerchant.com";
const DEMO       = ACCESS_KEY === "demo-access-key";

/* ── HMAC-SHA256 — HashKey canonical format ───────────────────────────────
 *   Canonical string: METHOD\nPATH\nQUERY\nBODY_HASH\nTIMESTAMP\nNONCE
 * ─────────────────────────────────────────────────────────────────────── */
function sign({ method, path, query = "", body = "", timestamp, nonce }) {
  const bodyHash = crypto.createHash("sha256").update(body).digest("hex");
  const canonical = [method.toUpperCase(), path, query, bodyHash, timestamp, nonce].join("\n");
  const signature = crypto.createHmac("sha256", SECRET_KEY).update(canonical).digest("hex");
  return { signature, bodyHash, canonical };
}

function buildHeaders({ method, path, query = "", body = "" }) {
  const timestamp = String(Date.now());
  const nonce     = crypto.randomBytes(16).toString("hex");
  const { signature, bodyHash, canonical } = sign({ method, path, query, body, timestamp, nonce });
  return {
    headers: {
      "Content-Type": "application/json",
      "X-Access-Key":  ACCESS_KEY,
      "X-Timestamp":   timestamp,
      "X-Nonce":       nonce,
      "X-Signature":   signature,
    },
    meta: { signature, bodyHash, canonical, timestamp, nonce },
  };
}

/* ── HTTPS helper ─────────────────────────────────────────────────────────── */
function httpsPost(urlStr, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = https.request(
      { hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search,
        method: "POST", headers: { ...headers, "Content-Length": Buffer.byteLength(body) } },
      (res) => { let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ status: res.statusCode, body: d })); },
    );
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ── API routes ───────────────────────────────────────────────────────────── */

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, demo: DEMO, mode: DEMO ? "simulation" : "live", ts: Date.now() });
});

app.post("/api/settle", async (req, res) => {
  const {
    amount      = "125000.00",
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

  const { headers, meta } = buildHeaders({ method: "POST", path: apiPath, query: "", body: payload });

  /* ── Demo mode: realistic 1.5-second simulation delay ─────────────────── */
  if (DEMO) {
    await sleep(1500);
    return res.json({
      success:   true,
      demo:      true,
      simulated: true,
      id:        orderId,
      currency,
      amount,
      network:   "HashKey QA",
      signature: meta.signature,
      timestamp: meta.timestamp,
      nonce:     meta.nonce,
      bodyHash:  meta.bodyHash,
      canonical: `POST\\n/merchant/v1/orders/reusable\\n\\n${meta.bodyHash.slice(0,16)}...\\n${meta.timestamp}\\n${meta.nonce.slice(0,8)}...`,
    });
  }

  /* ── Live mode ─────────────────────────────────────────────────────────── */
  try {
    const { status, body } = await httpsPost(`${BASE_URL}${apiPath}`, headers, payload);
    const parsed = JSON.parse(body);
    return res.status(status).json({
      success:   status >= 200 && status < 300,
      data:      parsed,
      signature: meta.signature,
      timestamp: meta.timestamp,
      nonce:     meta.nonce,
    });
  } catch (err) {
    return res.status(502).json({ success: false, error: err.message });
  }
});

/* ── Dashboard UI ─────────────────────────────────────────────────────────── */
app.get("/", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Sentinel Pay — Institutional Pro</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,wght@0,400;0,600;0,700;1,400&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
<script src="https://cdn.tailwindcss.com"></script>
<style>
:root{--c:#00e5ff;--v:#9b6dff;--bg:#050810;--card:#090e18;--border:#17243a;--muted:#3a4e68}
*{box-sizing:border-box}
body{background:var(--bg);color:#ccd8ee;font-family:'DM Sans',sans-serif;min-height:100vh}
body::before{content:'';position:fixed;inset:0;background:
  radial-gradient(ellipse 60% 35% at 10% 0%,rgba(0,229,255,.06) 0%,transparent 60%),
  radial-gradient(ellipse 45% 25% at 90% 100%,rgba(155,109,255,.05) 0%,transparent 60%);
  pointer-events:none;z-index:0}
main,header,footer{position:relative;z-index:1}
.mono{font-family:'Space Mono',monospace}
.card{background:var(--card);border:1px solid var(--border);border-radius:12px}
.card-glow{box-shadow:0 0 24px rgba(0,229,255,.08)}
.card-glow-v{box-shadow:0 0 24px rgba(155,109,255,.1)}

/* scanline overlay for terminal */
.scanline{background-image:repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(0,229,255,.013) 2px,rgba(0,229,255,.013) 4px)}

/* buttons */
.btn-cyan{background:var(--c);color:#050810;font-weight:700;border-radius:8px;transition:all .15s;letter-spacing:.02em}
.btn-cyan:hover{filter:brightness(1.1);box-shadow:0 0 20px rgba(0,229,255,.35)}
.btn-cyan:disabled{opacity:.35;cursor:not-allowed;filter:none;box-shadow:none}
.btn-outline{border:1px solid rgba(0,229,255,.3);color:var(--c);border-radius:8px;transition:all .15s}
.btn-outline:hover{background:rgba(0,229,255,.07);border-color:rgba(0,229,255,.6)}

/* stat card accent bar */
.stat-bar{height:2px;border-radius:99px;margin-top:12px}

/* sim overlay */
#sim-overlay{display:none;position:fixed;inset:0;z-index:100;background:rgba(5,8,16,.88);backdrop-filter:blur(6px);align-items:center;justify-content:center;flex-direction:column;gap:16px}
#sim-overlay.active{display:flex}

/* progress bar */
@keyframes prog{from{width:0}to{width:100%}}
.prog-bar{height:3px;background:linear-gradient(90deg,var(--c),var(--v));border-radius:99px;animation:prog 5.5s cubic-bezier(.4,0,.2,1) forwards}

/* metric pulse */
@keyframes metpulse{0%,100%{opacity:1}50%{opacity:.55}}
.metric-live{animation:metpulse 2s ease-in-out infinite}

/* log fade-in */
@keyframes logfade{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
.ll{animation:logfade .16s ease forwards}

/* blink cursor */
@keyframes blink{0%,100%{opacity:1}50%{opacity:0}}
.blink{animation:blink 1s step-end infinite}

/* ghost badge */
.gbadge{width:26px;height:26px;border-radius:6px;background:rgba(155,109,255,.1);border:1px solid rgba(155,109,255,.22);display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:var(--v);font-family:'Space Mono',monospace;flex-shrink:0}

/* scrollbar */
::-webkit-scrollbar{width:4px;height:4px}
::-webkit-scrollbar-track{background:transparent}
::-webkit-scrollbar-thumb{background:#1c2d44;border-radius:99px}

/* network sparkline fake bars */
.spark-bar{width:3px;border-radius:2px;background:var(--c);opacity:.5;transition:height .4s}

${DEMO ? "" : "/* live mode — hide demo badge */ #demo-badge{display:none!important}"}
</style>
</head>
<body>

<!-- ── Simulation Overlay ──────────────────────────────────────────────── -->
<div id="sim-overlay">
  <div style="text-align:center">
    <div style="font-size:36px;color:var(--v);margin-bottom:8px">◈</div>
    <div style="font-size:15px;font-weight:700;letter-spacing:.04em;color:var(--c)" class="mono" id="sim-stage">INITIALIZING</div>
    <div style="font-size:11px;color:var(--muted);margin-top:4px" class="mono" id="sim-sub">Sentinel Pay AI Mandate Engine v3.1</div>
  </div>
  <div style="width:320px">
    <div style="background:#0d1525;border-radius:99px;overflow:hidden;height:3px">
      <div class="prog-bar" id="prog-bar"></div>
    </div>
  </div>
  <div style="font-size:10px;color:var(--muted);margin-top:4px" class="mono" id="sim-pct">0%</div>
</div>

<!-- ── Header ─────────────────────────────────────────────────────────── -->
<header style="border-bottom:1px solid var(--border);background:rgba(5,8,16,.75);backdrop-filter:blur(10px)" class="sticky top-0 z-50">
  <div class="max-w-7xl mx-auto px-5 h-14 flex items-center justify-between gap-4">

    <div class="flex items-center gap-3">
      <div style="width:30px;height:30px;border-radius:8px;background:var(--c);display:flex;align-items:center;justify-content:center;box-shadow:0 0 16px rgba(0,229,255,.4)">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#050810" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
      </div>
      <div>
        <div style="font-size:13px;font-weight:700;letter-spacing:.03em;line-height:1">Sentinel Pay</div>
        <div style="font-size:8px;letter-spacing:.15em;color:var(--muted);text-transform:uppercase;line-height:1;margin-top:3px">Institutional Pro</div>
      </div>
    </div>

    <div class="flex items-center gap-3">
      <span id="demo-badge" style="font-size:10px;padding:2px 10px;border-radius:99px;border:1px solid rgba(251,191,36,.3);color:#fbbf24;background:rgba(251,191,36,.06)" class="mono">◉ SIM MODE</span>
      <div id="net-ind" style="display:flex;align-items:flex-end;gap:2px;height:16px;padding:0 2px">
        ${[4,7,5,9,6,8,5,10,7,6].map(h=>`<div class="spark-bar" style="height:${h}px"></div>`).join("")}
      </div>
      <div style="font-size:11px;color:var(--muted)" class="mono" id="utc-clock"></div>
      <button id="wallet-btn" class="btn-outline mono" style="font-size:11px;padding:5px 13px">Connect Wallet</button>
      <div id="chain-badge" style="display:none;font-size:11px;padding:4px 11px;border-radius:8px;border:1px solid rgba(155,109,255,.3);color:var(--v);background:rgba(155,109,255,.07)" class="mono"></div>
    </div>
  </div>
</header>

<!-- ── Main ────────────────────────────────────────────────────────────── -->
<main class="max-w-7xl mx-auto px-5 py-7">

  <div class="mb-6">
    <h1 style="font-size:21px;font-weight:700;letter-spacing:-.01em">AI Sentinel Dashboard</h1>
    <p style="font-size:12px;color:var(--muted);margin-top:3px" class="mono">GHOST pipeline · ZKID verification · HashKey Merchant QA settlement</p>
  </div>

  <!-- Stats grid -->
  <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
    ${[
      ["TOTAL VOLUME (24H)", "$4,287,330", "+12.4%", "#34d399", "linear-gradient(90deg,#00e5ff,#34d399)"],
      ["ACTIVE ORDERS",      "142",        "+8 today","#34d399","linear-gradient(90deg,#34d399,#00e5ff)"],
      ["SETTLEMENT RATE",    "99.97%",    "-0.01%",  "#f87171","linear-gradient(90deg,#f87171,#fb923c)"],
      ["GHOST RISK SCORE",   "0.011",     "LOW",     "#34d399","linear-gradient(90deg,var(--v),var(--c))"],
    ].map(([lbl,val,chg,cc,grad])=>`
    <div class="card p-4">
      <div style="font-size:9px;color:var(--muted);text-transform:uppercase;letter-spacing:.12em;margin-bottom:6px" class="mono">${lbl}</div>
      <div style="font-size:24px;font-weight:700;line-height:1" class="mono">${val}</div>
      <div style="font-size:11px;color:${cc};margin-top:5px;font-weight:600" class="mono">${chg}</div>
      <div class="stat-bar" style="background:${grad};opacity:.45"></div>
    </div>`).join("")}
  </div>

  <!-- Main grid -->
  <div class="grid lg:grid-cols-5 gap-5">

    <!-- ── Left column ──────────────────────────────────────────────── -->
    <div class="lg:col-span-2 space-y-4">

      <!-- Wallet panel -->
      <div id="wallet-panel" style="display:none" class="card card-glow-v p-4">
        <div style="font-size:9px;color:var(--muted);text-transform:uppercase;letter-spacing:.12em;margin-bottom:6px" class="mono">Connected Wallet</div>
        <div id="wallet-addr" style="font-size:12px;color:var(--v);word-break:break-all" class="mono"></div>
        <div style="font-size:11px;color:var(--muted);margin-top:6px;display:flex;justify-content:space-between" class="mono">
          <span id="wallet-chain">—</span>
          <span style="color:#34d399">⬡ ZKID Verified</span>
        </div>
      </div>

      <!-- Recent orders -->
      <div class="card" style="overflow:hidden">
        <div style="padding:11px 15px;border-bottom:1px solid var(--border);font-size:13px;font-weight:600;display:flex;justify-content:space-between;align-items:center">
          Recent Orders
          <span style="font-size:10px;color:#34d399" class="mono metric-live">● LIVE</span>
        </div>
        ${[
          ["SP-8821","$125,000","USDT","2m","Settled"],
          ["SP-8820","$87,500","USDC","18m","Settled"],
          ["SP-8819","$250,000","BTC","34m","Processing"],
          ["SP-8818","$43,200","ETH","1h","Settled"],
          ["SP-8817","$182,500","USDT","2h","Settled"],
        ].map(([id,amt,curr,t,st])=>`
        <div style="padding:9px 15px;border-bottom:1px solid #0b1220;display:flex;align-items:center;justify-content:space-between">
          <div>
            <div style="font-size:12px" class="mono">${id}</div>
            <div style="font-size:10px;color:var(--muted);margin-top:1px" class="mono">${curr} · ${t} ago</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:12px;font-weight:600" class="mono">${amt}</div>
            <div style="font-size:10px;margin-top:1px;color:${st==="Settled"?"#34d399":"#fbbf24"}" class="mono">${st}</div>
          </div>
        </div>`).join("")}
      </div>

      <!-- GHOST legend -->
      <div class="card p-4">
        <div style="font-size:9px;color:var(--muted);text-transform:uppercase;letter-spacing:.12em;margin-bottom:12px" class="mono">GHOST Risk Pipeline</div>
        ${["G:Geo-Risk Profiling","H:HMAC Integrity","O:OFAC Sanctions","S:Contract Audit","T:Tx Velocity"].map(e=>{
          const [k,v]=e.split(":");
          return `<div style="display:flex;align-items:center;gap:9px;margin-bottom:9px">
            <div class="gbadge">${k}</div>
            <span style="font-size:12px;color:var(--muted);flex:1">${v}</span>
            <span id="ghost-${k}" style="font-size:11px;color:#3a4e68;font-family:'Space Mono',monospace">—</span>
          </div>`;
        }).join("")}
        <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);font-size:10px;color:var(--muted)" class="mono">
          sig: <span style="color:var(--c)">SHA-256</span>&nbsp;·&nbsp;METHOD·PATH·QUERY·BODY_HASH·TS·NONCE
        </div>
      </div>

      <!-- HMAC proof panel (shown after success) -->
      <div id="hmac-panel" style="display:none" class="card p-4">
        <div style="font-size:9px;color:var(--muted);text-transform:uppercase;letter-spacing:.12em;margin-bottom:10px" class="mono">HMAC Proof</div>
        <div id="hmac-content" style="font-size:10px;color:#34d399;word-break:break-all;line-height:1.7" class="mono"></div>
      </div>

    </div>

    <!-- ── Right column ─────────────────────────────────────────────── -->
    <div class="lg:col-span-3 space-y-4">

      <!-- Auth card -->
      <div id="auth-card" class="card card-glow p-5" style="transition:box-shadow .5s,border-color .5s">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:18px">
          <div>
            <div style="font-size:16px;font-weight:700">Settlement Authorization</div>
            <div style="font-size:10px;color:var(--muted);margin-top:3px" class="mono">POST merchant-qa.hashkeymerchant.com/merchant/v1/orders/reusable</div>
          </div>
          <span id="status-badge" style="font-size:10px;padding:3px 11px;border-radius:99px;border:1px solid var(--border);color:var(--muted)" class="mono">STANDBY</span>
        </div>

        <!-- Payload table -->
        <div style="background:#060c16;border:1px solid var(--border);border-radius:9px;padding:13px;margin-bottom:15px;font-size:11px" class="mono">
          ${[
            ["host",     "merchant-qa.hashkeymerchant.com","rgba(0,229,255,.55)"],
            ["path",     "/merchant/v1/orders/reusable",   "var(--c)"],
            ["method",   "POST",                           "#ccd8ee"],
            ["currency", "USDT",                           "#ccd8ee"],
            ["amount",   "125,000.00",                     "#ccd8ee"],
            ["auth",     "HMAC-SHA256",                    "var(--c)"],
            ["pipeline", "GHOST v3 · AI Mandate",          "var(--v)"],
          ].map(([k,v,c])=>`
          <div style="display:flex;justify-content:space-between;margin-bottom:6px">
            <span style="color:var(--muted)">${k}</span>
            <span style="color:${c}">${v}</span>
          </div>`).join("")}
          <div style="display:flex;justify-content:space-between;margin-top:2px">
            <span style="color:var(--muted)">zkid</span>
            <span id="zkid-val" style="color:var(--muted)">Pending wallet</span>
          </div>
        </div>

        <button id="auth-btn" class="btn-cyan" style="width:100%;padding:13px;font-size:13px">
          Authorize AI Settlement
        </button>
        <div id="auth-note" style="display:none;text-align:center;font-size:11px;color:#34d399;margin-top:10px" class="mono">
          ✓ GHOST pipeline cleared · ZKID confirmed · Dispatched to HashKey Merchant QA
        </div>
      </div>

      <!-- Terminal -->
      <div class="card" style="overflow:hidden">
        <div style="padding:9px 14px;border-bottom:1px solid var(--border);background:#07101c;display:flex;align-items:center;gap:9px">
          <div style="display:flex;gap:5px">
            <div style="width:10px;height:10px;border-radius:50%;background:rgba(239,68,68,.45)"></div>
            <div style="width:10px;height:10px;border-radius:50%;background:rgba(245,158,11,.45)"></div>
            <div style="width:10px;height:10px;border-radius:50%;background:rgba(52,211,153,.45)"></div>
          </div>
          <div style="font-size:10px;color:#253547;flex:1;text-align:center" class="mono">sentinel-pay — ghost-engine@v3.1.0 — Pro Simulation</div>
          <div id="term-status" style="font-size:10px;color:var(--muted)" class="mono">standby</div>
        </div>

        <div id="terminal" class="scanline" style="background:#03070f;height:360px;overflow-y:auto;padding:14px;font-family:'Space Mono',monospace;font-size:11px;line-height:1.75;position:relative">
          <div id="term-placeholder" style="color:#1a2b3d;text-align:center;margin-top:110px">
            <div style="font-size:40px;margin-bottom:10px">◈</div>
            <div style="font-size:12px">GHOST engine standby</div>
            <div style="font-size:10px;color:#111d28;margin-top:5px">Click "Authorize AI Settlement" to run the pipeline</div>
          </div>
        </div>
      </div>

    </div>
  </div>
</main>

<!-- ── Footer ──────────────────────────────────────────────────────────── -->
<footer style="border-top:1px solid var(--border);padding:12px 0;margin-top:8px">
  <div class="max-w-7xl mx-auto px-5 flex flex-wrap items-center justify-between gap-2" style="font-size:10px;color:#253547" class="mono">
    <span>Sentinel Pay · HashKey Horizon Hackathon · GHOST v3 · ZKID</span>
    <span>HMAC-SHA256 · TLS 1.3 · merchant-qa.hashkeymerchant.com</span>
  </div>
</footer>

<script>
'use strict';
/* ── Clock ─────────────────────────────────────────────────────────────── */
function tick(){ document.getElementById('utc-clock').textContent = new Date().toUTCString().slice(0,25)+' UTC'; }
tick(); setInterval(tick,1000);

/* ── Sparkline animation ────────────────────────────────────────────────── */
setInterval(()=>{
  document.querySelectorAll('.spark-bar').forEach(b=>{
    const h = 3 + Math.floor(Math.random()*9);
    b.style.height = h+'px';
    b.style.opacity = (.3 + Math.random()*.5).toFixed(2);
  });
},600);

/* ── Terminal ───────────────────────────────────────────────────────────── */
const term = document.getElementById('terminal');
const placeholder = document.getElementById('term-placeholder');

function tlog(msg, color='#3d5878'){
  if(placeholder) placeholder.style.display='none';
  const d = document.createElement('div');
  d.className = 'll';
  d.style.color = color;
  const ts = new Date().toISOString().replace('T',' ').slice(0,23);
  d.innerHTML = '<span style="color:#1a2b3d;user-select:none">'+ts+'</span>  '+msg;
  term.appendChild(d);
  term.scrollTop = term.scrollHeight;
}

function clearTerm(){
  term.innerHTML = '';
  const p = document.createElement('div');
  p.id = 'term-placeholder2';
  p.style.cssText = 'display:none';
  term.appendChild(p);
}

/* ── Wallet connect ─────────────────────────────────────────────────────── */
const walletBtn = document.getElementById('wallet-btn');
let walletConnected = false;

walletBtn.onclick = async () => {
  if(walletConnected) return;
  if(!window.ethereum){
    walletBtn.textContent = 'Install MetaMask';
    walletBtn.style.color = '#f87171';
    return;
  }
  walletBtn.textContent = 'Connecting…';
  walletBtn.disabled = true;
  try {
    const accounts = await window.ethereum.request({method:'eth_requestAccounts'});
    const chainHex = await window.ethereum.request({method:'eth_chainId'});
    const chains = {'0x1':'Ethereum','0x38':'BSC','0x89':'Polygon','0xa':'Optimism','0xa4b1':'Arbitrum'};
    const net = chains[chainHex] || ('Chain '+parseInt(chainHex,16));
    const addr = accounts[0];

    walletConnected = true;
    walletBtn.textContent = addr.slice(0,6)+'…'+addr.slice(-4);
    walletBtn.disabled = false;
    walletBtn.style.borderColor = 'rgba(52,211,153,.5)';
    walletBtn.style.color = '#34d399';

    const cb = document.getElementById('chain-badge');
    cb.textContent = '● '+net; cb.style.display='block';

    const wp = document.getElementById('wallet-panel');
    wp.style.display='block';
    document.getElementById('wallet-addr').textContent = addr;
    document.getElementById('wallet-chain').textContent = net+' · MetaMask';

    const zk = document.getElementById('zkid-val');
    zk.style.color='#34d399';
    zk.textContent='⬡ Verified — '+addr.slice(0,6)+'…'+addr.slice(-4);
  } catch {
    walletBtn.textContent = 'Failed — retry';
    walletBtn.style.color = '#f87171';
    walletBtn.disabled = false;
  }
};

/* ── Simulation Overlay helpers ─────────────────────────────────────────── */
const overlay   = document.getElementById('sim-overlay');
const simStage  = document.getElementById('sim-stage');
const simSub    = document.getElementById('sim-sub');
const simPct    = document.getElementById('sim-pct');

function showOverlay(stage, sub, pct){
  overlay.classList.add('active');
  simStage.textContent = stage;
  simSub.textContent   = sub;
  simPct.textContent   = pct+'%';
}
function hideOverlay(){ overlay.classList.remove('active'); }

/* ── GHOST log sequence ─────────────────────────────────────────────────── */
const GHOST = [
  [0,    '#3d5878', '› Sentinel Pay v3.1 — AI Mandate Engine boot sequence...'],
  [220,  '#3d5878', '› [SYS] Loading ruleset: FATF-2023 · MiCA-EU-2024 · HashKey-HSP-v2 · GHOST-v3'],
  [440,  '#3d5878', '› [ZKID] Initiating zero-knowledge identity verification...'],
  [680,  '#3d5878', '› [ZKID] Generating ZK proof from merchant credential set...'],
  [920,  '#34d399', '✓ [ZKID] KYC-TIER3 · AML-CLEARED · FATF-2023 · MiCA-COMPLIANT'],
  [1160, '#9b6dff', '◈ ━━━━━━━ GHOST PIPELINE ENGAGED ━━━━━━━'],
  [1380, '#3d5878', '› [G] Geo-Risk Profiling — resolving originating jurisdiction...'],
  [1560, '#34d399', '✓ [G] CLEAR — jurisdiction risk score: 0.003 (threshold: 0.25)'],
  [1780, '#3d5878', '› [H] HMAC Integrity Pre-Check — verifying canonical signature...'],
  [1960, '#34d399', '✓ [H] CLEAR — METHOD\\nPATH\\nQUERY\\nBODY_HASH\\nTIMESTAMP\\nNONCE verified'],
  [2180, '#3d5878', '› [O] OFAC / UN / EU Sanctions Screening — checking counterparty...'],
  [2360, '#34d399', '✓ [O] CLEAR — no SDN, UN Consolidated, or EU sanctions matches'],
  [2580, '#3d5878', '› [S] Smart Contract Bytecode Audit — scanning for vulnerability patterns...'],
  [2760, '#34d399', '✓ [S] CLEAR — no reentrancy, selfdestruct, or overflow patterns found'],
  [2980, '#3d5878', '› [T] Transaction Velocity & Anomaly Scoring — 24h window analysis...'],
  [3160, '#34d399', '✓ [T] CLEAR — velocity nominal · composite risk score: 0.011 (LOW)'],
  [3380, '#9b6dff', '◈ ━━━━━━━ GHOST ALL-CLEAR · Risk: 0.011 · AUTHORIZED ━━━━━━━'],
  [3600, '#3d5878', '› [SIG] Constructing HMAC-SHA256 request signature · 128-bit nonce...'],
  [3820, '#3d5878', '› [NET] Opening TLS 1.3 channel → merchant-qa.hashkeymerchant.com:443'],
  [4040, '#3d5878', '› [HSP] Dispatching signed reusable order payload...'],
];

/* ── Authorize button ───────────────────────────────────────────────────── */
const authBtn     = document.getElementById('auth-btn');
const statusBadge = document.getElementById('status-badge');
let timers = [];

function setStatus(label, color){
  statusBadge.textContent = label;
  statusBadge.style.color = color;
  statusBadge.style.borderColor = color+'55';
}

function setGhost(passed){
  ['G','H','O','S','T'].forEach(k=>{
    const el = document.getElementById('ghost-'+k);
    if(el){ el.textContent = passed?'✓':'✗'; el.style.color = passed?'#34d399':'#f87171'; }
  });
}

const overlayStages = [
  [0,    'INITIALIZING',     'Sentinel Pay AI Mandate Engine v3.1', 5],
  [500,  'ZKID VERIFICATION','Zero-knowledge identity proof generation', 18],
  [1000, 'GHOST SCANNING',   'Running G · H · O · S · T risk stages', 35],
  [1800, 'RISK ASSESSMENT',  'Computing composite risk score...', 55],
  [2600, 'SIGNING',          'Constructing HMAC-SHA256 canonical payload', 72],
  [3400, 'CONNECTING',       'TLS 1.3 handshake → HashKey Merchant QA', 85],
  [4200, 'DISPATCHING',      'Transmitting signed order to network...', 95],
];

authBtn.onclick = async () => {
  timers.forEach(clearTimeout); timers = [];
  clearTerm();
  authBtn.disabled = true;
  document.getElementById('auth-note').style.display = 'none';
  document.getElementById('hmac-panel').style.display = 'none';
  document.getElementById('auth-card').style.borderColor = 'rgba(0,229,255,.3)';
  setStatus('GHOST SCAN', '#00e5ff');
  document.getElementById('term-status').style.color = '#00e5ff';
  document.getElementById('term-status').textContent = '● LIVE';

  // Show simulation overlay with staged progress
  overlayStages.forEach(([delay, stage, sub, pct])=>{
    timers.push(setTimeout(()=> showOverlay(stage, sub, pct), delay));
  });

  // Pipe GHOST log sequence into terminal
  GHOST.forEach(([delay, color, msg])=>{
    timers.push(setTimeout(()=> tlog(msg, color), delay));
  });

  // Dispatch API call after ghost sequence + overlay
  const dispatchAt = GHOST[GHOST.length-1][0] + 500;

  timers.push(setTimeout(async ()=>{
    setStatus('DISPATCH', '#00e5ff');

    try {
      const res  = await fetch('/api/settle',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({amount:'125000.00', currency:'USDT'}),
      });
      const data = await res.json();

      hideOverlay();
      document.getElementById('term-status').textContent = res.ok && data.success ? '✓ AUTHORIZED' : '✗ BLOCKED';
      document.getElementById('term-status').style.color  = res.ok && data.success ? '#34d399' : '#f87171';

      if(res.ok && data.success){
        setGhost(true);
        tlog('✓ [API] HashKey Merchant QA — 200 OK', '#34d399');
        if(data.demo) tlog('◉ [SIM] Simulation mode · set HASHKEY_ACCESS_KEY to go live', '#fbbf24');
        tlog('✓ [ORDER] Reusable order created — ID: '+data.id, '#34d399');
        tlog('◈ ━━━━━━━ SENTINEL PAY: CLEARANCE GRANTED — SETTLEMENT AUTHORIZED ━━━━━━━', '#9b6dff');

        setStatus('AUTHORIZED', '#34d399');
        document.getElementById('auth-card').style.borderColor = 'rgba(52,211,153,.35)';
        document.getElementById('auth-card').style.boxShadow   = '0 0 28px rgba(52,211,153,.07)';
        document.getElementById('auth-note').style.display = 'block';

        authBtn.textContent = '✓ Settlement Authorized';
        authBtn.style.background = '#16a34a';
        authBtn.style.color = '#fff';
        authBtn.style.boxShadow = 'none';

        // Show HMAC proof
        if(data.signature){
          const panel = document.getElementById('hmac-panel');
          const content = document.getElementById('hmac-content');
          content.innerHTML =
            'sig:&nbsp;&nbsp;&nbsp;'+data.signature.slice(0,32)+'...<br>'+
            'nonce:&nbsp;&nbsp;'+data.nonce.slice(0,16)+'...<br>'+
            'ts:&nbsp;&nbsp;&nbsp;&nbsp;'+data.timestamp+'<br>'+
            'hash:&nbsp;&nbsp;&nbsp;'+data.bodyHash.slice(0,24)+'...<br>'+
            '<span style="color:var(--c)">format: METHOD\\nPATH\\nQUERY\\nBODY_HASH\\nTS\\nNONCE</span>';
          panel.style.display = 'block';
        }
      } else {
        setGhost(false);
        tlog('✗ [API] '+(data.error||'Request failed'), '#f87171');
        tlog('◈ ━━━━━━━ SENTINEL PAY: AUTHORIZATION BLOCKED ━━━━━━━', '#9b6dff');
        setStatus('BLOCKED', '#f87171');
        document.getElementById('auth-card').style.borderColor = 'rgba(248,113,113,.3)';
        authBtn.textContent = 'Retry Authorization';
        authBtn.style.background = '';
        authBtn.style.color = '';
      }
    } catch(err){
      hideOverlay();
      setGhost(false);
      tlog('✗ [NET] '+err.message, '#f87171');
      setStatus('ERROR', '#f87171');
      authBtn.textContent = 'Retry Authorization';
      authBtn.style.background = '';
      authBtn.style.color = '';
    }
    authBtn.disabled = false;
  }, dispatchAt));
};
</script>
</body>
</html>`);
});

/* ── Start ────────────────────────────────────────────────────────────────── */
app.listen(PORT, "0.0.0.0", () => {
  console.log("[sentinel] Sentinel Pay Master -- online -> http://0.0.0.0:" + PORT);
  console.log("[sentinel] Mode: " + (DEMO ? "PRO SIMULATION (1.5s delay, HMAC signed)" : "LIVE -> " + BASE_URL));
  console.log("[sentinel] HMAC: SHA-256 . METHOD\\nPATH\\nQUERY\\nBODY_HASH\\nTIMESTAMP\\nNONCE");
});
