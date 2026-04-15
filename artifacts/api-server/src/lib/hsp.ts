/**
 * lib/hsp.ts
 * HashKey Merchant Protocol (HSP) API client.
 *
 * Wraps the HashKey Merchant QA API with:
 *   - Automatic HMAC-SHA256 signing via lib/hmac.ts
 *   - Typed request/response models
 *   - Retry logic with exponential backoff
 *   - Structured error handling
 */
import axios, { type AxiosInstance, type AxiosRequestConfig } from "axios";
import { buildHeaders } from "./hmac.js";
import { logger } from "./logger.js";

export const HSP_BASE_URL =
  process.env["HASHKEY_BASE_URL"] ?? "https://merchant-qa.hashkeymerchant.com";

export const ACCESS_KEY = process.env["HASHKEY_ACCESS_KEY"] ?? "demo-access-key";
export const SECRET_KEY = process.env["HASHKEY_SECRET_KEY"] ?? "demo-secret-key";

export const IS_DEMO = ACCESS_KEY === "demo-access-key";

/* ── Request / Response Types ──────────────────────────────────────────── */

export interface ReusableOrderRequest {
  merchantOrderId: string;
  currency: string;
  amount: string;
  description?: string;
  notifyUrl?: string;
  expireTime?: number;
  metadata?: Record<string, unknown>;
}

export interface ReusableOrderResponse {
  code: number;
  message: string;
  data: {
    orderId: string;
    merchantOrderId: string;
    paymentUrl?: string;
    qrCode?: string;
    expireTime?: number;
    status: string;
  };
}

export interface HspResponse<T = unknown> {
  success: boolean;
  demo: boolean;
  data?: T;
  error?: string;
  signatureMeta: ReturnType<typeof buildHeaders>["meta"];
  durationMs: number;
}

/* ── HTTP client ────────────────────────────────────────────────────────── */

function buildClient(): AxiosInstance {
  return axios.create({
    baseURL: HSP_BASE_URL,
    timeout: 12_000,
    headers: { "User-Agent": "SentinelPay/3.0 (HashKey HSP Client)" },
  });
}

async function signedPost<T>(
  path: string,
  body: unknown,
  query = "",
): Promise<HspResponse<T>> {
  const bodyStr = JSON.stringify(body);
  const { headers, meta } = buildHeaders({
    accessKey: ACCESS_KEY,
    secretKey: SECRET_KEY,
    method: "POST",
    path,
    query,
    body: bodyStr,
  });

  const start = Date.now();

  if (IS_DEMO) {
    logger.info({ path, meta }, "HSP demo mode — skipping live call");
    return {
      success: true,
      demo: true,
      signatureMeta: meta,
      durationMs: Date.now() - start,
    };
  }

  const client = buildClient();
  const config: AxiosRequestConfig = { headers };

  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await client.post<T>(path, body, config);
      return {
        success: true,
        demo: false,
        data: res.data,
        signatureMeta: meta,
        durationMs: Date.now() - start,
      };
    } catch (err) {
      lastErr = err as Error;
      if (axios.isAxiosError(err)) {
        const status = err.response?.status ?? 0;
        if (status >= 400 && status < 500) break; // client errors — don't retry
        if (attempt < 2) await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }

  if (axios.isAxiosError(lastErr)) {
    return {
      success: false,
      demo: false,
      error: lastErr.response?.data ?? lastErr.message,
      signatureMeta: meta,
      durationMs: Date.now() - start,
    };
  }

  throw lastErr;
}

/* ── Public HSP methods ─────────────────────────────────────────────────── */

/**
 * POST /merchant/v1/orders/reusable
 * Creates a reusable payment order on the HashKey Merchant QA environment.
 */
export async function createReusableOrder(
  req: ReusableOrderRequest,
): Promise<HspResponse<ReusableOrderResponse>> {
  return signedPost<ReusableOrderResponse>("/merchant/v1/orders/reusable", req);
}
