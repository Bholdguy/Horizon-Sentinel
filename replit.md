# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Artifacts

### HashKey AI Sentinel Dashboard (`artifacts/hashkey-dashboard`)

- **Preview path**: `/`
- **Description**: Institutional dark-themed dashboard for HashKey Horizon Hackathon
- **Features**:
  - HMAC-SHA256 signature generation per HashKey Merchant API specification
  - Signature format: `METHOD\nPATH\nQUERY\nBODY_HASH\nTIMESTAMP\nNONCE`
  - "Authorize AI Settlement" button that POSTs to `/merchant/v1/orders/reusable`
  - Terminal-style AI Sentinel log window with real-time risk scanning animation
  - Institutional stats, recent orders feed, signature format panel

### API Server (`artifacts/api-server`)

- **Preview path**: `/api`
- **Key files**:
  - `src/lib/hashkey-signature.ts` — HMAC-SHA256 signature generation logic
  - `src/routes/hashkey.ts` — `/merchant/v1/orders/reusable` route handler
- **Environment variables needed for live mode**:
  - `HASHKEY_ACCESS_KEY` — HashKey API access key
  - `HASHKEY_SECRET_KEY` — HashKey API secret key
  - `HASHKEY_BASE_URL` — HashKey API base URL (default: `https://api-pro.hashkey.com`)
