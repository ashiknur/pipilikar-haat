import { BRAND, DELIVERY_ZONES } from "../config/brand.js";
import { escapeHtml } from "../utils/sanitize.js";
import {
  buildWhatsAppUrl,
  buildEmailUrl,
  buildBulkBccEmailUrl,
  formatBDT,
  formatDateTime,
  getProductPricing,
  getZoneLabel,
  normalizeEmail,
  renderOrderMessageTemplate,
} from "../utils/format.js";
import { updateOrderStatus, updateOrderByAdmin, deleteOrderByAdmin } from "../services/orderService.js";
import { showToast } from "./toast.js";

const QUEUE_STATUSES = ["pending", "confirmed", "shipped"];

const MESSAGE_PRESETS = [
  {
    id: "confirmed",
    label: "Order Confirmed",
    subject: `Order Confirmed — {orderId} | ${BRAND.nameEn}`,
    text: `আসসালামু আলাইকুম {name}! ${BRAND.nameBn}-এ আপনার অর্ডার ({orderId}) কনফার্ম হয়েছে। আইটেম: {items}। মোট বিল: {total}। ধন্যবাদ!`,
  },
  {
    id: "pickup_ready",
    label: "MBSTU Pickup Ready",
    subject: `Ready for MBSTU Campus Pickup — {orderId} | ${BRAND.nameEn}`,
    text: `আসসালামু আলাইকুম {name}! আপনার অর্ডার ({orderId}) MBSTU ক্যাম্পাস পিকআপের জন্য প্রস্তুত। মোট বিল: {total}। সংগ্রহের সময় জানাতে রিপ্লাই দিন। — ${BRAND.nameBn}`,
  },
  {
    id: "shipped",
    label: "Out for Delivery",
    subject: `Out for Delivery — {orderId} | ${BRAND.nameEn}`,
    text: `আসসালামু আলাইকুম {name}! আপনার অর্ডার ({orderId}) ডেলিভারির জন্য পাঠানো হয়েছে ({delivery})। মোট বিল: {total}। ফোন খোলা রাখার অনুরোধ রইলো। — ${BRAND.nameBn}`,
  },
  {
    id: "updated",
    label: "Order / Price Updated",
    subject: `Order Updated — {orderId} | ${BRAND.nameEn}`,
    text: `আসসালামু আলাইকুম {name}! আপনার অনুরোধ অনুযায়ী অর্ডার ({orderId}) আপডেট করা হয়েছে। বর্তমান আইটেম: {items}। নতুন মোট বিল: {total}। — ${BRAND.nameBn}`,
  },
  {
    id: "delivered",
    label: "Delivered Thank You",
    subject: `Thank You for Your Order — {orderId} | ${BRAND.nameEn}`,
    text: `আসসালামু আলাইকুম {name}! ${BRAND.nameBn} থেকে অর্ডার ({orderId}) নেওয়ার জন্য আন্তরিক ধন্যবাদ। আমাদের পণ্যের স্বাদ কেমন লাগলো জানাতে ভুলবেন না!`,
  },
];

let activeOrderQueueFilter = "queue";

function filterOrdersByQueue(orders, filter) {
  if (filter === "all") return orders;
  if (filter === "queue") {
    return orders.filter((o) => QUEUE_STATUSES.includes(o.status || "pending"));
  }
  return orders.filter((o) => (o.status || "pending") === filter);
}

function getOrderEmail(order) {
  return normalizeEmail(order?.userEmail || order?.shipping?.email || "");
}

function getActionModalEls() {
  return {
    backdrop: document.getElementById("adminActionModalBackdrop"),
    titleEl: document.getElementById("adminActionModalTitle"),
    bodyEl: document.getElementById("adminActionModalBody"),
  };
}

