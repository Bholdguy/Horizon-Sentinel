# Sentinel Pay — Workspace

## Overview

pnpm workspace monorepo using TypeScript. Sentinel Pay is a professional institutional fintech dashboard built for the HashKey Horizon Hackathon. It integrates the HashKey Merchant Protocol (HSP) API with an AI-powered GHOST risk pipeline and ZKID verification.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Frontend**: React + Vite + Tailwind CSS
- **Fonts**: DM Sans (UI) · Space Mono (terminal/mono)
- **Theme**: Cyan (#00e5ff) + Violet (#9b6dff), dark institutional

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-server run dev` — run API server locally

## File Architecture

```
sentinel-pay/
├── artifacts/
│   ├── api-server/
│   │   └── src/
│   │       ├── lib/
│   │       │   ├── hmac.ts       ← Exact HMAC-SHA256 signing engine (HashKey docs)
│   │       │   ├── agent.ts      ← AI mandate, ZKID, GHOST risk pipeline
│   │       │   ├── hsp.ts        ← HashKey Merchant Protocol API client
│   │       │   └── logger.ts
│   │       └── routes/
│   │           ├── api.ts        ← All REST endpoints
│   │           ├── health.ts
│   │           └── index.ts
│   └── hashkey-dashboard/        ← React + Vite frontend
│       ├── public/               ← index.html with DM Sans + Space Mono fonts
│       └── src/
│           ├── index.css         ← Cyan/violet dark theme
│           └── pages/
│               └── Dashboard.tsx ← MetaMask connect, GHOST terminal, settlement UI
└── .env.example                  ← API credentials template
```

## GHOST Risk Pipeline

Five-stage AI risk assessment run before every settlement:
- **G** — Geo-Risk Profiling
- **H** — HMAC Integrity Pre-Check
- **O** — OFAC / UN Sanctions Screening
- **S** — Smart Contract Bytecode Audit
- **T** — Transaction Velocity & Anomaly Scoring

## HMAC Signature Format

```
METHOD\nPATH\nQUERY\nBODY_HASH\nTIMESTAMP\nNONCE
```
Signed with HMAC-SHA256 using the merchant secret key.

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/merchant/v1/orders/reusable` | Run GHOST + dispatch to HashKey QA |
| POST | `/api/agent/ghost` | Dry-run the GHOST pipeline only |
| GET  | `/api/signature/debug` | Sample signed request for debugging |

## Live Mode Configuration

Set these environment variables to switch from demo to live:
- `HASHKEY_ACCESS_KEY` — your HashKey merchant access key
- `HASHKEY_SECRET_KEY` — your HashKey merchant secret key
- `HASHKEY_BASE_URL` — `https://merchant-qa.hashkeymerchant.com` (QA) or `https://api-pro.hashkey.com` (prod)

See `.env.example` for the full template.
