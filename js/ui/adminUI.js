import { BRAND, CATEGORIES } from "../config/brand.js";
import { escapeHtml } from "../utils/sanitize.js";
import { buildWhatsAppUrl, formatBDT, formatDateTime } from "../utils/format.js";
import { saveProduct, deleteProduct } from "../services/productService.js";
import { updateOrderStatus } from "../services/orderService.js";
import { saveDiscountRule, deleteDiscountRule } from "../services/discountService.js";
import { savePublicSettings, savePromoSettings } from "../services/settingsService.js";
import { showToast } from "./toast.js";

const TAB_TITLES = {
  overview: "Dashboard Overview",
  products: "Product Catalog",
  carts: "Active Carts & Customer Leads",
  orders: "Orders Management",
  discounts: "Domain & User Discounts",
  offers: "First-Order Gift, Offer Banner & Payments",
};

export function renderAdminTab(tab, state) {
  const titleEl = document.getElementById("adminTabTitle");
  const container = document.getElementById("adminTabContent");
  if (!container) return;

  if (titleEl) titleEl.textContent = TAB_TITLES[tab] || "Admin Panel";

  // Update sidebar badges
  const cartBadge = document.getElementById("cartAlertBadge");
  if (cartBadge) {
    const count = state.activeCarts.length;
    cartBadge.textContent = String(count);
    cartBadge.classList.toggle("hidden", count === 0);
  }
  const orderBadge = document.getElementById("orderAlertBadge");
  if (orderBadge) {
    const pending = state.orders.filter((o) => o.status === "pending").length;
    orderBadge.textContent = String(pending);
    orderBadge.classList.toggle("hidden", pending === 0);
  }

  switch (tab) {
    case "products":
      renderProductsTab(container, state);
      break;
    case "carts":
      renderCartsTab(container, state);
      break;
    case "orders":
      renderOrdersTab(container, state);
      break;
    case "discounts":
      renderDiscountsTab(container, state);
      break;
    case "offers":
      renderOffersAndSettingsTab(container, state);
      break;
    default:
      renderOverviewTab(container, state);
  }
}

function renderOverviewTab(container, state) {
  const totalRevenue = state.orders
    .filter((o) => o.status !== "cancelled")
    .reduce((s, o) => s + Number(o.total || 0), 0);
  const pendingOrders = state.orders.filter((o) => o.status === "pending").length;

  container.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><span>Active Products</span><strong>${state.products.length}</strong></div>
      <div class="stat-card"><span>Live Active Carts</span><strong>${state.activeCarts.length}</strong></div>
      <div class="stat-card"><span>Pending Orders</span><strong>${pendingOrders}</strong></div>
      <div class="stat-card"><span>Total Order Value</span><strong>${formatBDT(totalRevenue)}</strong></div>
    </div>

    <div class="panel-card">
      <div class="panel-card-header">
        <h3>Recent Active Carts (Ready for Follow-Up)</h3>
      </div>
      ${
        state.activeCarts.length === 0
          ? `<p style="color:var(--text-muted); font-size:0.9rem;">No active carts right now. When a signed-in customer adds items to their cart, they will appear here in real time.</p>`
          : renderCartsTableHtml(state.activeCarts.slice(0, 5))
      }
    </div>

    <div class="panel-card">
      <div class="panel-card-header">
        <h3>Latest Orders</h3>
      </div>
      ${
        state.orders.length === 0
          ? `<p style="color:var(--text-muted); font-size:0.9rem;">No orders placed yet.</p>`
          : `<div class="data-table-wrap"><table class="data-table">
               <thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead>
               <tbody>
                 ${state.orders
                   .slice(0, 5)
                   .map(
                     (o) => `<tr>
                       <td><strong>${escapeHtml(o.id)}</strong><br><small>${escapeHtml(formatDateTime(o.createdAt || o.createdAtMs))}</small></td>
                       <td>${escapeHtml(o.shipping?.name || "Customer")}<br><small>${escapeHtml(o.shipping?.phone || "")}</small></td>
                       <td><strong>${formatBDT(o.total)}</strong></td>
                       <td><span class="status-pill status-${escapeHtml(o.status || "pending")}">${escapeHtml(o.status || "pending")}</span></td>
                     </tr>`
                   )
                   .join("")}
               </tbody>
             </table></div>`
      }
    </div>`;
}

function renderProductsTab(container, state) {
  container.innerHTML = `
    <div class="panel-card">
      <div class="panel-card-header">
        <h3>All Products (${state.products.length})</h3>
        <button id="openAddProductBtn" class="btn btn-primary btn-sm" type="button">+ Add New Product</button>
      </div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Category</th>
              <th>Weight</th>
              <th>Price</th>
              <th>Stock</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.products
              .map(
                (p) => `
                <tr>
                  <td>
                    <strong style="font-family:var(--font-bn);">${escapeHtml(p.nameBn)}</strong>
                    <div style="font-size:0.8rem; color:var(--text-muted);">${escapeHtml(p.nameEn)}</div>
                  </td>
                  <td>${escapeHtml(p.category)}</td>
                  <td>${escapeHtml(p.weightLabel)} (${p.weightGrams}g)</td>
                  <td><strong>${formatBDT(p.price)}</strong></td>
                  <td>${p.stock}</td>
                  <td><span class="status-pill ${p.active !== false ? "status-confirmed" : "status-cancelled"}">${p.active !== false ? "Active" : "Hidden"}</span></td>
                  <td style="white-space:nowrap;">
                    <button type="button" class="btn btn-outline btn-sm" data-edit-prod="${escapeHtml(p.id)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-prod="${escapeHtml(p.id)}">Delete</button>
                  </td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>`;

  document.getElementById("openAddProductBtn")?.addEventListener("click", () => openProductModal(null));

  container.querySelectorAll("[data-edit-prod]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const prod = state.products.find((p) => p.id === btn.dataset.editProd);
      if (prod) openProductModal(prod);
    })
  );

  container.querySelectorAll("[data-del-prod]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this product permanently?")) return;
      try {
        await deleteProduct(btn.dataset.delProd);
        showToast("Product deleted.", "info");
      } catch (err) {
        showToast(err.message || "Delete failed.", "error");
      }
    })
  );
}

