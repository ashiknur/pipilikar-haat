import { BRAND, CATEGORY_EMOJI } from "../config/brand.js";
import { escapeHtml, sanitizeImageUrl } from "../utils/sanitize.js";
import {
  buildWhatsAppUrl,
  formatBDT,
  getProductImages,
  getProductPricing,
} from "../utils/format.js";
import { openImageLightbox } from "./lightboxUI.js";

const cardImageIndexMap = new Map();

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
  const { sellingPrice } = getProductPricing(product);
  const msg = `Assalamu Alaikum! I have a question before ordering: ${product.nameBn} (${product.nameEn}) — ${product.weightLabel} (${formatBDT(sellingPrice)}).`;
  return buildWhatsAppUrl(BRAND.whatsappNumber, msg);
}

function getCategoryEmoji(categoryName, categories = []) {
  const match = (categories || []).find(
    (c) => c.name?.toLowerCase() === String(categoryName || "").toLowerCase()
  );
  return match?.emoji || CATEGORY_EMOJI[categoryName] || "🌿";
}

export function renderProductGrid(products, categories, { onAddToCart, onOpenDetail }) {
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
      const images = getProductImages(p).map(sanitizeImageUrl).filter(Boolean);
      const currentIdx = Math.min(cardImageIndexMap.get(p.id) || 0, Math.max(0, images.length - 1));
      const activeImg = images[currentIdx] || "";
      const outOfStock = Number(p.stock) <= 0;
      const lowStock = !outOfStock && Number(p.stock) <= 5;
      const emoji = getCategoryEmoji(p.category, categories);
      const { actualPrice, sellingPrice, hasOffer } = getProductPricing(p);
      const giftCount = Array.isArray(p.giftOptions) ? p.giftOptions.length : 0;

      return `
      <article class="product-card" data-product-id="${escapeHtml(p.id)}">
        <div class="product-media" data-open-detail="${escapeHtml(p.id)}">
          ${
            activeImg
              ? `<img src="${escapeHtml(activeImg)}" alt="${escapeHtml(p.nameEn || p.nameBn)}" loading="lazy" data-card-img="${escapeHtml(p.id)}" />`
              : `<div class="product-placeholder">
                   <span class="product-placeholder-icon" aria-hidden="true">${escapeHtml(emoji)}</span>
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
          ${
            images.length > 1
              ? `<button type="button" class="card-img-nav card-img-prev" data-card-swap="${escapeHtml(p.id)}" data-dir="-1" aria-label="Previous image">&lsaquo;</button>
                 <button type="button" class="card-img-nav card-img-next" data-card-swap="${escapeHtml(p.id)}" data-dir="1" aria-label="Next image">&rsaquo;</button>
                 <div class="card-img-dots">
                   ${images
                     .map(
                       (_, idx) =>
                         `<span class="card-img-dot ${idx === currentIdx ? "active" : ""}"></span>`
                     )
                     .join("")}
                 </div>`
              : ""
          }
        </div>
        <div class="product-body">
          <h3 class="product-title" data-open-detail="${escapeHtml(p.id)}">${escapeHtml(p.nameBn)}</h3>
          <div class="product-subtitle">${escapeHtml(p.nameEn)} &bull; ${escapeHtml(p.weightLabel)}</div>
          ${
            giftCount > 0
              ? `<div class="product-gift-hint">🎁 ${giftCount} optional gift add-on${giftCount > 1 ? "s" : ""} available</div>`
              : ""
          }
          <div class="product-price-row">
            <div class="price-stack">
              <span class="product-price">${formatBDT(sellingPrice)}</span>
              ${
                hasOffer
                  ? `<span class="product-price-actual">${formatBDT(actualPrice)}</span>`
                  : ""
              }
            </div>
            <span class="product-stock ${outOfStock ? "out" : lowStock ? "low" : ""}">
              ${outOfStock ? "Out of stock" : lowStock ? `Only ${p.stock} left` : "In stock"}
            </span>
          </div>
          <div class="product-actions">
            ${
              giftCount > 0
                ? `<button type="button" class="btn btn-primary btn-sm" data-open-detail="${escapeHtml(p.id)}" ${outOfStock ? "disabled" : ""}>
                     ${outOfStock ? "Unavailable" : "Select / Add to Cart"}
                   </button>`
                : `<button type="button" class="btn btn-primary btn-sm" data-add-cart="${escapeHtml(p.id)}" ${outOfStock ? "disabled" : ""}>
                     ${outOfStock ? "Unavailable" : "Add to Cart"}
                   </button>`
            }
            <a href="${escapeHtml(productWhatsAppUrl(p))}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm" title="Ask on WhatsApp before ordering" aria-label="Contact on WhatsApp about ${escapeHtml(p.nameEn)}">
              💬
            </a>
          </div>
        </div>
      </article>`;
    })
    .join("");

  // Multi-image quick swap on cards
  grid.querySelectorAll("[data-card-swap]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pid = btn.dataset.cardSwap;
      const dir = Number(btn.dataset.dir);
      const prod = products.find((item) => item.id === pid);
      if (!prod) return;
      const imgs = getProductImages(prod).map(sanitizeImageUrl).filter(Boolean);
      if (imgs.length <= 1) return;
      const prev = cardImageIndexMap.get(pid) || 0;
      const next = (prev + dir + imgs.length) % imgs.length;
      cardImageIndexMap.set(pid, next);
      renderProductGrid(products, categories, { onAddToCart, onOpenDetail });
    });
  });

  grid.querySelectorAll("[data-add-cart]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const product = products.find((item) => item.id === btn.dataset.addCart);
      if (product) onAddToCart(product, 1, null);
    });
  });

  grid.querySelectorAll("[data-open-detail]").forEach((el) => {
    el.addEventListener("click", () => {
      const product = products.find((item) => item.id === el.dataset.openDetail);
      if (product) onOpenDetail(product);
    });
  });
}

export function openProductDetailModal(product, categories, { onAddToCart, allProducts = [] }) {
  const backdrop = document.getElementById("productModalBackdrop");
  const titleEl = document.getElementById("productModalTitle");
  const bodyEl = document.getElementById("productModalBody");
  if (!backdrop || !bodyEl) return;

  const images = getProductImages(product).map(sanitizeImageUrl).filter(Boolean);
  const emoji = getCategoryEmoji(product.category, categories);
  const outOfStock = Number(product.stock) <= 0;
  const { actualPrice, sellingPrice, hasOffer } = getProductPricing(product);
  const giftOptions = Array.isArray(product.giftOptions) ? product.giftOptions : [];

  let activeImgIdx = 0;
  let isZoomed = false;
  let selectedGiftId = "";

  titleEl.textContent = product.nameBn || product.nameEn;

  function renderModal() {
    const selectedGift = giftOptions.find((g) => g.id === selectedGiftId) || null;
    const totalUnitPrice = sellingPrice + (selectedGift ? Number(selectedGift.extraPrice || 0) : 0);
    const currentSrc = images[activeImgIdx] || "";

    bodyEl.innerHTML = `
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap:1.35rem; align-items:start;">
        <div>
          <div id="detailGalleryStage" class="gallery-stage ${isZoomed ? "zoomed" : ""}">
            ${
              currentSrc
                ? `<img id="detailStageImg" src="${escapeHtml(currentSrc)}" alt="${escapeHtml(product.nameEn)}" style="transform: scale(${isZoomed ? 2 : 1});" />
                   <div class="gallery-stage-controls">
                     <button type="button" id="toggleInlineZoomBtn" class="gallery-ctrl-btn">${isZoomed ? "Zoom Out" : "🔍 Zoom"}</button>
                     <button type="button" id="openLightboxBtn" class="gallery-ctrl-btn">⛶ Preview</button>
                   </div>`
                : `<div class="product-placeholder"><span style="font-size:3rem;">${escapeHtml(emoji)}</span><strong>${escapeHtml(product.nameBn)}</strong></div>`
            }
            ${
              images.length > 1
                ? `<button type="button" id="detailPrevImgBtn" class="card-img-nav card-img-prev" aria-label="Previous image">&lsaquo;</button>
                   <button type="button" id="detailNextImgBtn" class="card-img-nav card-img-next" aria-label="Next image">&rsaquo;</button>`
                : ""
            }
          </div>

          ${
            images.length > 1
              ? `<div class="gallery-thumbs">
                   ${images
                     .map(
                       (src, idx) => `
                       <button type="button" class="gallery-thumb ${idx === activeImgIdx ? "active" : ""}" data-pick-thumb="${idx}">
                         <img src="${escapeHtml(src)}" alt="Product view ${idx + 1}" />
                       </button>`
                     )
                     .join("")}
                 </div>`
              : ""
          }
        </div>

        <div>
          <div style="display:flex; gap:0.45rem; flex-wrap:wrap; margin-bottom:0.6rem;">
            <span class="tag tag-category">${escapeHtml(product.category)}</span>
            <span class="tag tag-weight">${escapeHtml(product.weightLabel)}</span>
          </div>
          <h4 style="font-size:1.15rem; margin-bottom:0.2rem;">${escapeHtml(product.nameEn)}</h4>

          <div class="price-stack" style="margin:0.5rem 0 0.75rem;">
            <span style="font-size:1.55rem; font-weight:800; color:var(--brand-green-900);">${formatBDT(sellingPrice)}</span>
            ${
              hasOffer
                ? `<span class="product-price-actual" style="font-size:1.05rem;">${formatBDT(actualPrice)}</span>`
                : ""
            }
          </div>

          <p style="font-family:var(--font-bn); color:var(--text-secondary); margin-bottom:0.85rem;">${escapeHtml(product.description || "১০০% খাঁটি ও ঘরোয়া পরিবেশে তৈরি।")}</p>

          ${
            giftOptions.length > 0
              ? `<div class="gift-addon-box">
                   <h5>🎁 Optional Gift Item (Select One)</h5>
                   <div class="gift-addon-list">
                     <label class="gift-addon-option">
                       <span class="gift-addon-left">
                         <input type="radio" name="productGiftOption" value="" ${selectedGiftId === "" ? "checked" : ""} />
                         <span>No gift item</span>
                       </span>
                       <span class="gift-addon-price">+${formatBDT(0)}</span>
                     </label>
                     ${giftOptions
                       .map((g) => {
                         const linked = g.productId ? allProducts.find((ap) => ap.id === g.productId) : null;
                         const thumb = linked ? sanitizeImageUrl(getProductImages(linked)[0] || "") : "";
                         const wLbl = g.weightLabel || linked?.weightLabel || "";
                         return `
                         <label class="gift-addon-option">
                           <span class="gift-addon-left">
                             <input type="radio" name="productGiftOption" value="${escapeHtml(g.id)}" ${selectedGiftId === g.id ? "checked" : ""} />
                             ${thumb ? `<img src="${escapeHtml(thumb)}" alt="" style="width:28px; height:28px; border-radius:4px; object-fit:cover; border:1px solid var(--border-light);" />` : ""}
                             <span style="font-family:var(--font-bn);">
                               ${escapeHtml(g.name)}${wLbl ? ` <small style="color:var(--text-muted);">(${escapeHtml(wLbl)})</small>` : ""}
                             </span>
                           </span>
                           <span class="gift-addon-price">+${formatBDT(g.extraPrice)}</span>
                         </label>`;
                       })
                       .join("")}
                   </div>
                 </div>`
              : ""
          }

          <div class="form-group" style="max-width:140px;">
            <label for="modalQtyInput">Quantity</label>
            <input id="modalQtyInput" class="input" type="number" min="1" max="${Math.max(1, Number(product.stock) || 1)}" value="1" ${outOfStock ? "disabled" : ""} />
          </div>

          <div style="display:flex; flex-direction:column; gap:0.6rem; margin-top:0.8rem;">
            <button id="modalAddToCartBtn" type="button" class="btn btn-primary btn-block" ${outOfStock ? "disabled" : ""}>
              ${outOfStock ? "Out of Stock" : `Add to Cart — ${formatBDT(totalUnitPrice)}`}
            </button>
            <a href="${escapeHtml(productWhatsAppUrl(product))}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-block">
              💬 Ask on WhatsApp Before Ordering
            </a>
          </div>
        </div>
      </div>`;

    // Wire image swap & zoom interactions
    const stage = document.getElementById("detailGalleryStage");
    const stageImg = document.getElementById("detailStageImg");

    stage?.addEventListener("mousemove", (e) => {
      if (!isZoomed || !stageImg) return;
      const rect = stage.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      stageImg.style.transformOrigin = `${x}% ${y}%`;
    });

    stageImg?.addEventListener("click", () => {
      isZoomed = !isZoomed;
      renderModal();
    });

    document.getElementById("toggleInlineZoomBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      isZoomed = !isZoomed;
      renderModal();
    });

    document.getElementById("openLightboxBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      openImageLightbox(images, activeImgIdx, product.nameBn || product.nameEn);
    });

    document.getElementById("detailPrevImgBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      activeImgIdx = (activeImgIdx - 1 + images.length) % images.length;
      isZoomed = false;
      renderModal();
    });

    document.getElementById("detailNextImgBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      activeImgIdx = (activeImgIdx + 1) % images.length;
      isZoomed = false;
      renderModal();
    });

    bodyEl.querySelectorAll("[data-pick-thumb]").forEach((btn) =>
      btn.addEventListener("click", () => {
        activeImgIdx = Number(btn.dataset.pickThumb);
        isZoomed = false;
        renderModal();
      })
    );

    bodyEl.querySelectorAll('input[name="productGiftOption"]').forEach((radio) =>
      radio.addEventListener("change", (e) => {
        selectedGiftId = e.target.value;
        renderModal();
      })
    );

    document.getElementById("modalAddToCartBtn")?.addEventListener("click", () => {
      const qty = Number(document.getElementById("modalQtyInput")?.value || 1);
      const chosenGift = giftOptions.find((g) => g.id === selectedGiftId) || null;
      onAddToCart(product, qty, chosenGift);
      backdrop.classList.add("hidden");
    });
  }

  renderModal();
  backdrop.classList.remove("hidden");
}
