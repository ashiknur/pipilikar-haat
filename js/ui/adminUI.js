import { BRAND } from "../config/brand.js";
import { escapeHtml, sanitizeImageUrl } from "../utils/sanitize.js";
import {
  buildWhatsAppUrl,
  formatBDT,
  formatDateTime,
  formatTimeOnly,
  getLocalDateKey,
  getProductImages,
  getProductPricing,
  getZoneLabel,
} from "../utils/format.js";
import { saveProduct, deleteProduct } from "../services/productService.js";
import { addCategory, deleteCategory } from "../services/categoryService.js";
import { uploadProductImageFile } from "../services/imageService.js";
import { updateOrderStatus } from "../services/orderService.js";
import { saveDiscountRule, deleteDiscountRule } from "../services/discountService.js";
import { savePublicSettings, savePromoSettings } from "../services/settingsService.js";
import { openImageLightbox } from "./lightboxUI.js";
import { showToast } from "./toast.js";

const TAB_TITLES = {
  overview: "Dashboard Overview",
  products: "Products & Categories",
  carts: "Active Carts & Customer Leads",
  orders: "Orders Management",
  visitors: "Visitors & Daily Activity History",
  discounts: "Domain & User Discounts",
  offers: "First-Order Gift, Offer Banner & Payments",
};

