import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import { DEFAULT_PUBLIC_SETTINGS, DEFAULT_PROMO_SETTINGS } from "../config/brand.js";
import { clampNumber, sanitizeUrl } from "../utils/sanitize.js";

const publicListeners = new Set();
const promoListeners = new Set();

function mergePromo(data = {}) {
  return {
    firstOrderGift: {
      ...DEFAULT_PROMO_SETTINGS.firstOrderGift,
      ...(data?.firstOrderGift || {}),
    },
    referralProgram: {
      ...DEFAULT_PROMO_SETTINGS.referralProgram,
      ...(data?.referralProgram || {}),
    },
  };
}

function getLocalPublic() {
  return { ...DEFAULT_PUBLIC_SETTINGS, ...(localStore.get("settings_public", {}) || {}) };
}

function getLocalPromo() {
  return mergePromo(localStore.get("settings_promo", {}) || {});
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

export function subscribePromoSettings(callback, isSignedIn = false) {
  if (!isFirebaseConfigured || !db) {
    promoListeners.add(callback);
    callback(getLocalPromo());
    return () => promoListeners.delete(callback);
  }

  if (!isSignedIn) {
    callback(mergePromo());
    return () => {};
  }

  return onSnapshot(
    doc(db, "settings", "promotions"),
    (snap) => {
      callback(snap.exists() ? mergePromo(snap.data()) : mergePromo());
    },
    () => callback(mergePromo())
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
    campusPickupEnabled: raw.campusPickupEnabled !== false,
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
  let existing = getLocalPromo();
  if (isFirebaseConfigured && db) {
    try {
      const snap = await getDoc(doc(db, "settings", "promotions"));
      if (snap.exists()) existing = mergePromo(snap.data());
    } catch {
      // Fallback to defaults
    }
  }

  const nextFirstOrderGift = raw.firstOrderGift
    ? {
        enabled: Boolean(raw.firstOrderGift.enabled),
        productId: String(raw.firstOrderGift.productId || "").trim(),
        giftName: String(raw.firstOrderGift.giftName || "").trim().slice(0, 120),
        giftWeight: String(raw.firstOrderGift.giftWeight || "").trim().slice(0, 40),
      }
    : existing.firstOrderGift;

  const nextReferralProgram = raw.referralProgram
    ? {
        enabled: raw.referralProgram.enabled !== false,
        rewardType: raw.referralProgram.rewardType === "fixed" ? "fixed" : "percent",
        rewardValue: clampNumber(raw.referralProgram.rewardValue, 0, 10000, 5),
      }
    : existing.referralProgram;

  const payload = {
    firstOrderGift: nextFirstOrderGift,
    referralProgram: nextReferralProgram,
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
