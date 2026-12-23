import { BRAND } from "./config/brand.js";
import { isFirebaseConfigured } from "./config/firebase.js";
import {
  subscribeAuth,
  updateUserProfile,
  resendVerificationEmail,
  logout,
} from "./services/authService.js";
import { getUserOrders } from "./services/orderService.js";
import { initVisitorTracking, attachVisitorIdentity, logVisitorActivity } from "./services/analyticsService.js";
import { escapeHtml } from "./utils/sanitize.js";
import { openAuthModal } from "./ui/authUI.js";
import { showToast } from "./ui/toast.js";

function renderGuestPrompt() {
  const container = document.getElementById("profilePageContent");
  if (!container) return;
  container.innerHTML = `
    <div class="account-card" style="text-align:center; padding:3rem 1.5rem;">
      <div style="font-size:2.4rem; margin-bottom:0.5rem;">👤</div>
      <h3 style="color:var(--brand-green-900); margin-bottom:0.4rem;">Sign in to manage your profile</h3>
      <p style="color:var(--text-secondary); margin-bottom:1.25rem;">Save your name, phone number, and default delivery address for faster checkout.</p>
      <button id="profileSignInBtn" type="button" class="btn btn-primary">Sign In / Create Account</button>
    </div>`;
  document.getElementById("profileSignInBtn")?.addEventListener("click", () => openAuthModal());
}

async function renderProfilePage(user, profile, isAdmin) {
  const container = document.getElementById("profilePageContent");
  if (!container) return;

  const needsVerify = isFirebaseConfigured && user && !user.emailVerified;
  const orders = await getUserOrders(user.uid).catch(() => []);
  const defaultZone = profile?.defaultZone || "campus_pickup";

  container.innerHTML = `
    <div class="profile-grid">
      <div class="account-card">
        <h3 style="color:var(--brand-green-900); margin-bottom:1rem;">Update Personal Information</h3>
        <form id="profileUpdateForm">
          <div class="form-row">
            <div class="form-group">
              <label for="profName">Full Name *</label>
              <input id="profName" class="input" type="text" required maxlength="80" value="${escapeHtml(profile?.displayName || user.displayName || "")}" />
            </div>
            <div class="form-group">
              <label for="profPhone">Phone / WhatsApp Number *</label>
              <input id="profPhone" class="input" type="tel" required placeholder="01XXXXXXXXX" maxlength="20" value="${escapeHtml(profile?.phone || "")}" />
            </div>
          </div>

          <div class="form-group">
            <label for="profDefaultZone">Preferred Delivery Option</label>
            <select id="profDefaultZone" class="select">
              <option value="campus_pickup" ${defaultZone === "campus_pickup" ? "selected" : ""}>MBSTU Campus Pickup (Free)</option>
              <option value="inside" ${defaultZone === "inside" ? "selected" : ""}>Inside ${escapeHtml(BRAND.city)}</option>
              <option value="outside" ${defaultZone === "outside" ? "selected" : ""}>Outside ${escapeHtml(BRAND.city)} — Nationwide</option>
            </select>
          </div>

          <div class="form-group">
            <label for="profAddress">Saved Delivery Address / Campus Pickup Point</label>
            <textarea id="profAddress" class="textarea" maxlength="300" placeholder="House, road, area OR Hall / Dept at MBSTU">${escapeHtml(profile?.address || "")}</textarea>
          </div>

          <button id="saveProfileBtn" type="submit" class="btn btn-primary">Save Information</button>
        </form>
      </div>

      <div class="account-card">
        <h3 style="color:var(--brand-green-900); margin-bottom:0.85rem;">Account Overview</h3>
        <div style="font-size:0.9rem; display:grid; gap:0.5rem; margin-bottom:1rem;">
          <div>
            <span style="color:var(--text-muted); font-size:0.8rem; display:block;">Email Address</span>
            <strong>${escapeHtml(user.email || "")}</strong>
          </div>
          <div>
            <span style="color:var(--text-muted); font-size:0.8rem; display:block;">Email Verification</span>
            ${
              needsVerify
                ? `<span class="status-pill status-pending">Not Verified</span>
                   <button id="resendVerifyBtn" type="button" class="btn btn-outline btn-sm" style="margin-top:0.45rem;">Resend Verification Link</button>`
                : `<span class="status-pill status-confirmed">Verified</span>`
            }
          </div>
          <div>
            <span style="color:var(--text-muted); font-size:0.8rem; display:block;">Total Orders Placed</span>
            <strong>${orders.length}</strong>
          </div>
        </div>

        <div style="display:grid; gap:0.55rem;">
          <a href="./orders.html" class="btn btn-outline btn-block">📦 View My Ordered Items (${orders.length})</a>
          ${isAdmin ? `<a href="./admin.html" class="btn btn-gold btn-block">Open Admin Panel</a>` : ""}
          <button id="profileLogoutBtn" type="button" class="btn btn-danger btn-block">Sign Out</button>
        </div>
      </div>
    </div>`;

  document.getElementById("resendVerifyBtn")?.addEventListener("click", async () => {
    try {
      await resendVerificationEmail();
      showToast("Verification email sent. Check your inbox.", "success");
    } catch (err) {
      showToast(err.message || "Could not send verification email.", "error");
    }
  });

  document.getElementById("profileUpdateForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("saveProfileBtn");
    btn.disabled = true;
    btn.textContent = "Saving...";
    try {
      await updateUserProfile(user.uid, {
        displayName: document.getElementById("profName").value,
        phone: document.getElementById("profPhone").value,
        defaultZone: document.getElementById("profDefaultZone").value,
        address: document.getElementById("profAddress").value,
      });
      logVisitorActivity("Updated Profile Information");
      showToast("Your profile information has been saved.", "success");
    } catch (err) {
      showToast(err.message || "Could not update profile.", "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Save Information";
    }
  });

  document.getElementById("profileLogoutBtn")?.addEventListener("click", async () => {
    await logout();
    showToast("Signed out successfully.", "info");
  });
}

function bootProfilePage() {
  document.getElementById("currentYear").textContent = String(new Date().getFullYear());
  initVisitorTracking("Profile Page");

  const authBackdrop = document.getElementById("authModalBackdrop");
  document.getElementById("closeAuthModalBtn")?.addEventListener("click", () => authBackdrop?.classList.add("hidden"));
  authBackdrop?.addEventListener("click", (e) => {
    if (e.target === authBackdrop) authBackdrop.classList.add("hidden");
  });

  subscribeAuth(({ user, profile, isAdmin }) => {
    if (!user) {
      renderGuestPrompt();
      return;
    }
    attachVisitorIdentity(user, profile);
    renderProfilePage(user, profile, isAdmin);
  });
}

bootProfilePage();
