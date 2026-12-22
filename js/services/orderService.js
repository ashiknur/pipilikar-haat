import {
  collection,
  doc,
  getDocs,
  query,
  where,
  orderBy,
  onSnapshot,
  runTransaction,
  updateDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";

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
  const subtotal = items.reduce((s, i) => s + Number(i.price) * Number(i.qty), 0);
  const discountAmount = discount ? Math.min(subtotal, Math.round(Number(discount.amount) || 0)) : 0;
  const total = Math.max(0, subtotal - discountAmount + (Number(deliveryFee) || 0));

  const baseOrder = {
    id: orderId,
    uid: user?.uid || "guest",
    userEmail: user?.email || "",
    items: items.map((i) => ({
      productId: i.productId,
      nameBn: i.nameBn,
      nameEn: i.nameEn,
      weightLabel: i.weightLabel,
      price: Number(i.price),
      qty: Number(i.qty),
    })),
    shipping: {
      name: String(shipping.name || "").trim().slice(0, 80),
      phone: String(shipping.phone || "").trim().slice(0, 20),
      address: String(shipping.address || "").trim().slice(0, 300),
      zone: shipping.zone === "inside" ? "inside" : "outside",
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
    deliveryFee: Number(deliveryFee) || 0,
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

      // Atomic check: only grant gift on true first order AND when admin allows it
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
          orderCount: currentCount + 1,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      // Clear active cart so admin sees customer converted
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

export async function getUserOrders(uid) {
  if (!uid) return [];
  if (!isFirebaseConfigured || !db) {
    return localStore.get("orders", []).filter((o) => o.uid === uid);
  }
  const q = query(
    collection(db, "orders"),
    where("uid", "==", uid),
    orderBy("createdAtMs", "desc")
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export function subscribeAllOrders(callback) {
  if (!isFirebaseConfigured || !db) {
    callback(localStore.get("orders", []));
    return () => {};
  }
  const q = query(collection(db, "orders"), orderBy("createdAtMs", "desc"));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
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
