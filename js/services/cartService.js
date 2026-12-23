import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import { getProductPricing } from "../utils/format.js";

const cartListeners = new Set();
let currentUser = null;
let currentProfile = null;
let cartItems = localStore.get("guest_cart", []);

function getLineKey(productId, selectedGift) {
  return `${productId}__${selectedGift?.id || selectedGift?.productId || "none"}`;
}

function normalizeCartItem(item) {
  const selectedGift = item.selectedGift
    ? {
        id: String(item.selectedGift.id || item.selectedGift.productId || "gift"),
        productId: String(item.selectedGift.productId || ""),
        name: String(item.selectedGift.name),
        weightLabel: String(item.selectedGift.weightLabel || ""),
        extraPrice: Number(item.selectedGift.extraPrice || 0),
      }
    : null;
  const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
  const price = unitPrice + (selectedGift ? selectedGift.extraPrice : 0);
  return {
    lineKey: item.lineKey || getLineKey(item.productId, selectedGift),
    productId: item.productId,
    nameBn: item.nameBn,
    nameEn: item.nameEn,
    weightLabel: item.weightLabel,
    weightGrams: item.weightGrams || 0,
    unitPrice,
    selectedGift,
    price,
    qty: Math.max(1, Number(item.qty) || 1),
  };
}

cartItems = (cartItems || []).map(normalizeCartItem);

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
      lineKey: i.lineKey,
      productId: i.productId,
      nameBn: i.nameBn,
      nameEn: i.nameEn,
      weightLabel: i.weightLabel,
      unitPrice: Number(i.unitPrice),
      selectedGift: i.selectedGift || null,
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
    cartItems = (localStore.get("guest_cart", []) || []).map(normalizeCartItem);
    notify();
    return;
  }

  const guestItems = (localStore.get("guest_cart", []) || []).map(normalizeCartItem);
  let cloudItems = [];

  if (!isFirebaseConfigured || !db) {
    cloudItems = (localStore.get(`user_cart_${user.uid}`, []) || []).map(normalizeCartItem);
  } else {
    try {
      const snap = await getDoc(doc(db, "active_carts", user.uid));
      if (snap.exists() && Array.isArray(snap.data().items)) {
        cloudItems = snap.data().items.map(normalizeCartItem);
      }
    } catch {
      cloudItems = [];
    }
  }

  const mergedMap = new Map();
  for (const item of [...cloudItems, ...guestItems]) {
    const existing = mergedMap.get(item.lineKey);
    if (existing) {
      existing.qty += Number(item.qty) || 1;
    } else {
      mergedMap.set(item.lineKey, { ...item });
    }
  }

  cartItems = Array.from(mergedMap.values());
  localStore.remove("guest_cart");
  notify();

  if (cartItems.length > 0) {
    await syncActiveCartToCloud(cartItems[cartItems.length - 1]);
  }
}

export async function addToCart(product, qty = 1, selectedGift = null) {
  const safeQty = Math.max(1, Math.min(99, Number(qty) || 1));
  const { sellingPrice } = getProductPricing(product);
  const cleanGift = selectedGift
    ? {
        id: String(selectedGift.id || selectedGift.productId || "gift"),
        productId: String(selectedGift.productId || ""),
        name: String(selectedGift.name),
        weightLabel: String(selectedGift.weightLabel || ""),
        extraPrice: Math.max(0, Number(selectedGift.extraPrice || 0)),
      }
    : null;
  const lineKey = getLineKey(product.id, cleanGift);
  const effectiveUnitPrice = sellingPrice + (cleanGift ? cleanGift.extraPrice : 0);

  const existing = cartItems.find((i) => i.lineKey === lineKey);
  if (existing) {
    existing.qty = Math.min(product.stock || 99, existing.qty + safeQty);
    existing.unitPrice = sellingPrice;
    existing.price = effectiveUnitPrice;
  } else {
    cartItems.push({
      lineKey,
      productId: product.id,
      nameBn: product.nameBn,
      nameEn: product.nameEn,
      weightLabel: product.weightLabel,
      weightGrams: product.weightGrams,
      unitPrice: sellingPrice,
      selectedGift: cleanGift,
      price: effectiveUnitPrice,
      qty: safeQty,
    });
  }
  notify();
  await syncActiveCartToCloud({ ...product, price: effectiveUnitPrice });
}

export async function updateCartQty(lineKey, delta) {
  const idx = cartItems.findIndex((i) => i.lineKey === lineKey);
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

export async function removeFromCart(lineKey) {
  cartItems = cartItems.filter((i) => i.lineKey !== lineKey);
  notify();
  await syncActiveCartToCloud(null);
}

export async function clearCart() {
  cartItems = [];
  localStore.remove("guest_cart");
  notify();
  await syncActiveCartToCloud(null);
}
