import { isFirebaseConfigured } from "./config/firebase.js";
import { subscribeAuth, loginWithEmail, loginWithGoogle, logout } from "./services/authService.js";
import { subscribeProducts, seedDefaultProducts } from "./services/productService.js";
import { subscribeCategories } from "./services/categoryService.js";
import { subscribeAllOrders } from "./services/orderService.js";
import { subscribeDiscountRules } from "./services/discountService.js";
import {
  subscribeAllUsersForAdmin,
  subscribeAllReferralPurchasesForAdmin,
} from "./services/referralService.js";
import { subscribePublicSettings, subscribePromoSettings } from "./services/settingsService.js";
import {
  subscribeActiveCartsForAdmin,
  requestBrowserNotifications,
} from "./services/notificationService.js";
import {
  getAnalyticsSummary,
  getRecentAnalyticsDays,
  getDayAnalytics,
} from "./services/analyticsService.js";
import { getLocalDateKey } from "./utils/format.js";
import { renderAdminTab } from "./ui/adminUI.js";
import { showToast } from "./ui/toast.js";

const adminState = {
  activeTab: "overview",
  products: [],
  categories: [],
  activeCarts: [],
  orders: [],
  discountRules: [],
  users: [],
  referralPurchases: [],
  publicSettings: null,
  promoSettings: null,
  analyticsSummary: { totalVisits: 0, uniqueVisitors: 0 },
  recentAnalyticsDays: [],
  selectedAnalyticsDate: getLocalDateKey(),
  selectedDayStats: null,
  selectedDayVisitors: [],
  loadingVisitors: false,
  started: false,
};

let unsubs = [];

function render() {
  renderAdminTab(adminState.activeTab, adminState, {
    onSelectAnalyticsDate: (dateKey) => loadAnalyticsForDate(dateKey),
  });
}

async function loadAnalyticsForDate(dateKey = adminState.selectedAnalyticsDate) {
  adminState.selectedAnalyticsDate = dateKey;
  adminState.loadingVisitors = true;
  render();

  try {
    const [summary, recentDays, dayData] = await Promise.all([
      getAnalyticsSummary(),
      getRecentAnalyticsDays(30),
      getDayAnalytics(dateKey),
    ]);
    adminState.analyticsSummary = summary;
    adminState.recentAnalyticsDays = recentDays;
    adminState.selectedDayStats = dayData.dayStats;
    adminState.selectedDayVisitors = dayData.visitors;
  } catch (err) {
    console.error("Analytics load error:", err);
    showToast("Could not load visitor analytics.", "error");
  } finally {
    adminState.loadingVisitors = false;
    render();
  }
}

function startAdminSubscriptions() {
  if (adminState.started) return;
  adminState.started = true;

  unsubs.push(
    subscribeCategories((list) => {
      adminState.categories = list;
      render();
    }),
    subscribeProducts((list) => {
      adminState.products = list;
      render();
    }),
    subscribeAllOrders((list) => {
      adminState.orders = list;
      render();
    }),
    subscribeDiscountRules((list) => {
      adminState.discountRules = list;
      render();
    }, true),
    subscribeAllUsersForAdmin((list) => {
      adminState.users = list;
      render();
    }),
    subscribeAllReferralPurchasesForAdmin((list) => {
      adminState.referralPurchases = list;
      render();
    }),
    subscribePublicSettings((cfg) => {
      adminState.publicSettings = cfg;
      render();
    }),
    subscribePromoSettings((cfg) => {
      adminState.promoSettings = cfg;
      render();
    }, true),
    subscribeActiveCartsForAdmin({
      onListUpdate: (carts) => {
        adminState.activeCarts = carts;
        render();
      },
      onNewCartActivity: (cart) => {
        const who = cart.userName || cart.userEmail || "A customer";
        const what = cart.lastAddedItem?.name || "items";
        showToast(`Cart Alert: ${who} added ${what}`, "success", 6000);
      },
    })
  );

  loadAnalyticsForDate(adminState.selectedAnalyticsDate);
}

function stopAdminSubscriptions() {
  unsubs.forEach((fn) => fn && fn());
  unsubs = [];
  adminState.started = false;
}

