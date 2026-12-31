import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  writeBatch,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import { DEFAULT_PROMO_SETTINGS } from "../config/brand.js";
import { clampNumber } from "../utils/sanitize.js";

const PENDING_REF_KEY = "pending_ref_code";
const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const localUsersListeners = new Set();
const localPurchasesListeners = new Set();

export function normalizeRefCode(raw) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 20);
}

export function generateRandomRefCode(prefix = "PH") {
  let body = "";
  const hasCrypto = typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function";
  if (hasCrypto) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      body += REF_ALPHABET[bytes[i] % REF_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      body += REF_ALPHABET[Math.floor(Math.random() * REF_ALPHABET.length)];
    }
  }
  return `${prefix}-${body}`;
}

export function buildReferralLink(code) {
  const clean = normalizeRefCode(code);
  if (!clean) return "";
  try {
    const url = new URL("./index.html", window.location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("ref", clean);
    return url.toString();
  } catch {
    return `${window.location.origin}/?ref=${encodeURIComponent(clean)}`;
  }
}

export function captureReferralFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("ref") || params.get("refCode") || "";
    const clean = normalizeRefCode(raw);
    if (clean) {
      localStore.set(PENDING_REF_KEY, clean);
      return { code: clean, fromUrl: true };
    }
  } catch {
    // Ignore URL parse errors
  }
  const existing = getPendingReferralCode();
  return { code: existing, fromUrl: false };
}

export function getPendingReferralCode() {
  return normalizeRefCode(localStore.get(PENDING_REF_KEY, ""));
}

export function setPendingReferralCode(code) {
  const clean = normalizeRefCode(code);
  if (clean) localStore.set(PENDING_REF_KEY, clean);
  else localStore.remove(PENDING_REF_KEY);
}

export function clearPendingReferralCode() {
  localStore.remove(PENDING_REF_KEY);
}

function getLocalUsersMap() {
  return localStore.get("all_users_map", {});
}

function saveLocalUsersMap(map) {
  localStore.set("all_users_map", map);
  const list = Object.values(map).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  localUsersListeners.forEach((cb) => cb(list));
}

export function syncLocalUserRecord(profile) {
  if (!profile?.uid) return;
  const map = getLocalUsersMap();
  map[profile.uid] = { ...map[profile.uid], ...profile };
  saveLocalUsersMap(map);
}

function getLocalReferralPurchases() {
  return localStore.get("referral_purchases", []);
}

function saveLocalReferralPurchases(list) {
  localStore.set("referral_purchases", list);
  const sorted = [...list].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  localPurchasesListeners.forEach(({ uid, cb }) => {
    cb(uid ? sorted.filter((item) => item.referrerUid === uid) : sorted);
  });
}

export async function lookupReferralCode(rawCode) {
  const code = normalizeRefCode(rawCode);
  if (!code) return null;

  if (!isFirebaseConfigured || !db) {
    const users = Object.values(getLocalUsersMap());
    const owner = users.find((u) => normalizeRefCode(u.referenceCode) === code);
    if (!owner) return null;
    return {
      code,
      uid: owner.uid,
      ownerName: owner.displayName || owner.email || "Member",
      active: true,
    };
  }

  try {
    const snap = await getDoc(doc(db, "referral_codes", code));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (data.active === false) return null;
    return { code, ...data };
  } catch (err) {
    console.error("Referral lookup error:", err);
    return null;
  }
}

export async function reserveUniqueRefCodeForUser(uid, ownerName = "Member") {
  if (!uid) return "";

  if (!isFirebaseConfigured || !db) {
    const existingCodes = new Set(
      Object.values(getLocalUsersMap())
        .map((u) => normalizeRefCode(u.referenceCode))
        .filter(Boolean)
    );
    let candidate = generateRandomRefCode();
    let tries = 0;
    while (existingCodes.has(candidate) && tries < 10) {
      candidate = generateRandomRefCode();
      tries += 1;
    }
    return candidate;
  }

  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateRandomRefCode();
    const refDoc = doc(db, "referral_codes", candidate);
    const snap = await getDoc(refDoc);
    if (!snap.exists()) {
      await setDoc(refDoc, {
        code: candidate,
        uid,
        ownerName: String(ownerName || "Member").trim().slice(0, 80),
        active: true,
        createdAt: serverTimestamp(),
      });
      return candidate;
    }
  }
  throw new Error("Could not generate a unique reference code. Please try again.");
}

