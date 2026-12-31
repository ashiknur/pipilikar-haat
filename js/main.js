import { subscribeAuth, getUserProfile } from "./services/authService.js";
import { subscribeProducts } from "./services/productService.js";
import { subscribeCategories } from "./services/categoryService.js";
import { subscribeCart, bindCartToUser, addToCart } from "./services/cartService.js";
import { subscribeDiscountRules } from "./services/discountService.js";
import { subscribePublicSettings, subscribePromoSettings } from "./services/settingsService.js";
import {
  captureReferralFromUrl,
  subscribeUserReferralPurchases,
} from "./services/referralService.js";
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

const EXIT_REMINDER_KEY = "ph_exit_reminder_asked_once";

const appState = {
  user: null,
  profile: null,
  isAdmin: false,
  products: [],
  categories: [],
  cart: [],
  discountRules: [],
  referralPurchases: [],
  publicSettings: null,
  promoSettings: null,
  filters: createFilterState(),
};

let unsubDiscounts = () => {};
let unsubPromo = () => {};
let unsubReferralPurchases = () => {};
let autoRefModalPrompted = false;
let backGuardPushed = false;
let lastTriggerReason = "";

function hasUnorderedCartItems() {
  return Array.isArray(appState.cart) && appState.cart.length > 0;
}

function wasExitReminderAsked() {
  try {
    return sessionStorage.getItem(EXIT_REMINDER_KEY) === "1";
  } catch {
    return false;
  }
}

function markExitReminderAsked() {
  try {
    sessionStorage.setItem(EXIT_REMINDER_KEY, "1");
  } catch {
    // Ignore storage errors
  }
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

function armBackButtonGuardOnce() {
  if (backGuardPushed || wasExitReminderAsked() || !hasUnorderedCartItems()) return;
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
      markExitReminderAsked();
      if (appState.user) {
        appState.profile = await getUserProfile(appState.user.uid);
      }
      refreshCart();
    },
  });
}

function triggerPoliteExitReminderOnce(reason = "exit_intent") {
  if (!hasUnorderedCartItems() || wasExitReminderAsked()) return;
  if (reason === "exit_intent" && isAnyOverlayOpen()) return;

  // Immediately lock so it NEVER shows a second time this session
  markExitReminderAsked();
  lastTriggerReason = reason;
  logVisitorActivity(`Shown Polite Checkout Reminder (${reason})`);

  openExitReminderModal(appState, {
    onGoToCart: openCartDrawerNow,
    onProceedCheckout: openCheckoutNow,
    onContinueShopping: () => {
      showToast("Your items are saved in the cart whenever you're ready.", "info");
    },
    onLeaveAnyway: () => {
      // If the user pressed Back and confirmed they want to leave, navigate back cleanly right away
      if (lastTriggerReason === "back_button") {
        history.back();
      }
    },
  });
}

function setupPoliteExitReminder() {
  // Note: No native `beforeunload` dialog is attached, so the browser never shows
  // the disruptive "Leave site? Changes you made may not be saved." warning.

  // 1. Desktop polite exit-intent: once per session when pointer leaves top edge toward tabs/close
  document.addEventListener("mouseout", (e) => {
    if (e.clientY <= 6 && !e.relatedTarget && !e.toElement) {
      triggerPoliteExitReminderOnce("exit_intent");
    }
  });

  // 2. Mobile & browser Back button: politely asks once; confirming leave exits immediately
  window.addEventListener("popstate", () => {
    if (backGuardPushed && hasUnorderedCartItems() && !wasExitReminderAsked()) {
      backGuardPushed = false;
      triggerPoliteExitReminderOnce("back_button");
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

  // Arm single-shot back guard only if user hasn't already seen/dismissed the reminder this session
  armBackButtonGuardOnce();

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
  setupPoliteExitReminder();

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
  const capturedRef = captureReferralFromUrl();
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
    if (items.length > 0) {
      armBackButtonGuardOnce();
    }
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
    unsubReferralPurchases();

    unsubDiscounts = subscribeDiscountRules((rules) => {
      appState.discountRules = rules;
      refreshCart();
    }, isLoggedIn);

    unsubPromo = subscribePromoSettings((promo) => {
      appState.promoSettings = promo;
      refreshCart();
    }, isLoggedIn);

    unsubReferralPurchases = subscribeUserReferralPurchases(user?.uid || null, (list) => {
      appState.referralPurchases = list;
      refreshCart();
    });

    // If guest arrived via a shared referral link (?ref=CODE), open Register modal automatically
    if (!user && capturedRef.fromUrl && capturedRef.code && !autoRefModalPrompted) {
      autoRefModalPrompted = true;
      openAuthModal({ initialTab: "register", initialRefCode: capturedRef.code });
    }

    await bindCartToUser(user, profile);
    refreshCart();
  });
}

boot();
