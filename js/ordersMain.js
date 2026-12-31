import { BRAND } from "./config/brand.js";
import { subscribeAuth } from "./services/authService.js";
import { subscribeUserOrders } from "./services/orderService.js";
import { initVisitorTracking, attachVisitorIdentity } from "./services/analyticsService.js";
import { escapeHtml } from "./utils/sanitize.js";
import { buildWhatsAppUrl, formatBDT, formatDateTime, getZoneLabel } from "./utils/format.js";
import { openAuthModal } from "./ui/authUI.js";

let unsubOrders = () => {};

function renderOrderProgress(status) {
  if (status === "cancelled") {
    return `<div style="padding:0.5rem 0.75rem; background:var(--danger-100); color:var(--danger-600); border-radius:var(--radius-sm); font-size:0.84rem; font-weight:700; margin:0.75rem 0;">Order Cancelled</div>`;
  }
  const steps = ["pending", "confirmed", "shipped", "delivered"];
  const currentIdx = Math.max(0, steps.indexOf(status || "pending"));
  return `
    <div class="order-progress">
      ${steps
        .map(
          (step, idx) => `
          <div class="progress-step ${idx <= currentIdx ? "done" : ""}">
            ${idx <= currentIdx ? "✓ " : ""}${step.charAt(0).toUpperCase() + step.slice(1)}
          </div>`
        )
        .join("")}
    </div>`;
}

function renderOrdersList(orders, user) {
  const container = document.getElementById("ordersPageContent");
  const subtitle = document.getElementById("ordersSubtitle");
  if (!container) return;

  if (subtitle && user) {
    subtitle.textContent = `Showing ${orders.length} order${orders.length === 1 ? "" : "s"} for ${user.email}`;
  }

  if (orders.length === 0) {
    container.innerHTML = `
      <div class="account-card" style="text-align:center; padding:3rem 1.5rem;">
        <div style="font-size:2.6rem; margin-bottom:0.5rem;">📦</div>
        <h3 style="color:var(--brand-green-900); margin-bottom:0.4rem;">No orders placed yet</h3>
        <p style="color:var(--text-secondary); margin-bottom:1.2rem;">Once you place an order, it will appear here with its live delivery status.</p>
        <a href="./index.html#catalog" class="btn btn-primary">Browse Products</a>
      </div>`;
    return;
  }

  container.innerHTML = orders
    .map((o) => {
      const orderId = o.orderId || o.id;
      const waMsg = `Assalamu Alaikum! I am checking on my ${BRAND.nameEn} order (Order ID: ${orderId}).`;
      const waUrl = buildWhatsAppUrl(BRAND.whatsappNumber, waMsg);

      return `
      <article class="order-card">
        <div class="order-card-head">
          <div>
            <div class="order-id-badge">
              Order ID: ${escapeHtml(orderId)}
              ${o.editedByAdmin ? `<span class="tag tag-offer" style="margin-left:0.4rem; vertical-align:middle;">Updated by Store</span>` : ""}
            </div>
            <div style="font-size:0.82rem; color:var(--text-muted);">
              Placed on ${escapeHtml(formatDateTime(o.createdAt || o.createdAtMs))} &bull; Payment: ${escapeHtml(String(o.paymentMethod || "cod").toUpperCase())}
            </div>
          </div>
          <span class="status-pill status-${escapeHtml(o.status || "pending")}">${escapeHtml(o.status || "pending")}</span>
        </div>

        ${renderOrderProgress(o.status)}

        <div class="order-items-list">
          ${(o.items || [])
            .map(
              (item) => `
              <div class="order-item-row">
                <div>
                  <strong style="font-family:var(--font-bn);">${escapeHtml(item.nameBn)}</strong>
                  <div style="font-size:0.8rem; color:var(--text-muted);">${escapeHtml(item.nameEn || "")} &bull; ${escapeHtml(item.weightLabel)} &times; ${item.qty}</div>
                  ${
                    item.selectedGift
                      ? `<div style="font-size:0.8rem; color:var(--brand-gold-600); font-weight:600;">🎁 Gift Item: ${escapeHtml(item.selectedGift.name)}${item.selectedGift.weightLabel ? ` (${escapeHtml(item.selectedGift.weightLabel)})` : ""} (+${formatBDT(item.selectedGift.extraPrice)})</div>`
                      : ""
                  }
                </div>
                <strong>${formatBDT(Number(item.price) * Number(item.qty))}</strong>
              </div>`
            )
            .join("")}
        </div>

        ${
          o.giftItem
            ? `<div class="gift-box">
                 <strong>Complimentary Gift Included:</strong> ${escapeHtml(o.giftItem.nameBn)} ${o.giftItem.weightLabel ? `(${escapeHtml(o.giftItem.weightLabel)})` : ""} — Free
               </div>`
            : ""
        }

        <div style="font-size:0.85rem; color:var(--text-secondary); margin-bottom:0.85rem; display:grid; gap:0.2rem;">
          <div><strong>Delivery Option:</strong> ${escapeHtml(o.shipping?.zoneLabel || getZoneLabel(o.shipping?.zone))} (${o.deliveryFee === 0 ? "Free" : formatBDT(o.deliveryFee)})</div>
          <div><strong>Recipient:</strong> ${escapeHtml(o.shipping?.name || "")} (${escapeHtml(o.shipping?.phone || "")})</div>
          <div><strong>Address / Pickup:</strong> ${escapeHtml(o.shipping?.address || "")}</div>
          ${o.discount ? `<div style="color:var(--success-600); font-weight:600;"><strong>${escapeHtml(o.discount.label)}:</strong> -${formatBDT(o.discount.amount)}</div>` : ""}
          ${o.referralDiscount && o.referralDiscount.amount > 0 ? `<div style="color:var(--success-600); font-weight:600;"><strong>Referral Discount:</strong> -${formatBDT(o.referralDiscount.amount)}</div>` : ""}
          ${o.adminNote ? `<div style="margin-top:0.35rem; padding:0.5rem 0.7rem; background:var(--brand-green-50); border:1px solid #c3decb; border-radius:6px; color:var(--brand-green-900);"><strong>Store Note:</strong> ${escapeHtml(o.adminNote)}</div>` : ""}
        </div>

        <div class="order-card-foot">
          <div style="font-size:1.12rem; font-weight:800; color:var(--brand-green-900);">
            Total Payable: ${formatBDT(o.total)}
          </div>
          <a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">
            💬 Ask About This Order
          </a>
        </div>
      </article>`;
    })
    .join("");
}

