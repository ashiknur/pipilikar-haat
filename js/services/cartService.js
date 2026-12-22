import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";

const cartListeners = new Set();
let currentUser = null;
let currentProfile = null;
let cartItems = localStore.get("guest_cart", []);

function notify() {
  const snapshot = cartItems.map((i) => ({ ...i }));
  cartListeners.forEach((cb) => cb(snapshot));
}

export function getCartItems() {
  return cartItems.map((i) => ({ ...i }));
}

export function getCartSubtotal(items = cartItems) {
  return items.reduce((sum, item) => sum + Number(item.price) * Number(item.qty), 0);
}

export function getCartCount(items = cartItems) {
  return items.reduce((sum, item) => sum + Number(item.qty), 0);
}

export function subscribeCart(callback) {
  cartListeners.add(callback);
  callback(getCartItems());
  return () => cartListeners.delete(callback);
}

/**
 * Syncs logged-in user's cart to Firestore `active_carts/{uid}` so the Admin
 * gets notified in real time when someone adds items and can follow up.
 */
async function syncActiveCartToCloud(lastAddedItem = null) {
  if (!currentUser) {
    localStore.set("guest_cart", cartItems);
    return;
  }

  const subtotal = getCartSubtotal(cartItems);
  const itemCount = getCartCount(cartItems);

  const payload = {
    uid: currentUser.uid,
    userName: currentProfile?.displayName || currentUser.displayName || "Customer",
    userEmail: currentUser.email || "",
    userPhone: currentProfile?.phone || "",
    items: cartItems.map((i) => ({
      productId: i.productId,
      nameBn: i.nameBn,
      nameEn: i.nameEn,
      weightLabel: i.weightLabel,
      price: Number(i.price),
      qty: Number(i.qty),
    })),
    itemCount,
    subtotal,
    lastAddedItem: lastAddedItem
      ? {
          name: lastAddedItem.nameBn || lastAddedItem.nameEn,
          weightLabel: lastAddedItem.weightLabel,
          price: Number(lastAddedItem.price),
          at: Date.now(),
        }
      : null,
    updatedAtMs: Date.now(),
  };

  if (!isFirebaseConfigured || !db) {
    const allCarts = localStore.get("active_carts", {});
    if (cartItems.length === 0) {
      delete allCarts[currentUser.uid];
    } else {
      allCarts[currentUser.uid] = payload;
    }
    localStore.set("active_carts", allCarts);
    localStore.set(`user_cart_${currentUser.uid}`, cartItems);
    return;
  }

  const cartRef = doc(db, "active_carts", currentUser.uid);
  if (cartItems.length === 0) {
    await deleteDoc(cartRef).catch(() => {});
  } else {
    await setDoc(
      cartRef,
      { ...payload, updatedAt: serverTimestamp() },
      { merge: true }
    );
  }
}

export async function bindCartToUser(user, profile) {
  currentUser = user;
  currentProfile = profile;

  if (!user) {
    cartItems = localStore.get("guest_cart", []);
    notify();
    return;
  }

  const guestItems = localStore.get("guest_cart", []);
  let cloudItems = [];

  if (!isFirebaseConfigured || !db) {
    cloudItems = localStore.get(`user_cart_${user.uid}`, []);
  } else {
    try {
      const snap = await getDoc(doc(db, "active_carts", user.uid));
      if (snap.exists() && Array.isArray(snap.data().items)) {
        cloudItems = snap.data().items;
      }
    } catch {
      cloudItems = [];
    }
  }

  // Merge guest items with existing cloud cart
  const mergedMap = new Map();
  for (const item of [...cloudItems, ...guestItems]) {
    const existing = mergedMap.get(item.productId);
    if (existing) {
      existing.qty += Number(item.qty) || 1;
    } else {
      mergedMap.set(item.productId, { ...item });
    }
  }

  cartItems = Array.from(mergedMap.values());
  localStore.remove("guest_cart");
  notify();

  if (cartItems.length > 0) {
    await syncActiveCartToCloud(cartItems[cartItems.length - 1]);
  }
}

export async function addToCart(product, qty = 1) {
  const safeQty = Math.max(1, Math.min(99, Number(qty) || 1));
  const existing = cartItems.find((i) => i.productId === product.id);
  if (existing) {
    existing.qty = Math.min(product.stock || 99, existing.qty + safeQty);
    existing.price = Number(product.price);
  } else {
    cartItems.push({
      productId: product.id,
      nameBn: product.nameBn,
      nameEn: product.nameEn,
      weightLabel: product.weightLabel,
      weightGrams: product.weightGrams,
      price: Number(product.price),
      qty: safeQty,
    });
  }
  notify();
  await syncActiveCartToCloud(product);
}

export async function updateCartQty(productId, delta) {
  const idx = cartItems.findIndex((i) => i.productId === productId);
  if (idx === -1) return;
  const nextQty = cartItems[idx].qty + delta;
  if (nextQty <= 0) {
    cartItems.splice(idx, 1);
  } else {
    cartItems[idx].qty = Math.min(99, nextQty);
  }
  notify();
  await syncActiveCartToCloud(null);
}

export async function removeFromCart(productId) {
  cartItems = cartItems.filter((i) => i.productId !== productId);
  notify();
  await syncActiveCartToCloud(null);
}

export async function clearCart() {
  cartItems = [];
  localStore.remove("guest_cart");
  notify();
  await syncActiveCartToCloud(null);
}
