import {
  collection,
  doc,
  getDocs,
  query,
  where,
  onSnapshot,
  runTransaction,
  updateDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import { getZoneLabel } from "../utils/format.js";

function generateOrderId() {
  const now = new Date();
  const ymd = now.toISOString().slice(2, 10).replace(/-/g, "");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PH-${ymd}-${rand}`;
}

export async function placeOrder({
  user,
  items,
  shipping,
  paymentMethod,
  discount,
  giftItem,
  deliveryFee,
}) {
  if (!items || items.length === 0) {
    throw new Error("Your cart is empty.");
  }

  const orderId = generateOrderId();
  const validZones = ["campus_pickup", "inside", "outside"];
  const zone = validZones.includes(shipping.zone) ? shipping.zone : "outside";
  const finalDeliveryFee = zone === "campus_pickup" ? 0 : Math.max(0, Number(deliveryFee) || 0);

  const subtotal = items.reduce((s, i) => s + Number(i.price) * Number(i.qty), 0);
  const discountAmount = discount ? Math.min(subtotal, Math.round(Number(discount.amount) || 0)) : 0;
  const total = Math.max(0, subtotal - discountAmount + finalDeliveryFee);

  const baseOrder = {
    id: orderId,
    orderId, // Explicitly persisted in Firestore document alongside document ID
    uid: user?.uid || "guest",
    userEmail: user?.email || "",
    items: items.map((i) => ({
      productId: i.productId,
      nameBn: i.nameBn,
      nameEn: i.nameEn,
      weightLabel: i.weightLabel,
      unitPrice: Number(i.unitPrice ?? i.price),
      selectedGift: i.selectedGift
        ? {
            id: String(i.selectedGift.id),
            name: String(i.selectedGift.name),
            extraPrice: Number(i.selectedGift.extraPrice || 0),
          }
        : null,
      price: Number(i.price),
      qty: Number(i.qty),
    })),
    shipping: {
      name: String(shipping.name || "").trim().slice(0, 80),
      phone: String(shipping.phone || "").trim().slice(0, 20),
      address: String(shipping.address || "").trim().slice(0, 300),
      zone,
      zoneLabel: getZoneLabel(zone),
      note: String(shipping.note || "").trim().slice(0, 250),
    },
    subtotal,
    discount: discount
      ? {
          ruleId: discount.ruleId,
          label: discount.label,
          amount: discountAmount,
        }
      : null,
    giftItem: null,
    deliveryFee: finalDeliveryFee,
    total,
    paymentMethod,
    paymentStatus: paymentMethod === "cod" || paymentMethod === "whatsapp" ? "unpaid" : "pending_gateway",
    status: "pending",
    createdAtMs: Date.now(),
  };

  // Local preview mode
  if (!isFirebaseConfigured || !db) {
    let appliedGift = null;
    if (user?.uid) {
      const profile = localStore.get(`user_profile_${user.uid}`, { uid: user.uid, orderCount: 0 });
      if ((profile.orderCount || 0) === 0 && giftItem) {
        appliedGift = giftItem;
      }
      profile.orderCount = (profile.orderCount || 0) + 1;
      profile.phone = baseOrder.shipping.phone;
      profile.address = baseOrder.shipping.address;
      profile.defaultZone = zone;
      localStore.set(`user_profile_${user.uid}`, profile);

      const allCarts = localStore.get("active_carts", {});
      delete allCarts[user.uid];
      localStore.set("active_carts", allCarts);
    }

    const finalOrder = { ...baseOrder, giftItem: appliedGift };
    const orders = localStore.get("orders", []);
    orders.unshift(finalOrder);
    localStore.set("orders", orders);
    return finalOrder;
  }

  // Production Firestore atomic transaction
  const orderRef = doc(db, "orders", orderId);
  const finalOrder = await runTransaction(db, async (tx) => {
    let appliedGift = null;

    if (user?.uid) {
      const userRef = doc(db, "users", user.uid);
      const promoRef = doc(db, "settings", "promotions");
      const [userSnap, promoSnap] = await Promise.all([tx.get(userRef), tx.get(promoRef)]);

      const currentCount = userSnap.exists() ? Number(userSnap.data().orderCount || 0) : 0;
      const giftAllowed =
        promoSnap.exists() && Boolean(promoSnap.data()?.firstOrderGift?.enabled);

      if (currentCount === 0 && giftAllowed && giftItem) {
        appliedGift = {
          productId: giftItem.productId,
          nameBn: giftItem.nameBn,
          nameEn: giftItem.nameEn,
          weightLabel: giftItem.weightLabel || "",
        };
      }

      tx.set(
        userRef,
        {
          uid: user.uid,
          email: (user.email || "").toLowerCase(),
          displayName: baseOrder.shipping.name || user.displayName || "Customer",
          phone: baseOrder.shipping.phone,
          address: baseOrder.shipping.address,
          defaultZone: zone,
          orderCount: currentCount + 1,
          lastOrderId: orderId,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      tx.delete(doc(db, "active_carts", user.uid));
    }

    const docToSave = {
      ...baseOrder,
      giftItem: appliedGift,
      createdAt: serverTimestamp(),
    };
    tx.set(orderRef, docToSave);
    return { ...baseOrder, giftItem: appliedGift };
  });

  return finalOrder;
}

/**
 * Fetches user orders WITHOUT requiring a composite Firestore index
 * (sorts descending by createdAtMs client-side so it never fails with FAILED_PRECONDITION).
 */
export async function getUserOrders(uid) {
  if (!uid) return [];
  if (!isFirebaseConfigured || !db) {
    return localStore
      .get("orders", [])
      .filter((o) => o.uid === uid)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  }
  const q = query(collection(db, "orders"), where("uid", "==", uid));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, orderId: d.data().orderId || d.id, ...d.data() }))
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

/**
 * Live listener for user's own orders on orders.html — updates status in real time
 * with zero composite index requirement.
 */
export function subscribeUserOrders(uid, callback, onError) {
  if (!uid) {
    callback([]);
    return () => {};
  }
  if (!isFirebaseConfigured || !db) {
    const list = localStore
      .get("orders", [])
      .filter((o) => o.uid === uid)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    callback(list);
    return () => {};
  }

  const q = query(collection(db, "orders"), where("uid", "==", uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, orderId: d.data().orderId || d.id, ...d.data() }))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      callback(list);
    },
    (err) => {
      console.error("User orders listener error:", err);
      if (onError) onError(err);
      else callback([]);
    }
  );
}

export function subscribeAllOrders(callback) {
  if (!isFirebaseConfigured || !db) {
    const list = localStore
      .get("orders", [])
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    callback(list);
    return () => {};
  }

  return onSnapshot(
    collection(db, "orders"),
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, orderId: d.data().orderId || d.id, ...d.data() }))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      callback(list);
    },
    (err) => {
      console.error("Orders listener error:", err);
      callback([]);
    }
  );
}

export async function updateOrderStatus(orderId, status) {
  const allowed = ["pending", "confirmed", "shipped", "delivered", "cancelled"];
  if (!allowed.includes(status)) return;

  if (!isFirebaseConfigured || !db) {
    const orders = localStore.get("orders", []).map((o) =>
      o.id === orderId ? { ...o, status } : o
    );
    localStore.set("orders", orders);
    return;
  }

  await updateDoc(doc(db, "orders", orderId), {
    status,
    updatedAt: serverTimestamp(),
  });
}