function renderGuestPrompt() {
  const container = document.getElementById("ordersPageContent");
  if (!container) return;
  container.innerHTML = `
    <div class="account-card" style="text-align:center; padding:3rem 1.5rem;">
      <div style="font-size:2.4rem; margin-bottom:0.5rem;">🔐</div>
      <h3 style="color:var(--brand-green-900); margin-bottom:0.4rem;">Sign in to view your orders</h3>
      <p style="color:var(--text-secondary); margin-bottom:1.25rem;">Your order history and live delivery status are linked to your account.</p>
      <button id="ordersSignInBtn" type="button" class="btn btn-primary">Sign In / Create Account</button>
    </div>`;
  document.getElementById("ordersSignInBtn")?.addEventListener("click", () => openAuthModal());
}

function bootOrdersPage() {
  document.getElementById("currentYear").textContent = String(new Date().getFullYear());
  initVisitorTracking("My Orders Page");

  const authBackdrop = document.getElementById("authModalBackdrop");
  document.getElementById("closeAuthModalBtn")?.addEventListener("click", () => authBackdrop?.classList.add("hidden"));
  authBackdrop?.addEventListener("click", (e) => {
    if (e.target === authBackdrop) authBackdrop.classList.add("hidden");
  });

  subscribeAuth(({ user, profile }) => {
    unsubOrders();
    if (!user) {
      renderGuestPrompt();
      return;
    }
    attachVisitorIdentity(user, profile);
    unsubOrders = subscribeUserOrders(
      user.uid,
      (orders) => renderOrdersList(orders, user),
      () => {
        const container = document.getElementById("ordersPageContent");
        if (container) {
          container.innerHTML = `<div class="account-card" style="color:var(--danger-600);">Could not load your orders right now. Please refresh or sign in again.</div>`;
        }
      }
    );
  });
}

bootOrdersPage();
