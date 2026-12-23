import { escapeHtml, sanitizeImageUrl } from "../utils/sanitize.js";

let activeBackdrop = null;
let keyHandler = null;

export function closeImageLightbox() {
  if (activeBackdrop) {
    activeBackdrop.remove();
    activeBackdrop = null;
  }
  if (keyHandler) {
    document.removeEventListener("keydown", keyHandler);
    keyHandler = null;
  }
}

export function openImageLightbox(images = [], startIndex = 0, title = "Image Preview") {
  const validImages = images.map(sanitizeImageUrl).filter(Boolean);
  if (validImages.length === 0) return;

  closeImageLightbox();

  let index = Math.max(0, Math.min(startIndex, validImages.length - 1));
  let zoom = 1;

  const backdrop = document.createElement("div");
  backdrop.className = "lightbox-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");

  function render() {
    backdrop.innerHTML = `
      <div class="lightbox-topbar">
        <div style="font-weight:700; font-size:0.95rem;">
          ${escapeHtml(title)} <span style="opacity:0.75; font-weight:500;">(${index + 1} / ${validImages.length})</span>
        </div>
        <div class="lightbox-toolbar">
          <button type="button" class="lightbox-btn" data-lb-zoom-out aria-label="Zoom out">&minus;</button>
          <span style="font-size:0.84rem; min-width:44px; text-align:center;">${Math.round(zoom * 100)}%</span>
          <button type="button" class="lightbox-btn" data-lb-zoom-in aria-label="Zoom in">+</button>
          <button type="button" class="lightbox-btn" data-lb-reset>Reset</button>
          ${
            validImages.length > 1
              ? `<button type="button" class="lightbox-btn" data-lb-prev aria-label="Previous image">&lsaquo; Prev</button>
                 <button type="button" class="lightbox-btn" data-lb-next aria-label="Next image">Next &rsaquo;</button>`
              : ""
          }
          <button type="button" class="lightbox-btn" data-lb-close aria-label="Close">&times;</button>
        </div>
      </div>

      <div class="lightbox-viewport">
        <img id="lightboxActiveImg" src="${escapeHtml(validImages[index])}" alt="${escapeHtml(title)}" style="transform: scale(${zoom}); cursor: ${zoom > 1 ? "zoom-out" : "zoom-in"};" />
      </div>

      ${
        validImages.length > 1
          ? `<div class="gallery-thumbs" style="margin-top:0.85rem; max-width:90vw;">
               ${validImages
                 .map(
                   (src, i) => `
                   <button type="button" class="gallery-thumb ${i === index ? "active" : ""}" data-lb-pick="${i}">
                     <img src="${escapeHtml(src)}" alt="Thumbnail ${i + 1}" />
                   </button>`
                 )
                 .join("")}
             </div>`
          : ""
      }
    `;

    backdrop.querySelector("[data-lb-close]")?.addEventListener("click", closeImageLightbox);
    backdrop.querySelector("[data-lb-zoom-in]")?.addEventListener("click", () => {
      zoom = Math.min(3, +(zoom + 0.4).toFixed(2));
      render();
    });
    backdrop.querySelector("[data-lb-zoom-out]")?.addEventListener("click", () => {
      zoom = Math.max(0.6, +(zoom - 0.4).toFixed(2));
      render();
    });
    backdrop.querySelector("[data-lb-reset]")?.addEventListener("click", () => {
      zoom = 1;
      render();
    });
    backdrop.querySelector("[data-lb-prev]")?.addEventListener("click", () => {
      index = (index - 1 + validImages.length) % validImages.length;
      zoom = 1;
      render();
    });
    backdrop.querySelector("[data-lb-next]")?.addEventListener("click", () => {
      index = (index + 1) % validImages.length;
      zoom = 1;
      render();
    });
    backdrop.querySelectorAll("[data-lb-pick]").forEach((btn) =>
      btn.addEventListener("click", () => {
        index = Number(btn.dataset.lbPick);
        zoom = 1;
        render();
      })
    );
    backdrop.querySelector("#lightboxActiveImg")?.addEventListener("click", () => {
      zoom = zoom > 1 ? 1 : 2;
      render();
    });
  }

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeImageLightbox();
  });

  keyHandler = (e) => {
    if (e.key === "Escape") closeImageLightbox();
    if (e.key === "ArrowRight" && validImages.length > 1) {
      index = (index + 1) % validImages.length;
      zoom = 1;
      render();
    }
    if (e.key === "ArrowLeft" && validImages.length > 1) {
      index = (index - 1 + validImages.length) % validImages.length;
      zoom = 1;
      render();
    }
  };
  document.addEventListener("keydown", keyHandler);

  render();
  document.body.appendChild(backdrop);
  activeBackdrop = backdrop;
}