function openProductModal(product) {
  const backdrop = document.getElementById("adminProductModalBackdrop");
  const titleEl = document.getElementById("adminProductModalTitle");
  const body = document.getElementById("adminProductModalBody");
  if (!backdrop || !body) return;

  titleEl.textContent = product ? "Edit Product" : "Add New Product";

  body.innerHTML = `
    <form id="adminProductForm">
      <div class="form-row">
        <div class="form-group">
          <label for="pNameBn">Product Name (Bengali) *</label>
          <input id="pNameBn" class="input" type="text" required value="${escapeHtml(product?.nameBn || "")}" />
        </div>
        <div class="form-group">
          <label for="pNameEn">Product Name (English) *</label>
          <input id="pNameEn" class="input" type="text" required value="${escapeHtml(product?.nameEn || "")}" />
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="pCategory">Category *</label>
          <select id="pCategory" class="select">
            ${CATEGORIES.map(
              (c) => `<option value="${c}" ${product?.category === c ? "selected" : ""}>${c}</option>`
            ).join("")}
          </select>
        </div>
        <div class="form-group">
          <label for="pWeightGrams">Weight in Grams (for weight filter) *</label>
          <input id="pWeightGrams" class="input" type="number" min="1" required placeholder="e.g. 400 or 1000" value="${product?.weightGrams ?? ""}" />
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="pPrice">Price (BDT) *</label>
          <input id="pPrice" class="input" type="number" min="1" required value="${product?.price ?? ""}" />
        </div>
        <div class="form-group">
          <label for="pStock">Stock Quantity *</label>
          <input id="pStock" class="input" type="number" min="0" required value="${product?.stock ?? 20}" />
        </div>
      </div>

      <div class="form-group">
        <label for="pImageUrl">Product Image URL (HTTPS or ./assets/...)</label>
        <input id="pImageUrl" class="input" type="url" placeholder="https://..." value="${escapeHtml(product?.imageUrl || "")}" />
      </div>

      <div class="form-group">
        <label for="pDescription">Description</label>
        <textarea id="pDescription" class="textarea">${escapeHtml(product?.description || "")}</textarea>
      </div>

      <label style="display:flex; align-items:center; gap:0.5rem; margin-bottom:1rem; font-weight:600; font-size:0.9rem;">
        <input id="pActive" type="checkbox" ${product?.active !== false ? "checked" : ""} />
        Show product on storefront
      </label>

      <button type="submit" class="btn btn-primary btn-block">${product ? "Save Changes" : "Create Product"}</button>
    </form>`;

  backdrop.classList.remove("hidden");

  document.getElementById("adminProductForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await saveProduct({
        id: product?.id,
        nameBn: document.getElementById("pNameBn").value,
        nameEn: document.getElementById("pNameEn").value,
        category: document.getElementById("pCategory").value,
        weightGrams: Number(document.getElementById("pWeightGrams").value),
        price: Number(document.getElementById("pPrice").value),
        stock: Number(document.getElementById("pStock").value),
        imageUrl: document.getElementById("pImageUrl").value,
        description: document.getElementById("pDescription").value,
        active: document.getElementById("pActive").checked,
      });
      showToast(product ? "Product updated." : "Product added.", "success");
      backdrop.classList.add("hidden");
    } catch (err) {
      showToast(err.message || "Could not save product.", "error");
    }
  });
}