export function renderAdminTab(tab, state, callbacks = {}) {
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
    case "visitors":
      renderVisitorsTab(container, state, callbacks);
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
  const totalVisits = Number(state.analyticsSummary?.totalVisits || 0);
  const uniqueVisitors = Number(state.analyticsSummary?.uniqueVisitors || 0);

  container.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><span>Total Visits (All-Time)</span><strong>${totalVisits.toLocaleString()}</strong></div>
      <div class="stat-card"><span>Unique Visitors (All-Time)</span><strong>${uniqueVisitors.toLocaleString()}</strong></div>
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
               <thead><tr><th>Order ID</th><th>Customer</th><th>Delivery</th><th>Total</th><th>Status</th></tr></thead>
               <tbody>
                 ${state.orders
                   .slice(0, 5)
                   .map(
                     (o) => `<tr>
                       <td><strong>${escapeHtml(o.orderId || o.id)}</strong><br><small>${escapeHtml(formatDateTime(o.createdAt || o.createdAtMs))}</small></td>
                       <td>${escapeHtml(o.shipping?.name || "Customer")}<br><small>${escapeHtml(o.shipping?.phone || "")}</small></td>
                       <td><small>${escapeHtml(o.shipping?.zoneLabel || getZoneLabel(o.shipping?.zone))}</small></td>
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

// ==================== PRODUCTS & CATEGORIES TAB ====================

function renderProductsTab(container, state) {
  const categories = state.categories || [];

  container.innerHTML = `
    <!-- Category Manager -->
    <div class="panel-card">
      <div class="panel-card-header">
        <h3>Manage Categories (${categories.length})</h3>
      </div>
      <form id="addCategoryForm" style="display:flex; flex-wrap:wrap; gap:0.6rem; align-items:flex-end;">
        <div class="form-group" style="flex:1; min-width:180px; margin-bottom:0;">
          <label for="newCatName">New Category Name</label>
          <input id="newCatName" class="input" type="text" required maxlength="40" placeholder="e.g. Ghee, Spices, Nuts" />
        </div>
        <div class="form-group" style="width:110px; margin-bottom:0;">
          <label for="newCatEmoji">Icon (Emoji)</label>
          <input id="newCatEmoji" class="input" type="text" maxlength="4" value="🌿" />
        </div>
        <button type="submit" class="btn btn-primary btn-sm" style="height:42px;">+ Add Category</button>
      </form>
      <div class="category-pill-list">
        ${categories
          .map(
            (c) => `
            <span class="category-pill-item">
              <span>${escapeHtml(c.emoji || "🌿")} ${escapeHtml(c.name)}</span>
              <button type="button" data-del-cat="${escapeHtml(c.id)}" title="Remove category" aria-label="Remove ${escapeHtml(c.name)}">&times;</button>
            </span>`
          )
          .join("")}
      </div>
    </div>

    <!-- Products Table -->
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
              <th>Media &amp; Gifts</th>
              <th>Stock</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.products
              .map((p) => {
                const { actualPrice, sellingPrice, hasOffer } = getProductPricing(p);
                const imgs = getProductImages(p);
                const gifts = Array.isArray(p.giftOptions) ? p.giftOptions : [];
                return `
                <tr>
                  <td>
                    <strong style="font-family:var(--font-bn);">${escapeHtml(p.nameBn)}</strong>
                    <div style="font-size:0.8rem; color:var(--text-muted);">${escapeHtml(p.nameEn)}</div>
                  </td>
                  <td>${escapeHtml(p.category)}</td>
                  <td>${escapeHtml(p.weightLabel)} (${p.weightGrams}g)</td>
                  <td>
                    <strong>${formatBDT(sellingPrice)}</strong>
                    ${hasOffer ? `<div style="font-size:0.78rem; color:var(--text-muted); text-decoration:line-through;">${formatBDT(actualPrice)}</div>` : ""}
                  </td>
                  <td>
                    <div style="font-size:0.8rem;">📷 ${imgs.length} image${imgs.length === 1 ? "" : "s"}</div>
                    <div style="font-size:0.8rem; color:var(--brand-gold-600);">🎁 ${gifts.length} gift option${gifts.length === 1 ? "" : "s"}</div>
                  </td>
                  <td>${p.stock}</td>
                  <td><span class="status-pill ${p.active !== false ? "status-confirmed" : "status-cancelled"}">${p.active !== false ? "Active" : "Hidden"}</span></td>
                  <td style="white-space:nowrap;">
                    <button type="button" class="btn btn-outline btn-sm" data-edit-prod="${escapeHtml(p.id)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-prod="${escapeHtml(p.id)}">Delete</button>
                  </td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>`;

  document.getElementById("addCategoryForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await addCategory({
        name: document.getElementById("newCatName").value,
        emoji: document.getElementById("newCatEmoji").value,
      });
      e.target.reset();
      document.getElementById("newCatEmoji").value = "🌿";
      showToast("Category added.", "success");
    } catch (err) {
      showToast(err.message || "Could not add category.", "error");
    }
  });

  container.querySelectorAll("[data-del-cat]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      if (!confirm("Remove this category?")) return;
      try {
        await deleteCategory(btn.dataset.delCat);
        showToast("Category removed.", "info");
      } catch (err) {
        showToast(err.message || "Could not remove category.", "error");
      }
    })
  );

  document.getElementById("openAddProductBtn")?.addEventListener("click", () =>
    openProductModal(null, state.categories)
  );

  container.querySelectorAll("[data-edit-prod]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const prod = state.products.find((p) => p.id === btn.dataset.editProd);
      if (prod) openProductModal(prod, state.categories);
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

function openProductModal(product, categories = []) {
  const backdrop = document.getElementById("adminProductModalBackdrop");
  const titleEl = document.getElementById("adminProductModalTitle");
  const body = document.getElementById("adminProductModalBody");
  if (!backdrop || !body) return;

  titleEl.textContent = product ? "Edit Product" : "Add New Product";

  const { actualPrice, offerPrice } = product
    ? getProductPricing(product)
    : { actualPrice: "", offerPrice: "" };

  // Mutable modal state for multi-images & gift add-ons
  let images = product ? [...getProductImages(product)] : [];
  let giftOptions = product && Array.isArray(product.giftOptions)
    ? product.giftOptions.map((g) => ({ ...g }))
    : [];

  const categoryNames = Array.from(
    new Set([
      ...(categories || []).map((c) => c.name).filter(Boolean),
      ...(product?.category ? [product.category] : []),
    ])
  );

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
            ${categoryNames
              .map(
                (c) => `<option value="${escapeHtml(c)}" ${product?.category === c ? "selected" : ""}>${escapeHtml(c)}</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="form-group">
          <label for="pWeightGrams">Weight in Grams (for weight filter) *</label>
          <input id="pWeightGrams" class="input" type="number" min="1" required placeholder="e.g. 400 or 1000" value="${product?.weightGrams ?? ""}" />
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="pActualPrice">Actual Price (BDT) *</label>
          <input id="pActualPrice" class="input" type="number" min="1" required placeholder="e.g. 1800" value="${actualPrice}" />
        </div>
        <div class="form-group">
          <label for="pOfferPrice">Offer Price (BDT, Optional — crosses out actual price)</label>
          <input id="pOfferPrice" class="input" type="number" min="1" placeholder="Leave blank if no offer" value="${offerPrice ?? ""}" />
        </div>
      </div>

      <div class="form-group" style="max-width:220px;">
        <label for="pStock">Stock Quantity *</label>
        <input id="pStock" class="input" type="number" min="0" required value="${product?.stock ?? 20}" />
      </div>

      <!-- Multi-Image Uploader (Local Device + URL + Swap + Preview) -->
      <div class="form-group">
        <label>Product Images (Multiple allowed — Upload from device or add URL)</label>
        <div class="upload-dropzone">
          <input id="pImageFileInput" type="file" accept="image/*" multiple style="display:none;" />
          <button id="triggerFileUploadBtn" type="button" class="btn btn-outline btn-sm">📁 Upload Image(s) from Device</button>
          <span id="uploadProgressText" style="display:block; font-size:0.78rem; color:var(--text-muted); margin-top:0.45rem;">Images are automatically compressed for fast loading. First image is the main cover.</span>
        </div>
        <div style="display:flex; gap:0.5rem;">
          <input id="pImageUrlInput" class="input" type="url" placeholder="Or paste HTTPS image URL..." />
          <button id="addImageUrlBtn" type="button" class="btn btn-outline btn-sm">Add URL</button>
        </div>
        <div id="adminImagesPreviewGrid" class="admin-img-grid"></div>
      </div>

      <!-- Per-Product Gift Items Builder -->
      <div class="form-group">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
          <label style="margin:0;">Gift Items List (Optional Paid Add-ons)</label>
          <button id="addGiftOptionRowBtn" type="button" class="btn btn-outline btn-sm">+ Add Gift Item</button>
        </div>
        <small style="color:var(--text-muted); margin-bottom:0.5rem;">Customers can select any ONE gift item from this list by paying its extra cost.</small>
        <div id="adminGiftOptionsBuilder"></div>
      </div>

      <div class="form-group">
        <label for="pDescription">Description</label>
        <textarea id="pDescription" class="textarea">${escapeHtml(product?.description || "")}</textarea>
      </div>

      <label style="display:flex; align-items:center; gap:0.5rem; margin-bottom:1rem; font-weight:600; font-size:0.9rem;">
        <input id="pActive" type="checkbox" ${product?.active !== false ? "checked" : ""} />
        Show product on storefront
      </label>

      <button id="saveProductSubmitBtn" type="submit" class="btn btn-primary btn-block">${product ? "Save Changes" : "Create Product"}</button>
    </form>`;

  function renderImagesPreview() {
    const grid = document.getElementById("adminImagesPreviewGrid");
    if (!grid) return;
    if (images.length === 0) {
      grid.innerHTML = `<p style="grid-column:1/-1; font-size:0.82rem; color:var(--text-muted);">No images added yet.</p>`;
      return;
    }
    grid.innerHTML = images
      .map(
        (src, idx) => `
        <div class="admin-img-tile ${idx === 0 ? "primary" : ""}">
          <div class="admin-img-thumb" data-preview-img="${idx}" title="Click to preview & zoom">
            <img src="${escapeHtml(src)}" alt="Product image ${idx + 1}" />
            ${idx === 0 ? `<span class="admin-img-badge">Primary</span>` : ""}
          </div>
          <div class="admin-img-actions">
            <button type="button" data-move-left="${idx}" ${idx === 0 ? "disabled" : ""} title="Swap left">&larr;</button>
            <button type="button" data-move-right="${idx}" ${idx === images.length - 1 ? "disabled" : ""} title="Swap right">&rarr;</button>
            <button type="button" data-preview-img="${idx}" title="Zoom preview">🔍</button>
            <button type="button" data-remove-img="${idx}" style="color:var(--danger-600);" title="Remove">&times;</button>
          </div>
        </div>`
      )
      .join("");

    grid.querySelectorAll("[data-move-left]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.moveLeft);
        if (i > 0) {
          [images[i - 1], images[i]] = [images[i], images[i - 1]];
          renderImagesPreview();
        }
      })
    );
    grid.querySelectorAll("[data-move-right]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.moveRight);
        if (i < images.length - 1) {
          [images[i + 1], images[i]] = [images[i], images[i + 1]];
          renderImagesPreview();
        }
      })
    );
    grid.querySelectorAll("[data-preview-img]").forEach((el) =>
      el.addEventListener("click", () => {
        openImageLightbox(images, Number(el.dataset.previewImg), "Product Image Preview");
      })
    );
    grid.querySelectorAll("[data-remove-img]").forEach((btn) =>
      btn.addEventListener("click", () => {
        images.splice(Number(btn.dataset.removeImg), 1);
        renderImagesPreview();
      })
    );
  }

  function renderGiftBuilder() {
    const wrap = document.getElementById("adminGiftOptionsBuilder");
    if (!wrap) return;
    if (giftOptions.length === 0) {
      wrap.innerHTML = `<p style="font-size:0.82rem; color:var(--text-muted);">No gift add-on items configured for this product.</p>`;
      return;
    }
    wrap.innerHTML = giftOptions
      .map(
        (g, idx) => `
        <div class="gift-builder-row">
          <input class="input" type="text" data-gift-name="${idx}" placeholder="Gift item name (e.g. Wooden Honey Dipper)" value="${escapeHtml(g.name || "")}" />
          <input class="input" type="number" min="0" data-gift-price="${idx}" placeholder="Extra ৳" value="${g.extraPrice ?? 0}" />
          <button type="button" class="btn btn-danger btn-sm" data-gift-del="${idx}">&times;</button>
        </div>`
      )
      .join("");

    wrap.querySelectorAll("[data-gift-name]").forEach((inp) =>
      inp.addEventListener("input", (e) => {
        giftOptions[Number(inp.dataset.giftName)].name = e.target.value;
      })
    );
    wrap.querySelectorAll("[data-gift-price]").forEach((inp) =>
      inp.addEventListener("input", (e) => {
        giftOptions[Number(inp.dataset.giftPrice)].extraPrice = Number(e.target.value || 0);
      })
    );
    wrap.querySelectorAll("[data-gift-del]").forEach((btn) =>
      btn.addEventListener("click", () => {
        giftOptions.splice(Number(btn.dataset.giftDel), 1);
        renderGiftBuilder();
      })
    );
  }

  renderImagesPreview();
  renderGiftBuilder();
  backdrop.classList.remove("hidden");

  // File upload handler
  const fileInput = document.getElementById("pImageFileInput");
  document.getElementById("triggerFileUploadBtn")?.addEventListener("click", () => fileInput?.click());

  fileInput?.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const statusEl = document.getElementById("uploadProgressText");
    if (statusEl) statusEl.textContent = `Processing ${files.length} image(s)...`;

    for (const file of files) {
      if (images.length >= 8) {
        showToast("Maximum 8 images per product.", "info");
        break;
      }
      try {
        const res = await uploadProductImageFile(file);
        images.push(res.url);
        renderImagesPreview();
      } catch (err) {
        showToast(err.message || `Failed to upload ${file.name}`, "error");
      }
    }

    if (statusEl) statusEl.textContent = `${images.length} image(s) ready. Click any image to preview/zoom or use arrows to swap order.`;
    fileInput.value = "";
  });

  // Add external image URL
  document.getElementById("addImageUrlBtn")?.addEventListener("click", () => {
    const inp = document.getElementById("pImageUrlInput");
    const safe = sanitizeImageUrl(inp?.value || "");
    if (!safe) {
      showToast("Please enter a valid HTTPS image URL.", "error");
      return;
    }
    if (images.length >= 8) {
      showToast("Maximum 8 images per product.", "info");
      return;
    }
    images.push(safe);
    inp.value = "";
    renderImagesPreview();
  });

  // Add gift option row
  document.getElementById("addGiftOptionRowBtn")?.addEventListener("click", () => {
    giftOptions.push({
      id: `gift-${Date.now().toString(36)}-${giftOptions.length}`,
      name: "",
      extraPrice: 30,
    });
    renderGiftBuilder();
  });

  // Submit product
  document.getElementById("adminProductForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById("saveProductSubmitBtn");
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";

    try {
      const actualVal = Number(document.getElementById("pActualPrice").value);
      const offerRaw = document.getElementById("pOfferPrice").value.trim();
      const offerVal = offerRaw !== "" ? Number(offerRaw) : null;

      await saveProduct({
        id: product?.id,
        nameBn: document.getElementById("pNameBn").value,
        nameEn: document.getElementById("pNameEn").value,
        category: document.getElementById("pCategory").value,
        weightGrams: Number(document.getElementById("pWeightGrams").value),
        actualPrice: actualVal,
        offerPrice: offerVal,
        stock: Number(document.getElementById("pStock").value),
        images,
        giftOptions: giftOptions.filter((g) => String(g.name || "").trim()),
        description: document.getElementById("pDescription").value,
        active: document.getElementById("pActive").checked,
      });
      showToast(product ? "Product updated." : "Product added.", "success");
      backdrop.classList.add("hidden");
    } catch (err) {
      showToast(err.message || "Could not save product.", "error");
      saveBtn.disabled = false;
      saveBtn.textContent = product ? "Save Changes" : "Create Product";
    }
  });
}

