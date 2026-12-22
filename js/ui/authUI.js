import { escapeHtml } from "../utils/sanitize.js";
import { formatBDT, formatDateTime } from "../utils/format.js";
import {
  loginWithEmail,
  registerWithEmail,
  loginWithGoogle,
  logout,
  updateUserProfile,
  resendVerificationEmail,
} from "../services/authService.js";
import { getUserOrders } from "../services/orderService.js";
import { isFirebaseConfigured } from "../config/firebase.js";
import { showToast } from "./toast.js";

export function openAuthModal(state) {
  const backdrop = document.getElementById("authModalBackdrop");
  const titleEl = document.getElementById("authModalTitle");
  const bodyEl = document.getElementById("authModalBody");
  if (!backdrop || !bodyEl) return;

  if (state.user) {
    renderAccountView(state, titleEl, bodyEl, backdrop);
  } else {
    renderGuestAuthView("login", titleEl, bodyEl, backdrop);
  }
  backdrop.classList.remove("hidden");
}

function renderGuestAuthView(activeTab, titleEl, bodyEl, backdrop) {
  titleEl.textContent = activeTab === "login" ? "Sign In" : "Create Account";

  bodyEl.innerHTML = `
    <div class="auth-tabs">
      <button type="button" class="auth-tab ${activeTab === "login" ? "active" : ""}" data-auth-tab="login">Sign In</button>
      <button type="button" class="auth-tab ${activeTab === "register" ? "active" : ""}" data-auth-tab="register">Register</button>
    </div>

    ${
      activeTab === "login"
        ? `<form id="loginForm">
             <div class="form-group">
               <label for="loginEmail">Email</label>
               <input id="loginEmail" class="input" type="email" required autocomplete="email" />
             </div>
             <div class="form-group">
               <label for="loginPassword">Password</label>
               <input id="loginPassword" class="input" type="password" required autocomplete="current-password" />
             </div>
             <button type="submit" class="btn btn-primary btn-block">Sign In</button>
           </form>`
        : `<form id="registerForm">
             <div class="form-group">
               <label for="regName">Full Name</label>
               <input id="regName" class="input" type="text" required maxlength="80" />
             </div>
             <div class="form-group">
               <label for="regPhone">Phone / WhatsApp</label>
               <input id="regPhone" class="input" type="tel" required placeholder="01XXXXXXXXX" maxlength="20" />
             </div>
             <div class="form-group">
               <label for="regEmail">Email</label>
               <input id="regEmail" class="input" type="email" required autocomplete="email" />
             </div>
             <div class="form-group">
               <label for="regPassword">Password (min 6 chars)</label>
               <input id="regPassword" class="input" type="password" required minlength="6" autocomplete="new-password" />
             </div>
             <button type="submit" class="btn btn-primary btn-block">Create Account</button>
           </form>`
    }

    <div class="divider">or</div>
    <button id="googleAuthBtn" type="button" class="btn btn-outline btn-block">Continue with Google</button>
  `;

  bodyEl.querySelectorAll("[data-auth-tab]").forEach((btn) =>
    btn.addEventListener("click", () =>
      renderGuestAuthView(btn.dataset.authTab, titleEl, bodyEl, backdrop)
    )
  );

  document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await loginWithEmail(
        document.getElementById("loginEmail").value.trim(),
        document.getElementById("loginPassword").value
      );
      showToast("Signed in successfully.", "success");
      backdrop.classList.add("hidden");
    } catch (err) {
      showToast(err.message || "Sign in failed.", "error");
    }
  });

  document.getElementById("registerForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await registerWithEmail({
        name: document.getElementById("regName").value,
        phone: document.getElementById("regPhone").value,
        email: document.getElementById("regEmail").value.trim(),
        password: document.getElementById("regPassword").value,
      });
      showToast(
        res.verificationSent
          ? "Account created! Please check your email to verify your address."
          : "Account created successfully.",
        "success"
      );
      backdrop.classList.add("hidden");
    } catch (err) {
      showToast(err.message || "Registration failed.", "error");
    }
  });

  document.getElementById("googleAuthBtn")?.addEventListener("click", async () => {
    try {
      await loginWithGoogle();
      showToast("Signed in with Google.", "success");
      backdrop.classList.add("hidden");
    } catch (err) {
      showToast(err.message || "Google sign in failed.", "error");
    }
  });
}

