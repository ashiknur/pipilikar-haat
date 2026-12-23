import { BRAND } from "../config/brand.js";
import { buildWhatsAppUrl, formatBDT, getZoneLabel } from "../utils/format.js";

export const PaymentGatewayRegistry = {
  cod: {
    id: "cod",
    label: "Cash on Delivery / Pay at Pickup",
    description: "Pay in cash upon delivery or at MBSTU Campus Pickup.",
    async process(order) {
      return { status: "confirmed_cod", redirectUrl: null, orderId: order.orderId || order.id };
    },
  },

  whatsapp: {
    id: "whatsapp",
    label: "Order & Confirm via WhatsApp",
    description: "Send your order summary directly to WhatsApp for fast confirmation.",
    async process(order) {
      const lines = [
        `Assalamu Alaikum! New order for ${BRAND.nameEn}:`,
        `Order ID: ${order.orderId || order.id}`,
        ...order.items.map((i) => {
          const giftText = i.selectedGift
            ? ` + Gift: ${i.selectedGift.name} (+${formatBDT(i.selectedGift.extraPrice)})`
            : "";
          return `- ${i.nameBn} (${i.weightLabel})${giftText} x ${i.qty} = ${formatBDT(i.price * i.qty)}`;
        }),
        order.discount ? `Discount: -${formatBDT(order.discount.amount)}` : null,
        order.giftItem ? `Complimentary Gift: ${order.giftItem.nameBn} (${order.giftItem.weightLabel})` : null,
        `Delivery Option: ${order.shipping.zoneLabel || getZoneLabel(order.shipping.zone)} (${order.deliveryFee === 0 ? "Free" : formatBDT(order.deliveryFee)})`,
        `Total: ${formatBDT(order.total)}`,
        `Name: ${order.shipping.name}`,
        `Phone: ${order.shipping.phone}`,
        `Address / Pickup Point: ${order.shipping.address}`,
      ].filter(Boolean);

      return {
        status: "whatsapp_redirect",
        redirectUrl: buildWhatsAppUrl(BRAND.whatsappNumber, lines.join("\n")),
        orderId: order.orderId || order.id,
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
        body: JSON.stringify({ orderId: order.orderId || order.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.bkashURL) {
        throw new Error(data.error || "Failed to initiate bKash payment.");
      }
      return { status: "redirect", redirectUrl: data.bkashURL, orderId: order.orderId || order.id };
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
        body: JSON.stringify({ orderId: order.orderId || order.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.GatewayPageURL) {
        throw new Error(data.error || "Failed to initiate SSLCommerz checkout.");
      }
      return { status: "redirect", redirectUrl: data.GatewayPageURL, orderId: order.orderId || order.id };
    },
  },
};

export function getEnabledPaymentMethods(publicSettings) {
  const flags = publicSettings?.paymentMethods || { cod: true, whatsapp: true };
  return Object.values(PaymentGatewayRegistry).filter((gw) => Boolean(flags[gw.id]));
}
