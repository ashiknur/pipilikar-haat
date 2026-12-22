import { BRAND, CATEGORY_EMOJI } from "../config/brand.js";
import { escapeHtml, sanitizeUrl } from "../utils/sanitize.js";
import { buildWhatsAppUrl, formatBDT } from "../utils/format.js";

export function renderOfferBanner(publicSettings) {
  const banner = document.getElementById("offerBanner");
  if (!banner) return;

  const enabled = Boolean(publicSettings?.offerBanner?.enabled);
  const text = String(publicSettings?.offerBanner?.text || "").trim();

  if (enabled && text) {
    banner.textContent = text;
    banner.classList.remove("hidden");
  } else {
    banner.textContent = "";
    banner.classList.add("hidden");
  }
}

export function initWhatsAppLinks() {
  const generalMsg = `Assalamu Alaikum! I would like to inquire about products from ${BRAND.nameEn}.`;
  const url = buildWhatsAppUrl(BRAND.whatsappNumber, generalMsg);
  ["heroWhatsappBtn", "footerWhatsappLink", "floatingWhatsappBtn"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.href = url;
  });
}

function productWhatsAppUrl(product) {
  const msg = `Assalamu Alaikum! I have a question before ordering: ${product.nameBn} (${product.nameEn}) — ${product.weightLabel} (${formatBDT(product.price)}).`;
  return buildWhatsAppUrl(BRAND.whatsappNumber, msg);
}

