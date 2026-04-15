/**
 * lib/hmac.ts
 * Exact HMAC-SHA256 signing engine per HashKey Merchant Protocol documentation.
 *
 * Signature canonical string format (joined by \n):
 *   METHOD + \n + PATH + \n + QUERY + \n + BODY_HASH + \n + TIMESTAMP + \n + NONCE
 */
import crypto from "crypto";

export interface HmacSignRequest {
  method: string;
  path: string;
  query?: string;
  body?: string;
  timestamp: string;
  nonce: string;
  secretKey: string;
}

export interface SignedRequest {
  accessKey: string;
  timestamp: string;
  nonce: string;
  signature: string;
  bodyHash: string;
  canonicalString: string;
}

/** Generate a cryptographically secure 128-bit nonce */
export function nonce(): string {
  return crypto.randomBytes(16).toString("hex");
}

/** Current Unix epoch in milliseconds as a string */
export function timestamp(): string {
  return Date.now().toString();
}

/** SHA-256 hash of request body (empty string produces a known hash) */
export function hashBody(body: string): string {
  return crypto.createHash("sha256").update(body, "utf8").digest("hex");
}

/** Build the canonical signature string per HashKey spec */
export function canonicalString(opts: Omit<HmacSignRequest, "secretKey">): string {
  const { method, path, query = "", body = "", timestamp, nonce } = opts;
  const bodyHash = hashBody(body);
  return [method.toUpperCase(), path, query, bodyHash, timestamp, nonce].join("\n");
}

/**
 * Sign a request using HMAC-SHA256.
 * Returns the hex-encoded signature and all component parts for audit/debug.
 */
export function sign(opts: HmacSignRequest): SignedRequest & { headers: Record<string, string> } {
  const { secretKey, ...rest } = opts;
  const body = rest.body ?? "";
  const bodyHash = hashBody(body);
  const canonical = canonicalString(rest);

  const signature = crypto
    .createHmac("sha256", secretKey)
    .update(canonical)
    .digest("hex");

  return {
    accessKey: "", // caller sets this
    timestamp: opts.timestamp,
    nonce: opts.nonce,
    signature,
    bodyHash,
    canonicalString: canonical,
    headers: {},   // caller builds full headers via buildHeaders()
  };
}

/** Build the complete set of signed HTTP headers for a HashKey API request */
export function buildHeaders(opts: {
  accessKey: string;
  secretKey: string;
  method: string;
  path: string;
  query?: string;
  body?: string;
  timestamp?: string;
  nonce?: string;
}): {
  headers: Record<string, string>;
  meta: SignedRequest;
} {
  const ts = opts.timestamp ?? timestamp();
  const nc = opts.nonce ?? nonce();
  const body = opts.body ?? "";

  const result = sign({
    method: opts.method,
    path: opts.path,
    query: opts.query ?? "",
    body,
    timestamp: ts,
    nonce: nc,
    secretKey: opts.secretKey,
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Access-Key": opts.accessKey,
    "X-Timestamp": ts,
    "X-Nonce": nc,
    "X-Signature": result.signature,
  };

  return {
    headers,
    meta: { ...result, accessKey: opts.accessKey, headers },
  };
}
