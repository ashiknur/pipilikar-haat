/**
 * Cloudflare Worker — Future Payment Gateway Backend (bKash / SSLCommerz)
 *
 * Security Principle:
 * NEVER put bKash app_secret or SSLCommerz store_passwd in frontend JavaScript.
 * Store them as encrypted Wrangler Secrets:
 *   npx wrangler secret put BKASH_APP_SECRET
 *   npx wrangler secret put SSLCOMMERZ_STORE_PASSWD
 *   npx wrangler secret put FIREBASE_PROJECT_ID
 *
 * Deploy free on Cloudflare Workers (100,000 requests/day free tier),
 * then paste the Worker URL into Admin Panel -> Gifts, Banner & Payments.
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*", // Replace * with your exact domain in production
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/api/payments/bkash/create") {
      const { orderId } = await request.json();
      if (!orderId) return jsonResponse({ error: "Missing orderId" }, 400);

      // TODO (when activating bKash merchant account):
      // 1. Verify Firebase ID token from Authorization header
      // 2. Fetch order amount directly from Firestore (never trust client-sent amount!)
      // 3. Call bKash /tokenized/checkout/token/grant & /tokenized/checkout/create
      // 4. Return { bkashURL: data.bkashURL }
      return jsonResponse(
        {
          error:
            "bKash merchant credentials are not connected yet. Add BKASH_* secrets in Cloudflare Workers to activate.",
        },
        501
      );
    }

    if (request.method === "POST" && url.pathname === "/api/payments/sslcommerz/init") {
      const { orderId } = await request.json();
      if (!orderId) return jsonResponse({ error: "Missing orderId" }, 400);

      // TODO (when activating SSLCommerz merchant account):
      // 1. Verify Firebase ID token & fetch order total from Firestore
      // 2. POST form data with env.SSLCOMMERZ_STORE_ID & env.SSLCOMMERZ_STORE_PASSWD
      //    to https://securepay.sslcommerz.com/gwprocess/v4/api.php
      // 3. Return { GatewayPageURL: data.GatewayPageURL }
      return jsonResponse(
        {
          error:
            "SSLCommerz credentials are not connected yet. Add SSLCOMMERZ_* secrets in Cloudflare Workers to activate.",
        },
        501
      );
    }

    return jsonResponse({ error: "Not Found" }, 404);
  },
};
