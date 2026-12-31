import {
  loginWithEmail,
  registerWithEmail,
  loginWithGoogle,
} from "../services/authService.js";
import {
  getPendingReferralCode,
  normalizeRefCode,
  lookupReferralCode,
} from "../services/referralService.js";
import { escapeHtml } from "../utils/sanitize.js";
import { showToast } from "./toast.js";

export function openAuthModal({ initialTab = "login", initialRefCode = "", onSuccess } = {}) {
  const backdrop = document.getElementById("authModalBackdrop");
  const titleEl = document.getElementById("authModalTitle");
  const bodyEl = document.getElementById("authModalBody");
  if (!backdrop || !bodyEl) return;

  let currentRefCode = normalizeRefCode(initialRefCode || getPendingReferralCode());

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
               <div class="form-group">
                 <label for="regRefCode">Reference Code <span style="font-weight:400; color:var(--text-muted);">(Optional)</span></label>
                 <input id="regRefCode" class="input" type="text" maxlength="20" placeholder="e.g. PH-7K4M9Q" value="${escapeHtml(currentRefCode)}" style="text-transform:uppercase; letter-spacing:0.04em;" />
                 <div id="regRefCodeHint" style="font-size:0.78rem; margin-top:0.3rem; color:var(--text-muted);">
                   ${currentRefCode ? "Checking reference code..." : "Have a friend's reference code? Enter it here or leave blank."}
                 </div>
               </div>
               <button id="regSubmitBtn" type="submit" class="btn btn-primary btn-block">Create Account</button>
             </form>`
      }

      <div class="divider">or</div>
      <button id="googleAuthBtn" type="button" class="btn btn-outline btn-block">Continue with Google</button>
      ${
        activeTab === "register" && currentRefCode
          ? `<p style="font-size:0.76rem; color:var(--brand-green-800); text-align:center; margin-top:0.45rem;">Reference code <strong>${escapeHtml(currentRefCode)}</strong> will also apply automatically if you register with Google.</p>`
          : ""
      }
    `;

    bodyEl.querySelectorAll("[data-auth-tab]").forEach((btn) =>
      btn.addEventListener("click", () => renderGuestAuthView(btn.dataset.authTab))
    );

    // Live reference code check on Register tab
    const refInput = document.getElementById("regRefCode");
    const refHint = document.getElementById("regRefCodeHint");
    let lookupSeq = 0;

    async function verifyRefHint(val) {
      const clean = normalizeRefCode(val);
      currentRefCode = clean;
      if (!refHint) return;
      if (!clean) {
        refHint.style.color = "var(--text-muted)";
        refHint.textContent = "Have a friend's reference code? Enter it here or leave blank.";
        return;
      }
      const seq = ++lookupSeq;
      const found = await lookupReferralCode(clean);
      if (seq !== lookupSeq) return;
      if (found) {
        refHint.style.color = "var(--success-600)";
        refHint.innerHTML = `✓ Valid reference code from <strong>${escapeHtml(found.ownerName || "Member")}</strong>`;
      } else {
        refHint.style.color = "var(--danger-600)";
        refHint.textContent = "Reference code not found (leave blank if you don't have one).";
      }
    }

    if (refInput) {
      if (currentRefCode) verifyRefHint(currentRefCode);
      refInput.addEventListener("input", (e) => {
        const clean = normalizeRefCode(e.target.value);
        currentRefCode = clean;
        if (clean.length >= 4 || clean.length === 0) {
          verifyRefHint(clean);
        }
      });
    }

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
      const btn = document.getElementById("regSubmitBtn");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Creating Account...";
      }
      try {
        const typedCode = document.getElementById("regRefCode")?.value || "";
        const res = await registerWithEmail({
          name: document.getElementById("regName").value,
          phone: document.getElementById("regPhone").value,
          email: document.getElementById("regEmail").value.trim(),
          password: document.getElementById("regPassword").value,
          referenceCode: typedCode,
        });
        showToast(
          res.verificationSent
            ? "Account created! Your personal reference code is ready in Profile."
            : "Account created! Your personal reference code is ready in Profile.",
          "success"
        );
        backdrop.classList.add("hidden");
        if (onSuccess) onSuccess();
      } catch (err) {
        showToast(err.message || "Registration failed.", "error");
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Create Account";
        }
      }
    });

    document.getElementById("googleAuthBtn")?.addEventListener("click", async () => {
      try {
        const codeToUse = document.getElementById("regRefCode")?.value || currentRefCode;
        await loginWithGoogle(codeToUse);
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
