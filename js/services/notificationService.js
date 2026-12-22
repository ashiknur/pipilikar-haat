import {
  collection,
  onSnapshot,
  query,
  orderBy,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";

function playAlertTone() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.28);
  } catch {
    // Browser autoplay policy may block sound until user interaction
  }
}

export async function requestBrowserNotifications() {
  if (!("Notification" in window)) return "unsupported";
  if (Notification.permission === "granted") return "granted";
  return Notification.requestPermission();
}

function sendDesktopNotification(title, body) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, {
      body,
      icon: "./assets/images/favicon.png",
    });
  }
}

/**
 * Real-time listener on `active_carts` for the Admin Dashboard.
 * Fires `onNewCartActivity` whenever a logged-in customer adds/updates items in their cart.
 */
export function subscribeActiveCartsForAdmin({ onListUpdate, onNewCartActivity }) {
  if (!isFirebaseConfigured || !db) {
    const map = localStore.get("active_carts", {});
    const list = Object.values(map).sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
    onListUpdate(list);
    return () => {};
  }

  let initialLoad = true;
  const q = query(collection(db, "active_carts"), orderBy("updatedAtMs", "desc"));

  return onSnapshot(
    q,
    (snapshot) => {
      const carts = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onListUpdate(carts);

      if (initialLoad) {
        initialLoad = false;
        return;
      }

      snapshot.docChanges().forEach((change) => {
        if (change.type === "added" || change.type === "modified") {
          const data = change.doc.data();
          const customer = data.userName || data.userEmail || "A customer";
          const itemTitle = data.lastAddedItem?.name || `${data.itemCount || 1} item(s)`;
          playAlertTone();
          sendDesktopNotification(
            "New Cart Activity — Pipilikar Haat",
            `${customer} added ${itemTitle} to their cart.`
          );
          if (onNewCartActivity) {
            onNewCartActivity(data);
          }
        }
      });
    },
    (err) => {
      console.error("Active carts listener error:", err);
      onListUpdate([]);
    }
  );
}
