import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import { DEFAULT_PRODUCTS, DEFAULT_CATALOG_VERSION } from "../config/brand.js";
import { formatWeight } from "../utils/format.js";
import { clampNumber, sanitizeImageUrl } from "../utils/sanitize.js";

const localListeners = new Set();

function normalizeProduct(p) {
  const actualPrice = Number(p.actualPrice || p.price || 0);
  const rawOffer =
    p.offerPrice !== null && p.offerPrice !== undefined && p.offerPrice !== ""
      ? Number(p.offerPrice)
      : null;
  const offerPrice = Number.isFinite(rawOffer) && rawOffer > 0 && rawOffer < actualPrice ? rawOffer : null;
  const effectivePrice = offerPrice ?? actualPrice;

  const images = Array.isArray(p.images) && p.images.length > 0
    ? p.images.map(sanitizeImageUrl).filter(Boolean)
    : sanitizeImageUrl(p.imageUrl)
      ? [sanitizeImageUrl(p.imageUrl)]
      : [];

  const giftOptions = Array.isArray(p.giftOptions)
    ? p.giftOptions
        .filter((g) => g && String(g.name || "").trim())
        .map((g, idx) => ({
          id: String(g.id || g.productId || `gift-${idx + 1}`).trim(),
          productId: String(g.productId || "").trim(),
          name: String(g.name).trim().slice(0, 120),
          weightLabel: String(g.weightLabel || "").trim().slice(0, 40),
          extraPrice: clampNumber(g.extraPrice, 0, 100000, 0),
        }))
    : [];

  return {
    ...p,
    actualPrice,
    offerPrice,
    price: effectivePrice,
    images,
    imageUrl: images[0] || "",
    giftOptions,
    sortOrder: Number.isFinite(Number(p.sortOrder)) ? Number(p.sortOrder) : 9999,
  };
}

function getLocalProducts() {
  const savedVersion = localStore.get("catalog_version", 1);
  const saved = localStore.get("products", null);
  if (savedVersion >= DEFAULT_CATALOG_VERSION && Array.isArray(saved) && saved.length > 0) {
    return saved.map(normalizeProduct);
  }
  localStore.set("products", DEFAULT_PRODUCTS);
  localStore.set("catalog_version", DEFAULT_CATALOG_VERSION);
  return DEFAULT_PRODUCTS.map(normalizeProduct);
}

function notifyLocal() {
  const list = getLocalProducts();
  localListeners.forEach((cb) => cb(list));
}

export function subscribeProducts(callback) {
  if (!isFirebaseConfigured || !db) {
    localListeners.add(callback);
    callback(getLocalProducts());
    return () => localListeners.delete(callback);
  }

  return onSnapshot(
    collection(db, "products"),
    (snapshot) => {
      if (snapshot.empty) {
        callback(DEFAULT_PRODUCTS.map(normalizeProduct));
        return;
      }
      const list = snapshot.docs.map((d) => normalizeProduct({ id: d.id, ...d.data() }));
      callback(list);
    },
    (err) => {
      console.error("Product listener error:", err);
      callback(DEFAULT_PRODUCTS.map(normalizeProduct));
    }
  );
}

export async function saveProduct(raw) {
  const weightGrams = clampNumber(raw.weightGrams, 1, 100000, 100);
  const actualPrice = clampNumber(raw.actualPrice ?? raw.price, 1, 1000000, 100);
  const parsedOffer =
    raw.offerPrice !== "" && raw.offerPrice !== null && raw.offerPrice !== undefined
      ? clampNumber(raw.offerPrice, 0, 1000000, 0)
      : null;

  if (parsedOffer !== null && parsedOffer > 0 && parsedOffer >= actualPrice) {
    throw new Error("Offer price must be lower than the actual price.");
  }

  const offerPrice = parsedOffer && parsedOffer > 0 && parsedOffer < actualPrice ? parsedOffer : null;
  const effectivePrice = offerPrice ?? actualPrice;

  const cleanImages = (Array.isArray(raw.images) ? raw.images : [raw.imageUrl])
    .map(sanitizeImageUrl)
    .filter(Boolean)
    .slice(0, 8);

  const cleanGifts = (Array.isArray(raw.giftOptions) ? raw.giftOptions : [])
    .filter((g) => g && String(g.name || "").trim())
    .slice(0, 15)
    .map((g, idx) => ({
      id:
        (g.id && String(g.id).trim()) ||
        (g.productId ? String(g.productId).trim() : `gift-${Date.now().toString(36)}-${idx}`),
      productId: String(g.productId || "").trim(),
      name: String(g.name).trim().slice(0, 120),
      weightLabel: String(g.weightLabel || "").trim().slice(0, 40),
      extraPrice: clampNumber(g.extraPrice, 0, 100000, 0),
    }));

  const id =
    (raw.id && String(raw.id).trim()) ||
    `${String(raw.nameEn || raw.nameBn || "item")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")}-${weightGrams}g-${Date.now().toString(36)}`;

  const payload = {
    id,
    nameBn: String(raw.nameBn || "").trim().slice(0, 120),
    nameEn: String(raw.nameEn || "").trim().slice(0, 120),
    category: String(raw.category || "Other").trim().slice(0, 40),
    weightGrams,
    weightLabel: String(raw.weightLabel || "").trim() || formatWeight(weightGrams),
    actualPrice,
    offerPrice,
    price: effectivePrice,
    stock: clampNumber(raw.stock, 0, 100000, 0),
    images: cleanImages,
    imageUrl: cleanImages[0] || "",
    giftOptions: cleanGifts,
    description: String(raw.description || "").trim().slice(0, 1000),
    sortOrder: Number.isFinite(Number(raw.sortOrder)) ? Number(raw.sortOrder) : 9999,
    active: raw.active !== false,
  };

  if (!isFirebaseConfigured || !db) {
    const list = getLocalProducts().filter((p) => p.id !== id);
    list.unshift(payload);
    localStore.set("products", list);
    localStore.set("catalog_version", DEFAULT_CATALOG_VERSION);
    notifyLocal();
    return payload;
  }

  await setDoc(
    doc(db, "products", id),
    { ...payload, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return payload;
}

export async function deleteProduct(productId) {
  if (!isFirebaseConfigured || !db) {
    const list = getLocalProducts().filter((p) => p.id !== productId);
    localStore.set("products", list);
    notifyLocal();
    return;
  }
  await deleteDoc(doc(db, "products", productId));
}

export async function seedDefaultProducts() {
  if (!isFirebaseConfigured || !db) {
    localStore.set("products", DEFAULT_PRODUCTS);
    localStore.set("catalog_version", DEFAULT_CATALOG_VERSION);
    notifyLocal();
    return DEFAULT_PRODUCTS.length;
  }

  const batch = writeBatch(db);
  for (const item of DEFAULT_PRODUCTS) {
    batch.set(
      doc(db, "products", item.id),
      { ...item, updatedAt: serverTimestamp() },
      { merge: true }
    );
  }
  await batch.commit();
  return DEFAULT_PRODUCTS.length;
}
