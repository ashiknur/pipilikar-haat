import {
  doc,
  setDoc,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import { DEFAULT_PUBLIC_SETTINGS, DEFAULT_PROMO_SETTINGS } from "../config/brand.js";
import { clampNumber, sanitizeUrl } from "../utils/sanitize.js";

const publicListeners = new Set();
const promoListeners = new Set();

function getLocalPublic() {
  return { ...DEFAULT_PUBLIC_SETTINGS, ...(localStore.get("settings_public", {}) || {}) };
}

function getLocalPromo() {
  return { ...DEFAULT_PROMO_SETTINGS, ...(localStore.get("settings_promo", {}) || {}) };
}

export function subscribePublicSettings(callback) {
  if (!isFirebaseConfigured || !db) {
    publicListeners.add(callback);
    callback(getLocalPublic());
    return () => publicListeners.delete(callback);
  }

  return onSnapshot(
    doc(db, "settings", "public"),
    (snap) => {
      callback(snap.exists() ? { ...DEFAULT_PUBLIC_SETTINGS, ...snap.data() } : DEFAULT_PUBLIC_SETTINGS);
    },
    () => callback(DEFAULT_PUBLIC_SETTINGS)
  );
}

/**
 * Private promotion settings (e.g., First-Order Gift toggle & gift product).
 * Only subscribed for signed-in users/admins so unauthenticated visitors never see it.
 */
export function subscribePromoSettings(callback, isSignedIn = false) {
  if (!isFirebaseConfigured || !db) {
    promoListeners.add(callback);
    callback(getLocalPromo());
    return () => promoListeners.delete(callback);
  }

  if (!isSignedIn) {
    callback(DEFAULT_PROMO_SETTINGS);
    return () => {};
  }

  return onSnapshot(
    doc(db, "settings", "promotions"),
    (snap) => {
      callback(snap.exists() ? { ...DEFAULT_PROMO_SETTINGS, ...snap.data() } : DEFAULT_PROMO_SETTINGS);
    },
    () => callback(DEFAULT_PROMO_SETTINGS)
  );
}

export async function savePublicSettings(raw) {
  const payload = {
    offerBanner: {
      enabled: Boolean(raw.offerBanner?.enabled),
      text: String(raw.offerBanner?.text || "").trim().slice(0, 240),
    },
    deliveryFeeInside: clampNumber(raw.deliveryFeeInside, 0, 2000, 60),
    deliveryFeeOutside: clampNumber(raw.deliveryFeeOutside, 0, 2000, 120),
    paymentWorkerUrl: sanitizeUrl(raw.paymentWorkerUrl || ""),
    paymentMethods: {
      cod: raw.paymentMethods?.cod !== false,
      whatsapp: raw.paymentMethods?.whatsapp !== false,
      bkash: Boolean(raw.paymentMethods?.bkash),
      sslcommerz: Boolean(raw.paymentMethods?.sslcommerz),
    },
  };

  if (!isFirebaseConfigured || !db) {
    localStore.set("settings_public", payload);
    publicListeners.forEach((cb) => cb(payload));
    return payload;
  }

  await setDoc(
    doc(db, "settings", "public"),
    { ...payload, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return payload;
}

export async function savePromoSettings(raw) {
  const payload = {
    firstOrderGift: {
      enabled: Boolean(raw.firstOrderGift?.enabled),
      productId: String(raw.firstOrderGift?.productId || "").trim(),
      giftName: String(raw.firstOrderGift?.giftName || "").trim().slice(0, 120),
      giftWeight: String(raw.firstOrderGift?.giftWeight || "").trim().slice(0, 40),
    },
  };

  if (!isFirebaseConfigured || !db) {
    localStore.set("settings_promo", payload);
    promoListeners.forEach((cb) => cb(payload));
    return payload;
  }

  await setDoc(
    doc(db, "settings", "promotions"),
    { ...payload, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return payload;
}
