import {
  loginWithEmail,
  registerWithEmail,
  loginWithGoogle,
} from "../services/authService.js";
import { showToast } from "./toast.js";

export function openAuthModal({ initialTab = "login", onSuccess } = {}) {
  const backdrop = document.getElementById("authModalBackdrop");
  const titleEl = document.getElementById("authModalTitle");
  const bodyEl = document.getElementById("authModalBody");
  if (!backdrop || !bodyEl) return;

  function renderGuestAuthView(activeTab) {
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
      btn.addEventListener("click", () => renderGuestAuthView(btn.dataset.authTab))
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
        if (onSuccess) onSuccess();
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
        if (onSuccess) onSuccess();
      } catch (err) {
        showToast(err.message || "Registration failed.", "error");
      }
    });

    document.getElementById("googleAuthBtn")?.addEventListener("click", async () => {
      try {
        await loginWithGoogle();
        showToast("Signed in with Google.", "success");
        backdrop.classList.add("hidden");
        if (onSuccess) onSuccess();
      } catch (err) {
        showToast(err.message || "Google sign in failed.", "error");
      }
    });
  }

  renderGuestAuthView(initialTab);
  backdrop.classList.remove("hidden");
}
