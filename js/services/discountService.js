import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import { DEFAULT_DISCOUNT_RULES } from "../config/brand.js";
import { clampNumber } from "../utils/sanitize.js";

const localListeners = new Set();

function getLocalRules() {
  const saved = localStore.get("discount_rules", null);
  if (Array.isArray(saved)) return saved;
  localStore.set("discount_rules", DEFAULT_DISCOUNT_RULES);
  return DEFAULT_DISCOUNT_RULES;
}

function notifyLocal() {
  const list = getLocalRules();
  localListeners.forEach((cb) => cb(list));
}

export function subscribeDiscountRules(callback, isSignedIn = false) {
  if (!isFirebaseConfigured || !db) {
    localListeners.add(callback);
    callback(getLocalRules());
    return () => localListeners.delete(callback);
  }

  // Discounts are never fetched for unauthenticated visitors
  if (!isSignedIn) {
    callback([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, "discounts"),
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      callback(list);
    },
    () => callback([])
  );
}

export async function saveDiscountRule(raw) {
  const matchType = raw.matchType === "email" ? "email" : "domain";
  let target = String(raw.target || "").trim().toLowerCase();
  if (matchType === "domain" && target && !target.startsWith("@")) {
    target = "@" + target;
  }

  const id =
    (raw.id && String(raw.id).trim()) ||
    `${matchType}-${target.replace(/[^a-z0-9]/g, "-")}-${Date.now().toString(36)}`;

  const payload = {
    id,
    matchType,
    target,
    discountType: raw.discountType === "fixed" ? "fixed" : "percent",
    value:
      raw.discountType === "fixed"
        ? clampNumber(raw.value, 1, 50000, 50)
        : clampNumber(raw.value, 1, 80, 10),
    minOrder: clampNumber(raw.minOrder, 0, 100000, 0),
    label: String(raw.label || "Special Member Discount").trim().slice(0, 60),
    active: raw.active !== false,
  };

  if (!isFirebaseConfigured || !db) {
    const list = getLocalRules().filter((r) => r.id !== id);
    list.unshift(payload);
    localStore.set("discount_rules", list);
    notifyLocal();
    return payload;
  }

  await setDoc(
    doc(db, "discounts", id),
    { ...payload, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return payload;
}

export async function deleteDiscountRule(ruleId) {
  if (!isFirebaseConfigured || !db) {
    const list = getLocalRules().filter((r) => r.id !== ruleId);
    localStore.set("discount_rules", list);
    notifyLocal();
    return;
  }
  await deleteDoc(doc(db, "discounts", ruleId));
}

/**
 * Silently evaluates if a logged-in, email-verified user qualifies for a discount.
 * Never exposes rules or eligibility hints on the public storefront.
 */
export function evaluateUserDiscount(user, subtotal, rules = []) {
  if (!user || !user.email || subtotal <= 0) return null;

  // Security: require verified email so nobody can spoof an institution domain like @mbstu.ac.bd
  if (isFirebaseConfigured && !user.emailVerified) {
    return null;
  }

  const email = user.email.trim().toLowerCase();
  let best = null;

  for (const rule of rules) {
    if (!rule || rule.active === false) continue;
    if (subtotal < (Number(rule.minOrder) || 0)) continue;

    const target = String(rule.target || "").trim().toLowerCase();
    if (!target) continue;

    const matches =
      rule.matchType === "email"
        ? email === target
        : email.endsWith(target.startsWith("@") ? target : `@${target}`);

    if (!matches) continue;

    const amount =
      rule.discountType === "fixed"
        ? Math.min(subtotal, Math.round(Number(rule.value) || 0))
        : Math.round((subtotal * (Number(rule.value) || 0)) / 100);

    if (amount > 0 && (!best || amount > best.amount)) {
      best = {
        ruleId: rule.id,
        label: rule.label || "Special Discount",
        discountType: rule.discountType,
        value: Number(rule.value),
        amount,
      };
    }
  }

  return best;
}