export function getReferralConfig(promoSettings) {
  const base = DEFAULT_PROMO_SETTINGS.referralProgram;
  const cfg = promoSettings?.referralProgram || {};
  return {
    enabled: cfg.enabled !== undefined ? Boolean(cfg.enabled) : base.enabled,
    rewardType: cfg.rewardType === "fixed" ? "fixed" : "percent",
    rewardValue: clampNumber(cfg.rewardValue, 0, 10000, base.rewardValue),
  };
}

export function computeItemReferralDiscount(item, promoSettings) {
  const cfg = getReferralConfig(promoSettings);
  if (!cfg.enabled || cfg.rewardValue <= 0) return 0;
  const qty = Math.max(1, Number(item.qty) || 1);
  const itemTotal = Math.max(0, Number(item.price || 0) * qty);
  if (cfg.rewardType === "fixed") {
    return Math.min(itemTotal, Math.round(cfg.rewardValue * qty));
  }
  return Math.max(1, Math.round((itemTotal * cfg.rewardValue) / 100));
}

export async function recordReferralPurchasesForOrder({
  order,
  buyerUser,
  buyerProfile,
  promoSettings,
}) {
  if (!buyerUser?.uid || !buyerProfile?.referredByUid) return [];
  if (buyerProfile.referredByUid === buyerUser.uid) return [];

  const cfg = getReferralConfig(promoSettings);
  if (!cfg.enabled) return [];

  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) return [];

  const orderId = order.orderId || order.id;
  const nowMs = Date.now();

  const entries = items.map((item, idx) => {
    const qty = Math.max(1, Number(item.qty) || 1);
    const unitPrice = Number(item.price || item.unitPrice || 0);
    const itemTotal = unitPrice * qty;
    const discountAmount = computeItemReferralDiscount(item, promoSettings);

    return {
      id: `${orderId}_item_${idx + 1}`,
      referrerUid: buyerProfile.referredByUid,
      referrerCode: normalizeRefCode(buyerProfile.referredByCode || ""),
      referrerName: String(buyerProfile.referredByName || "Member").slice(0, 80),
      buyerUid: buyerUser.uid,
      buyerName: String(order.shipping?.name || buyerUser.displayName || "Customer").slice(0, 80),
      buyerEmail: String(order.userEmail || buyerUser.email || "").toLowerCase().slice(0, 120),
      orderId,
      productId: String(item.productId || ""),
      productNameBn: String(item.nameBn || item.nameEn || "Product").slice(0, 120),
      productNameEn: String(item.nameEn || item.nameBn || "Product").slice(0, 120),
      weightLabel: String(item.weightLabel || "").slice(0, 40),
      qty,
      unitPrice,
      itemTotal,
      discountAmount,
      status: "available",
      redeemedOrderId: "",
      createdAtMs: nowMs + idx,
      updatedAtMs: nowMs + idx,
    };
  });

  if (!isFirebaseConfigured || !db) {
    const current = getLocalReferralPurchases();
    saveLocalReferralPurchases([...entries, ...current]);
    return entries;
  }

  try {
    const batch = writeBatch(db);
    for (const entry of entries) {
      batch.set(doc(db, "referral_purchases", entry.id), {
        ...entry,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return entries;
  } catch (err) {
    console.error("Failed to record referral purchases:", err);
    return [];
  }
}

export function evaluateReferralDiscount(referralPurchases = [], maxApplicable = 0) {
  const available = (referralPurchases || [])
    .filter((p) => p.status === "available" && Number(p.discountAmount) > 0)
    .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));

  const totalAvailable = available.reduce((sum, p) => sum + Math.round(Number(p.discountAmount) || 0), 0);
  const cap = Math.max(0, Math.round(Number(maxApplicable) || 0));

  if (available.length === 0 || totalAvailable <= 0) {
    return {
      totalAvailable: 0,
      availableCount: 0,
      appliedAmount: 0,
      entryIds: [],
    };
  }

  // Consume oldest available entries up to the order cap
  let running = 0;
  const entryIds = [];
  for (const entry of available) {
    if (running >= cap) break;
    running += Math.round(Number(entry.discountAmount) || 0);
    entryIds.push(entry.id);
  }

  const appliedAmount = Math.min(cap, running);

  return {
    totalAvailable,
    availableCount: available.length,
    appliedAmount,
    entryIds: appliedAmount > 0 ? entryIds : [],
  };
}

