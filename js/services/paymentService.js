import { BRAND } from "../config/brand.js";
import { buildWhatsAppUrl, formatBDT } from "../utils/format.js";

/**
 * Modular Payment Gateway Registry
 *
 * Adding a new gateway (bKash, SSLCommerz, Nagad, AmarPay) later only requires
 * enabling it in Admin Settings and pointing `paymentWorkerUrl` to your
 * deployed Cloudflare Worker (see cloudflare-worker/payment-worker.js).
 */
export const PaymentGatewayRegistry = {
  cod: {
    id: "cod",
    label: "Cash on Delivery",
    description: "Pay in cash when your order arrives at your doorstep.",
    async process(order) {
      return { status: "confirmed_cod", redirectUrl: null, orderId: order.id };
    },
  },

  whatsapp: {
    id: "whatsapp",
    label: "Order & Confirm via WhatsApp",
    description: "Send your order summary directly to WhatsApp for fast confirmation.",
    async process(order) {
      const lines = [
        `Assalamu Alaikum! New order for ${BRAND.nameEn}:`,
        `Order ID: ${order.id}`,
        ...order.items.map(
          (i) => `- ${i.nameBn} (${i.weightLabel}) x ${i.qty} = ${formatBDT(i.price * i.qty)}`
        ),
        order.discount ? `Discount: -${formatBDT(order.discount.amount)}` : null,
        order.giftItem ? `Complimentary Gift: ${order.giftItem.nameBn} (${order.giftItem.weightLabel})` : null,
        `Delivery: ${formatBDT(order.deliveryFee)}`,
        `Total: ${formatBDT(order.total)}`,
        `Name: ${order.shipping.name}`,
        `Phone: ${order.shipping.phone}`,
        `Address: ${order.shipping.address}`,
      ].filter(Boolean);

      return {
        status: "whatsapp_redirect",
        redirectUrl: buildWhatsAppUrl(BRAND.whatsappNumber, lines.join("\n")),
        orderId: order.id,
      };
    },
  },

  bkash: {
    id: "bkash",
    label: "bKash Online Payment",
    description: "Pay securely via bKash Tokenized Checkout.",
    async process(order, { workerUrl, idToken }) {
      if (!workerUrl) {
        throw new Error("bKash payment endpoint is not configured yet.");
      }
      const res = await fetch(`${workerUrl.replace(/\/$/, "")}/api/payments/bkash/create`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ orderId: order.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.bkashURL) {
        throw new Error(data.error || "Failed to initiate bKash payment.");
      }
      return { status: "redirect", redirectUrl: data.bkashURL, orderId: order.id };
    },
  },

  sslcommerz: {
    id: "sslcommerz",
    label: "Card / Mobile Banking (SSLCommerz)",
    description: "Visa, Mastercard, bKash, Nagad, Rocket via SSLCommerz.",
    async process(order, { workerUrl, idToken }) {
      if (!workerUrl) {
        throw new Error("SSLCommerz payment endpoint is not configured yet.");
      }
      const res = await fetch(`${workerUrl.replace(/\/$/, "")}/api/payments/sslcommerz/init`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ orderId: order.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.GatewayPageURL) {
        throw new Error(data.error || "Failed to initiate SSLCommerz checkout.");
      }
      return { status: "redirect", redirectUrl: data.GatewayPageURL, orderId: order.id };
    },
  },
};

export function getEnabledPaymentMethods(publicSettings) {
  const flags = publicSettings?.paymentMethods || { cod: true, whatsapp: true };
  return Object.values(PaymentGatewayRegistry).filter((gw) => Boolean(flags[gw.id]));
}