export function renderProductGrid(products, { onAddToCart, onOpenDetail }) {
  const grid = document.getElementById("productGrid");
  const countEl = document.getElementById("resultsCount");
  if (!grid) return;

  if (countEl) {
    countEl.textContent = `${products.length} product${products.length === 1 ? "" : "s"}`;
  }

  if (products.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        <p style="font-weight:700; font-size:1.05rem; margin-bottom:0.35rem;">No products match your filters</p>
        <p style="font-size:0.88rem;">Try adjusting the weight, price range, or search keywords.</p>
      </div>`;
    return;
  }

  grid.innerHTML = products
    .map((p) => {
      const safeImg = sanitizeUrl(p.imageUrl);
      const outOfStock = Number(p.stock) <= 0;
      const lowStock = !outOfStock && Number(p.stock) <= 5;
      const emoji = CATEGORY_EMOJI[p.category] || "🌿";

      return `
      <article class="product-card" data-product-id="${escapeHtml(p.id)}">
        <div class="product-media" data-open-detail="${escapeHtml(p.id)}">
          ${
            safeImg
              ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(p.nameEn || p.nameBn)}" loading="lazy" />`
              : `<div class="product-placeholder">
                   <span class="product-placeholder-icon" aria-hidden="true">${emoji}</span>
                   <strong style="font-family:var(--font-bn); font-size:0.95rem;">${escapeHtml(p.nameBn)}</strong>
                 </div>`
          }
          <div class="product-badge-row">
            <span class="tag tag-category">${escapeHtml(p.category)}</span>
            ${
              outOfStock
                ? `<span class="tag tag-out">Out of Stock</span>`
                : `<span class="tag tag-weight">${escapeHtml(p.weightLabel)}</span>`
            }
          </div>
        </div>
        <div class="product-body">
          <h3 class="product-title" data-open-detail="${escapeHtml(p.id)}">${escapeHtml(p.nameBn)}</h3>
          <div class="product-subtitle">${escapeHtml(p.nameEn)} &bull; ${escapeHtml(p.weightLabel)}</div>
          <div class="product-price-row">
            <span class="product-price">${formatBDT(p.price)}</span>
            <span class="product-stock ${outOfStock ? "out" : lowStock ? "low" : ""}">
              ${outOfStock ? "Out of stock" : lowStock ? `Only ${p.stock} left` : "In stock"}
            </span>
          </div>
          <div class="product-actions">
            <button type="button" class="btn btn-primary btn-sm" data-add-cart="${escapeHtml(p.id)}" ${outOfStock ? "disabled" : ""}>
              ${outOfStock ? "Unavailable" : "Add to Cart"}
            </button>
            <a href="${escapeHtml(productWhatsAppUrl(p))}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm" title="Ask on WhatsApp before ordering" aria-label="Contact on WhatsApp about ${escapeHtml(p.nameEn)}">
              💬
            </a>
          </div>
        </div>
      </article>`;
    })
    .join("");

  grid.querySelectorAll("[data-add-cart]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const product = products.find((item) => item.id === btn.dataset.addCart);
      if (product) onAddToCart(product, 1);
    });
  });

  grid.querySelectorAll("[data-open-detail]").forEach((el) => {
    el.addEventListener("click", () => {
      const product = products.find((item) => item.id === el.dataset.openDetail);
      if (product) onOpenDetail(product);
    });
  });
}

export function openProductDetailModal(product, { onAddToCart }) {
  const backdrop = document.getElementById("productModalBackdrop");
  const titleEl = document.getElementById("productModalTitle");
  const bodyEl = document.getElementById("productModalBody");
  if (!backdrop || !bodyEl) return;

  const safeImg = sanitizeUrl(product.imageUrl);
  const emoji = CATEGORY_EMOJI[product.category] || "🌿";
  const outOfStock = Number(product.stock) <= 0;

  titleEl.textContent = product.nameBn || product.nameEn;
  bodyEl.innerHTML = `
    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:1.25rem; align-items:start;">
      <div style="border-radius:var(--radius-md); overflow:hidden; border:1px solid var(--border-light); aspect-ratio:4/3; background:var(--brand-green-50);">
        ${
          safeImg
            ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(product.nameEn)}" style="width:100%; height:100%; object-fit:cover;" />`
            : `<div class="product-placeholder"><span style="font-size:3rem;">${emoji}</span><strong>${escapeHtml(product.nameBn)}</strong></div>`
        }
      </div>
      <div>
        <div style="display:flex; gap:0.45rem; flex-wrap:wrap; margin-bottom:0.6rem;">
          <span class="tag tag-category">${escapeHtml(product.category)}</span>
          <span class="tag tag-weight">${escapeHtml(product.weightLabel)}</span>
        </div>
        <h4 style="font-size:1.15rem; margin-bottom:0.2rem;">${escapeHtml(product.nameEn)}</h4>
        <div style="font-size:1.5rem; font-weight:800; color:var(--brand-green-900); margin:0.45rem 0 0.75rem;">${formatBDT(product.price)}</div>
        <p style="font-family:var(--font-bn); color:var(--text-secondary); margin-bottom:1rem;">${escapeHtml(product.description || "১০০% খাঁটি ও ঘরোয়া পরিবেশে তৈরি।")}</p>

        <div class="form-group" style="max-width:140px;">
          <label for="modalQtyInput">Quantity</label>
          <input id="modalQtyInput" class="input" type="number" min="1" max="${Math.max(1, Number(product.stock) || 1)}" value="1" ${outOfStock ? "disabled" : ""} />
        </div>

        <div style="display:flex; flex-direction:column; gap:0.6rem; margin-top:0.8rem;">
          <button id="modalAddToCartBtn" type="button" class="btn btn-primary btn-block" ${outOfStock ? "disabled" : ""}>
            ${outOfStock ? "Out of Stock" : "Add to Cart"}
          </button>
          <a href="${escapeHtml(productWhatsAppUrl(product))}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-block">
            💬 Ask on WhatsApp Before Ordering
          </a>
        </div>
      </div>
    </div>`;

  backdrop.classList.remove("hidden");

  document.getElementById("modalAddToCartBtn")?.addEventListener("click", () => {
    const qty = Number(document.getElementById("modalQtyInput")?.value || 1);
    onAddToCart(product, qty);
    backdrop.classList.add("hidden");
  });
}