function renderCartsTableHtml(carts) {
  return `
    <div class="data-table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Customer</th>
            <th>Items in Cart</th>
            <th>Cart Value</th>
            <th>Last Activity</th>
            <th>Follow Up</th>
          </tr>
        </thead>
        <tbody>
          ${carts
            .map((cart) => {
              const itemsText = (cart.items || [])
                .map((i) => `${i.nameBn} (${i.weightLabel}) x${i.qty}`)
                .join(", ");
              const followMsg = `আসসালামু আলাইকুম ${cart.userName || ""}! আপনি ${BRAND.nameBn}-এ আপনার কার্টে ${itemsText} যোগ করেছেন। অর্ডার কনফার্ম করতে বা কোনো প্রশ্ন থাকলে আমাদের জানাতে পারেন।`;
              const waLink = cart.userPhone ? buildWhatsAppUrl(cart.userPhone, followMsg) : "";

              return `
              <tr>
                <td>
                  <strong>${escapeHtml(cart.userName || "Customer")}</strong>
                  <div style="font-size:0.8rem; color:var(--text-muted);">${escapeHtml(cart.userEmail || "")}</div>
                  <div style="font-size:0.8rem;">${escapeHtml(cart.userPhone || "No phone saved yet")}</div>
                </td>
                <td>${(cart.items || [])
                  .map(
                    (i) =>
                      `<div>&bull; ${escapeHtml(i.nameBn)} (${escapeHtml(i.weightLabel)}) &times; ${i.qty}</div>`
                  )
                  .join("")}</td>
                <td><strong>${formatBDT(cart.subtotal)}</strong></td>
                <td>${escapeHtml(formatDateTime(cart.updatedAt || cart.updatedAtMs))}</td>
                <td>
                  ${
                    waLink
                      ? `<a href="${escapeHtml(waLink)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">WhatsApp</a>`
                      : cart.userEmail
                        ? `<a href="mailto:${escapeHtml(cart.userEmail)}?subject=${encodeURIComponent(`Your items at ${BRAND.nameEn}`)}&body=${encodeURIComponent(followMsg)}" class="btn btn-outline btn-sm">Email</a>`
                        : `<span style="font-size:0.8rem; color:var(--text-muted);">No contact</span>`
                  }
                </td>
              </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>`;
}

function renderCartsTab(container, state) {
  container.innerHTML = `
    <div class="panel-card">
      <div class="panel-card-header">
        <h3>Live Customer Carts (${state.activeCarts.length})</h3>
        <span style="font-size:0.84rem; color:var(--text-muted);">Updates automatically whenever a signed-in user adds items.</span>
      </div>
      ${
        state.activeCarts.length === 0
          ? `<p style="color:var(--text-muted);">No active customer carts right now.</p>`
          : renderCartsTableHtml(state.activeCarts)
      }
    </div>`;
}

function renderOrdersTab(container, state) {
  container.innerHTML = `
    <div class="panel-card">
      <div class="panel-card-header">
        <h3>All Orders (${state.orders.length})</h3>
      </div>
      ${
        state.orders.length === 0
          ? `<p style="color:var(--text-muted);">No orders placed yet.</p>`
          : `<div class="data-table-wrap">
               <table class="data-table">
                 <thead>
                   <tr>
                     <th>Order</th>
                     <th>Customer &amp; Shipping</th>
                     <th>Items &amp; Offers</th>
                     <th>Total</th>
                     <th>Status</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${state.orders
                     .map(
                       (o) => `
                       <tr>
                         <td>
                           <strong>${escapeHtml(o.id)}</strong>
                           <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(formatDateTime(o.createdAt || o.createdAtMs))}</div>
                           <div style="font-size:0.78rem; text-transform:uppercase;">${escapeHtml(o.paymentMethod || "cod")}</div>
                         </td>
                         <td>
                           <strong>${escapeHtml(o.shipping?.name || "")}</strong>
                           <div style="font-size:0.82rem;">${escapeHtml(o.shipping?.phone || "")}</div>
                           <div style="font-size:0.8rem; color:var(--text-muted); max-width:220px;">${escapeHtml(o.shipping?.address || "")}</div>
                         </td>
                         <td>
                           ${(o.items || []).map((i) => `<div>${escapeHtml(i.nameBn)} (${escapeHtml(i.weightLabel)}) &times; ${i.qty}</div>`).join("")}
                           ${o.discount ? `<div style="color:var(--success-600); font-size:0.82rem; font-weight:600;">Discount: -${formatBDT(o.discount.amount)} (${escapeHtml(o.discount.label)})</div>` : ""}
                           ${o.giftItem ? `<div style="color:var(--brand-gold-600); font-size:0.82rem; font-weight:700;">First-Order Gift: ${escapeHtml(o.giftItem.nameBn)} (${escapeHtml(o.giftItem.weightLabel)})</div>` : ""}
                         </td>
                         <td><strong>${formatBDT(o.total)}</strong></td>
                         <td>
                           <select class="select" data-order-status="${escapeHtml(o.id)}" style="min-width:130px;">
                             ${["pending", "confirmed", "shipped", "delivered", "cancelled"]
                               .map((s) => `<option value="${s}" ${o.status === s ? "selected" : ""}>${s}</option>`)
                               .join("")}
                           </select>
                         </td>
                       </tr>`
                     )
                     .join("")}
                 </tbody>
               </table>
             </div>`
      }
    </div>`;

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
}

function renderDiscountsTab(container, state) {
  container.innerHTML = `
    <div class="panel-card">
      <div class="panel-card-header">
        <h3>Add Domain or User Discount Rule</h3>
      </div>
      <p style="font-size:0.84rem; color:var(--text-muted); margin-bottom:1rem;">
        Discounts are never advertised publicly on the storefront. They apply automatically at cart &amp; checkout only for email-verified users matching a rule below.
      </p>
      <form id="discountRuleForm">
        <div class="form-row">
          <div class="form-group">
            <label for="dMatchType">Match Type</label>
            <select id="dMatchType" class="select">
              <option value="domain">Email Domain (e.g. @mbstu.ac.bd)</option>
              <option value="email">Specific User Email</option>
            </select>
          </div>
          <div class="form-group">
            <label for="dTarget">Domain or Email *</label>
            <input id="dTarget" class="input" type="text" required placeholder="@mbstu.ac.bd" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="dType">Discount Type</label>
            <select id="dType" class="select">
              <option value="percent">Percentage (%)</option>
              <option value="fixed">Fixed Amount (৳)</option>
            </select>
          </div>
          <div class="form-group">
            <label for="dValue">Value *</label>
            <input id="dValue" class="input" type="number" min="1" required placeholder="10" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="dMinOrder">Minimum Order (৳)</label>
            <input id="dMinOrder" class="input" type="number" min="0" value="0" />
          </div>
          <div class="form-group">
            <label for="dLabel">Checkout Line Label</label>
            <input id="dLabel" class="input" type="text" value="Special Member Discount" />
          </div>
        </div>
        <button type="submit" class="btn btn-primary">Save Discount Rule</button>
      </form>
    </div>

    <div class="panel-card">
      <div class="panel-card-header">
        <h3>Configured Rules (${state.discountRules.length})</h3>
      </div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead><tr><th>Target</th><th>Type</th><th>Value</th><th>Min Order</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${state.discountRules
              .map(
                (r) => `
                <tr>
                  <td><strong>${escapeHtml(r.target)}</strong><div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(r.label)}</div></td>
                  <td>${escapeHtml(r.matchType)}</td>
                  <td>${r.discountType === "fixed" ? formatBDT(r.value) : `${r.value}%`}</td>
                  <td>${formatBDT(r.minOrder || 0)}</td>
                  <td><span class="status-pill ${r.active !== false ? "status-confirmed" : "status-cancelled"}">${r.active !== false ? "Active" : "Paused"}</span></td>
                  <td style="white-space:nowrap;">
                    <button type="button" class="btn btn-outline btn-sm" data-toggle-rule="${escapeHtml(r.id)}">${r.active !== false ? "Pause" : "Enable"}</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-rule="${escapeHtml(r.id)}">Delete</button>
                  </td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>`;

  document.getElementById("discountRuleForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await saveDiscountRule({
        matchType: document.getElementById("dMatchType").value,
        target: document.getElementById("dTarget").value,
        discountType: document.getElementById("dType").value,
        value: Number(document.getElementById("dValue").value),
        minOrder: Number(document.getElementById("dMinOrder").value || 0),
        label: document.getElementById("dLabel").value,
        active: true,
      });
      e.target.reset();
      showToast("Discount rule saved.", "success");
    } catch (err) {
      showToast(err.message || "Could not save rule.", "error");
    }
  });

  container.querySelectorAll("[data-toggle-rule]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const rule = state.discountRules.find((r) => r.id === btn.dataset.toggleRule);
      if (!rule) return;
      await saveDiscountRule({ ...rule, active: rule.active === false });
      showToast("Rule updated.", "info");
    })
  );

  container.querySelectorAll("[data-del-rule]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this discount rule?")) return;
      await deleteDiscountRule(btn.dataset.delRule);
      showToast("Rule deleted.", "info");
    })
  );
}

