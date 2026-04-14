import crypto from "crypto";

export interface SignatureOptions {
  method: string;
  path: string;
  query?: string;
  body?: string;
  timestamp?: string;
  nonce?: string;
  secretKey: string;
}

export interface SignedHeaders {
  "X-Access-Key": string;
  "X-Timestamp": string;
  "X-Nonce": string;
  "X-Signature": string;
  "Content-Type": string;
}

export function generateNonce(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function generateTimestamp(): string {
  return Date.now().toString();
}

export function hashBody(body: string): string {
  return crypto.createHash("sha256").update(body).digest("hex");
}

/**
 * Generates an HMAC-SHA256 signature per HashKey Merchant API specification.
 *
 * Signature string format:
 *   METHOD + \n + PATH + \n + QUERY + \n + BODY_HASH + \n + TIMESTAMP + \n + NONCE
 */
export function generateHmacSignature(options: SignatureOptions): string {
  const {
    method,
    path,
    query = "",
    body = "",
    secretKey,
  } = options;

  const timestamp = options.timestamp ?? generateTimestamp();
  const nonce = options.nonce ?? generateNonce();

  const bodyHash = hashBody(body);

  const signatureString = [
    method.toUpperCase(),
    path,
    query,
    bodyHash,
    timestamp,
    nonce,
  ].join("\n");

  const signature = crypto
    .createHmac("sha256", secretKey)
    .update(signatureString)
    .digest("hex");

  return signature;
}

export function buildAuthHeaders(options: SignatureOptions & { accessKey: string }): SignedHeaders {
  const {
    accessKey,
    secretKey,
    method,
    path,
    query = "",
    body = "",
  } = options;

  const timestamp = options.timestamp ?? generateTimestamp();
  const nonce = options.nonce ?? generateNonce();

  const signature = generateHmacSignature({
    method,
    path,
    query,
    body,
    timestamp,
    nonce,
    secretKey,
  });

  return {
    "X-Access-Key": accessKey,
    "X-Timestamp": timestamp,
    "X-Nonce": nonce,
    "X-Signature": signature,
    "Content-Type": "application/json",
  };
}