export function renderOrdersTab(container, state) {
  const allOrders = state.orders || [];
  const queueOrders = filterOrdersByQueue(allOrders, "queue");
  const filteredOrders = filterOrdersByQueue(allOrders, activeOrderQueueFilter);

  const counts = {
    queue: queueOrders.length,
    pending: allOrders.filter((o) => (o.status || "pending") === "pending").length,
    confirmed: allOrders.filter((o) => o.status === "confirmed").length,
    shipped: allOrders.filter((o) => o.status === "shipped").length,
    delivered: allOrders.filter((o) => o.status === "delivered").length,
    cancelled: allOrders.filter((o) => o.status === "cancelled").length,
    all: allOrders.length,
  };

  const filterChips = [
    { id: "queue", label: `In Queue (${counts.queue})` },
    { id: "pending", label: `Pending (${counts.pending})` },
    { id: "confirmed", label: `Confirmed (${counts.confirmed})` },
    { id: "shipped", label: `Shipped (${counts.shipped})` },
    { id: "delivered", label: `Delivered (${counts.delivered})` },
    { id: "cancelled", label: `Cancelled (${counts.cancelled})` },
    { id: "all", label: `All (${counts.all})` },
  ];

  container.innerHTML = `
    <div class="panel-card">
      <div class="panel-card-header">
        <div>
          <h3>Orders &amp; Queue Messaging (${filteredOrders.length})</h3>
          <small style="color:var(--text-muted);">Edit any customer's products/price after ordering, or message queued customers individually or all at once via WhatsApp &amp; Email.</small>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:0.5rem;">
          <button id="openBulkMessageBtn" type="button" class="btn btn-whatsapp btn-sm" ${counts.queue === 0 && filteredOrders.length === 0 ? "disabled" : ""}>
            📢 Message All (${filteredOrders.length})
          </button>
        </div>
      </div>

      <div class="queue-filter-bar">
        <div class="chip-group">
          ${filterChips
            .map(
              (c) => `
              <button type="button" class="chip ${activeOrderQueueFilter === c.id ? "active" : ""}" data-order-filter="${c.id}">
                ${escapeHtml(c.label)}
              </button>`
            )
            .join("")}
        </div>
      </div>

      ${
        filteredOrders.length === 0
          ? `<p style="color:var(--text-muted); padding:1rem 0;">No orders in this filter.</p>`
          : `<div class="data-table-wrap">
               <table class="data-table">
                 <thead>
                   <tr>
                     <th>Order ID</th>
                     <th>Customer &amp; Delivery</th>
                     <th>Items &amp; Pricing</th>
                     <th>Total</th>
                     <th>Status &amp; Actions</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${filteredOrders
                     .map((o) => {
                       const phone = o.shipping?.phone || "";
                       const email = getOrderEmail(o);
                       const quickMsg = renderOrderMessageTemplate(MESSAGE_PRESETS[0].text, o);
                       const quickSubject = renderOrderMessageTemplate(MESSAGE_PRESETS[0].subject, o);
                       const waHref = phone ? buildWhatsAppUrl(phone, quickMsg) : "";
                       const emailHref = email ? buildEmailUrl(email, quickSubject, quickMsg) : "";

                       return `
                       <tr>
                         <td>
                           <strong>${escapeHtml(o.orderId || o.id)}</strong>
                           ${o.editedByAdmin ? `<div><span class="tag tag-offer" style="font-size:0.68rem; margin-top:2px;">Edited</span></div>` : ""}
                           <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(formatDateTime(o.createdAt || o.createdAtMs))}</div>
                           <div style="font-size:0.78rem; text-transform:uppercase;">${escapeHtml(o.paymentMethod || "cod")}</div>
                         </td>
                         <td>
                           <strong>${escapeHtml(o.shipping?.name || "")}</strong>
                           <div style="font-size:0.82rem;">${escapeHtml(phone || "No phone")}</div>
                           ${email ? `<div style="font-size:0.78rem; color:#1d5bbf;">${escapeHtml(email)}</div>` : ""}
                           <div style="font-size:0.78rem; font-weight:600; color:var(--brand-green-800);">${escapeHtml(o.shipping?.zoneLabel || getZoneLabel(o.shipping?.zone))} (${o.deliveryFee === 0 ? "Free" : formatBDT(o.deliveryFee)})</div>
                           <div style="font-size:0.8rem; color:var(--text-muted); max-width:220px;">${escapeHtml(o.shipping?.address || "")}</div>
                         </td>
                         <td>
                           ${(o.items || [])
                             .map(
                               (i) => `
                               <div style="margin-bottom:0.2rem;">
                                 ${escapeHtml(i.nameBn || i.nameEn)} (${escapeHtml(i.weightLabel || "")}) &times; ${i.qty}
                                 <span style="color:var(--text-muted); font-size:0.78rem;">@ ${formatBDT(i.unitPrice ?? i.price)}</span>
                                 ${
                                   i.selectedGift
                                     ? `<div style="font-size:0.78rem; color:var(--brand-gold-600); padding-left:0.6rem;">🎁 ${escapeHtml(i.selectedGift.name)}${i.selectedGift.weightLabel ? ` (${escapeHtml(i.selectedGift.weightLabel)})` : ""} (+${formatBDT(i.selectedGift.extraPrice)})</div>`
                                     : ""
                                 }
                               </div>`
                             )
                             .join("")}
                           ${o.discount ? `<div style="color:var(--success-600); font-size:0.82rem; font-weight:600; margin-top:0.2rem;">Discount: -${formatBDT(o.discount.amount)} (${escapeHtml(o.discount.label)})</div>` : ""}
                           ${o.referralDiscount && o.referralDiscount.amount > 0 ? `<div style="color:var(--success-600); font-size:0.82rem; font-weight:600; margin-top:0.15rem;">Referral Discount: -${formatBDT(o.referralDiscount.amount)}</div>` : ""}
                           ${o.giftItem ? `<div style="color:var(--brand-gold-600); font-size:0.82rem; font-weight:700; margin-top:0.2rem;">First-Order Gift: ${escapeHtml(o.giftItem.nameBn)} (${escapeHtml(o.giftItem.weightLabel)})</div>` : ""}
                           ${o.adminNote ? `<div style="font-size:0.78rem; color:var(--brand-green-900); background:var(--brand-green-50); padding:0.25rem 0.45rem; border-radius:4px; margin-top:0.3rem;">Note: ${escapeHtml(o.adminNote)}</div>` : ""}
                         </td>
                         <td><strong>${formatBDT(o.total)}</strong></td>
                         <td style="min-width:195px;">
                           <select class="select" data-order-status="${escapeHtml(o.id)}" style="min-width:140px; padding:0.45rem 0.6rem;">
                             ${["pending", "confirmed", "shipped", "delivered", "cancelled"]
                               .map((s) => `<option value="${s}" ${o.status === s ? "selected" : ""}>${s}</option>`)
                               .join("")}
                           </select>
                           <div class="order-action-stack">
                             <button type="button" class="btn btn-outline btn-sm" data-edit-order="${escapeHtml(o.id)}">✏️ Edit</button>
                             <button type="button" class="btn btn-gold btn-sm" data-msg-order="${escapeHtml(o.id)}">✉️ Msg</button>
                             ${
                               waHref
                                 ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm" title="Quick WhatsApp">WA</a>`
                                 : ""
                             }
                             ${
                               emailHref
                                 ? `<a href="${escapeHtml(emailHref)}" class="btn btn-email btn-sm" title="Quick Email">Email</a>`
                                 : ""
                             }
                             <button type="button" class="btn btn-danger btn-sm" data-delete-order="${escapeHtml(o.id)}" title="Delete order (with confirmation)">🗑️ Delete</button>
                           </div>
                         </td>
                       </tr>`;
                     })
                     .join("")}
                 </tbody>
               </table>
             </div>`
      }
    </div>`;

  // Filter chips
  container.querySelectorAll("[data-order-filter]").forEach((btn) =>
    btn.addEventListener("click", () => {
      activeOrderQueueFilter = btn.dataset.orderFilter;
      renderOrdersTab(container, state);
    })
  );

  // Status dropdown
  container.querySelectorAll("[data-order-status]").forEach((sel) =>
    sel.addEventListener("change", async (e) => {
      try {
        await updateOrderStatus(sel.dataset.orderStatus, e.target.value);
        showToast("Order status updated.", "success");
      } catch (err) {
        showToast(err.message || "Update failed.", "error");
      }
    })
  );

  // Edit Order (Products & Price)
  container.querySelectorAll("[data-edit-order]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const order = allOrders.find((o) => o.id === btn.dataset.editOrder);
      if (order) {
        openEditOrderModal(order, state.products, state.publicSettings);
      }
    })
  );

  // Individual Message Modal (WhatsApp + Email)
  container.querySelectorAll("[data-msg-order]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const order = allOrders.find((o) => o.id === btn.dataset.msgOrder);
      if (order) openIndividualMessageModal(order);
    })
  );

  // Cautious Delete Order Modal
  container.querySelectorAll("[data-delete-order]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const order = allOrders.find((o) => o.id === btn.dataset.deleteOrder);
      if (order) {
        openDeleteOrderModal(order, {
          onLocalRefresh: () => {
            state.orders = (state.orders || []).filter((o) => o.id !== order.id);
            renderOrdersTab(container, state);
          },
          onStatusRefresh: (newStatus) => {
            order.status = newStatus;
            renderOrdersTab(container, state);
          },
        });
      }
    })
  );

  // Message All (Queue Broadcast Modal)
  document.getElementById("openBulkMessageBtn")?.addEventListener("click", () => {
    openBulkMessageModal(allOrders, activeOrderQueueFilter);
  });
}

// ==================== EDIT ORDER MODAL (CHANGE PRODUCTS & PRICE AFTER ORDER) ====================

export function openEditOrderModal(order, products = [], publicSettings = null) {
  const { backdrop, titleEl, bodyEl } = getActionModalEls();
  if (!backdrop || !bodyEl) return;

  titleEl.textContent = `Edit Order — ${order.orderId || order.id}`;

  const feeInside = Number(publicSettings?.deliveryFeeInside ?? 60);
  const feeOutside = Number(publicSettings?.deliveryFeeOutside ?? 120);

  let items = (order.items || []).map((i) => ({
    productId: i.productId || "custom",
    nameBn: i.nameBn || i.nameEn || "",
    nameEn: i.nameEn || i.nameBn || "",
    weightLabel: i.weightLabel || "",
    unitPrice: Number(i.unitPrice ?? i.price ?? 0),
    qty: Math.max(1, Number(i.qty || 1)),
    selectedGift: i.selectedGift
      ? {
          id: i.selectedGift.id || i.selectedGift.productId || "custom-gift",
          productId: i.selectedGift.productId || "",
          name: i.selectedGift.name || "",
          weightLabel: i.selectedGift.weightLabel || "",
          extraPrice: Number(i.selectedGift.extraPrice || 0),
        }
      : null,
  }));

  let zone = order.shipping?.zone || "outside";
  let deliveryFee = Number(order.deliveryFee ?? 0);
  let discountAmount = Number(order.discount?.amount || 0);
  let discountLabel = order.discount?.label || "Special Discount";
  let overrideTotal = "";
  let status = order.status || "pending";
  let shipName = order.shipping?.name || "";
  let shipPhone = order.shipping?.phone || "";
  let shipEmail = getOrderEmail(order);
  let shipAddress = order.shipping?.address || "";
  let adminNote = order.adminNote || "";

  function calcTotals() {
    const subtotal = items.reduce((s, i) => {
      const giftExtra = i.selectedGift && i.selectedGift.name.trim() ? Number(i.selectedGift.extraPrice || 0) : 0;
      return s + (Number(i.unitPrice || 0) + giftExtra) * Math.max(1, Number(i.qty || 1));
    }, 0);
    const disc = Math.max(0, Math.min(subtotal, Math.round(Number(discountAmount) || 0)));
    const fee = Math.max(0, Math.round(Number(deliveryFee) || 0));
    const computed = Math.max(0, subtotal - disc + fee);
    const finalTotal =
      overrideTotal !== "" && Number.isFinite(Number(overrideTotal))
        ? Math.max(0, Math.round(Number(overrideTotal)))
        : computed;
    return { subtotal, disc, fee, computed, finalTotal };
  }

  function updateSummaryDom() {
    const t = calcTotals();
    const subEl = document.getElementById("eoSubtotal");
    const discEl = document.getElementById("eoDiscount");
    const feeEl = document.getElementById("eoFee");
    const totEl = document.getElementById("eoGrandTotal");
    if (subEl) subEl.textContent = formatBDT(t.subtotal);
    if (discEl) discEl.textContent = `-${formatBDT(t.disc)}`;
    if (feeEl) feeEl.textContent = t.fee === 0 ? "Free (৳0)" : formatBDT(t.fee);
    if (totEl) totEl.textContent = formatBDT(t.finalTotal);
  }

  function renderItemsList() {
    const wrap = document.getElementById("eoItemsWrap");
    if (!wrap) return;
    if (items.length === 0) {
      wrap.innerHTML = `<p style="color:var(--danger-600); font-size:0.86rem;">Add at least one product before saving.</p>`;
      updateSummaryDom();
      return;
    }

    wrap.innerHTML = items
      .map(
        (item, idx) => `
        <div class="order-edit-item">
          <div class="order-edit-item-grid">
            <div>
              <label style="font-size:0.74rem; color:var(--text-muted); display:block;">Product Name</label>
              <input class="input" type="text" data-eo-name="${idx}" value="${escapeHtml(item.nameBn)}" />
            </div>
            <div>
              <label style="font-size:0.74rem; color:var(--text-muted); display:block;">Weight</label>
              <input class="input" type="text" data-eo-weight="${idx}" value="${escapeHtml(item.weightLabel)}" />
            </div>
            <div>
              <label style="font-size:0.74rem; color:var(--text-muted); display:block;">Unit Price (৳)</label>
              <input class="input" type="number" min="0" data-eo-price="${idx}" value="${item.unitPrice}" />
            </div>
            <div>
              <label style="font-size:0.74rem; color:var(--text-muted); display:block;">Qty</label>
              <input class="input" type="number" min="1" data-eo-qty="${idx}" value="${item.qty}" />
            </div>
            <button type="button" class="btn btn-danger btn-sm" data-eo-del="${idx}" title="Remove item">&times;</button>
          </div>
          <div class="order-edit-gift-row">
            <div>
              <label style="font-size:0.72rem; color:var(--text-muted); display:block;">Optional Gift Add-on Name</label>
              <input class="input" type="text" data-eo-gname="${idx}" placeholder="Leave blank if none" value="${escapeHtml(item.selectedGift?.name || "")}" />
            </div>
            <div>
              <label style="font-size:0.72rem; color:var(--text-muted); display:block;">Gift Extra (৳)</label>
              <input class="input" type="number" min="0" data-eo-gprice="${idx}" value="${item.selectedGift?.extraPrice ?? 0}" />
            </div>
          </div>
        </div>`
      )
      .join("");

    wrap.querySelectorAll("[data-eo-name]").forEach((inp) =>
      inp.addEventListener("input", (e) => {
        const i = Number(inp.dataset.eoName);
        items[i].nameBn = e.target.value;
        items[i].nameEn = e.target.value;
      })
    );
    wrap.querySelectorAll("[data-eo-weight]").forEach((inp) =>
      inp.addEventListener("input", (e) => {
        items[Number(inp.dataset.eoWeight)].weightLabel = e.target.value;
      })
    );
    wrap.querySelectorAll("[data-eo-price]").forEach((inp) =>
      inp.addEventListener("input", (e) => {
        items[Number(inp.dataset.eoPrice)].unitPrice = Number(e.target.value || 0);
        updateSummaryDom();
      })
    );
    wrap.querySelectorAll("[data-eo-qty]").forEach((inp) =>
      inp.addEventListener("input", (e) => {
        items[Number(inp.dataset.eoQty)].qty = Math.max(1, Number(e.target.value || 1));
        updateSummaryDom();
      })
    );
    wrap.querySelectorAll("[data-eo-gname]").forEach((inp) =>
      inp.addEventListener("input", (e) => {
        const i = Number(inp.dataset.eoGname);
        const val = e.target.value;
        if (!val.trim()) {
          items[i].selectedGift = null;
        } else {
          items[i].selectedGift = {
            id: items[i].selectedGift?.id || `gift-${i}`,
            productId: items[i].selectedGift?.productId || "",
            name: val,
            weightLabel: items[i].selectedGift?.weightLabel || "",
            extraPrice: items[i].selectedGift?.extraPrice || 0,
          };
        }
        updateSummaryDom();
      })
    );
    wrap.querySelectorAll("[data-eo-gprice]").forEach((inp) =>
      inp.addEventListener("input", (e) => {
        const i = Number(inp.dataset.eoGprice);
        if (items[i].selectedGift) {
          items[i].selectedGift.extraPrice = Number(e.target.value || 0);
        }
        updateSummaryDom();
      })
    );
    wrap.querySelectorAll("[data-eo-del]").forEach((btn) =>
      btn.addEventListener("click", () => {
        items.splice(Number(btn.dataset.eoDel), 1);
        renderItemsList();
      })
    );

    updateSummaryDom();
  }

  const sortedCatalog = [...products].sort(
    (a, b) =>
      (Number(a.sortOrder) || 9999) - (Number(b.sortOrder) || 9999) ||
      (a.nameEn || a.nameBn || "").localeCompare(b.nameEn || b.nameBn || "") ||
      Number(a.weightGrams || 0) - Number(b.weightGrams || 0)
  );

  bodyEl.innerHTML = `
    <form id="editOrderForm">
      <div class="form-group">
        <label>Ordered Products (Edit name, weight, unit price, quantity, or gift add-on)</label>
        <div id="eoItemsWrap"></div>

        <div style="display:flex; flex-wrap:wrap; gap:0.5rem; margin-top:0.5rem;">
          <select id="eoCatalogSelect" class="select" style="flex:1; min-width:200px;">
            <option value="">-- Add product from catalog --</option>
            ${sortedCatalog
              .map((p) => {
                const { sellingPrice } = getProductPricing(p);
                return `<option value="${escapeHtml(p.id)}">${escapeHtml(p.nameBn)} (${escapeHtml(p.weightLabel)}) — ${formatBDT(sellingPrice)}</option>`;
              })
              .join("")}
          </select>
          <button id="eoAddCatalogBtn" type="button" class="btn btn-outline btn-sm">+ Add Selected</button>
          <button id="eoAddCustomBtn" type="button" class="btn btn-outline btn-sm">+ Custom Item</button>
        </div>
      </div>

      <hr style="border:none; border-top:1px solid var(--border-light); margin:1rem 0;" />

      <div class="form-row">
        <div class="form-group">
          <label for="eoZone">Delivery Option</label>
          <select id="eoZone" class="select">
            <option value="campus_pickup" ${zone === "campus_pickup" ? "selected" : ""}>${escapeHtml(DELIVERY_ZONES.campus_pickup.label)}</option>
            <option value="inside" ${zone === "inside" ? "selected" : ""}>Inside ${escapeHtml(BRAND.city)} (${formatBDT(feeInside)})</option>
            <option value="outside" ${zone === "outside" ? "selected" : ""}>Outside ${escapeHtml(BRAND.city)} (${formatBDT(feeOutside)})</option>
          </select>
        </div>
        <div class="form-group">
          <label for="eoDeliveryFee">Delivery Fee (৳)</label>
          <input id="eoDeliveryFee" class="input" type="number" min="0" value="${deliveryFee}" />
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="eoDiscountAmount">Discount Amount (৳)</label>
          <input id="eoDiscountAmount" class="input" type="number" min="0" value="${discountAmount}" />
        </div>
        <div class="form-group">
          <label for="eoDiscountLabel">Discount Label</label>
          <input id="eoDiscountLabel" class="input" type="text" value="${escapeHtml(discountLabel)}" />
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="eoOverrideTotal">Final Total Override (৳, Optional — leave blank to auto-calculate)</label>
          <input id="eoOverrideTotal" class="input" type="number" min="0" placeholder="Auto-calculated" value="${overrideTotal}" />
        </div>
        <div class="form-group">
          <label for="eoStatus">Order Status</label>
          <select id="eoStatus" class="select">
            ${["pending", "confirmed", "shipped", "delivered", "cancelled"]
              .map((s) => `<option value="${s}" ${status === s ? "selected" : ""}>${s}</option>`)
              .join("")}
          </select>
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="eoShipName">Customer Name</label>
          <input id="eoShipName" class="input" type="text" required value="${escapeHtml(shipName)}" />
        </div>
        <div class="form-group">
          <label for="eoShipPhone">Phone / WhatsApp</label>
          <input id="eoShipPhone" class="input" type="tel" required value="${escapeHtml(shipPhone)}" />
        </div>
      </div>

      <div class="form-group">
        <label for="eoShipEmail">Customer Email (Optional)</label>
        <input id="eoShipEmail" class="input" type="email" placeholder="customer@example.com" value="${escapeHtml(shipEmail)}" />
      </div>

      <div class="form-group">
        <label for="eoShipAddress">Address / Pickup Point</label>
        <input id="eoShipAddress" class="input" type="text" required value="${escapeHtml(shipAddress)}" />
      </div>

      <div class="form-group">
        <label for="eoAdminNote">Note to Customer (Shown on customer's My Orders page, Optional)</label>
        <input id="eoAdminNote" class="input" type="text" maxlength="250" placeholder="e.g., Adjusted price & added 1 extra jar as requested" value="${escapeHtml(adminNote)}" />
      </div>

      <div style="background:var(--brand-cream); padding:0.95rem; border-radius:var(--radius-sm); border:1px solid var(--border-light); margin-bottom:1rem;">
        <div class="summary-row"><span>New Subtotal</span><span id="eoSubtotal">৳0</span></div>
        <div class="summary-row savings"><span>Discount</span><span id="eoDiscount">-৳0</span></div>
        <div class="summary-row"><span>Delivery Fee</span><span id="eoFee">৳0</span></div>
        <div class="summary-row total"><span>Updated Total Payable</span><span id="eoGrandTotal">৳0</span></div>
      </div>

      <div style="display:flex; gap:0.6rem;">
        <button id="eoSaveBtn" type="submit" class="btn btn-primary" style="flex:1;">Save Order Changes</button>
        <button id="eoSaveAndMsgBtn" type="button" class="btn btn-whatsapp">Save &amp; Notify Customer</button>
      </div>
    </form>`;

  renderItemsList();
  backdrop.classList.remove("hidden");

  document.getElementById("eoAddCatalogBtn")?.addEventListener("click", () => {
    const pid = document.getElementById("eoCatalogSelect")?.value;
    const prod = products.find((p) => p.id === pid);
    if (!prod) return;
    const { sellingPrice } = getProductPricing(prod);
    items.push({
      productId: prod.id,
      nameBn: prod.nameBn,
      nameEn: prod.nameEn,
      weightLabel: prod.weightLabel,
      unitPrice: sellingPrice,
      qty: 1,
      selectedGift: null,
    });
    renderItemsList();
  });

  document.getElementById("eoAddCustomBtn")?.addEventListener("click", () => {
    items.push({
      productId: `custom-${Date.now().toString(36)}`,
      nameBn: "Custom Item",
      nameEn: "Custom Item",
      weightLabel: "100g",
      unitPrice: 100,
      qty: 1,
      selectedGift: null,
    });
    renderItemsList();
  });

  document.getElementById("eoZone")?.addEventListener("change", (e) => {
    zone = e.target.value;
    deliveryFee = zone === "campus_pickup" ? 0 : zone === "inside" ? feeInside : feeOutside;
    const feeInp = document.getElementById("eoDeliveryFee");
    if (feeInp) feeInp.value = String(deliveryFee);
    updateSummaryDom();
  });

  document.getElementById("eoDeliveryFee")?.addEventListener("input", (e) => {
    deliveryFee = Number(e.target.value || 0);
    updateSummaryDom();
  });

  document.getElementById("eoDiscountAmount")?.addEventListener("input", (e) => {
    discountAmount = Number(e.target.value || 0);
    updateSummaryDom();
  });

  document.getElementById("eoOverrideTotal")?.addEventListener("input", (e) => {
    overrideTotal = e.target.value.trim();
    updateSummaryDom();
  });

  async function saveChanges(openNotifyAfter = false) {
    const saveBtn = document.getElementById("eoSaveBtn");
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
    }
    try {
      const updated = await updateOrderByAdmin(order.id, {
        items,
        deliveryFee: Number(document.getElementById("eoDeliveryFee").value || 0),
        discountAmount: Number(document.getElementById("eoDiscountAmount").value || 0),
        discountLabel: document.getElementById("eoDiscountLabel").value,
        existingDiscountRuleId: order.discount?.ruleId,
        overrideTotal: document.getElementById("eoOverrideTotal").value.trim(),
        status: document.getElementById("eoStatus").value,
        adminNote: document.getElementById("eoAdminNote").value,
        shipping: {
          name: document.getElementById("eoShipName").value,
          phone: document.getElementById("eoShipPhone").value,
          email: document.getElementById("eoShipEmail").value,
          address: document.getElementById("eoShipAddress").value,
          zone: document.getElementById("eoZone").value,
          note: order.shipping?.note || "",
        },
      });
      showToast(`Order ${order.orderId || order.id} updated.`, "success");
      if (openNotifyAfter) {
        openIndividualMessageModal({ ...order, ...updated }, "updated");
      } else {
        backdrop.classList.add("hidden");
      }
    } catch (err) {
      showToast(err.message || "Could not update order.", "error");
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save Order Changes";
      }
    }
  }

  document.getElementById("editOrderForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    saveChanges(false);
  });

  document.getElementById("eoSaveAndMsgBtn")?.addEventListener("click", () => {
    saveChanges(true);
  });
}

// ==================== INDIVIDUAL CUSTOMER MESSAGE MODAL (WHATSAPP + EMAIL) ====================

export function openIndividualMessageModal(order, presetId = null) {
  const { backdrop, titleEl, bodyEl } = getActionModalEls();
  if (!backdrop || !bodyEl) return;

  const orderId = order.orderId || order.id;
  const name = order.shipping?.name || "Customer";
  const phone = order.shipping?.phone || "";
  const email = getOrderEmail(order);
  const defaultPreset =
    MESSAGE_PRESETS.find((p) => p.id === presetId) ||
    (order.shipping?.zone === "campus_pickup" ? MESSAGE_PRESETS[1] : MESSAGE_PRESETS[0]);

  titleEl.textContent = `Message ${name} (${orderId})`;

  bodyEl.innerHTML = `
    <div style="margin-bottom:0.85rem; padding:0.75rem; border-radius:var(--radius-sm); background:var(--brand-cream); border:1px solid var(--border-light); font-size:0.86rem;">
      <strong>${escapeHtml(name)}</strong> &bull; ${escapeHtml(phone || "No phone")} ${email ? `&bull; <span style="color:#1d5bbf;">${escapeHtml(email)}</span>` : `&bull; <span style="color:var(--text-muted);">No email saved</span>`}
      <div style="color:var(--text-muted); margin-top:0.2rem;">
        Order: <strong>${escapeHtml(orderId)}</strong> &bull; Total: <strong>${formatBDT(order.total)}</strong> &bull; Status: <span class="status-pill status-${escapeHtml(order.status || "pending")}">${escapeHtml(order.status || "pending")}</span>
      </div>
    </div>

    <div class="form-group">
      <label>Quick Message Templates</label>
      <div class="msg-preset-chips">
        ${MESSAGE_PRESETS.map(
          (p) => `<button type="button" class="chip" data-ind-preset="${p.id}">${escapeHtml(p.label)}</button>`
        ).join("")}
      </div>
    </div>

    <div class="form-group">
      <label for="indMsgSubject">Email Subject</label>
      <input id="indMsgSubject" class="input" type="text" value="${escapeHtml(renderOrderMessageTemplate(defaultPreset.subject, order))}" />
    </div>

    <div class="form-group">
      <label for="indMsgText">Message Body (Editable)</label>
      <textarea id="indMsgText" class="textarea" rows="5">${escapeHtml(renderOrderMessageTemplate(defaultPreset.text, order))}</textarea>
    </div>

    <div style="display:grid; grid-template-columns:1fr 1fr auto; gap:0.6rem;">
      <a id="indWaSendBtn" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp ${!phone ? "hidden" : ""}">
        💬 Send on WhatsApp
      </a>
      <a id="indEmailSendBtn" href="#" class="btn btn-email ${!email ? "hidden" : ""}">
        ✉️ Send via Email
      </a>
      <button id="indCopyBtn" type="button" class="btn btn-outline">Copy Text</button>
    </div>
    ${!phone && !email ? `<p style="color:var(--danger-600); font-size:0.84rem; margin-top:0.6rem;">No phone or email saved on this order. Click Edit to add contact details.</p>` : ""}
  `;

  function syncLinks() {
    const subject = document.getElementById("indMsgSubject")?.value || "";
    const text = document.getElementById("indMsgText")?.value || "";
    const waBtn = document.getElementById("indWaSendBtn");
    const emailBtn = document.getElementById("indEmailSendBtn");
    if (waBtn && phone) waBtn.href = buildWhatsAppUrl(phone, text);
    if (emailBtn && email) emailBtn.href = buildEmailUrl(email, subject, text);
  }

  syncLinks();
  backdrop.classList.remove("hidden");

  document.getElementById("indMsgSubject")?.addEventListener("input", syncLinks);
  document.getElementById("indMsgText")?.addEventListener("input", syncLinks);

  bodyEl.querySelectorAll("[data-ind-preset]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const preset = MESSAGE_PRESETS.find((p) => p.id === btn.dataset.indPreset);
      if (preset) {
        document.getElementById("indMsgSubject").value = renderOrderMessageTemplate(preset.subject, order);
        document.getElementById("indMsgText").value = renderOrderMessageTemplate(preset.text, order);
        syncLinks();
      }
    })
  );

  document.getElementById("indCopyBtn")?.addEventListener("click", async () => {
    const text = document.getElementById("indMsgText")?.value || "";
    try {
      await navigator.clipboard.writeText(text);
      showToast("Message copied to clipboard.", "success");
    } catch {
      showToast("Could not copy automatically—select and copy manually.", "info");
    }
  });
}

// ==================== BULK QUEUE MESSAGING MODAL (MESSAGE ALL IN QUEUE — WHATSAPP & EMAIL) ====================

export function openBulkMessageModal(allOrders = [], initialFilter = "queue") {
  const { backdrop, titleEl, bodyEl } = getActionModalEls();
  if (!backdrop || !bodyEl) return;

  let queueFilter = initialFilter || "queue";
  let subjectTemplate = MESSAGE_PRESETS[0].subject;
  let templateText = MESSAGE_PRESETS[0].text;
  const sentIds = new Set();

  titleEl.textContent = "Message All Customers in Queue (WhatsApp / Email)";

  function getTargets() {
    return filterOrdersByQueue(allOrders, queueFilter).filter(
      (o) => Boolean(o.shipping?.phone || getOrderEmail(o))
    );
  }

  function buildGeneric(str) {
    return String(str || "")
      .replace(/\{name\}/gi, "গ্রাহক")
      .replace(/\{orderId\}/gi, "আপনার অর্ডার")
      .replace(/\{items\}/gi, "অর্ডারকৃত পণ্য")
      .replace(/\{total\}/gi, "নির্ধারিত বিল")
      .replace(/\{status\}/gi, "আপডেট")
      .replace(/\{delivery\}/gi, "ডেলিভারি")
      .replace(/\{address\}/gi, "");
  }

  function renderBulkView() {
    const targets = getTargets();
    const waTargets = targets.filter((o) => Boolean(o.shipping?.phone));
    const uniqueEmails = Array.from(new Set(targets.map(getOrderEmail).filter(Boolean)));
    const bulkEmailHref = buildBulkBccEmailUrl(
      uniqueEmails,
      buildGeneric(subjectTemplate),
      buildGeneric(templateText)
    );
    const remainingWaCount = waTargets.filter((o) => !sentIds.has(o.id)).length;

    bodyEl.innerHTML = `
      <div class="form-row">
        <div class="form-group">
          <label for="bulkQueueSelect">Target Order Queue</label>
          <select id="bulkQueueSelect" class="select">
            <option value="queue" ${queueFilter === "queue" ? "selected" : ""}>All Active Queue (Pending + Confirmed + Shipped)</option>
            <option value="pending" ${queueFilter === "pending" ? "selected" : ""}>Pending Orders Only</option>
            <option value="confirmed" ${queueFilter === "confirmed" ? "selected" : ""}>Confirmed Orders Only</option>
            <option value="shipped" ${queueFilter === "shipped" ? "selected" : ""}>Shipped Orders Only</option>
            <option value="all" ${queueFilter === "all" ? "selected" : ""}>All Orders</option>
          </select>
        </div>
        <div class="form-group">
          <label>Quick Presets</label>
          <div class="msg-preset-chips" style="margin-bottom:0;">
            ${MESSAGE_PRESETS.slice(0, 4)
              .map(
                (p) => `<button type="button" class="chip" data-bulk-preset="${p.id}">${escapeHtml(p.label)}</button>`
              )
              .join("")}
          </div>
        </div>
      </div>

      <div class="form-group">
        <label for="bulkSubjectText">Email Subject Template</label>
        <input id="bulkSubjectText" class="input" type="text" value="${escapeHtml(subjectTemplate)}" />
      </div>

      <div class="form-group">
        <label for="bulkTemplateText">Message Template (Personalized automatically for each customer)</label>
        <textarea id="bulkTemplateText" class="textarea" rows="3">${escapeHtml(templateText)}</textarea>
        <div class="placeholder-hint">Placeholders: <code>{name}</code>, <code>{orderId}</code>, <code>{items}</code>, <code>{total}</code>, <code>{status}</code>, <code>{delivery}</code></div>
      </div>

      <div style="display:flex; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.85rem;">
        <button id="bulkNextWaBtn" type="button" class="btn btn-whatsapp btn-sm" ${remainingWaCount === 0 ? "disabled" : ""}>
          💬 Open Next WhatsApp (${remainingWaCount} left)
        </button>
        ${
          bulkEmailHref
            ? `<a id="bulkEmailAllBtn" href="${escapeHtml(bulkEmailHref)}" class="btn btn-email btn-sm">✉️ Email All via BCC (${uniqueEmails.length})</a>`
            : `<button type="button" class="btn btn-email btn-sm" disabled>✉️ Email All (0 emails)</button>`
        }
        <button id="bulkCopyEmailsBtn" type="button" class="btn btn-outline btn-sm" ${uniqueEmails.length === 0 ? "disabled" : ""}>
          📋 Copy All Emails (${uniqueEmails.length})
        </button>
      </div>

      <div style="font-size:0.82rem; font-weight:700; color:var(--brand-green-900);">
        Queue Recipients (${targets.length} total &bull; ${uniqueEmails.length} with email &bull; ${sentIds.size} marked sent)
      </div>

      <div class="msg-queue-list">
        ${
          targets.length === 0
            ? `<p style="color:var(--text-muted); font-size:0.88rem; padding:0.75rem 0;">No customers with phone or email in this queue.</p>`
            : targets
                .map((o) => {
                  const phone = o.shipping?.phone || "";
                  const email = getOrderEmail(o);
                  const personalized = renderOrderMessageTemplate(templateText, o);
                  const personalizedSubj = renderOrderMessageTemplate(subjectTemplate, o);
                  const waUrl = phone ? buildWhatsAppUrl(phone, personalized) : "";
                  const emailUrl = email ? buildEmailUrl(email, personalizedSubj, personalized) : "";
                  const isSent = sentIds.has(o.id);

                  return `
                  <div class="msg-queue-row ${isSent ? "sent" : ""}" data-bulk-order-id="${escapeHtml(o.id)}">
                    <div>
                      <strong>${escapeHtml(o.shipping?.name || "Customer")}</strong>
                      <span class="status-pill status-${escapeHtml(o.status || "pending")}" style="margin-left:0.35rem;">${escapeHtml(o.status || "pending")}</span>
                      <div style="font-size:0.78rem; color:var(--text-muted);">
                        ${escapeHtml(o.orderId || o.id)} &bull; ${escapeHtml(phone || "No phone")} ${email ? `&bull; ${escapeHtml(email)}` : ""} &bull; ${formatBDT(o.total)}
                      </div>
                    </div>
                    <div style="display:flex; gap:0.4rem; align-items:center;">
                      ${
                        waUrl
                          ? `<a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm" data-bulk-wa="${escapeHtml(o.id)}" data-mark-sent="${escapeHtml(o.id)}">
                               ${isSent ? "✓ WA Again" : "WhatsApp"}
                             </a>`
                          : ""
                      }
                      ${
                        emailUrl
                          ? `<a href="${escapeHtml(emailUrl)}" class="btn btn-email btn-sm" data-bulk-email="${escapeHtml(o.id)}" data-mark-sent="${escapeHtml(o.id)}">
                               Email
                             </a>`
                          : `<span style="font-size:0.74rem; color:var(--text-muted);">No email</span>`
                      }
                    </div>
                  </div>`;
                })
                .join("")
        }
      </div>
    `;

    function refreshDynamicLinks() {
      const emailAllEl = document.getElementById("bulkEmailAllBtn");
      if (emailAllEl && uniqueEmails.length > 0) {
        emailAllEl.href = buildBulkBccEmailUrl(
          uniqueEmails,
          buildGeneric(subjectTemplate),
          buildGeneric(templateText)
        );
      }
      targets.forEach((order) => {
        const msg = renderOrderMessageTemplate(templateText, order);
        const subj = renderOrderMessageTemplate(subjectTemplate, order);
        const waLink = bodyEl.querySelector(`a[data-bulk-wa="${CSS.escape(order.id)}"]`);
        const emLink = bodyEl.querySelector(`a[data-bulk-email="${CSS.escape(order.id)}"]`);
        if (waLink && order.shipping?.phone) waLink.href = buildWhatsAppUrl(order.shipping.phone, msg);
        const em = getOrderEmail(order);
        if (emLink && em) emLink.href = buildEmailUrl(em, subj, msg);
      });
    }

    document.getElementById("bulkQueueSelect")?.addEventListener("change", (e) => {
      queueFilter = e.target.value;
      renderBulkView();
    });

    document.getElementById("bulkSubjectText")?.addEventListener("input", (e) => {
      subjectTemplate = e.target.value;
      refreshDynamicLinks();
    });

    document.getElementById("bulkTemplateText")?.addEventListener("input", (e) => {
      templateText = e.target.value;
      refreshDynamicLinks();
    });

    bodyEl.querySelectorAll("[data-bulk-preset]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const preset = MESSAGE_PRESETS.find((p) => p.id === btn.dataset.bulkPreset);
        if (preset) {
          subjectTemplate = preset.subject;
          templateText = preset.text;
          renderBulkView();
        }
      })
    );

    bodyEl.querySelectorAll("[data-mark-sent]").forEach((link) =>
      link.addEventListener("click", () => {
        sentIds.add(link.dataset.markSent);
        setTimeout(renderBulkView, 150);
      })
    );

    document.getElementById("bulkNextWaBtn")?.addEventListener("click", () => {
      const nextOrder = waTargets.find((o) => !sentIds.has(o.id));
      if (!nextOrder) return;
      const personalized = renderOrderMessageTemplate(templateText, nextOrder);
      window.open(buildWhatsAppUrl(nextOrder.shipping.phone, personalized), "_blank", "noopener,noreferrer");
      sentIds.add(nextOrder.id);
      renderBulkView();
    });

    document.getElementById("bulkCopyEmailsBtn")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(uniqueEmails.join(", "));
        showToast(`Copied ${uniqueEmails.length} email address(es).`, "success");
      } catch {
        showToast("Could not copy emails.", "error");
      }
    });
  }

  renderBulkView();
  backdrop.classList.remove("hidden");
}


// ==================== CAUTIOUS DELETE ORDER MODAL ====================

export function openDeleteOrderModal(order, { onLocalRefresh, onStatusRefresh } = {}) {
  const { backdrop, titleEl, bodyEl } = getActionModalEls();
  if (!backdrop || !bodyEl) return;

  const orderId = order.orderId || order.id;
  const customerName = order.shipping?.name || "Customer";
  const phone = order.shipping?.phone || "No phone";
  const email = getOrderEmail(order);
  const currentStatus = order.status || "pending";

  titleEl.textContent = `Delete Order — ${orderId}`;

  bodyEl.innerHTML = `
    <div class="delete-caution-banner">
      <strong>⚠️ Caution: Permanent Order Deletion</strong>
      Deleting this order will permanently remove it from your database and from the customer's <strong>My Orders</strong> history. This action <strong>cannot be undone</strong>.
      <div style="margin-top:0.35rem;">
        Tip: If you only want to cancel the order while keeping sales records, use <strong>Mark as Cancelled Instead</strong> below.
      </div>
    </div>

    <div class="delete-order-summary">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.4rem;">
        <strong>Order ID: ${escapeHtml(orderId)}</strong>
        <span class="status-pill status-${escapeHtml(currentStatus)}">${escapeHtml(currentStatus)}</span>
      </div>
      <div><strong>Customer:</strong> ${escapeHtml(customerName)} (${escapeHtml(phone)}${email ? `, ${escapeHtml(email)}` : ""})</div>
      <div><strong>Placed:</strong> ${escapeHtml(formatDateTime(order.createdAt || order.createdAtMs))}</div>
      <div style="margin-top:0.35rem;">
        <strong>Items:</strong>
        ${(order.items || [])
          .map(
            (i) =>
              `<div>&bull; ${escapeHtml(i.nameBn || i.nameEn)} (${escapeHtml(i.weightLabel || "")}) &times; ${i.qty} — ${formatBDT(i.price * i.qty)}</div>`
          )
          .join("")}
      </div>
      <div style="margin-top:0.4rem; font-weight:700; color:var(--brand-green-900);">
        Total: ${formatBDT(order.total)}
      </div>
    </div>

    <label class="delete-confirm-check">
      <input id="delOrderUnderstandCheck" type="checkbox" />
      <span>I understand this order will be permanently erased and cannot be recovered.</span>
    </label>

    <div class="form-group">
      <label for="delOrderConfirmInput">
        Type the exact Order ID <code>${escapeHtml(orderId)}</code> to unlock permanent deletion:
      </label>
      <input id="delOrderConfirmInput" class="input" type="text" autocomplete="off" placeholder="${escapeHtml(orderId)}" />
    </div>

    <div style="display:flex; flex-wrap:wrap; gap:0.6rem; margin-top:1rem;">
      <button id="delOrderSubmitBtn" type="button" class="btn btn-danger" style="flex:1;" disabled>
        🗑️ Permanently Delete Order
      </button>
      ${
        currentStatus !== "cancelled"
          ? `<button id="delOrderMarkCancelBtn" type="button" class="btn btn-outline">Mark as Cancelled Instead</button>`
          : ""
      }
      <button id="delOrderAbortBtn" type="button" class="btn btn-outline">Keep Order</button>
    </div>
  `;

  backdrop.classList.remove("hidden");

  const checkEl = document.getElementById("delOrderUnderstandCheck");
  const inputEl = document.getElementById("delOrderConfirmInput");
  const delBtn = document.getElementById("delOrderSubmitBtn");

  function syncUnlockState() {
    const typed = (inputEl?.value || "").trim().toUpperCase();
    const expected = String(orderId).trim().toUpperCase();
    const unlocked = Boolean(checkEl?.checked) && typed === expected;
    if (delBtn) delBtn.disabled = !unlocked;
  }

  checkEl?.addEventListener("change", syncUnlockState);
  inputEl?.addEventListener("input", syncUnlockState);

  document.getElementById("delOrderAbortBtn")?.addEventListener("click", () => {
    backdrop.classList.add("hidden");
  });

  document.getElementById("delOrderMarkCancelBtn")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "Updating...";
    try {
      await updateOrderStatus(order.id, "cancelled");
      showToast(`Order ${orderId} marked as cancelled (record kept).`, "success");
      backdrop.classList.add("hidden");
      if (onStatusRefresh) onStatusRefresh("cancelled");
    } catch (err) {
      showToast(err.message || "Could not update order status.", "error");
      btn.disabled = false;
      btn.textContent = "Mark as Cancelled Instead";
    }
  });

  delBtn?.addEventListener("click", async () => {
    delBtn.disabled = true;
    delBtn.textContent = "Deleting...";
    try {
      await deleteOrderByAdmin(order.id);
      showToast(`Order ${orderId} permanently deleted.`, "success");
      backdrop.classList.add("hidden");
      if (onLocalRefresh) onLocalRefresh();
    } catch (err) {
      const msg = String(err?.message || "");
      if (msg.toLowerCase().includes("permission")) {
        showToast(
          "Permission denied: publish the updated firebase/firestore.rules (allow delete: if isAdmin();) in Firebase Console.",
          "error",
          7000
        );
      } else {
        showToast(msg || "Could not delete order.", "error");
      }
      delBtn.disabled = false;
      delBtn.textContent = "🗑️ Permanently Delete Order";
    }
  });
}