// ==================== ACTIVE CARTS TAB ====================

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
                .map((i) => {
                  const g = i.selectedGift ? ` + Gift: ${i.selectedGift.name}` : "";
                  return `${i.nameBn} (${i.weightLabel})${g} x${i.qty}`;
                })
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
                      `<div>&bull; ${escapeHtml(i.nameBn)} (${escapeHtml(i.weightLabel)}) &times; ${i.qty}${
                        i.selectedGift
                          ? ` <span style="color:var(--brand-gold-600); font-size:0.78rem;">[🎁 ${escapeHtml(i.selectedGift.name)} +${formatBDT(i.selectedGift.extraPrice)}]</span>`
                          : ""
                      }</div>`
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

// ==================== ORDERS TAB ====================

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
                     <th>Order ID</th>
                     <th>Customer &amp; Delivery</th>
                     <th>Items &amp; Add-ons</th>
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
                           <strong>${escapeHtml(o.orderId || o.id)}</strong>
                           <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(formatDateTime(o.createdAt || o.createdAtMs))}</div>
                           <div style="font-size:0.78rem; text-transform:uppercase;">${escapeHtml(o.paymentMethod || "cod")}</div>
                         </td>
                         <td>
                           <strong>${escapeHtml(o.shipping?.name || "")}</strong>
                           <div style="font-size:0.82rem;">${escapeHtml(o.shipping?.phone || "")}</div>
                           <div style="font-size:0.78rem; font-weight:600; color:var(--brand-green-800);">${escapeHtml(o.shipping?.zoneLabel || getZoneLabel(o.shipping?.zone))} (${o.deliveryFee === 0 ? "Free" : formatBDT(o.deliveryFee)})</div>
                           <div style="font-size:0.8rem; color:var(--text-muted); max-width:230px;">${escapeHtml(o.shipping?.address || "")}</div>
                         </td>
                         <td>
                           ${(o.items || [])
                             .map(
                               (i) => `
                               <div>
                                 ${escapeHtml(i.nameBn)} (${escapeHtml(i.weightLabel)}) &times; ${i.qty}
                                 ${
                                   i.selectedGift
                                     ? `<div style="font-size:0.78rem; color:var(--brand-gold-600); padding-left:0.6rem;">🎁 Gift: ${escapeHtml(i.selectedGift.name)} (+${formatBDT(i.selectedGift.extraPrice)})</div>`
                                     : ""
                                 }
                               </div>`
                             )
                             .join("")}
                           ${o.discount ? `<div style="color:var(--success-600); font-size:0.82rem; font-weight:600; margin-top:0.2rem;">Discount: -${formatBDT(o.discount.amount)} (${escapeHtml(o.discount.label)})</div>` : ""}
                           ${o.giftItem ? `<div style="color:var(--brand-gold-600); font-size:0.82rem; font-weight:700; margin-top:0.2rem;">First-Order Gift: ${escapeHtml(o.giftItem.nameBn)} (${escapeHtml(o.giftItem.weightLabel)})</div>` : ""}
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

