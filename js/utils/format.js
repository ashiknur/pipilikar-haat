import { BRAND } from "../config/brand.js";
import { normalizeBangladeshPhoneForWa } from "./sanitize.js";

export function formatBDT(amount) {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  return `${BRAND.currencySymbol}${safe.toLocaleString("en-IN")}`;
}

export function formatWeight(grams) {
  const g = Number(grams) || 0;
  if (g >= 1000) {
    const kg = g / 1000;
    return `${Number.isInteger(kg) ? kg : kg.toFixed(2).replace(/\.?0+$/, "")} kg`;
  }
  return `${g}g`;
}

export function formatDateTime(ts) {
  if (!ts) return "Just now";
  const date = typeof ts?.toDate === "function" ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return "Just now";
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function buildWhatsAppUrl(phone, message = "") {
  const cleanPhone = normalizeBangladeshPhoneForWa(phone || BRAND.whatsappNumber);
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${cleanPhone}${encoded ? `?text=${encoded}` : ""}`;
}
