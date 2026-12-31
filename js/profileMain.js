import { BRAND } from "./config/brand.js";
import { isFirebaseConfigured } from "./config/firebase.js";
import {
  subscribeAuth,
  subscribeUserProfile,
  updateUserProfile,
  resendVerificationEmail,
  logout,
} from "./services/authService.js";
import { getUserOrders } from "./services/orderService.js";
import { subscribePromoSettings } from "./services/settingsService.js";
import {
  buildReferralLink,
  captureReferralFromUrl,
  getReferralConfig,
  subscribeUserReferralPurchases,
} from "./services/referralService.js";
import { initVisitorTracking, attachVisitorIdentity, logVisitorActivity } from "./services/analyticsService.js";
import { escapeHtml } from "./utils/sanitize.js";
import { formatBDT, formatDateTime } from "./utils/format.js";
import { openAuthModal } from "./ui/authUI.js";
import { showToast } from "./ui/toast.js";

const pageState = {
  user: null,
  profile: null,
  isAdmin: false,
  orders: [],
  referralPurchases: [],
  promoSettings: null,
};

let unsubReferralPurchases = () => {};
let unsubPromo = () => {};
let unsubProfile = () => {};

function renderGuestPrompt(initialRefCode = "") {
  const container = document.getElementById("profilePageContent");
  if (!container) return;
  container.innerHTML = `
    <div class="account-card" style="text-align:center; padding:3rem 1.5rem;">
      <div style="font-size:2.4rem; margin-bottom:0.5rem;">👤</div>
      <h3 style="color:var(--brand-green-900); margin-bottom:0.4rem;">Sign in to manage your profile &amp; reference code</h3>
      <p style="color:var(--text-secondary); margin-bottom:1.25rem;">Save your delivery info, share your personal reference code, and track referral discounts earned on every item.</p>
      <button id="profileSignInBtn" type="button" class="btn btn-primary">Sign In / Create Account</button>
    </div>`;
  document.getElementById("profileSignInBtn")?.addEventListener("click", () =>
    openAuthModal({ initialTab: initialRefCode ? "register" : "login", initialRefCode })
  );
}