// ==================== VISITORS & DAILY ACTIVITY TAB ====================

function renderVisitorsTab(container, state, { onSelectAnalyticsDate }) {
  const summary = state.analyticsSummary || { totalVisits: 0, uniqueVisitors: 0 };
  const selectedDate = state.selectedAnalyticsDate || getLocalDateKey();
  const dayStats = state.selectedDayStats || { date: selectedDate, totalVisits: 0, uniqueVisitors: 0, pageViews: 0 };
  const visitors = state.selectedDayVisitors || [];
  const recentDays = state.recentAnalyticsDays || [];

  const todayKey = getLocalDateKey();
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  const yesterdayKey = getLocalDateKey(yest);

  container.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><span>Total Visits (Since Launch)</span><strong>${Number(summary.totalVisits || 0).toLocaleString()}</strong></div>
      <div class="stat-card"><span>Unique Visitors (Since Launch)</span><strong>${Number(summary.uniqueVisitors || 0).toLocaleString()}</strong></div>
      <div class="stat-card"><span>Visits on ${escapeHtml(selectedDate)}</span><strong>${Number(dayStats.totalVisits || 0).toLocaleString()}</strong></div>
      <div class="stat-card"><span>Unique Visitors on ${escapeHtml(selectedDate)}</span><strong>${Number(dayStats.uniqueVisitors || 0).toLocaleString()}</strong></div>
    </div>

    <div class="panel-card">
      <div class="panel-card-header">
        <h3>Select Day to Inspect Visitors &amp; Activity</h3>
        <div style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center;">
          <input id="analyticsDatePicker" class="input" type="date" value="${escapeHtml(selectedDate)}" max="${escapeHtml(todayKey)}" style="width:auto;" />
          <button id="pickTodayBtn" type="button" class="btn btn-outline btn-sm">Today</button>
          <button id="pickYesterdayBtn" type="button" class="btn btn-outline btn-sm">Yesterday</button>
          <button id="refreshAnalyticsBtn" type="button" class="btn btn-primary btn-sm">Refresh</button>
        </div>
      </div>

      ${
        recentDays.length > 0
          ? `<div>
               <small style="color:var(--text-muted); font-weight:600;">Recent Active Days:</small>
               <div class="day-chips">
                 ${recentDays
                   .map(
                     (d) => `
                     <button type="button" class="chip ${d.date === selectedDate ? "active" : ""}" data-pick-day="${escapeHtml(d.date)}">
                       ${escapeHtml(d.date)} (${d.totalVisits || 0} visits / ${d.uniqueVisitors || 0} unique)
                     </button>`
                   )
                   .join("")}
               </div>
             </div>`
          : ""
      }
    </div>

    <div class="panel-card">
      <div class="panel-card-header">
        <h3>Visitors on ${escapeHtml(selectedDate)} (${visitors.length} session${visitors.length === 1 ? "" : "s"})</h3>
      </div>

      ${
        state.loadingVisitors
          ? `<p style="color:var(--text-muted);">Loading visitor records...</p>`
          : visitors.length === 0
            ? `<p style="color:var(--text-muted);">No visitor sessions recorded for ${escapeHtml(selectedDate)}.</p>`
            : `<div class="data-table-wrap">
                 <table class="data-table">
                   <thead>
                     <tr>
                       <th>Visitor</th>
                       <th>Device &amp; Source</th>
                       <th>First Seen / Last Active</th>
                       <th>Activities</th>
                     </tr>
                   </thead>
                   <tbody>
                     ${visitors
                       .map((v, idx) => {
                         const acts = Array.isArray(v.activities) ? v.activities : [];
                         return `
                         <tr>
                           <td>
                             <strong>${escapeHtml(v.userName || "Guest")}</strong>
                             ${v.userEmail ? `<div style="font-size:0.78rem; color:var(--brand-green-800);">${escapeHtml(v.userEmail)}</div>` : ""}
                             <div style="font-size:0.74rem; color:var(--text-muted);">ID: ${escapeHtml((v.visitorId || v.id || "").slice(0, 14))}</div>
                           </td>
                           <td>
                             <div>${escapeHtml(v.device || "Web")} &bull; ${escapeHtml(v.browser || "")}</div>
                             <div style="font-size:0.78rem; color:var(--text-muted);">Source: ${escapeHtml(v.referrer || "Direct")}</div>
                           </td>
                           <td>
                             <div style="font-size:0.82rem;">Start: ${escapeHtml(formatTimeOnly(v.firstSeenMs))}</div>
                             <div style="font-size:0.82rem; color:var(--text-muted);">Last: ${escapeHtml(formatTimeOnly(v.lastActiveMs))}</div>
                           </td>
                           <td>
                             <button type="button" class="btn btn-outline btn-sm" data-toggle-timeline="tl-${idx}">
                               View ${acts.length} Action${acts.length === 1 ? "" : "s"}
                             </button>
                             <div id="tl-${idx}" class="activity-timeline hidden">
                               ${
                                 acts.length === 0
                                   ? `<div style="font-size:0.8rem; color:var(--text-muted);">Visited page</div>`
                                   : acts
                                       .map(
                                         (a) => `
                                         <div class="activity-item">
                                           <span>${escapeHtml(a.action)}</span>
                                           <span style="color:var(--text-muted); white-space:nowrap;">${escapeHtml(formatTimeOnly(a.at))}</span>
                                         </div>`
                                       )
                                       .join("")
                               }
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

  document.getElementById("analyticsDatePicker")?.addEventListener("change", (e) => {
    if (e.target.value && onSelectAnalyticsDate) onSelectAnalyticsDate(e.target.value);
  });
  document.getElementById("pickTodayBtn")?.addEventListener("click", () => {
    if (onSelectAnalyticsDate) onSelectAnalyticsDate(todayKey);
  });
  document.getElementById("pickYesterdayBtn")?.addEventListener("click", () => {
    if (onSelectAnalyticsDate) onSelectAnalyticsDate(yesterdayKey);
  });
  document.getElementById("refreshAnalyticsBtn")?.addEventListener("click", () => {
    if (onSelectAnalyticsDate) onSelectAnalyticsDate(selectedDate);
  });

  container.querySelectorAll("[data-pick-day]").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (onSelectAnalyticsDate) onSelectAnalyticsDate(btn.dataset.pickDay);
    })
  );

  container.querySelectorAll("[data-toggle-timeline]").forEach((btn) =>
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.toggleTimeline)?.classList.toggle("hidden");
    })
  );
}

