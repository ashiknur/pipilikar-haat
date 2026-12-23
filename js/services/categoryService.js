import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import { DEFAULT_CATEGORIES } from "../config/brand.js";

const localListeners = new Set();

function getLocalCategories() {
  const saved = localStore.get("categories", null);
  if (Array.isArray(saved) && saved.length > 0) return saved;
  localStore.set("categories", DEFAULT_CATEGORIES);
  return DEFAULT_CATEGORIES;
}

function notifyLocal() {
  const list = getLocalCategories();
  localListeners.forEach((cb) => cb(list));
}

export function subscribeCategories(callback) {
  if (!isFirebaseConfigured || !db) {
    localListeners.add(callback);
    callback(getLocalCategories());
    return () => localListeners.delete(callback);
  }

  return onSnapshot(
    collection(db, "categories"),
    (snap) => {
      if (snap.empty) {
        callback(DEFAULT_CATEGORIES);
        return;
      }
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
      callback(list);
    },
    () => callback(DEFAULT_CATEGORIES)
  );
}

export async function addCategory({ name, emoji = "🌿" }) {
  const cleanName = String(name || "").trim().slice(0, 40);
  if (!cleanName) throw new Error("Category name is required.");

  const id = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09ff]+/g, "-")
    .replace(/(^-|-$)/g, "") || `cat-${Date.now().toString(36)}`;

  const payload = {
    id,
    name: cleanName,
    emoji: String(emoji || "🌿").trim().slice(0, 4) || "🌿",
  };

  if (!isFirebaseConfigured || !db) {
    const list = getLocalCategories().filter((c) => c.id !== id && c.name.toLowerCase() !== cleanName.toLowerCase());
    list.push(payload);
    localStore.set("categories", list);
    notifyLocal();
    return payload;
  }

  await setDoc(
    doc(db, "categories", id),
    { ...payload, createdAt: serverTimestamp() },
    { merge: true }
  );
  return payload;
}

export async function deleteCategory(categoryId) {
  if (!isFirebaseConfigured || !db) {
    const list = getLocalCategories().filter((c) => c.id !== categoryId);
    localStore.set("categories", list.length ? list : DEFAULT_CATEGORIES);
    notifyLocal();
    return;
  }
  await deleteDoc(doc(db, "categories", categoryId));
}