async function renderAccountView(state, titleEl, bodyEl, backdrop) {
  titleEl.textContent = "My Account";
  const needsVerify = isFirebaseConfigured && state.user && !state.user.emailVerified;

  bodyEl.innerHTML = `
    <div style="margin-bottom:1rem; padding-bottom:0.85rem; border-bottom:1px solid var(--border-light);">
      <strong>${escapeHtml(state.profile?.displayName || state.user.displayName || "Customer")}</strong>
      <div style="font-size:0.85rem; color:var(--text-muted);">${escapeHtml(state.user.email || "")}</div>
      ${
        needsVerify
          ? `<div style="margin-top:0.6rem; padding:0.65rem; border-radius:var(--radius-sm); background:var(--warning-100); font-size:0.82rem; display:flex; align-items:center; justify-content:space-between; gap:0.5rem;">
               <span>Email address not verified yet.</span>
               <button id="resendVerifyBtn" type="button" class="btn btn-outline btn-sm">Resend Link</button>
             </div>`
          : ""
      }
    </div>

    <form id="profileUpdateForm" style="margin-bottom:1.25rem;">
      <div class="form-row">
        <div class="form-group">
          <label for="profName">Name</label>
          <input id="profName" class="input" type="text" value="${escapeHtml(state.profile?.displayName || state.user.displayName || "")}" />
        </div>
        <div class="form-group">
          <label for="profPhone">Phone / WhatsApp</label>
          <input id="profPhone" class="input" type="tel" value="${escapeHtml(state.profile?.phone || "")}" />
        </div>
      </div>
      <div class="form-group">
        <label for="profAddress">Saved Delivery Address</label>
        <input id="profAddress" class="input" type="text" value="${escapeHtml(state.profile?.address || "")}" />
      </div>
      <div style="display:flex; gap:0.6rem;">
        <button type="submit" class="btn btn-primary btn-sm">Save Profile</button>
        <button id="logoutBtn" type="button" class="btn btn-danger btn-sm">Sign Out</button>
      </div>
    </form>

    <h4 style="font-size:0.95rem; color:var(--brand-green-900); margin-bottom:0.6rem;">My Orders</h4>
    <div id="userOrdersList" style="font-size:0.86rem; color:var(--text-secondary);">Loading orders...</div>
  `;

  document.getElementById("resendVerifyBtn")?.addEventListener("click", async () => {
    try {
      await resendVerificationEmail();
      showToast("Verification email sent.", "success");
    } catch (err) {
      showToast(err.message || "Could not send verification email.", "error");
    }
  });

  document.getElementById("profileUpdateForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await updateUserProfile(state.user.uid, {
        displayName: document.getElementById("profName").value,
        phone: document.getElementById("profPhone").value,
        address: document.getElementById("profAddress").value,
      });
      showToast("Profile updated.", "success");
    } catch (err) {
      showToast(err.message || "Update failed.", "error");
    }
  });

  document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    await logout();
    showToast("Signed out.", "info");
    backdrop.classList.add("hidden");
  });

  try {
    const orders = await getUserOrders(state.user.uid);
    const listEl = document.getElementById("userOrdersList");
    if (!listEl) return;

    if (orders.length === 0) {
      listEl.innerHTML = `<p>You haven't placed any orders yet.</p>`;
      return;
    }

    listEl.innerHTML = orders
      .map(
        (o) => `
        <div style="padding:0.75rem; border:1px solid var(--border-light); border-radius:var(--radius-sm); margin-bottom:0.6rem; background:var(--brand-cream);">
          <div style="display:flex; justify-content:space-between; margin-bottom:0.3rem;">
            <strong>${escapeHtml(o.id)}</strong>
            <span class="status-pill status-${escapeHtml(o.status || "pending")}">${escapeHtml(o.status || "pending")}</span>
          </div>
          <div style="font-size:0.8rem; color:var(--text-muted); margin-bottom:0.3rem;">${escapeHtml(formatDateTime(o.createdAt || o.createdAtMs))}</div>
          <div>${o.items.map((i) => `${escapeHtml(i.nameBn)} (${escapeHtml(i.weightLabel)}) x${i.qty}`).join(", ")}</div>
          ${o.giftItem ? `<div style="color:var(--success-600); font-weight:600; margin-top:0.2rem;">Gift: ${escapeHtml(o.giftItem.nameBn)}</div>` : ""}
          <div style="font-weight:700; margin-top:0.3rem;">Total: ${formatBDT(o.total)}</div>
        </div>`
      )
      .join("");
  } catch {
    const listEl = document.getElementById("userOrdersList");
    if (listEl) listEl.textContent = "Could not load orders.";
  }
}