function renderReferralSectionHtml() {
  const { profile, referralPurchases, promoSettings } = pageState;
  const refCode = profile?.referenceCode || "";
  const refLink = refCode ? buildReferralLink(refCode) : "";
  const refCfg = getReferralConfig(promoSettings);

  const totalItemsPurchased = referralPurchases.reduce((s, p) => s + Number(p.qty || 1), 0);
  const availableCredit = referralPurchases
    .filter((p) => p.status === "available")
    .reduce((s, p) => s + Number(p.discountAmount || 0), 0);
  const totalEarned = referralPurchases
    .filter((p) => p.status !== "cancelled")
    .reduce((s, p) => s + Number(p.discountAmount || 0), 0);

  const rewardLabel =
    refCfg.rewardType === "fixed"
      ? `${formatBDT(refCfg.rewardValue)} discount per product unit`
      : `${refCfg.rewardValue}% discount on each product`;

  const shareText = `আসসালামু আলাইকুম! ${BRAND.nameBn} (${BRAND.nameEn}) থেকে সুন্দরবনের খাঁটি মধু, ঘরোয়া আচার ও জেলি অর্ডার করতে আমার রেফারেন্স লিংক দিয়ে রেজিস্টার করুন (কোড: ${refCode}): ${refLink}`;
  const waShareUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const fbShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(refLink)}`;
  const genericMailto = `mailto:?subject=${encodeURIComponent(`Join ${BRAND.nameEn} with my Reference Code (${refCode})`)}&body=${encodeURIComponent(shareText)}`;

  return `
    <div class="account-card">
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-start; gap:0.75rem; margin-bottom:1rem;">
        <div>
          <h3 style="color:var(--brand-green-900); margin-bottom:0.2rem;">🎁 My Reference Code &amp; Referral Discounts</h3>
          <p style="font-size:0.86rem; color:var(--text-secondary);">
            Share your link with friends. When they register with your code and buy products, you earn <strong>${escapeHtml(rewardLabel)}</strong> they purchase!
          </p>
        </div>
        ${
          availableCredit > 0
            ? `<a href="./index.html#catalog" class="btn btn-gold btn-sm">Use ${formatBDT(availableCredit)} Discount &rarr;</a>`
            : ""
        }
      </div>

      ${
        refCode
          ? `<div class="ref-code-banner">
               <div>
                 <div style="font-size:0.76rem; text-transform:uppercase; letter-spacing:0.06em; color:var(--brand-gold-400); margin-bottom:0.35rem;">Your Personal Reference Code</div>
                 <div class="ref-code-pill" id="myRefCodeDisplay">${escapeHtml(refCode)}</div>
               </div>
               <div style="display:flex; flex-wrap:wrap; gap:0.5rem;">
                 <button id="copyRefCodeBtn" type="button" class="btn btn-gold btn-sm">📋 Copy Code</button>
                 <button id="copyRefLinkBtn" type="button" class="btn btn-outline btn-sm" style="background:rgba(255,255,255,0.12); color:#fff; border-color:rgba(255,255,255,0.3);">🔗 Copy Link</button>
               </div>
             </div>

             <div class="ref-link-row">
               <input id="myRefLinkInput" class="input" type="text" readonly value="${escapeHtml(refLink)}" aria-label="Your shareable referral registration link" />
             </div>

             <div class="ref-share-grid">
               <button id="shareNativeRefBtn" type="button" class="btn btn-primary btn-sm">📤 Share...</button>
               <button id="shareMessengerRefBtn" type="button" class="btn btn-messenger btn-sm">💬 Messenger</button>
               <a href="${escapeHtml(waShareUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">WhatsApp</a>
               <a href="${escapeHtml(fbShareUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-facebook btn-sm">Facebook</a>
               <a href="${escapeHtml(genericMailto)}" class="btn btn-outline btn-sm">✉️ Email</a>
             </div>`
          : `<div style="padding:0.9rem 1rem; border-radius:var(--radius-sm); background:var(--brand-cream); border:1px solid var(--border-light); color:var(--text-secondary); font-size:0.88rem; margin-bottom:1rem;">
               Your reference code is currently not active. Please contact store admin if you need a reference code assigned.
             </div>`
      }

      ${
        profile?.referredByCode
          ? `<div style="font-size:0.84rem; color:var(--brand-green-800); background:var(--brand-green-50); border:1px solid #c3decb; padding:0.55rem 0.8rem; border-radius:var(--radius-sm); margin-bottom:1rem;">
               Registered via Reference Code: <strong>${escapeHtml(profile.referredByCode)}</strong>${profile.referredByName ? ` (${escapeHtml(profile.referredByName)})` : ""}
             </div>`
          : ""
      }

      <div class="ref-stats-row">
        <div class="ref-stat-box">
          <span>Products Bought via Your Code</span>
          <strong>${totalItemsPurchased}</strong>
        </div>
        <div class="ref-stat-box">
          <span>Available Discount Balance</span>
          <strong style="color:var(--success-600);">${formatBDT(availableCredit)}</strong>
        </div>
        <div class="ref-stat-box">
          <span>Total Referral Discount Earned</span>
          <strong>${formatBDT(totalEarned)}</strong>
        </div>
      </div>

      <h4 style="color:var(--brand-green-900); margin-bottom:0.65rem; font-size:1rem;">
        Items Purchased From Your Reference (${referralPurchases.length})
      </h4>

      ${
        referralPurchases.length === 0
          ? `<p style="font-size:0.88rem; color:var(--text-muted); padding:0.6rem 0;">
               No products purchased through your reference code yet. Share your link on Messenger or WhatsApp to start earning discounts!
             </p>`
          : `<div class="ref-table-wrap">
               <table class="ref-table">
                 <thead>
                   <tr>
                     <th>Date &amp; Order</th>
                     <th>Referred Buyer</th>
                     <th>Product Purchased</th>
                     <th>Item Total</th>
                     <th>Your Discount</th>
                     <th>Status</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${referralPurchases
                     .map((item) => {
                       const statusClass =
                         item.status === "available"
                           ? "status-confirmed"
                           : item.status === "redeemed"
                             ? "status-delivered"
                             : "status-cancelled";
                       return `
                       <tr>
                         <td>
                           <strong>${escapeHtml(item.orderId || "-")}</strong>
                           <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(formatDateTime(item.createdAt || item.createdAtMs))}</div>
                         </td>
                         <td>${escapeHtml(item.buyerName || "Customer")}</td>
                         <td>
                           <strong style="font-family:var(--font-bn);">${escapeHtml(item.productNameBn || item.productNameEn)}</strong>
                           <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(item.weightLabel || "")} &times; ${item.qty || 1}</div>
                         </td>
                         <td>${formatBDT(item.itemTotal)}</td>
                         <td><strong style="color:var(--success-600);">+${formatBDT(item.discountAmount)}</strong></td>
                         <td>
                           <span class="status-pill ${statusClass}">${escapeHtml(item.status || "available")}</span>
                           ${
                             item.status === "redeemed" && item.redeemedOrderId
                               ? `<div style="font-size:0.72rem; color:var(--text-muted); margin-top:2px;">Used on ${escapeHtml(item.redeemedOrderId)}</div>`
                               : ""
                           }
                         </td>
                       </tr>`;
                     })
                     .join("")}
                 </tbody>
               </table>
             </div>`
      }
    </div>
  `;
}

function wireReferralButtons() {
  const refCode = pageState.profile?.referenceCode || "";
  if (!refCode) return;
  const refLink = buildReferralLink(refCode);
  const shareText = `আসসালামু আলাইকুম! ${BRAND.nameBn} (${BRAND.nameEn}) থেকে সুন্দরবনের খাঁটি মধু, ঘরোয়া আচার ও জেলি অর্ডার করতে আমার রেফারেন্স লিংক দিয়ে রেজিস্টার করুন (কোড: ${refCode}): ${refLink}`;

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg, "success");
      return true;
    } catch {
      const inp = document.getElementById("myRefLinkInput");
      if (inp) {
        inp.select();
        document.execCommand?.("copy");
      }
      showToast(successMsg, "info");
      return false;
    }
  }

  document.getElementById("copyRefCodeBtn")?.addEventListener("click", () => {
    copyText(refCode, `Reference code "${refCode}" copied!`);
  });

  document.getElementById("copyRefLinkBtn")?.addEventListener("click", () => {
    copyText(refLink, "Referral registration link copied!");
  });

  document.getElementById("shareNativeRefBtn")?.addEventListener("click", async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${BRAND.nameEn} — Reference Code ${refCode}`,
          text: `Register on ${BRAND.nameEn} using my reference code (${refCode})!`,
          url: refLink,
        });
        logVisitorActivity("Shared Reference Link (Native Share)");
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    await copyText(shareText, "Share message & link copied! Paste it in any app.");
  });

  document.getElementById("shareMessengerRefBtn")?.addEventListener("click", async () => {
    logVisitorActivity("Shared Reference Link (Messenger)");
    await copyText(shareText, "Invite link copied! Opening Messenger — paste and send.");
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    if (isMobile) {
      window.location.href = `fb-messenger://share/?link=${encodeURIComponent(refLink)}`;
      setTimeout(() => {
        window.open("https://www.messenger.com/", "_blank", "noopener,noreferrer");
      }, 900);
    } else {
      window.open("https://www.messenger.com/", "_blank", "noopener,noreferrer");
    }
  });
}