function renderOffersAndSettingsTab(container, state) {
  const giftCfg = state.promoSettings?.firstOrderGift || { enabled: false, productId: "" };
  const bannerCfg = state.publicSettings?.offerBanner || { enabled: false, text: "" };
  const pmCfg = state.publicSettings?.paymentMethods || { cod: true, whatsapp: true, bkash: false, sslcommerz: false };

  container.innerHTML = `
    <!-- 1. First-Order Gift Control -->
    <div class="panel-card">
      <div class="panel-card-header">
        <h3>First-Order Complimentary Gift</h3>
      </div>
      <p style="font-size:0.84rem; color:var(--text-muted); margin-bottom:1rem;">
        When allowed, signed-in customers placing their very first order receive the selected product free. If disabled, no gift is granted and nothing is shown anywhere on the site.
      </p>
      <form id="giftSettingsForm">
        <div class="toggle-row">
          <div>
            <strong>Allow First-Order Gift</strong>
            <div style="font-size:0.8rem; color:var(--text-muted);">Turn off anytime to stop granting free first-order gifts.</div>
          </div>
          <label class="switch">
            <input id="giftEnabledToggle" type="checkbox" ${giftCfg.enabled ? "checked" : ""} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="form-group">
          <label for="giftProductSelect">Select Gift Product</label>
          <select id="giftProductSelect" class="select">
            <option value="">-- Choose a product from catalog --</option>
            ${state.products
              .map(
                (p) =>
                  `<option value="${escapeHtml(p.id)}" ${giftCfg.productId === p.id ? "selected" : ""}>${escapeHtml(p.nameBn)} (${escapeHtml(p.weightLabel)}) — ${formatBDT(p.price)}</option>`
              )
              .join("")}
          </select>
        </div>

        <button type="submit" class="btn btn-primary">Save First-Order Gift Setting</button>
      </form>
    </div>

    <!-- 2. Optional Storefront Offer Message -->
    <div class="panel-card">
      <div class="panel-card-header">
        <h3>Storefront Offer / Announcement Message (Optional)</h3>
      </div>
      <p style="font-size:0.84rem; color:var(--text-muted); margin-bottom:1rem;">
        Disabled by default so discounts and gifts stay completely private. Turn this on anytime if you want to display a custom offer message at the top of the storefront.
      </p>
      <form id="publicSettingsForm">
        <div class="toggle-row">
          <div>
            <strong>Display Offer Banner on Storefront</strong>
            <div style="font-size:0.8rem; color:var(--text-muted);">Shows the message below across the top of the homepage.</div>
          </div>
          <label class="switch">
            <input id="bannerEnabledToggle" type="checkbox" ${bannerCfg.enabled ? "checked" : ""} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="form-group">
          <label for="bannerTextInput">Offer Message Text (Bengali or English)</label>
          <input id="bannerTextInput" class="input" type="text" maxlength="240" placeholder="Leave blank or write an offer announcement when ready" value="${escapeHtml(bannerCfg.text || "")}" />
        </div>

        <hr style="border:none; border-top:1px solid var(--border-light); margin:1.25rem 0;" />

        <h3 style="margin-bottom:0.85rem;">Delivery Fees &amp; Payment Gateways</h3>
        <div class="form-row">
          <div class="form-group">
            <label for="feeInsideInput">Delivery Inside ${escapeHtml(BRAND.city)} (৳)</label>
            <input id="feeInsideInput" class="input" type="number" min="0" value="${state.publicSettings?.deliveryFeeInside ?? 60}" />
          </div>
          <div class="form-group">
            <label for="feeOutsideInput">Delivery Outside ${escapeHtml(BRAND.city)} (৳)</label>
            <input id="feeOutsideInput" class="input" type="number" min="0" value="${state.publicSettings?.deliveryFeeOutside ?? 120}" />
          </div>
        </div>

        <div class="form-group">
          <label for="workerUrlInput">Cloudflare Payment Worker URL (for future bKash / SSLCommerz)</label>
          <input id="workerUrlInput" class="input" type="url" placeholder="https://pipilikar-payments.your-subdomain.workers.dev" value="${escapeHtml(state.publicSettings?.paymentWorkerUrl || "")}" />
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:0.6rem; margin-bottom:1rem;">
          <label style="display:flex; align-items:center; gap:0.45rem; font-weight:600; font-size:0.88rem;">
            <input id="pmCod" type="checkbox" ${pmCfg.cod !== false ? "checked" : ""} /> Cash on Delivery
          </label>
          <label style="display:flex; align-items:center; gap:0.45rem; font-weight:600; font-size:0.88rem;">
            <input id="pmWhatsapp" type="checkbox" ${pmCfg.whatsapp !== false ? "checked" : ""} /> WhatsApp Order
          </label>
          <label style="display:flex; align-items:center; gap:0.45rem; font-weight:600; font-size:0.88rem;">
            <input id="pmBkash" type="checkbox" ${pmCfg.bkash ? "checked" : ""} /> bKash Online
          </label>
          <label style="display:flex; align-items:center; gap:0.45rem; font-weight:600; font-size:0.88rem;">
            <input id="pmSsl" type="checkbox" ${pmCfg.sslcommerz ? "checked" : ""} /> SSLCommerz
          </label>
        </div>

        <button type="submit" class="btn btn-primary">Save Storefront &amp; Payment Settings</button>
      </form>
    </div>`;

  document.getElementById("giftSettingsForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const enabled = document.getElementById("giftEnabledToggle").checked;
    const productId = document.getElementById("giftProductSelect").value;
    const selectedProd = state.products.find((p) => p.id === productId);

    if (enabled && !productId) {
      showToast("Please select a gift product before enabling first-order gift.", "error");
      return;
    }

    try {
      await savePromoSettings({
        firstOrderGift: {
          enabled,
          productId,
          giftName: selectedProd?.nameBn || "",
          giftWeight: selectedProd?.weightLabel || "",
        },
      });
      showToast("First-order gift setting saved.", "success");
    } catch (err) {
      showToast(err.message || "Could not save gift setting.", "error");
    }
  });

  document.getElementById("publicSettingsForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await savePublicSettings({
        offerBanner: {
          enabled: document.getElementById("bannerEnabledToggle").checked,
          text: document.getElementById("bannerTextInput").value,
        },
        deliveryFeeInside: Number(document.getElementById("feeInsideInput").value || 0),
        deliveryFeeOutside: Number(document.getElementById("feeOutsideInput").value || 0),
        paymentWorkerUrl: document.getElementById("workerUrlInput").value,
        paymentMethods: {
          cod: document.getElementById("pmCod").checked,
          whatsapp: document.getElementById("pmWhatsapp").checked,
          bkash: document.getElementById("pmBkash").checked,
          sslcommerz: document.getElementById("pmSsl").checked,
        },
      });
      showToast("Storefront & payment settings saved.", "success");
    } catch (err) {
      showToast(err.message || "Could not save settings.", "error");
    }
  });
}
