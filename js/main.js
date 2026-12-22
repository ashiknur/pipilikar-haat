import { subscribeAuth, getUserProfile } from "./services/authService.js";
import { subscribeProducts } from "./services/productService.js";
import { subscribeCart, bindCartToUser, addToCart } from "./services/cartService.js";
import { subscribeDiscountRules } from "./services/discountService.js";
import { subscribePublicSettings, subscribePromoSettings } from "./services/settingsService.js";
import {
  createFilterState,
  applyProductFilters,
  renderFilterControls,
  bindFilterInputs,
} from "./ui/filterUI.js";
import {
  renderOfferBanner,
  initWhatsAppLinks,
  renderProductGrid,
  openProductDetailModal,
} from "./ui/storefrontUI.js";
import { renderCartDrawer, openCheckoutModal } from "./ui/cartUI.js";
import { openAuthModal } from "./ui/authUI.js";
import { showToast } from "./ui/toast.js";

const appState = {
  user: null,
  profile: null,
  isAdmin: false,
  products: [],
  cart: [],
  discountRules: [],
  publicSettings: null,
  promoSettings: null,
  filters: createFilterState(),
};

let unsubDiscounts = () => {};
let unsubPromo = () => {};

function refreshCatalog() {
  renderFilterControls(appState.products, appState.filters, refreshCatalog);
  const filtered = applyProductFilters(appState.products, appState.filters);
  renderProductGrid(filtered, {
    onAddToCart: handleAddToCart,
    onOpenDetail: (product) =>
      openProductDetailModal(product, { onAddToCart: handleAddToCart }),
  });
}

function refreshCart() {
  renderCartDrawer(appState, {
    onOpenCheckout: () => {
      document.getElementById("cartDrawerBackdrop")?.classList.add("hidden");
      openCheckoutModal(appState, {
        onOrderCompleted: async () => {
          if (appState.user) {
            appState.profile = await getUserProfile(appState.user.uid);
          }
          refreshCart();
        },
      });
    },
  });
}

async function handleAddToCart(product, qty = 1) {
  await addToCart(product, qty);
  showToast(`Added ${product.nameBn} (${product.weightLabel}) to cart.`, "success");
}

function wireStaticListeners() {
  document.getElementById("currentYear").textContent = String(new Date().getFullYear());
  initWhatsAppLinks();
  bindFilterInputs(appState.filters, refreshCatalog);

  const authBtn = document.getElementById("authNavBtn");
  const footerAccountLink = document.getElementById("footerAccountLink");
  const cartBtn = document.getElementById("cartNavBtn");

  authBtn?.addEventListener("click", () => openAuthModal(appState));
  footerAccountLink?.addEventListener("click", (e) => {
    e.preventDefault();
    openAuthModal(appState);
  });

  cartBtn?.addEventListener("click", () => {
    refreshCart();
    document.getElementById("cartDrawerBackdrop")?.classList.remove("hidden");
  });

  // Modal & Drawer close handlers
  const closePairs = [
    ["closeProductModalBtn", "productModalBackdrop"],
    ["closeAuthModalBtn", "authModalBackdrop"],
    ["closeCartDrawerBtn", "cartDrawerBackdrop"],
    ["closeCheckoutModalBtn", "checkoutModalBackdrop"],
  ];

  closePairs.forEach(([btnId, backdropId]) => {
    const backdrop = document.getElementById(backdropId);
    document.getElementById(btnId)?.addEventListener("click", () => backdrop?.classList.add("hidden"));
    backdrop?.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.classList.add("hidden");
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closePairs.forEach(([, id]) => document.getElementById(id)?.classList.add("hidden"));
    }
  });
}

function boot() {
  wireStaticListeners();

  subscribeProducts((products) => {
    appState.products = products;
    refreshCatalog();
    refreshCart();
  });

  subscribePublicSettings((settings) => {
    appState.publicSettings = settings;
    renderOfferBanner(settings);
  });

  subscribeCart((items) => {
    appState.cart = items;
    refreshCart();
  });

  subscribeAuth(async ({ user, profile, isAdmin }) => {
    appState.user = user;
    appState.profile = profile;
    appState.isAdmin = isAdmin;

    const authLabel = document.getElementById("authNavLabel");
    if (authLabel) {
      authLabel.textContent = user
        ? (profile?.displayName || user.displayName || "Account").split(" ")[0]
        : "Sign In";
    }

    document.getElementById("adminPortalBtn")?.classList.toggle("hidden", !isAdmin);

    // Re-subscribe private discount & gift promo docs ONLY for signed-in users
    unsubDiscounts();
    unsubPromo();

    unsubDiscounts = subscribeDiscountRules((rules) => {
      appState.discountRules = rules;
      refreshCart();
    }, Boolean(user));

    unsubPromo = subscribePromoSettings((promo) => {
      appState.promoSettings = promo;
      refreshCart();
    }, Boolean(user));

    await bindCartToUser(user, profile);
    refreshCart();
  });
}

boot();
