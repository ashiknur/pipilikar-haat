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
import { DEFAULT_PRODUCTS } from "../config/brand.js";
import { formatWeight } from "../utils/format.js";
import { clampNumber, sanitizeUrl } from "../utils/sanitize.js";

const localListeners = new Set();

function getLocalProducts() {
  const saved = localStore.get("products", null);
  if (Array.isArray(saved) && saved.length > 0) return saved;
  localStore.set("products", DEFAULT_PRODUCTS);
  return DEFAULT_PRODUCTS;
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
        callback(DEFAULT_PRODUCTS);
        return;
      }
      const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      callback(list);
    },
    (err) => {
      console.error("Product listener error:", err);
      callback(DEFAULT_PRODUCTS);
    }
  );
}

export async function saveProduct(raw) {
  const weightGrams = clampNumber(raw.weightGrams, 1, 100000, 100);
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
    price: clampNumber(raw.price, 1, 1000000, 100),
    stock: clampNumber(raw.stock, 0, 100000, 0),
    imageUrl: sanitizeUrl(raw.imageUrl || ""),
    description: String(raw.description || "").trim().slice(0, 1000),
    active: raw.active !== false,
  };

  if (!isFirebaseConfigured || !db) {
    const list = getLocalProducts().filter((p) => p.id !== id);
    list.unshift(payload);
    localStore.set("products", list);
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