function renderProfilePage() {
  const container = document.getElementById("profilePageContent");
  const { user, profile, isAdmin, orders } = pageState;
  if (!container || !user) return;

  const needsVerify = isFirebaseConfigured && user && !user.emailVerified;
  const defaultZone = profile?.defaultZone || "campus_pickup";

  container.innerHTML = `
    <div id="profileReferralSection">${renderReferralSectionHtml()}</div>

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

  wireReferralButtons();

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

function updateReferralSectionOnly() {
  const sec = document.getElementById("profileReferralSection");
  if (!sec || !pageState.user) return;
  sec.innerHTML = renderReferralSectionHtml();
  wireReferralButtons();
}

function bootProfilePage() {
  const capturedRef = captureReferralFromUrl();
  document.getElementById("currentYear").textContent = String(new Date().getFullYear());
  initVisitorTracking("Profile Page");

  const authBackdrop = document.getElementById("authModalBackdrop");
  document.getElementById("closeAuthModalBtn")?.addEventListener("click", () => authBackdrop?.classList.add("hidden"));
  authBackdrop?.addEventListener("click", (e) => {
    if (e.target === authBackdrop) authBackdrop.classList.add("hidden");
  });

  subscribeAuth(async ({ user, profile, isAdmin }) => {
    unsubReferralPurchases();
    unsubPromo();
    unsubProfile();

    pageState.user = user;
    pageState.profile = profile;
    pageState.isAdmin = isAdmin;

    if (!user) {
      renderGuestPrompt(capturedRef.code);
      if (capturedRef.fromUrl && capturedRef.code) {
        openAuthModal({ initialTab: "register", initialRefCode: capturedRef.code });
      }
      return;
    }

    attachVisitorIdentity(user, profile);
    pageState.orders = await getUserOrders(user.uid).catch(() => []);
    renderProfilePage();

    unsubPromo = subscribePromoSettings((cfg) => {
      pageState.promoSettings = cfg;
      updateReferralSectionOnly();
    }, true);

    unsubReferralPurchases = subscribeUserReferralPurchases(user.uid, (list) => {
      pageState.referralPurchases = list;
      updateReferralSectionOnly();
    });

    unsubProfile = subscribeUserProfile(user.uid, (liveProfile) => {
      if (liveProfile) {
        pageState.profile = liveProfile;
        updateReferralSectionOnly();
      }
    });
  });
}

bootProfilePage();
