import { BRAND, CATEGORY_EMOJI, DELIVERY_ZONES } from "../config/brand.js";
import { escapeHtml, sanitizeImageUrl } from "../utils/sanitize.js";
import { buildWhatsAppUrl, formatBDT, getProductImages, getProductPricing } from "../utils/format.js";
import { getCartSubtotal, updateCartQty, removeFromCart, clearCart } from "../services/cartService.js";
import { evaluateUserDiscount } from "../services/discountService.js";
import { evaluateReferralDiscount } from "../services/referralService.js";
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
  const afterMemberDiscount = Math.max(0, subtotal - (discount?.amount || 0));
  const refDiscount = evaluateReferralDiscount(state.referralPurchases || [], afterMemberDiscount);
  const gift = evaluateFirstOrderGift(state.user, state.profile, state.promoSettings, state.products);
  const netSubtotal = Math.max(0, afterMemberDiscount - (refDiscount.appliedAmount || 0));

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
    ${
      refDiscount.appliedAmount > 0
        ? `<div class="summary-row savings">
             <span>Referral Discount (${refDiscount.availableCount} referred item${refDiscount.availableCount === 1 ? "" : "s"})</span>
             <span>-${formatBDT(refDiscount.appliedAmount)}</span>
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
  const afterMemberDiscount = Math.max(0, subtotal - (discount?.amount || 0));
  const refEval = evaluateReferralDiscount(state.referralPurchases || [], afterMemberDiscount);
  let applyReferralCredit = refEval.appliedAmount > 0;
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

  const getActiveRefAmount = () => (applyReferralCredit ? refEval.appliedAmount : 0);
  const computeTotal = () =>
    Math.max(0, subtotal - (discount?.amount || 0) - getActiveRefAmount() + getFeeForZone(selectedZone));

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
        ${
          refEval.appliedAmount > 0
            ? `<label style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; margin:0.45rem 0; padding:0.45rem 0.6rem; background:var(--brand-green-50); border:1px solid #c3decb; border-radius:6px; font-size:0.84rem; color:var(--brand-green-900); cursor:pointer;">
                 <span style="display:flex; align-items:center; gap:0.45rem; font-weight:600;">
                   <input id="applyReferralCreditChk" type="checkbox" checked style="accent-color:var(--brand-green-900);" />
                   Apply Referral Discount (${refEval.entryIds.length} referred item${refEval.entryIds.length === 1 ? "" : "s"})
                 </span>
                 <strong id="checkoutRefDiscVal" style="color:var(--success-600);">-${formatBDT(refEval.appliedAmount)}</strong>
               </label>`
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

  document.getElementById("applyReferralCreditChk")?.addEventListener("change", (e) => {
    applyReferralCredit = Boolean(e.target.checked);
    const valEl = document.getElementById("checkoutRefDiscVal");
    if (valEl) valEl.textContent = applyReferralCredit ? `-${formatBDT(refEval.appliedAmount)}` : formatBDT(0);
    document.getElementById("checkoutGrandTotal").textContent = formatBDT(computeTotal());
  });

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
        buyerProfile: state.profile,
        promoSettings: state.promoSettings,
        items,
        shipping,
        paymentMethod,
        discount,
        referralDiscount:
          applyReferralCredit && refEval.appliedAmount > 0
            ? {
                amount: refEval.appliedAmount,
                entryIds: refEval.entryIds,
                itemCount: refEval.entryIds.length,
              }
            : null,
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


export function openAddedToCartModal(
  product,
  qty,
  selectedGift,
  state,
  { onGoToCart, onProceedCheckout, onContinueShopping }
) {
  const backdrop = document.getElementById("addedToCartModalBackdrop");
  const body = document.getElementById("addedToCartModalBody");
  if (!backdrop || !body) return;

  const items = state.cart || [];
  const totalCount = items.reduce((s, i) => s + Number(i.qty), 0);
  const subtotal = getCartSubtotal(items);
  const { sellingPrice } = getProductPricing(product);
  const lineUnitPrice = sellingPrice + (selectedGift ? Number(selectedGift.extraPrice || 0) : 0);
  const thumb = sanitizeImageUrl(getProductImages(product)[0] || "");
  const catObj = (state.categories || []).find(
    (c) => c.name?.toLowerCase() === String(product.category || "").toLowerCase()
  );
  const emoji = catObj?.emoji || CATEGORY_EMOJI[product.category] || "🌿";

  body.innerHTML = `
    <div class="added-cart-preview">
      <div class="added-cart-thumb">
        ${
          thumb
            ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(product.nameEn || product.nameBn)}" />`
            : `<span aria-hidden="true">${escapeHtml(emoji)}</span>`
        }
      </div>
      <div style="flex:1; min-width:0;">
        <div style="font-family:var(--font-bn); font-weight:700; font-size:1rem; color:var(--text-primary);">
          ${escapeHtml(product.nameBn || product.nameEn)}
        </div>
        <div style="font-size:0.82rem; color:var(--text-muted);">
          ${escapeHtml(product.weightLabel || "")} &bull; Qty: ${Number(qty) || 1} &bull; <strong>${formatBDT(lineUnitPrice * (Number(qty) || 1))}</strong>
        </div>
        ${
          selectedGift
            ? `<div class="cart-item-gift">🎁 Gift: ${escapeHtml(selectedGift.name)}${selectedGift.weightLabel ? ` (${escapeHtml(selectedGift.weightLabel)})` : ""} (+${formatBDT(selectedGift.extraPrice)})</div>`
            : ""
        }
      </div>
    </div>

    <div class="added-cart-summary-bar">
      <span>Cart: ${totalCount} item${totalCount === 1 ? "" : "s"}</span>
      <span>Subtotal: ${formatBDT(subtotal)}</span>
    </div>

    <div class="added-cart-actions">
      <button id="addedGoToCartBtn" type="button" class="btn btn-primary btn-block">
        🛒 Go to Cart for Checkout
      </button>
      <button id="addedBuyMoreBtn" type="button" class="btn btn-outline btn-block">
        🛍️ Buy More Products
      </button>
      <button id="addedDirectCheckoutBtn" type="button" class="added-cart-link">
        Proceed directly to Checkout &rarr;
      </button>
    </div>
  `;

  backdrop.classList.remove("hidden");

  document.getElementById("addedGoToCartBtn")?.addEventListener("click", () => {
    backdrop.classList.add("hidden");
    if (onGoToCart) onGoToCart();
  });

  document.getElementById("addedBuyMoreBtn")?.addEventListener("click", () => {
    backdrop.classList.add("hidden");
    if (onContinueShopping) onContinueShopping();
  });

  document.getElementById("addedDirectCheckoutBtn")?.addEventListener("click", () => {
    backdrop.classList.add("hidden");
    if (onProceedCheckout) onProceedCheckout();
  });
}

export function openExitReminderModal(
  state,
  { onGoToCart, onProceedCheckout, onContinueShopping, onLeaveAnyway }
) {
  const backdrop = document.getElementById("exitCartModalBackdrop");
  const body = document.getElementById("exitCartModalBody");
  if (!backdrop || !body) return;

  const items = state.cart || [];
  if (items.length === 0) return;

  const totalCount = items.reduce((s, i) => s + Number(i.qty), 0);
  const subtotal = getCartSubtotal(items);
  const discount = evaluateUserDiscount(state.user, subtotal, state.discountRules);
  const netSubtotal = Math.max(0, subtotal - (discount?.amount || 0));

  const waLines = [
    `Assalamu Alaikum! I have items in my ${BRAND.nameEn} cart and had a quick question before ordering:`,
    ...items.map((i) => {
      const g = i.selectedGift ? ` + Gift: ${i.selectedGift.name}` : "";
      return `- ${i.nameBn} (${i.weightLabel})${g} x ${i.qty} = ${formatBDT(i.price * i.qty)}`;
    }),
    `Estimated Total: ${formatBDT(netSubtotal)}`,
  ];

  const previewItems = items.slice(0, 4);
  const extraCount = items.length - previewItems.length;

  body.innerHTML = `
    <p style="font-family:var(--font-bn); font-size:0.98rem; font-weight:700; color:var(--brand-green-900); margin-bottom:0.25rem;">
      আপনার কার্টে ${totalCount}টি পণ্য রয়েছে — যাওয়ার আগে চেকআউট করতে চান?
    </p>
    <p style="font-size:0.88rem; color:var(--text-secondary);">
      Just a quick reminder before you go — your <strong>${totalCount} item${totalCount === 1 ? "" : "s"}</strong> are ready for checkout. If you're heading out, no worries — we won't ask again.
    </p>

    <div class="exit-cart-list">
      ${previewItems
        .map(
          (i) => `
          <div class="exit-cart-item">
            <div>
              <strong style="font-family:var(--font-bn);">${escapeHtml(i.nameBn)}</strong>
              <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(i.weightLabel)} &times; ${i.qty}</div>
              ${
                i.selectedGift
                  ? `<div style="font-size:0.75rem; color:var(--brand-gold-600); font-weight:600;">🎁 ${escapeHtml(i.selectedGift.name)} (+${formatBDT(i.selectedGift.extraPrice)})</div>`
                  : ""
              }
            </div>
            <strong>${formatBDT(i.price * i.qty)}</strong>
          </div>`
        )
        .join("")}
      ${
        extraCount > 0
          ? `<div style="text-align:center; font-size:0.8rem; color:var(--text-muted);">+ ${extraCount} more item${extraCount === 1 ? "" : "s"} in cart</div>`
          : ""
      }
    </div>

    <div class="added-cart-summary-bar">
      <span>Estimated Total</span>
      <span>${formatBDT(netSubtotal)}</span>
    </div>

    <div class="added-cart-actions">
      <button id="exitCheckoutNowBtn" type="button" class="btn btn-primary btn-block">
        🛒 Go to Cart for Checkout
      </button>
      <button id="exitContinueBtn" type="button" class="btn btn-outline btn-block">
        🛍️ Stay &amp; Keep Browsing
      </button>
      <a href="${escapeHtml(buildWhatsAppUrl(BRAND.whatsappNumber, waLines.join("\n")))}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-block">
        💬 Have a Question? Ask on WhatsApp
      </a>
      <button id="exitLeaveAnywayBtn" type="button" class="exit-leave-link">
        No thanks, I'm leaving for now
      </button>
    </div>
  `;

  backdrop.classList.remove("hidden");

  document.getElementById("exitCheckoutNowBtn")?.addEventListener("click", () => {
    backdrop.classList.add("hidden");
    if (onGoToCart) onGoToCart();
    else if (onProceedCheckout) onProceedCheckout();
  });

  document.getElementById("exitContinueBtn")?.addEventListener("click", () => {
    backdrop.classList.add("hidden");
    if (onContinueShopping) onContinueShopping();
  });

  document.getElementById("exitLeaveAnywayBtn")?.addEventListener("click", () => {
    backdrop.classList.add("hidden");
    if (onLeaveAnyway) onLeaveAnyway();
  });
}
