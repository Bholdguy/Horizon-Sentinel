"use strict";

/**
 * Sentinel Pay Master -- Institutional Edition
 * node index.js
 *
 * GET  /           -> public/index.html (Pro Simulation dashboard)
 * POST /api/settle -> HMAC-SHA256 signed settlement (1.5s sim delay in demo)
 * GET  /api/health -> health + mode check
 *
 * Env vars (all optional -- demo mode when absent):
 *   HASHKEY_ACCESS_KEY   merchant access key
 *   HASHKEY_SECRET_KEY   merchant secret key
 *   HASHKEY_BASE_URL     API base URL (default: HashKey QA)
 *   PORT                 listen port  (default: 3000)
 */

var express = require("express");
var crypto  = require("crypto");
var https   = require("https");
var path    = require("path");

var app = express();
app.use(express.json());

/* ── Config ──────────────────────────────────────────────────────────────── */
var PORT       = Number(process.env.PORT || 3000);
var ACCESS_KEY = process.env.HASHKEY_ACCESS_KEY || "demo-access-key";
var SECRET_KEY = process.env.HASHKEY_SECRET_KEY || "demo-secret-key";
var BASE_URL   = process.env.HASHKEY_BASE_URL   || "https://merchant-qa.hashkeymerchant.com";
var DEMO       = ACCESS_KEY === "demo-access-key";

/* ── Serve static dashboard ───────────────────────────────────────────────── */
app.use(express.static(path.join(__dirname, "public")));

/* ── HMAC-SHA256 -- HashKey canonical format ─────────────────────────────
 *
 *   Canonical string: METHOD\nPATH\nQUERY\nBODY_HASH\nTIMESTAMP\nNONCE
 *
 * ─────────────────────────────────────────────────────────────────────── */
function sign(method, urlPath, query, body, timestamp, nonce) {
  var bodyHash  = crypto.createHash("sha256").update(body).digest("hex");
  var canonical = [method.toUpperCase(), urlPath, query, bodyHash, timestamp, nonce].join("\n");
  var signature = crypto.createHmac("sha256", SECRET_KEY).update(canonical).digest("hex");
  return { signature: signature, bodyHash: bodyHash, canonical: canonical };
}

function buildHeaders(method, urlPath, query, body) {
  var timestamp = String(Date.now());
  var nonce     = crypto.randomBytes(16).toString("hex");
  var result    = sign(method, urlPath, query, body, timestamp, nonce);
  return {
    headers: {
      "Content-Type": "application/json",
      "X-Access-Key":  ACCESS_KEY,
      "X-Timestamp":   timestamp,
      "X-Nonce":       nonce,
      "X-Signature":   result.signature
    },
    meta: {
      signature: result.signature,
      bodyHash:  result.bodyHash,
      canonical: result.canonical,
      timestamp: timestamp,
      nonce:     nonce
    }
  };
}

/* ── HTTPS POST helper ───────────────────────────────────────────────────── */
function httpsPost(urlStr, headers, body) {
  return new Promise(function(resolve, reject) {
    var u = new URL(urlStr);
    var req = https.request(
      {
        hostname: u.hostname,
        port:     u.port || 443,
        path:     u.pathname + u.search,
        method:   "POST",
        headers:  Object.assign({}, headers, { "Content-Length": Buffer.byteLength(body) })
      },
      function(res) {
        var d = "";
        res.on("data", function(c) { d += c; });
        res.on("end",  function()  { resolve({ status: res.statusCode, body: d }); });
      }
    );
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

function sleep(ms) {
  return new Promise(function(r) { setTimeout(r, ms); });
}

/* ── Routes ──────────────────────────────────────────────────────────────── */

app.get("/api/health", function(_req, res) {
  res.json({ ok: true, demo: DEMO, mode: DEMO ? "simulation" : "live", ts: Date.now() });
});

app.post("/api/settle", async function(req, res) {
  var body   = req.body || {};
  var amount      = body.amount      || "125000.00";
  var currency    = body.currency    || "USDT";
  var orderId     = body.orderId     || ("SP-" + Date.now());
  var description = body.description || "Sentinel Pay AI Settlement";

  var apiPath = "/merchant/v1/orders/reusable";
  var payload = JSON.stringify({
    merchantOrderId: orderId,
    currency:        currency,
    amount:          String(amount),
    description:     description,
    notifyUrl:       "https://sentinelpay.example/notify"
  });

  var built = buildHeaders("POST", apiPath, "", payload);
  var headers = built.headers;
  var meta    = built.meta;

  /* Demo mode: realistic 1.5-second simulation delay */
  if (DEMO) {
    await sleep(1500);
    return res.json({
      success:   true,
      demo:      true,
      simulated: true,
      id:        orderId,
      currency:  currency,
      amount:    amount,
      network:   "HashKey QA",
      signature: meta.signature,
      timestamp: meta.timestamp,
      nonce:     meta.nonce,
      bodyHash:  meta.bodyHash
    });
  }

  /* Live mode */
  try {
    var result = await httpsPost(BASE_URL + apiPath, headers, payload);
    var parsed = JSON.parse(result.body);
    return res.status(result.status).json({
      success:   result.status >= 200 && result.status < 300,
      data:      parsed,
      signature: meta.signature,
      timestamp: meta.timestamp,
      nonce:     meta.nonce
    });
  } catch (err) {
    return res.status(502).json({ success: false, error: err.message });
  }
});

/* ── Start ───────────────────────────────────────────────────────────────── */

/* Primary port (workflow waitForPort check + direct dev access) */
app.listen(PORT, "0.0.0.0", function() {
  console.log("Sentinel Pay Online");
  console.log("[sentinel] Master Edition -- http://0.0.0.0:" + PORT);
  console.log("[sentinel] Mode: " + (DEMO ? "SIMULATION (1.5s delay, HMAC signed)" : "LIVE -> " + BASE_URL));
  console.log("[sentinel] HMAC: SHA-256 -- METHOD/PATH/QUERY/BODY_HASH/TIMESTAMP/NONCE");
});

/* Preview port: Replit maps external :80 -> local :8081 for the preview pane */
if (PORT !== 8081) {
  app.listen(8081, "0.0.0.0", function() {
    console.log("[sentinel] Preview port 8081 open (external port 80 -> preview pane)");
  });
}
