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
import {
  renderCartDrawer,
  openCheckoutModal,
  openAddedToCartModal,
  openExitReminderModal,
} from "./ui/cartUI.js";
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

// Exit-reminder state
let exitReminderShown = false;
let allowLeaveWithoutPrompt = false;
let internalNavInProgress = false;
let backGuardPushed = false;

function hasUnorderedCartItems() {
  return Array.isArray(appState.cart) && appState.cart.length > 0;
}

function isAnyOverlayOpen() {
  const ids = [
    "productModalBackdrop",
    "authModalBackdrop",
    "cartDrawerBackdrop",
    "checkoutModalBackdrop",
    "addedToCartModalBackdrop",
    "exitCartModalBackdrop",
  ];
  return ids.some((id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains("hidden");
  });
}

function armBackButtonGuard() {
  if (backGuardPushed || !hasUnorderedCartItems()) return;
  try {
    history.pushState({ phCartGuard: true }, "", window.location.href);
    backGuardPushed = true;
  } catch {
    // Ignore history API restrictions
  }
}

function openCartDrawerNow() {
  refreshCart();
  logVisitorActivity("Opened Cart Drawer");
  document.getElementById("cartDrawerBackdrop")?.classList.remove("hidden");
}

function openCheckoutNow() {
  document.getElementById("cartDrawerBackdrop")?.classList.add("hidden");
  openCheckoutModal(appState, {
    onOrderCompleted: async () => {
      allowLeaveWithoutPrompt = true;
      exitReminderShown = true;
      if (appState.user) {
        appState.profile = await getUserProfile(appState.user.uid);
      }
      refreshCart();
    },
  });
}

function triggerExitCartReminder(reason = "exit_intent") {
  if (!hasUnorderedCartItems() || allowLeaveWithoutPrompt || exitReminderShown) return;
  if (reason === "exit_intent" && isAnyOverlayOpen()) return;

  exitReminderShown = true;
  logVisitorActivity(`Shown Exit Cart Reminder (${reason})`);

  openExitReminderModal(appState, {
    onGoToCart: openCartDrawerNow,
    onProceedCheckout: openCheckoutNow,
    onContinueShopping: () => {
      showToast("Your items are saved in the cart whenever you're ready.", "info");
    },
    onLeaveAnyway: () => {
      allowLeaveWithoutPrompt = true;
      showToast("Your cart is saved if you come back later.", "info");
    },
  });
}

function setupLeaveSiteReminders() {
  // 1. Native browser confirmation when closing tab, refreshing, or navigating away from the site
  window.addEventListener("beforeunload", (e) => {
    if (!hasUnorderedCartItems() || allowLeaveWithoutPrompt || internalNavInProgress) {
      return;
    }
    e.preventDefault();
    e.returnValue = "";
  });

  // 2. Allow clicking internal Pipilikar Haat links without false leave prompt
  document.addEventListener("click", (e) => {
    const link = e.target.closest("a[href]");
    if (!link) return;
    const href = link.getAttribute("href") || "";
    const target = link.getAttribute("target");
    if (target === "_blank" || href.startsWith("#")) return;
    try {
      const dest = new URL(href, window.location.href);
      if (dest.origin === window.location.origin) {
        internalNavInProgress = true;
        setTimeout(() => {
          internalNavInProgress = false;
        }, 1500);
      }
    } catch {
      // Ignore malformed href
    }
  });

  // 3. Desktop exit-intent: cursor moves up toward browser tabs / address bar
  document.addEventListener("mouseout", (e) => {
    if (e.clientY <= 6 && !e.relatedTarget && !e.toElement) {
      triggerExitCartReminder("exit_intent");
    }
  });

  // 4. Mobile & browser Back-button single-shot reminder (never traps the user)
  window.addEventListener("popstate", () => {
    if (backGuardPushed && hasUnorderedCartItems() && !allowLeaveWithoutPrompt && !exitReminderShown) {
      backGuardPushed = false;
      triggerExitCartReminder("back_button");
    }
  });
}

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
      openProductDetailModal(product, appState.categories, {
        onAddToCart: handleAddToCart,
        allProducts: appState.products,
      });
    },
  });
}

function refreshCart() {
  renderCartDrawer(appState, {
    onOpenCheckout: openCheckoutNow,
  });
}

async function handleAddToCart(product, qty = 1, selectedGift = null) {
  await addToCart(product, qty, selectedGift);
  const giftLabel = selectedGift ? ` + ${selectedGift.name}` : "";
  logVisitorActivity(`Added to Cart: ${product.nameBn}${giftLabel} x${qty}`);

  // Re-arm exit reminder whenever a customer adds a new item
  allowLeaveWithoutPrompt = false;
  exitReminderShown = false;
  armBackButtonGuard();

  openAddedToCartModal(product, qty, selectedGift, appState, {
    onGoToCart: openCartDrawerNow,
    onProceedCheckout: openCheckoutNow,
    onContinueShopping: () => {
      showToast(`Saved ${product.nameBn} (${product.weightLabel}) in your cart.`, "success");
    },
  });
}

function wireStaticListeners() {
  document.getElementById("currentYear").textContent = String(new Date().getFullYear());
  initWhatsAppLinks();
  bindFilterInputs(appState.filters, refreshCatalog);
  setupLeaveSiteReminders();

  document.getElementById("authNavBtn")?.addEventListener("click", () => openAuthModal());
  document.getElementById("cartNavBtn")?.addEventListener("click", openCartDrawerNow);

  const closePairs = [
    ["closeProductModalBtn", "productModalBackdrop"],
    ["closeAuthModalBtn", "authModalBackdrop"],
    ["closeCartDrawerBtn", "cartDrawerBackdrop"],
    ["closeCheckoutModalBtn", "checkoutModalBackdrop"],
    ["closeAddedToCartModalBtn", "addedToCartModalBackdrop"],
    ["closeExitCartModalBtn", "exitCartModalBackdrop"],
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