// ==================== DISCOUNTS TAB ====================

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

// ==================== GIFTS, BANNER & PAYMENTS TAB ====================

function renderOffersAndSettingsTab(container, state) {
  const giftCfg = state.promoSettings?.firstOrderGift || { enabled: false, productId: "" };
  const bannerCfg = state.publicSettings?.offerBanner || { enabled: false, text: "" };
  const pmCfg = state.publicSettings?.paymentMethods || { cod: true, whatsapp: true, bkash: false, sslcommerz: false };
  const campusPickupEnabled = state.publicSettings?.campusPickupEnabled !== false;

  container.innerHTML = `
    <!-- 1. First-Order Complimentary Gift Control -->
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
                  `<option value="${escapeHtml(p.id)}" ${giftCfg.productId === p.id ? "selected" : ""}>${escapeHtml(p.nameBn)} (${escapeHtml(p.weightLabel)}) — ${formatBDT(getProductPricing(p).sellingPrice)}</option>`
              )
              .join("")}
          </select>
        </div>

        <button type="submit" class="btn btn-primary">Save First-Order Gift Setting</button>
      </form>
    </div>

    <!-- 2. Optional Storefront Offer Message, Delivery & Payments -->
    <div class="panel-card">
      <div class="panel-card-header">
        <h3>Storefront Offer Banner, Delivery &amp; Payments</h3>
      </div>
      <form id="publicSettingsForm">
        <div class="toggle-row">
          <div>
            <strong>Display Offer Banner on Storefront</strong>
            <div style="font-size:0.8rem; color:var(--text-muted);">Disabled by default. Turn on anytime to display an announcement at the top of the homepage.</div>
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

        <h3 style="margin-bottom:0.85rem;">Delivery Options</h3>
        <div class="toggle-row">
          <div>
            <strong>MBSTU Campus Pickup (Free — ৳0)</strong>
            <div style="font-size:0.8rem; color:var(--text-muted);">Allow customers to choose free pickup at MBSTU campus during checkout.</div>
          </div>
          <label class="switch">
            <input id="campusPickupToggle" type="checkbox" ${campusPickupEnabled ? "checked" : ""} />
            <span class="slider"></span>
          </label>
        </div>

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

        <hr style="border:none; border-top:1px solid var(--border-light); margin:1.25rem 0;" />

        <h3 style="margin-bottom:0.85rem;">Payment Gateways</h3>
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
        campusPickupEnabled: document.getElementById("campusPickupToggle").checked,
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
