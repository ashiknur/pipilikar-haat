import { BRAND, DELIVERY_ZONES } from "../config/brand.js";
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

export function formatTimeOnly(ts) {
  if (!ts) return "";
  const date = typeof ts?.toDate === "function" ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function getLocalDateKey(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getZoneLabel(zone) {
  return DELIVERY_ZONES[zone]?.label || (zone === "inside" ? `Inside ${BRAND.city}` : `Outside ${BRAND.city}`);
}

export function getProductPricing(product) {
  const actualPrice = Number(product?.actualPrice || product?.price || 0);
  const rawOffer =
    product?.offerPrice !== null && product?.offerPrice !== undefined && product?.offerPrice !== ""
      ? Number(product.offerPrice)
      : null;
  const hasOffer = Number.isFinite(rawOffer) && rawOffer > 0 && rawOffer < actualPrice;
  const sellingPrice = hasOffer ? rawOffer : actualPrice;
  const discountPercent = hasOffer ? Math.round(((actualPrice - rawOffer) / actualPrice) * 100) : 0;
  return { actualPrice, offerPrice: hasOffer ? rawOffer : null, sellingPrice, hasOffer, discountPercent };
}

export function getProductImages(product) {
  if (Array.isArray(product?.images) && product.images.length > 0) {
    return product.images.filter(Boolean);
  }
  if (product?.imageUrl) {
    return [product.imageUrl];
  }
  return [];
}

export function buildWhatsAppUrl(phone, message = "") {
  const cleanPhone = normalizeBangladeshPhoneForWa(phone || BRAND.whatsappNumber);
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${cleanPhone}${encoded ? `?text=${encoded}` : ""}`;
}

export function normalizeEmail(email) {
  const clean = String(email || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) ? clean : "";
}

export function buildEmailUrl(email, subject = "", body = "") {
  const clean = normalizeEmail(email);
  if (!clean) return "";
  const params = [];
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body)}`);
  return `mailto:${clean}${params.length ? `?${params.join("&")}` : ""}`;
}

export function buildBulkBccEmailUrl(emails = [], subject = "", body = "") {
  const unique = Array.from(new Set(emails.map(normalizeEmail).filter(Boolean)));
  if (unique.length === 0) return "";
  const params = [`bcc=${encodeURIComponent(unique.join(","))}`];
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body)}`);
  return `mailto:?${params.join("&")}`;
}

export function renderOrderMessageTemplate(template, order) {
  const orderId = order?.orderId || order?.id || "";
  const name = order?.shipping?.name || "Customer";
  const status = String(order?.status || "pending").toUpperCase();
  const total = formatBDT(order?.total || 0);
  const delivery = order?.shipping?.zoneLabel || getZoneLabel(order?.shipping?.zone);
  const address = order?.shipping?.address || "";
  const itemsSummary = (order?.items || [])
    .map((i) => {
      const g = i.selectedGift
        ? ` + ${i.selectedGift.name}${i.selectedGift.weightLabel ? ` (${i.selectedGift.weightLabel})` : ""}`
        : "";
      return `${i.nameBn || i.nameEn} (${i.weightLabel || ""})${g} x${i.qty}`;
    })
    .join(", ");

  return String(template || "")
    .replace(/\{name\}/gi, name)
    .replace(/\{orderId\}/gi, orderId)
    .replace(/\{status\}/gi, status)
    .replace(/\{total\}/gi, total)
    .replace(/\{items\}/gi, itemsSummary)
    .replace(/\{delivery\}/gi, delivery)
    .replace(/\{address\}/gi, address);
}
