import { BRAND, DELIVERY_ZONES } from "../config/brand.js";
import { escapeHtml } from "../utils/sanitize.js";
import { buildWhatsAppUrl, formatBDT } from "../utils/format.js";
import { getCartSubtotal, updateCartQty, removeFromCart, clearCart } from "../services/cartService.js";
import { evaluateUserDiscount } from "../services/discountService.js";
import { evaluateFirstOrderGift } from "../services/giftService.js";
import { getEnabledPaymentMethods, PaymentGatewayRegistry } from "../services/paymentService.js";
import { placeOrder } from "../services/orderService.js";
import { logVisitorActivity } from "../services/analyticsService.js";
import { showToast } from "./toast.js";

export function renderCartDrawer(state, { onOpenCheckout }) {
  const body = document.getElementById("cartDrawerBody");
  const footer = document.getElementById("cartDrawerFooter");
  const badge = document.getElementById("cartCountBadge");
  if (!body || !footer) return;

  const items = state.cart || [];
  const totalCount = items.reduce((s, i) => s + Number(i.qty), 0);
  if (badge) badge.textContent = String(totalCount);

  if (items.length === 0) {
    body.innerHTML = `
      <div style="text-align:center; padding:3rem 1rem; color:var(--text-secondary);">
        <div style="font-size:2.4rem; margin-bottom:0.5rem;">🛒</div>
        <p style="font-weight:700;">Your cart is empty</p>
        <p style="font-size:0.86rem; margin-top:0.25rem;">Add honey, pickles, jellies, or semai to get started.</p>
      </div>`;
    footer.innerHTML = "";
    return;
  }

  const subtotal = getCartSubtotal(items);
  const discount = evaluateUserDiscount(state.user, subtotal, state.discountRules);
  const gift = evaluateFirstOrderGift(state.user, state.profile, state.promoSettings, state.products);
  const netSubtotal = Math.max(0, subtotal - (discount?.amount || 0));

  body.innerHTML = items
    .map(
      (item) => `
      <div class="cart-item">
        <div class="cart-item-info">
          <div class="cart-item-title">${escapeHtml(item.nameBn)}</div>
          <div class="cart-item-meta">${escapeHtml(item.weightLabel)} &bull; ${formatBDT(item.unitPrice ?? item.price)} each</div>
          ${
            item.selectedGift
              ? `<div class="cart-item-gift">🎁 Gift: ${escapeHtml(item.selectedGift.name)}${item.selectedGift.weightLabel ? ` (${escapeHtml(item.selectedGift.weightLabel)})` : ""} (+${formatBDT(item.selectedGift.extraPrice)})</div>`
              : ""
          }
          <div class="qty-control">
            <button type="button" data-qty-dec="${escapeHtml(item.lineKey)}" aria-label="Decrease quantity">&minus;</button>
            <span>${item.qty}</span>
            <button type="button" data-qty-inc="${escapeHtml(item.lineKey)}" aria-label="Increase quantity">+</button>
          </div>
        </div>
        <div style="text-align:right; display:flex; flex-direction:column; justify-content:space-between; align-items:flex-end;">
          <strong>${formatBDT(item.price * item.qty)}</strong>
          <button type="button" data-remove-item="${escapeHtml(item.lineKey)}" style="font-size:0.78rem; color:var(--danger-600); font-weight:600;">Remove</button>
        </div>
      </div>`
    )
    .join("");

  const waCartLines = [
    `Assalamu Alaikum! I have these items in my ${BRAND.nameEn} cart and want to ask before ordering:`,
    ...items.map((i) => {
      const g = i.selectedGift ? ` + Gift: ${i.selectedGift.name} (+${formatBDT(i.selectedGift.extraPrice)})` : "";
      return `- ${i.nameBn} (${i.weightLabel})${g} x ${i.qty} = ${formatBDT(i.price * i.qty)}`;
    }),
    `Subtotal: ${formatBDT(netSubtotal)}`,
  ];

  footer.innerHTML = `
    ${
      gift
        ? `<div class="gift-box">
             <strong>Complimentary Item Included:</strong> ${escapeHtml(gift.nameBn)} ${gift.weightLabel ? `(${escapeHtml(gift.weightLabel)})` : ""} — Free
           </div>`
        : ""
    }
    <div class="summary-row">
      <span>Subtotal</span>
      <span>${formatBDT(subtotal)}</span>
    </div>
    ${
      discount
        ? `<div class="summary-row savings">
             <span>${escapeHtml(discount.label)}</span>
             <span>-${formatBDT(discount.amount)}</span>
           </div>`
        : ""
    }
    <div class="summary-row total">
      <span>Estimated Total</span>
      <span>${formatBDT(netSubtotal)}</span>
    </div>
    <div style="display:grid; gap:0.55rem; margin-top:0.85rem;">
      <button id="proceedCheckoutBtn" type="button" class="btn btn-primary btn-block">Proceed to Checkout</button>
      <a href="${escapeHtml(buildWhatsAppUrl(BRAND.whatsappNumber, waCartLines.join("\n")))}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-block">
        💬 Contact on WhatsApp First
      </a>
    </div>`;

  body.querySelectorAll("[data-qty-inc]").forEach((btn) =>
    btn.addEventListener("click", () => updateCartQty(btn.dataset.qtyInc, 1))
  );
  body.querySelectorAll("[data-qty-dec]").forEach((btn) =>
    btn.addEventListener("click", () => updateCartQty(btn.dataset.qtyDec, -1))
  );
  body.querySelectorAll("[data-remove-item]").forEach((btn) =>
    btn.addEventListener("click", () => removeFromCart(btn.dataset.removeItem))
  );
  document.getElementById("proceedCheckoutBtn")?.addEventListener("click", onOpenCheckout);
}

