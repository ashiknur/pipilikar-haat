import { subscribeAuth, getUserProfile } from "./services/authService.js";
import { subscribeProducts } from "./services/productService.js";
import { subscribeCategories } from "./services/categoryService.js";
import { subscribeCart, bindCartToUser, addToCart } from "./services/cartService.js";
import { subscribeDiscountRules } from "./services/discountService.js";
import { subscribePublicSettings, subscribePromoSettings } from "./services/settingsService.js";
import {
  initVisitorTracking,
  attachVisitorIdentity,
  logVisitorActivity,
} from "./services/analyticsService.js";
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
  categories: [],
  cart: [],
  discountRules: [],
  publicSettings: null,
  promoSettings: null,
  filters: createFilterState(),
};

let unsubDiscounts = () => {};
let unsubPromo = () => {};

function refreshCatalog(activityNote) {
  if (typeof activityNote === "string" && activityNote) {
    logVisitorActivity(activityNote);
  }
  renderFilterControls(appState.products, appState.categories, appState.filters, refreshCatalog);
  const filtered = applyProductFilters(appState.products, appState.filters);
  renderProductGrid(filtered, appState.categories, {
    onAddToCart: handleAddToCart,
    onOpenDetail: (product) => {
      logVisitorActivity(`Viewed Product: ${product.nameBn || product.nameEn}`);
      openProductDetailModal(product, appState.categories, { onAddToCart: handleAddToCart, allProducts: appState.products });
    },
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

async function handleAddToCart(product, qty = 1, selectedGift = null) {
  await addToCart(product, qty, selectedGift);
  const giftLabel = selectedGift ? ` + ${selectedGift.name}` : "";
  logVisitorActivity(`Added to Cart: ${product.nameBn}${giftLabel} x${qty}`);
  showToast(`Added ${product.nameBn} (${product.weightLabel})${giftLabel} to cart.`, "success");
}

function wireStaticListeners() {
  document.getElementById("currentYear").textContent = String(new Date().getFullYear());
  initWhatsAppLinks();
  bindFilterInputs(appState.filters, refreshCatalog);

  document.getElementById("authNavBtn")?.addEventListener("click", () => openAuthModal());

  document.getElementById("cartNavBtn")?.addEventListener("click", () => {
    refreshCart();
    logVisitorActivity("Opened Cart Drawer");
    document.getElementById("cartDrawerBackdrop")?.classList.remove("hidden");
  });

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
  initVisitorTracking("Storefront");

  subscribeCategories((categories) => {
    appState.categories = categories;
    refreshCatalog();
  });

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

    const isLoggedIn = Boolean(user);
    document.getElementById("authNavBtn")?.classList.toggle("hidden", isLoggedIn);
    document.getElementById("ordersNavLink")?.classList.toggle("hidden", !isLoggedIn);
    document.getElementById("profileNavLink")?.classList.toggle("hidden", !isLoggedIn);
    document.getElementById("adminPortalBtn")?.classList.toggle("hidden", !isAdmin);

    const profileLabel = document.getElementById("profileNavLabel");
    if (profileLabel && user) {
      profileLabel.textContent = (profile?.displayName || user.displayName || "Profile").split(" ")[0];
    }

    if (user) {
      attachVisitorIdentity(user, profile);
    }

    unsubDiscounts();
    unsubPromo();

    unsubDiscounts = subscribeDiscountRules((rules) => {
      appState.discountRules = rules;
      refreshCart();
    }, isLoggedIn);

    unsubPromo = subscribePromoSettings((promo) => {
      appState.promoSettings = promo;
      refreshCart();
    }, isLoggedIn);

    await bindCartToUser(user, profile);
    refreshCart();
  });
}

boot();