export async function markReferralPurchasesRedeemed(entryIds = [], orderId = "") {
  if (!Array.isArray(entryIds) || entryIds.length === 0) return;

  if (!isFirebaseConfigured || !db) {
    const idSet = new Set(entryIds);
    const updated = getLocalReferralPurchases().map((p) =>
      idSet.has(p.id)
        ? { ...p, status: "redeemed", redeemedOrderId: orderId, updatedAtMs: Date.now() }
        : p
    );
    saveLocalReferralPurchases(updated);
    return;
  }

  try {
    const batch = writeBatch(db);
    for (const id of entryIds) {
      batch.update(doc(db, "referral_purchases", id), {
        status: "redeemed",
        redeemedOrderId: orderId,
        updatedAt: serverTimestamp(),
        updatedAtMs: Date.now(),
      });
    }
    await batch.commit();
  } catch (err) {
    console.error("Failed to mark referral purchases redeemed:", err);
  }
}

export function subscribeUserReferralPurchases(uid, callback) {
  if (!uid) {
    callback([]);
    return () => {};
  }

  if (!isFirebaseConfigured || !db) {
    const entry = { uid, cb: callback };
    localPurchasesListeners.add(entry);
    const list = getLocalReferralPurchases()
      .filter((p) => p.referrerUid === uid)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    callback(list);
    return () => localPurchasesListeners.delete(entry);
  }

  const q = query(collection(db, "referral_purchases"), where("referrerUid", "==", uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      callback(list);
    },
    (err) => {
      console.error("User referral purchases listener error:", err);
      callback([]);
    }
  );
}

// ==================== ADMIN REAL-TIME SUBSCRIPTIONS & CRUD ====================

