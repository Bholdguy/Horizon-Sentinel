/**
 * routes/api.ts
 * All REST endpoints for the Sentinel Pay HSP integration.
 *
 * POST /api/merchant/v1/orders/reusable
 *   → runs GHOST pipeline via agent.ts, then calls HSP client (hsp.ts)
 *
 * POST /api/agent/ghost
 *   → dry-run the GHOST risk pipeline without dispatching a payment
 *
 * GET  /api/signature/debug
 *   → returns a sample signed request (no real call) for debugging
 */
import { Router } from "express";
import { runAgentPipeline } from "../lib/agent.js";
import { createReusableOrder } from "../lib/hsp.js";
import { buildHeaders, nonce, timestamp } from "../lib/hmac.js";
import { SECRET_KEY, ACCESS_KEY } from "../lib/hsp.js";

const router = Router();

/* ── POST /api/merchant/v1/orders/reusable ─────────────────────────────── */

router.post("/merchant/v1/orders/reusable", async (req, res) => {
  const {
    merchantOrderId = `MO-${Date.now()}`,
    currency = "USDT",
    amount = "0",
    description,
    notifyUrl,
    walletAddress,
  } = req.body as {
    merchantOrderId?: string;
    currency?: string;
    amount?: string;
    description?: string;
    notifyUrl?: string;
    walletAddress?: string;
  };

  // 1 — Run GHOST risk pipeline + ZKID
  let agentResult;
  try {
    agentResult = await runAgentPipeline({
      walletAddress,
      amount,
      currency,
      orderId: merchantOrderId,
    });
  } catch (err) {
    req.log.error({ err }, "Agent pipeline failed");
    return res.status(500).json({ success: false, error: "Agent pipeline error" });
  }

  if (!agentResult.passed) {
    req.log.warn({ agentResult }, "GHOST pipeline blocked settlement");
    return res.status(422).json({
      success: false,
      error: "Settlement blocked by AI Sentinel — GHOST risk threshold exceeded",
      agent: agentResult,
    });
  }

  // 2 — Dispatch via HSP client
  const hspResult = await createReusableOrder({
    merchantOrderId,
    currency,
    amount,
    description: description ?? "Sentinel Pay AI Settlement",
    notifyUrl: notifyUrl ?? "https://sentinelpay.example/notify",
  });

  if (!hspResult.success) {
    req.log.error({ hspResult }, "HSP order creation failed");
    return res.status(502).json({
      success: false,
      error: "HashKey Merchant API error",
      details: hspResult.error,
      agent: agentResult,
      signatureMeta: hspResult.signatureMeta,
    });
  }

  // 3 — Success
  const orderId = hspResult.demo
    ? `SP-${Date.now()}`
    : (hspResult.data as { data?: { orderId?: string } } | undefined)?.data?.orderId ?? "confirmed";

  return res.json({
    success: true,
    demo: hspResult.demo,
    orderId,
    agent: agentResult,
    signatureMeta: hspResult.signatureMeta,
    durationMs: hspResult.durationMs,
  });
});

/* ── POST /api/agent/ghost ──────────────────────────────────────────────── */

router.post("/agent/ghost", async (req, res) => {
  const { walletAddress, amount = "0", currency = "USDT", orderId = "DRY-RUN" } = req.body as {
    walletAddress?: string;
    amount?: string;
    currency?: string;
    orderId?: string;
  };

  try {
    const result = await runAgentPipeline({ walletAddress, amount, currency, orderId });
    return res.json({ success: true, result });
  } catch (err) {
    req.log.error({ err }, "GHOST dry-run failed");
    return res.status(500).json({ success: false, error: "Pipeline error" });
  }
});

/* ── GET /api/signature/debug ───────────────────────────────────────────── */

router.get("/signature/debug", (_req, res) => {
  const ts = timestamp();
  const nc = nonce();
  const body = JSON.stringify({ merchantOrderId: "DEMO", currency: "USDT", amount: "1.00" });

  const { headers, meta } = buildHeaders({
    accessKey: ACCESS_KEY,
    secretKey: SECRET_KEY,
    method: "POST",
    path: "/merchant/v1/orders/reusable",
    query: "",
    body,
    timestamp: ts,
    nonce: nc,
  });

  return res.json({
    description: "Sample HMAC-SHA256 signed request (no live call)",
    format: "METHOD\\nPATH\\nQUERY\\nBODY_HASH\\nTIMESTAMP\\nNONCE",
    canonicalString: meta.canonicalString,
    bodyHash: meta.bodyHash,
    signature: meta.signature,
    headers,
    demo: ACCESS_KEY === "demo-access-key",
  });
});

export default router;
