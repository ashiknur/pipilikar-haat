import {
  collection,
  doc,
  getDocs,
  query,
  where,
  onSnapshot,
  runTransaction,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import { getZoneLabel } from "../utils/format.js";
import {
  recordReferralPurchasesForOrder,
  markReferralPurchasesRedeemed,
} from "./referralService.js";

function generateOrderId() {
  const now = new Date();
  const ymd = now.toISOString().slice(2, 10).replace(/-/g, "");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PH-${ymd}-${rand}`;
}

export async function placeOrder({
  user,
  buyerProfile = null,
  promoSettings = null,
  items,
  shipping,
  paymentMethod,
  discount,
  referralDiscount = null,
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
  const customerEmail = String(user?.email || shipping.email || "").trim().toLowerCase().slice(0, 120);

  const subtotal = items.reduce((s, i) => s + Number(i.price) * Number(i.qty), 0);
  const discountAmount = discount ? Math.min(subtotal, Math.round(Number(discount.amount) || 0)) : 0;
  const remainingAfterDiscount = Math.max(0, subtotal - discountAmount);
  const referralDiscountAmount =
    referralDiscount && Number(referralDiscount.amount) > 0
      ? Math.min(remainingAfterDiscount, Math.round(Number(referralDiscount.amount) || 0))
      : 0;
  const total = Math.max(0, subtotal - discountAmount - referralDiscountAmount + finalDeliveryFee);

  const baseOrder = {
    id: orderId,
    orderId,
    uid: user?.uid || "guest",
    userEmail: customerEmail,
    items: items.map((i) => ({
      productId: i.productId,
      nameBn: i.nameBn,
      nameEn: i.nameEn,
      weightLabel: i.weightLabel,
      unitPrice: Number(i.unitPrice ?? i.price),
      selectedGift: i.selectedGift
        ? {
            id: String(i.selectedGift.id || i.selectedGift.productId || "gift"),
            productId: String(i.selectedGift.productId || ""),
            name: String(i.selectedGift.name),
            weightLabel: String(i.selectedGift.weightLabel || ""),
            extraPrice: Number(i.selectedGift.extraPrice || 0),
          }
        : null,
      price: Number(i.price),
      qty: Number(i.qty),
    })),
    shipping: {
      name: String(shipping.name || "").trim().slice(0, 80),
      phone: String(shipping.phone || "").trim().slice(0, 20),
      email: customerEmail,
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
    referralDiscount:
      referralDiscountAmount > 0
        ? {
            amount: referralDiscountAmount,
            itemCount: Number(referralDiscount.itemCount || referralDiscount.entryIds?.length || 1),
            entryIds: Array.isArray(referralDiscount.entryIds) ? referralDiscount.entryIds : [],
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

    if (finalOrder.referralDiscount?.entryIds?.length) {
      await markReferralPurchasesRedeemed(finalOrder.referralDiscount.entryIds, orderId);
    }
    const resolvedProfile =
      buyerProfile || (user?.uid ? localStore.get(`user_profile_${user.uid}`, null) : null);
    await recordReferralPurchasesForOrder({
      order: finalOrder,
      buyerUser: user,
      buyerProfile: resolvedProfile,
      promoSettings,
    });
    return finalOrder;
  }

  const orderRef = doc(db, "orders", orderId);
  let freshBuyerProfile = buyerProfile;
  const finalOrder = await runTransaction(db, async (tx) => {
    let appliedGift = null;

    if (user?.uid) {
      const userRef = doc(db, "users", user.uid);
      const promoRef = doc(db, "settings", "promotions");
      const [userSnap, promoSnap] = await Promise.all([tx.get(userRef), tx.get(promoRef)]);
      if (userSnap.exists()) {
        freshBuyerProfile = { uid: user.uid, ...userSnap.data() };
      }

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
          email: customerEmail,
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

  // Post-order referral reward redemption & referrer crediting (non-blocking)
  if (finalOrder.referralDiscount?.entryIds?.length) {
    await markReferralPurchasesRedeemed(finalOrder.referralDiscount.entryIds, orderId);
  }
  await recordReferralPurchasesForOrder({
    order: finalOrder,
    buyerUser: user,
    buyerProfile: freshBuyerProfile,
    promoSettings,
  });

  return finalOrder;
}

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
    updatedAtMs: Date.now(),
  });
}

/**
 * Allows Admin to modify a placed order's products, quantities, individual item prices,
 * gift add-ons, delivery fee, discount, manual total override, status, email, and note.
 * Reflects immediately on the user's orders.html page.
 */
export async function updateOrderByAdmin(orderId, raw) {
  if (!orderId) throw new Error("Missing Order ID.");
  if (!Array.isArray(raw.items) || raw.items.length === 0) {
    throw new Error("Order must contain at least one product.");
  }

  const allowedStatuses = ["pending", "confirmed", "shipped", "delivered", "cancelled"];
  const status = allowedStatuses.includes(raw.status) ? raw.status : "pending";
  const validZones = ["campus_pickup", "inside", "outside"];
  const zone = validZones.includes(raw.shipping?.zone) ? raw.shipping.zone : "outside";
  const editedEmail = String(raw.shipping?.email ?? raw.userEmail ?? "").trim().toLowerCase().slice(0, 120);

  const cleanItems = raw.items.map((item) => {
    const qty = Math.max(1, Math.min(999, Math.round(Number(item.qty) || 1)));
    const unitPrice = Math.max(0, Math.round(Number(item.unitPrice ?? item.price) || 0));
    const selectedGift =
      item.selectedGift && String(item.selectedGift.name || "").trim()
        ? {
            id: String(item.selectedGift.id || item.selectedGift.productId || "custom-gift"),
            productId: String(item.selectedGift.productId || ""),
            name: String(item.selectedGift.name).trim().slice(0, 120),
            weightLabel: String(item.selectedGift.weightLabel || "").trim().slice(0, 40),
            extraPrice: Math.max(0, Math.round(Number(item.selectedGift.extraPrice) || 0)),
          }
        : null;
    const price = unitPrice + (selectedGift ? selectedGift.extraPrice : 0);

    return {
      productId: String(item.productId || "custom").trim(),
      nameBn: String(item.nameBn || item.nameEn || "Product").trim().slice(0, 120),
      nameEn: String(item.nameEn || item.nameBn || "Product").trim().slice(0, 120),
      weightLabel: String(item.weightLabel || "").trim().slice(0, 40),
      unitPrice,
      selectedGift,
      price,
      qty,
    };
  });

  const subtotal = cleanItems.reduce((sum, i) => sum + i.price * i.qty, 0);
  const deliveryFee = Math.max(0, Math.round(Number(raw.deliveryFee) || 0));
  const discountAmount = Math.max(0, Math.min(subtotal, Math.round(Number(raw.discountAmount) || 0)));
  const discountLabel = String(raw.discountLabel || "Special Discount").trim().slice(0, 60);
  const discount =
    discountAmount > 0
      ? {
          ruleId: raw.existingDiscountRuleId || "admin_adjusted",
          label: discountLabel || "Special Discount",
          amount: discountAmount,
        }
      : null;

  const computedTotal = Math.max(0, subtotal - discountAmount + deliveryFee);
  const hasOverride =
    raw.overrideTotal !== "" &&
    raw.overrideTotal !== null &&
    raw.overrideTotal !== undefined &&
    Number.isFinite(Number(raw.overrideTotal));
  const total = hasOverride ? Math.max(0, Math.round(Number(raw.overrideTotal))) : computedTotal;

  const shipping = {
    name: String(raw.shipping?.name || "").trim().slice(0, 80),
    phone: String(raw.shipping?.phone || "").trim().slice(0, 20),
    email: editedEmail,
    address: String(raw.shipping?.address || "").trim().slice(0, 300),
    zone,
    zoneLabel: getZoneLabel(zone),
    note: String(raw.shipping?.note || "").trim().slice(0, 250),
  };

  const updatePayload = {
    items: cleanItems,
    userEmail: editedEmail,
    shipping,
    subtotal,
    discount,
    deliveryFee,
    total,
    status,
    adminNote: String(raw.adminNote || "").trim().slice(0, 300),
    editedByAdmin: true,
    updatedAtMs: Date.now(),
  };

  if (!isFirebaseConfigured || !db) {
    const orders = localStore.get("orders", []).map((o) =>
      o.id === orderId ? { ...o, ...updatePayload } : o
    );
    localStore.set("orders", orders);
    return { id: orderId, ...updatePayload };
  }

  await updateDoc(doc(db, "orders", orderId), {
    ...updatePayload,
    updatedAt: serverTimestamp(),
  });
  return { id: orderId, ...updatePayload };
}


/**
 * Permanently deletes an order document (Admin only).
 * Requires `allow delete: if isAdmin();` in firebase/firestore.rules.
 */
export async function deleteOrderByAdmin(orderId) {
  if (!orderId) throw new Error("Missing Order ID.");

  if (!isFirebaseConfigured || !db) {
    const orders = localStore.get("orders", []).filter((o) => o.id !== orderId && o.orderId !== orderId);
    localStore.set("orders", orders);
    return true;
  }

  await deleteDoc(doc(db, "orders", orderId));
  return true;
}