export function subscribeAllUsersForAdmin(callback) {
  if (!isFirebaseConfigured || !db) {
    localUsersListeners.add(callback);
    const list = Object.values(getLocalUsersMap()).sort(
      (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
    );
    callback(list);
    return () => localUsersListeners.delete(callback);
  }

  return onSnapshot(
    collection(db, "users"),
    (snap) => {
      const list = snap.docs
        .map((d) => ({ uid: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      callback(list);
    },
    (err) => {
      console.error("Admin users listener error:", err);
      callback([]);
    }
  );
}

export function subscribeAllReferralPurchasesForAdmin(callback) {
  if (!isFirebaseConfigured || !db) {
    const entry = { uid: null, cb: callback };
    localPurchasesListeners.add(entry);
    const list = [...getLocalReferralPurchases()].sort(
      (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
    );
    callback(list);
    return () => localPurchasesListeners.delete(entry);
  }

  return onSnapshot(
    collection(db, "referral_purchases"),
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      callback(list);
    },
    (err) => {
      console.error("Admin referral purchases listener error:", err);
      callback([]);
    }
  );
}

export async function adminUpdateUserReferenceCode(userRecord, rawNewCode) {
  const uid = userRecord?.uid;
  if (!uid) throw new Error("Missing user ID.");
  const newCode = normalizeRefCode(rawNewCode);
  if (!newCode || newCode.length < 4) {
    throw new Error("Reference code must be at least 4 characters (letters, numbers, or hyphen).");
  }
  const oldCode = normalizeRefCode(userRecord.referenceCode || "");
  if (newCode === oldCode) return newCode;

  if (!isFirebaseConfigured || !db) {
    const map = getLocalUsersMap();
    const conflict = Object.values(map).find(
      (u) => u.uid !== uid && normalizeRefCode(u.referenceCode) === newCode
    );
    if (conflict) throw new Error(`Reference code "${newCode}" is already used by another user.`);
    map[uid] = {
      ...map[uid],
      ...userRecord,
      referenceCode: newCode,
      referenceCodeDeletedByAdmin: false,
      updatedAtMs: Date.now(),
    };
    saveLocalUsersMap(map);
    const prof = localStore.get(`user_profile_${uid}`, null);
    if (prof) {
      localStore.set(`user_profile_${uid}`, {
        ...prof,
        referenceCode: newCode,
        referenceCodeDeletedByAdmin: false,
      });
    }
    return newCode;
  }

  // Check uniqueness in referral_codes
  const targetRef = doc(db, "referral_codes", newCode);
  const existing = await getDoc(targetRef);
  if (existing.exists() && existing.data()?.uid !== uid) {
    throw new Error(`Reference code "${newCode}" is already assigned to another user.`);
  }

  const batch = writeBatch(db);
  if (oldCode && oldCode !== newCode) {
    batch.delete(doc(db, "referral_codes", oldCode));
  }
  batch.set(targetRef, {
    code: newCode,
    uid,
    ownerName: String(userRecord.displayName || userRecord.email || "Member").slice(0, 80),
    active: true,
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, "users", uid),
    {
      referenceCode: newCode,
      referenceCodeDeletedByAdmin: false,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  await batch.commit();
  return newCode;
}

export async function adminDeleteUserReferenceCode(userRecord) {
  const uid = userRecord?.uid;
  if (!uid) throw new Error("Missing user ID.");
  const oldCode = normalizeRefCode(userRecord.referenceCode || "");

  if (!isFirebaseConfigured || !db) {
    const map = getLocalUsersMap();
    if (map[uid]) {
      map[uid] = {
        ...map[uid],
        referenceCode: "",
        referenceCodeDeletedByAdmin: true,
        updatedAtMs: Date.now(),
      };
      saveLocalUsersMap(map);
    }
    const prof = localStore.get(`user_profile_${uid}`, null);
    if (prof) {
      localStore.set(`user_profile_${uid}`, {
        ...prof,
        referenceCode: "",
        referenceCodeDeletedByAdmin: true,
      });
    }
    return true;
  }

  const batch = writeBatch(db);
  if (oldCode) {
    batch.delete(doc(db, "referral_codes", oldCode));
  }
  batch.set(
    doc(db, "users", uid),
    {
      referenceCode: "",
      referenceCodeDeletedByAdmin: true,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  await batch.commit();
  return true;
}

export async function adminSaveReferralPurchase(raw) {
  const allowedStatuses = ["available", "redeemed", "cancelled"];
  const status = allowedStatuses.includes(raw.status) ? raw.status : "available";
  const qty = clampNumber(raw.qty, 1, 999, 1);
  const itemTotal = clampNumber(raw.itemTotal, 0, 10000000, 0);
  const discountAmount = clampNumber(raw.discountAmount, 0, 1000000, 0);
  const id =
    (raw.id && String(raw.id).trim()) ||
    `ref_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const payload = {
    id,
    referrerUid: String(raw.referrerUid || "").trim(),
    referrerCode: normalizeRefCode(raw.referrerCode || ""),
    referrerName: String(raw.referrerName || "Member").trim().slice(0, 80),
    buyerUid: String(raw.buyerUid || "manual").trim(),
    buyerName: String(raw.buyerName || "Customer").trim().slice(0, 80),
    buyerEmail: String(raw.buyerEmail || "").trim().toLowerCase().slice(0, 120),
    orderId: String(raw.orderId || "MANUAL").trim().slice(0, 60),
    productId: String(raw.productId || "manual").trim(),
    productNameBn: String(raw.productNameBn || raw.productNameEn || "Product").trim().slice(0, 120),
    productNameEn: String(raw.productNameEn || raw.productNameBn || "Product").trim().slice(0, 120),
    weightLabel: String(raw.weightLabel || "").trim().slice(0, 40),
    qty,
    unitPrice: qty > 0 ? Math.round(itemTotal / qty) : itemTotal,
    itemTotal,
    discountAmount,
    status,
    redeemedOrderId: status === "redeemed" ? String(raw.redeemedOrderId || "").trim().slice(0, 60) : "",
    createdAtMs: Number(raw.createdAtMs) || Date.now(),
    updatedAtMs: Date.now(),
  };

  if (!payload.referrerUid) {
    throw new Error("Please select a referring user.");
  }

  if (!isFirebaseConfigured || !db) {
    const list = getLocalReferralPurchases().filter((p) => p.id !== id);
    list.unshift(payload);
    saveLocalReferralPurchases(list);
    return payload;
  }

  await setDoc(
    doc(db, "referral_purchases", id),
    { ...payload, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return payload;
}

export async function adminDeleteReferralPurchase(entryId) {
  if (!entryId) throw new Error("Missing referral purchase ID.");

  if (!isFirebaseConfigured || !db) {
    const next = getLocalReferralPurchases().filter((p) => p.id !== entryId);
    saveLocalReferralPurchases(next);
    return true;
  }

  await deleteDoc(doc(db, "referral_purchases", entryId));
  return true;
}

export async function adminClearUserReferralPurchases(referrerUid) {
  if (!referrerUid) throw new Error("Missing user ID.");

  if (!isFirebaseConfigured || !db) {
    const next = getLocalReferralPurchases().filter((p) => p.referrerUid !== referrerUid);
    saveLocalReferralPurchases(next);
    return true;
  }

  const q = query(collection(db, "referral_purchases"), where("referrerUid", "==", referrerUid));
  const snap = await getDocs(q);
  if (snap.empty) return true;

  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return true;
}