export function openCheckoutModal(state, { onOrderCompleted }) {
  const backdrop = document.getElementById("checkoutModalBackdrop");
  const body = document.getElementById("checkoutModalBody");
  if (!backdrop || !body) return;

  const items = state.cart || [];
  if (items.length === 0) return;

  logVisitorActivity("Opened Checkout");

  const subtotal = getCartSubtotal(items);
  const discount = evaluateUserDiscount(state.user, subtotal, state.discountRules);
  const gift = evaluateFirstOrderGift(state.user, state.profile, state.promoSettings, state.products);
  const paymentMethods = getEnabledPaymentMethods(state.publicSettings);
  const feeInside = Number(state.publicSettings?.deliveryFeeInside ?? 60);
  const feeOutside = Number(state.publicSettings?.deliveryFeeOutside ?? 120);
  const campusPickupEnabled = state.publicSettings?.campusPickupEnabled !== false;

  let selectedZone =
    state.profile?.defaultZone &&
    (state.profile.defaultZone !== "campus_pickup" || campusPickupEnabled)
      ? state.profile.defaultZone
      : campusPickupEnabled
        ? "campus_pickup"
        : "inside";

  const getFeeForZone = (zone) => {
    if (zone === "campus_pickup") return 0;
    if (zone === "inside") return feeInside;
    return feeOutside;
  };

  const computeTotal = () =>
    Math.max(0, subtotal - (discount?.amount || 0) + getFeeForZone(selectedZone));

  const zoneMeta = DELIVERY_ZONES[selectedZone] || DELIVERY_ZONES.inside;

  body.innerHTML = `
    <form id="checkoutForm">
      <div class="form-row">
        <div class="form-group">
          <label for="shipName">Full Name *</label>
          <input id="shipName" class="input" type="text" required maxlength="80" value="${escapeHtml(state.profile?.displayName || state.user?.displayName || "")}" />
        </div>
        <div class="form-group">
          <label for="shipPhone">Phone / WhatsApp Number *</label>
          <input id="shipPhone" class="input" type="tel" required placeholder="01XXXXXXXXX" maxlength="20" value="${escapeHtml(state.profile?.phone || "")}" />
        </div>
      </div>

      <div class="form-group">
        <label for="shipEmail">Email Address (Optional — for order updates)</label>
        <input id="shipEmail" class="input" type="email" maxlength="120" placeholder="you@example.com" value="${escapeHtml(state.user?.email || state.profile?.email || "")}" />
      </div>

      <div class="form-group">
        <label for="shipZone">Delivery Option *</label>
        <select id="shipZone" class="select">
          ${
            campusPickupEnabled
              ? `<option value="campus_pickup" ${selectedZone === "campus_pickup" ? "selected" : ""}>MBSTU Campus Pickup (Free — ${formatBDT(0)})</option>`
              : ""
          }
          <option value="inside" ${selectedZone === "inside" ? "selected" : ""}>Inside ${escapeHtml(BRAND.city)} (${formatBDT(feeInside)})</option>
          <option value="outside" ${selectedZone === "outside" ? "selected" : ""}>Outside ${escapeHtml(BRAND.city)} — Nationwide (${formatBDT(feeOutside)})</option>
        </select>
      </div>

      <div class="form-group">
        <label id="shipAddressLabel" for="shipAddress">${escapeHtml(zoneMeta.addressLabel)}</label>
        <textarea id="shipAddress" class="textarea" required maxlength="300" placeholder="${escapeHtml(zoneMeta.addressPlaceholder)}">${escapeHtml(state.profile?.address || "")}</textarea>
      </div>

      <div class="form-group">
        <label for="shipNote">Delivery Note (Optional)</label>
        <input id="shipNote" class="input" type="text" maxlength="200" placeholder="Any instruction for delivery or pickup time" />
      </div>

      <div class="form-group">
        <label>Payment Method</label>
        <div class="payment-options">
          ${paymentMethods
            .map(
              (pm, idx) => `
              <label class="payment-option">
                <input type="radio" name="paymentMethod" value="${escapeHtml(pm.id)}" ${idx === 0 ? "checked" : ""} />
                <div>
                  <strong>${escapeHtml(pm.label)}</strong>
                  <small>${escapeHtml(pm.description)}</small>
                </div>
              </label>`
            )
            .join("")}
        </div>
      </div>

      <div style="background:var(--brand-cream); padding:1rem; border-radius:var(--radius-sm); border:1px solid var(--border-light); margin-bottom:1rem;">
        ${
          gift
            ? `<div class="gift-box"><strong>Complimentary Item Included:</strong> ${escapeHtml(gift.nameBn)} ${gift.weightLabel ? `(${escapeHtml(gift.weightLabel)})` : ""} — Free</div>`
            : ""
        }
        <div class="summary-row"><span>Items (${items.reduce((s, i) => s + i.qty, 0)})</span><span>${formatBDT(subtotal)}</span></div>
        ${
          discount
            ? `<div class="summary-row savings"><span>${escapeHtml(discount.label)}</span><span>-${formatBDT(discount.amount)}</span></div>`
            : ""
        }
        <div class="summary-row"><span>Delivery Charge</span><span id="checkoutDeliveryFee">${getFeeForZone(selectedZone) === 0 ? "Free (৳0)" : formatBDT(getFeeForZone(selectedZone))}</span></div>
        <div class="summary-row total"><span>Total Payable</span><span id="checkoutGrandTotal">${formatBDT(computeTotal())}</span></div>
      </div>

      <button id="placeOrderSubmitBtn" type="submit" class="btn btn-primary btn-block">Confirm Order</button>
    </form>`;

  backdrop.classList.remove("hidden");

  const zoneSelect = document.getElementById("shipZone");
  const addrLabel = document.getElementById("shipAddressLabel");
  const addrInput = document.getElementById("shipAddress");

  zoneSelect?.addEventListener("change", (e) => {
    selectedZone = e.target.value;
    const fee = getFeeForZone(selectedZone);
    const meta = DELIVERY_ZONES[selectedZone] || DELIVERY_ZONES.outside;
    if (addrLabel) addrLabel.textContent = meta.addressLabel;
    if (addrInput) addrInput.placeholder = meta.addressPlaceholder;
    document.getElementById("checkoutDeliveryFee").textContent = fee === 0 ? "Free (৳0)" : formatBDT(fee);
    document.getElementById("checkoutGrandTotal").textContent = formatBDT(computeTotal());
  });

  document.getElementById("checkoutForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById("placeOrderSubmitBtn");
    submitBtn.disabled = true;
    submitBtn.textContent = "Placing Order...";

    try {
      const paymentMethod =
        document.querySelector('input[name="paymentMethod"]:checked')?.value || "cod";
      const deliveryFee = getFeeForZone(selectedZone);

      const shipping = {
        name: document.getElementById("shipName").value,
        phone: document.getElementById("shipPhone").value,
        email: document.getElementById("shipEmail")?.value || "",
        address: document.getElementById("shipAddress").value,
        zone: selectedZone,
        note: document.getElementById("shipNote").value,
      };

      const order = await placeOrder({
        user: state.user,
        items,
        shipping,
        paymentMethod,
        discount,
        giftItem: gift,
        deliveryFee,
      });

      logVisitorActivity(`Placed Order: ${order.orderId || order.id}`);

      const gateway = PaymentGatewayRegistry[paymentMethod] || PaymentGatewayRegistry.cod;
      const idToken =
        state.user && typeof state.user.getIdToken === "function"
          ? await state.user.getIdToken()
          : null;

      const paymentResult = await gateway.process(order, {
        workerUrl: state.publicSettings?.paymentWorkerUrl || "",
        idToken,
      });

      await clearCart();
      onOrderCompleted(order);

      body.innerHTML = `
        <div style="text-align:center; padding:1rem 0;">
          <div style="font-size:2.8rem; margin-bottom:0.5rem;">✅</div>
          <h3 style="color:var(--brand-green-900); margin-bottom:0.35rem;">Order Placed Successfully!</h3>
          <p style="font-size:0.92rem; color:var(--text-secondary); margin-bottom:1rem;">
            Order ID: <strong>${escapeHtml(order.orderId || order.id)}</strong> &bull; Total: <strong>${formatBDT(order.total)}</strong>
          </p>
          ${
            order.giftItem
              ? `<div class="gift-box" style="text-align:left;">
                   <strong>Complimentary Item Included:</strong> ${escapeHtml(order.giftItem.nameBn)} (${escapeHtml(order.giftItem.weightLabel)})
                 </div>`
              : ""
          }
          <div style="display:grid; gap:0.6rem; margin-top:1rem;">
            ${
              paymentResult.redirectUrl
                ? `<a href="${escapeHtml(paymentResult.redirectUrl)}" target="_blank" rel="noopener noreferrer" class="btn ${paymentMethod === "whatsapp" ? "btn-whatsapp" : "btn-gold"} btn-block">
                     ${paymentMethod === "whatsapp" ? "💬 Open WhatsApp to Send Order" : "Proceed to Online Payment"}
                   </a>`
                : ""
            }
            ${
              state.user
                ? `<a href="./orders.html" class="btn btn-outline btn-block">📦 View My Orders</a>`
                : ""
            }
            <button id="doneCheckoutBtn" type="button" class="btn btn-primary btn-block">Continue Shopping</button>
          </div>
        </div>`;

      document.getElementById("doneCheckoutBtn")?.addEventListener("click", () => {
        backdrop.classList.add("hidden");
      });

      if (paymentResult.status === "redirect" && paymentResult.redirectUrl) {
        window.location.href = paymentResult.redirectUrl;
      }
    } catch (err) {
      showToast(err.message || "Could not complete order.", "error");
      submitBtn.disabled = false;
      submitBtn.textContent = "Confirm Order";
    }
  });
}
