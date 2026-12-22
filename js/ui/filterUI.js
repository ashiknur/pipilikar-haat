import { escapeHtml } from "../utils/sanitize.js";
import { formatBDT, formatWeight } from "../utils/format.js";

export function createFilterState() {
  return {
    search: "",
    category: "all",
    weightGrams: "all",
    minWeight: "",
    maxWeight: "",
    minPrice: "",
    maxPrice: "",
    sort: "featured",
  };
}

export function applyProductFilters(products, state) {
  const search = state.search.trim().toLowerCase();
  const minPrice = state.minPrice !== "" ? Number(state.minPrice) : null;
  const maxPrice = state.maxPrice !== "" ? Number(state.maxPrice) : null;
  const minWeight = state.minWeight !== "" ? Number(state.minWeight) : null;
  const maxWeight = state.maxWeight !== "" ? Number(state.maxWeight) : null;

  let filtered = products.filter((p) => {
    if (p.active === false) return false;

    if (state.category !== "all" && p.category !== state.category) {
      return false;
    }

    if (state.weightGrams !== "all" && Number(p.weightGrams) !== Number(state.weightGrams)) {
      return false;
    }

    if (minWeight !== null && Number.isFinite(minWeight) && Number(p.weightGrams) < minWeight) {
      return false;
    }
    if (maxWeight !== null && Number.isFinite(maxWeight) && Number(p.weightGrams) > maxWeight) {
      return false;
    }

    if (minPrice !== null && Number.isFinite(minPrice) && Number(p.price) < minPrice) {
      return false;
    }
    if (maxPrice !== null && Number.isFinite(maxPrice) && Number(p.price) > maxPrice) {
      return false;
    }

    if (search) {
      const hay = `${p.nameBn || ""} ${p.nameEn || ""} ${p.category || ""} ${p.weightLabel || ""} ${p.description || ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }

    return true;
  });

  switch (state.sort) {
    case "price_asc":
      filtered.sort((a, b) => Number(a.price) - Number(b.price));
      break;
    case "price_desc":
      filtered.sort((a, b) => Number(b.price) - Number(a.price));
      break;
    case "weight_asc":
      filtered.sort((a, b) => Number(a.weightGrams) - Number(b.weightGrams));
      break;
    case "weight_desc":
      filtered.sort((a, b) => Number(b.weightGrams) - Number(a.weightGrams));
      break;
    case "name_asc":
      filtered.sort((a, b) => (a.nameEn || a.nameBn || "").localeCompare(b.nameEn || b.nameBn || ""));
      break;
    default:
      break;
  }

  return filtered;
}

export function renderFilterControls(products, state, onChange) {
  const activeProducts = products.filter((p) => p.active !== false);

  // Categories
  const catWrap = document.getElementById("categoryFilterChips");
  if (catWrap) {
    const cats = ["all", ...Array.from(new Set(activeProducts.map((p) => p.category).filter(Boolean)))];
    catWrap.innerHTML = cats
      .map(
        (cat) => `
        <button type="button" class="chip ${state.category === cat ? "active" : ""}" data-cat="${escapeHtml(cat)}">
          ${cat === "all" ? "All" : escapeHtml(cat)}
        </button>`
      )
      .join("");

    catWrap.querySelectorAll("button[data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.category = btn.dataset.cat;
        onChange();
      });
    });
  }

  // Weights (sorted ascending by grams)
  const weightWrap = document.getElementById("weightFilterChips");
  if (weightWrap) {
    const uniqueWeights = Array.from(
      new Set(activeProducts.map((p) => Number(p.weightGrams)).filter((w) => w > 0))
    ).sort((a, b) => a - b);

    weightWrap.innerHTML = [
      `<button type="button" class="chip ${state.weightGrams === "all" ? "active" : ""}" data-weight="all">All</button>`,
      ...uniqueWeights.map(
        (g) => `
        <button type="button" class="chip ${String(state.weightGrams) === String(g) ? "active" : ""}" data-weight="${g}">
          ${escapeHtml(formatWeight(g))}
        </button>`
      ),
    ].join("");

    weightWrap.querySelectorAll("button[data-weight]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.weightGrams = btn.dataset.weight;
        // Clear custom min/max weight if user selects an exact chip
        if (state.weightGrams !== "all") {
          state.minWeight = "";
          state.maxWeight = "";
          const minW = document.getElementById("minWeightInput");
          const maxW = document.getElementById("maxWeightInput");
          if (minW) minW.value = "";
          if (maxW) maxW.value = "";
        }
        onChange();
      });
    });
  }

  // Update slider ceiling dynamically based on max catalog price
  const maxCatalogPrice = Math.max(
    500,
    Math.ceil(Math.max(...activeProducts.map((p) => Number(p.price) || 0), 2000) / 100) * 100
  );
  const slider = document.getElementById("priceRangeSlider");
  const sliderLabel = document.getElementById("priceSliderValue");
  if (slider) {
    slider.max = String(maxCatalogPrice);
    if (state.maxPrice === "") {
      slider.value = String(maxCatalogPrice);
    }
    if (sliderLabel) {
      sliderLabel.textContent = `Up to ${formatBDT(slider.value)}`;
    }
  }
}

export function bindFilterInputs(state, onChange) {
  const searchInput = document.getElementById("searchInput");
  const sortSelect = document.getElementById("sortSelect");
  const minPriceInput = document.getElementById("minPriceInput");
  const maxPriceInput = document.getElementById("maxPriceInput");
  const priceSlider = document.getElementById("priceRangeSlider");
  const priceSliderValue = document.getElementById("priceSliderValue");
  const minWeightInput = document.getElementById("minWeightInput");
  const maxWeightInput = document.getElementById("maxWeightInput");
  const resetBtn = document.getElementById("resetFiltersBtn");

  searchInput?.addEventListener("input", (e) => {
    state.search = e.target.value;
    onChange();
  });

  sortSelect?.addEventListener("change", (e) => {
    state.sort = e.target.value;
    onChange();
  });

  minPriceInput?.addEventListener("input", (e) => {
    state.minPrice = e.target.value;
    onChange();
  });

  maxPriceInput?.addEventListener("input", (e) => {
    state.maxPrice = e.target.value;
    if (priceSlider && e.target.value !== "") {
      priceSlider.value = e.target.value;
      if (priceSliderValue) priceSliderValue.textContent = `Up to ${formatBDT(e.target.value)}`;
    }
    onChange();
  });

  priceSlider?.addEventListener("input", (e) => {
    const val = e.target.value;
    state.maxPrice = Number(val) >= Number(priceSlider.max) ? "" : val;
    if (maxPriceInput) maxPriceInput.value = state.maxPrice;
    if (priceSliderValue) priceSliderValue.textContent = `Up to ${formatBDT(val)}`;
    onChange();
  });

  minWeightInput?.addEventListener("input", (e) => {
    state.weightGrams = "all";
    state.minWeight = e.target.value;
    onChange();
  });

  maxWeightInput?.addEventListener("input", (e) => {
    state.weightGrams = "all";
    state.maxWeight = e.target.value;
    onChange();
  });

  resetBtn?.addEventListener("click", () => {
    Object.assign(state, createFilterState());
    if (searchInput) searchInput.value = "";
    if (sortSelect) sortSelect.value = "featured";
    if (minPriceInput) minPriceInput.value = "";
    if (maxPriceInput) maxPriceInput.value = "";
    if (minWeightInput) minWeightInput.value = "";
    if (maxWeightInput) maxWeightInput.value = "";
    if (priceSlider) {
      priceSlider.value = priceSlider.max;
      if (priceSliderValue) priceSliderValue.textContent = `Up to ${formatBDT(priceSlider.max)}`;
    }
    onChange();
  });
}
