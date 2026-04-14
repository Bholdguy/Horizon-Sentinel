import { Router } from "express";
import axios from "axios";
import { buildAuthHeaders, generateNonce, generateTimestamp } from "../lib/hashkey-signature.js";

const router = Router();

const HASHKEY_BASE_URL =
  process.env["HASHKEY_BASE_URL"] ?? "https://merchant-qa.hashkeymerchant.com";
const HASHKEY_ACCESS_KEY = process.env["HASHKEY_ACCESS_KEY"] ?? "demo-access-key";
const HASHKEY_SECRET_KEY = process.env["HASHKEY_SECRET_KEY"] ?? "demo-secret-key";

/**
 * POST /api/merchant/v1/orders/reusable
 *
 * Creates a reusable payment order via the HashKey Merchant QA API.
 * Generates a valid HMAC-SHA256 signature per HashKey Merchant documentation.
 * Signature format: METHOD\nPATH\nQUERY\nBODY_HASH\nTIMESTAMP\nNONCE
 */
router.post("/merchant/v1/orders/reusable", async (req, res) => {
  const path = "/merchant/v1/orders/reusable";
  const method = "POST";
  const body = JSON.stringify(req.body);
  const query = "";

  const timestamp = generateTimestamp();
  const nonce = generateNonce();

  const signedHeaders = buildAuthHeaders({
    accessKey: HASHKEY_ACCESS_KEY,
    secretKey: HASHKEY_SECRET_KEY,
    method,
    path,
    query,
    body,
    timestamp,
    nonce,
  });

  const signatureDebug = {
    endpoint: `${HASHKEY_BASE_URL}${path}`,
    method,
    path,
    query,
    bodyHash: "sha256(body)",
    timestamp,
    nonce,
    signatureFormat: "METHOD\\nPATH\\nQUERY\\nBODY_HASH\\nTIMESTAMP\\nNONCE",
    headers: signedHeaders,
  };

  const isDemoMode = HASHKEY_ACCESS_KEY === "demo-access-key";

  if (isDemoMode) {
    req.log.info({ signatureDebug }, "Demo mode: returning simulated HashKey QA response");
    return res.json({
      success: true,
      demo: true,
      message: "Demo mode — set HASHKEY_ACCESS_KEY & HASHKEY_SECRET_KEY env vars to go live",
      orderId: `SP-${Date.now()}`,
      signatureInfo: signatureDebug,
      requestBody: req.body,
    });
  }

  try {
    const response = await axios.post(
      `${HASHKEY_BASE_URL}${path}`,
      req.body,
      {
        headers: signedHeaders,
        timeout: 12000,
      },
    );

    return res.json({
      success: true,
      demo: false,
      data: response.data,
      signatureInfo: signatureDebug,
    });
  } catch (err) {
    if (axios.isAxiosError(err)) {
      req.log.error(
        { status: err.response?.status, data: err.response?.data },
        "HashKey Merchant QA API error",
      );
      return res.status(err.response?.status ?? 502).json({
        success: false,
        error: "HashKey Merchant API error",
        details: err.response?.data,
        signatureInfo: signatureDebug,
      });
    }
    req.log.error({ err }, "Unexpected error calling HashKey Merchant API");
    return res.status(500).json({ success: false, error: "Internal server error" });
  }
});

export default router;