function showDashboard(emailLabel) {
  document.getElementById("adminGate")?.classList.add("hidden");
  document.getElementById("adminShell")?.classList.remove("hidden");
  const emailEl = document.getElementById("adminUserEmail");
  if (emailEl) emailEl.textContent = emailLabel || "";
  document
    .getElementById("adminFirebaseNotice")
    ?.classList.toggle("hidden", isFirebaseConfigured);
  startAdminSubscriptions();
  render();
}

function showGate(message) {
  stopAdminSubscriptions();
  document.getElementById("adminShell")?.classList.add("hidden");
  document.getElementById("adminGate")?.classList.remove("hidden");
  if (message) {
    document.getElementById("adminGateMessage").textContent = message;
  }
}

function wireAdminUI() {
  if (!isFirebaseConfigured) {
    document.getElementById("localFallbackBox")?.classList.remove("hidden");
  }

  document.getElementById("enterLocalAdminBtn")?.addEventListener("click", () => {
    showDashboard("Local Preview Mode (Configure Firebase for production)");
  });

  document.getElementById("adminLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await loginWithEmail(
        document.getElementById("adminEmail").value.trim(),
        document.getElementById("adminPassword").value
      );
    } catch (err) {
      showToast(err.message || "Sign in failed.", "error");
    }
  });

  document.getElementById("adminGoogleLoginBtn")?.addEventListener("click", async () => {
    try {
      await loginWithGoogle();
    } catch (err) {
      showToast(err.message || "Google sign in failed.", "error");
    }
  });

  document.getElementById("adminLogoutBtn")?.addEventListener("click", async () => {
    await logout();
    showGate("Signed out. Sign in with an authorized administrator account.");
  });

  document.querySelectorAll(".admin-nav-btn[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll(".admin-nav-btn")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      adminState.activeTab = btn.dataset.tab;
      if (adminState.activeTab === "visitors") {
        loadAnalyticsForDate(adminState.selectedAnalyticsDate);
      } else {
        render();
      }
    });
  });

  document.getElementById("enableDesktopNotifBtn")?.addEventListener("click", async () => {
    const res = await requestBrowserNotifications();
    if (res === "granted") {
      showToast("Desktop cart notifications enabled!", "success");
    } else {
      showToast("Browser notifications were not enabled.", "info");
    }
  });

  document.getElementById("seedCatalogBtn")?.addEventListener("click", async () => {
    if (!confirm("Seed all 55 default Pipilikar Haat product variants (11 products × 5 weights: 100g, 250g, 400g, 500g, 1 kg) with offer & actual prices?")) return;
    try {
      const count = await seedDefaultProducts();
      showToast(`Seeded ${count} products.`, "success");
    } catch (err) {
      showToast(err.message || "Could not seed products.", "error");
    }
  });

  const prodBackdrop = document.getElementById("adminProductModalBackdrop");
  document
    .getElementById("closeAdminProductModalBtn")
    ?.addEventListener("click", () => prodBackdrop?.classList.add("hidden"));
  prodBackdrop?.addEventListener("click", (e) => {
    if (e.target === prodBackdrop) prodBackdrop.classList.add("hidden");
  });

  const actionBackdrop = document.getElementById("adminActionModalBackdrop");
  document
    .getElementById("closeAdminActionModalBtn")
    ?.addEventListener("click", () => actionBackdrop?.classList.add("hidden"));
  actionBackdrop?.addEventListener("click", (e) => {
    if (e.target === actionBackdrop) actionBackdrop.classList.add("hidden");
  });
}

function bootAdmin() {
  wireAdminUI();

  if (!isFirebaseConfigured) {
    return;
  }

  subscribeAuth(({ user, isAdmin }) => {
    if (!user) {
      showGate("Sign in with an authorized administrator account.");
      return;
    }
    if (!isAdmin) {
      showGate(
        `Signed in as ${user.email}, which does not have admin access. Add UID "${user.uid}" to the Firestore "admins" collection.`
      );
      return;
    }
    showDashboard(`Signed in as ${user.email}`);
  });
}

bootAdmin();
