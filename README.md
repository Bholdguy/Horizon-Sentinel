# Sentinel Pay — Institutional Pro

> **HashKey Horizon Hackathon Submission**
> AI-Verified Institutional Settlement Infrastructure · GHOST Protocol · ZKID Compliance · HashKey Merchant Protocol

---

## Overview

Sentinel Pay is an institutional-grade settlement mandate engine built for compliant, AI-verified crypto payments on the HashKey network. The **Sentinel Agent** orchestrates a multi-stage compliance pipeline — combining zero-knowledge identity verification (ZKID), the GHOST risk protocol, and strict HMAC-SHA256 request signing — before dispatching any settlement to the HashKey Merchant QA network.

Every settlement is preceded by five automated compliance stages. No mandate clears without full pipeline approval.

---

## Technical Architecture

Sentinel Pay uses a **Zero-Crash Architecture** designed for maximum stability during live demos and production operation.

```
index.js          Express server  — HMAC engine, /api/settle, /api/health
public/
  index.html      Static dashboard — GHOST terminal, ZKID panel, MetaMask connect
```

Two files. No build step. No compilation. `node index.js` and the entire system is live.

### Backend — `index.js`

A hardened Node.js/Express server with a single responsibility: security logic and API proxying. It generates HMAC-SHA256 signatures, enforces the HashKey Merchant Protocol canonical format, applies a 1.5-second simulation delay in demo mode, and proxies signed payloads to `merchant-qa.hashkeymerchant.com`.

### Frontend — `public/index.html`

A high-fidelity "Institutional Pro" dashboard built with Tailwind CSS, DM Sans, and Space Mono. Communicates with the backend over a clean REST API. Visual state and server logic are fully decoupled — the frontend never touches signing logic directly.

---

## Security Implementation — HMAC-SHA256

The signer follows the strict **HashKey Merchant Protocol** canonical format:

```
CANONICAL = METHOD
          + \n + PATH
          + \n + QUERY
          + \n + BODY_HASH   (SHA-256 hex of request body)
          + \n + TIMESTAMP   (Unix ms)
          + \n + NONCE       (128-bit random hex)

SIGNATURE = HMAC-SHA256(SECRET_KEY, CANONICAL)
```

Every outbound request carries four headers:

| Header | Value |
|---|---|
| `X-Access-Key` | Merchant access key |
| `X-Timestamp` | Unix milliseconds |
| `X-Nonce` | 128-bit random hex |
| `X-Signature` | HMAC-SHA256 hex digest |

---

## GHOST Protocol — AI Risk Pipeline

The Sentinel Agent runs five sequential compliance checks before any settlement is authorized:

| Stage | Check | Pass Threshold |
|---|---|---|
| **G** | Geo-Risk Profiling | Jurisdiction risk score < 0.25 |
| **H** | HMAC Integrity Verification | Canonical signature match |
| **O** | OFAC / UN / EU Sanctions Screening | Zero SDN matches |
| **S** | Smart Contract Bytecode Audit | No reentrancy / overflow patterns |
| **T** | Transaction Velocity & Anomaly Score | Composite risk score < 0.05 |

A settlement mandate is dispatched only when all five stages return `CLEAR`. Any failure halts the pipeline and logs the blocking reason to the compliance terminal.

---

## ZKID Verification

Zero-knowledge identity proofs are generated from the merchant credential set at pipeline initialization. The agent confirms `KYC-TIER3 · AML-CLEARED · FATF-2023 · MiCA-COMPLIANT` status before engaging the GHOST stages. MetaMask wallet connection provides on-chain identity binding for the session.

---

## Dashboard Features

- **Live Compliance Terminal** — real-time visibility into the Sentinel Agent's thought process during every settlement run, with timestamped log entries at 220ms intervals
- **GHOST Pipeline Status** — per-stage pass/fail indicators with risk scores
- **HMAC Proof Panel** — post-settlement display of signature, nonce, timestamp, body hash, and canonical format
- **MetaMask Wallet Connect** — ZKID binding with chain detection (Ethereum, BSC, Polygon, Optimism, Arbitrum)
- **Settlement Metrics** — 24h volume, active orders, settlement rate, composite GHOST risk score
- **Simulation Overlay** — staged progress animation cycling through all pipeline phases

---

## Technical Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 18+ |
| Server | Express 4 |
| Signing | Node.js `crypto` — HMAC-SHA256, SHA-256 |
| Transport | Node.js `https` — TLS 1.3 |
| Frontend | HTML5 · Tailwind CSS (CDN) · Vanilla JS |
| Typography | DM Sans (UI) · Space Mono (terminal/mono) |
| Wallet | MetaMask · `eth_requestAccounts` · `eth_chainId` |
| Target Network | HashKey Chain Testnet — Chain ID 133 |
| Merchant Endpoint | `merchant-qa.hashkeymerchant.com/merchant/v1/orders/reusable` |

---

## Quick Start

**Requirements:** Node.js 18+

```bash
# 1. Install
npm install

# 2. Configure (demo mode works without keys — set these for live mode)
export HASHKEY_ACCESS_KEY=your_access_key
export HASHKEY_SECRET_KEY=your_secret_key
export HASHKEY_BASE_URL=https://merchant-qa.hashkeymerchant.com   # default

# 3. Launch
npm start
# → Sentinel Pay Online
# → http://0.0.0.0:3000
```

Open `http://localhost:3000` — the full institutional dashboard loads immediately.

### API Endpoints

```
GET  /api/health   {"ok":true,"demo":true,"mode":"simulation","ts":...}
POST /api/settle   Runs GHOST pipeline + HMAC signing + dispatches to HashKey
```

### Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Listen port |
| `HASHKEY_ACCESS_KEY` | `demo-access-key` | Merchant access key (set for live mode) |
| `HASHKEY_SECRET_KEY` | `demo-secret-key` | Merchant secret key |
| `HASHKEY_BASE_URL` | HashKey QA URL | Override for staging / production |

When `HASHKEY_ACCESS_KEY` is not set, the server runs in **simulation mode**: a 1.5-second realistic delay is applied, HMAC signatures are still generated and returned in the response for inspection, but no network call is made.

---

## Repository Structure

```
sentinel-pay/
├── index.js              Express server — HMAC engine + API routes
├── package.json          Single dependency: express
├── public/
│   └── index.html        Institutional Pro dashboard (self-contained)
└── README.md
```

---

*Built for the HashKey Horizon Hackathon · Targeting HashKey Chain Testnet (Chain ID 133)*
*GHOST v3 · ZKID · HMAC-SHA256 · TLS 1.3 · HashKey Merchant Protocol*
