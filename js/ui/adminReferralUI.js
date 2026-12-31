import { escapeHtml } from "../utils/sanitize.js";
import { formatBDT, formatDateTime, getProductPricing } from "../utils/format.js";
import { savePromoSettings } from "../services/settingsService.js";
import {
  getReferralConfig,
  generateRandomRefCode,
  normalizeRefCode,
  adminUpdateUserReferenceCode,
  adminDeleteUserReferenceCode,
  adminSaveReferralPurchase,
  adminDeleteReferralPurchase,
  adminClearUserReferralPurchases,
} from "../services/referralService.js";
import { showToast } from "./toast.js";

let userSearchTerm = "";
let purchaseReferrerFilter = "all";
let purchaseSearchTerm = "";

function getActionModalEls() {
  return {
    backdrop: document.getElementById("adminActionModalBackdrop"),
    titleEl: document.getElementById("adminActionModalTitle"),
    bodyEl: document.getElementById("adminActionModalBody"),
  };
}

export function renderReferralsTab(container, state) {
  const users = state.users || [];
  const purchases = state.referralPurchases || [];
  const refCfg = getReferralConfig(state.promoSettings);

  // Build quick stats per referrerUid
  const statsByUid = new Map();
  for (const p of purchases) {
    const uid = p.referrerUid;
    if (!uid) continue;
    const cur = statsByUid.get(uid) || { count: 0, available: 0, total: 0 };
    cur.count += 1;
    if (p.status === "available") cur.available += Number(p.discountAmount || 0);
    if (p.status !== "cancelled") cur.total += Number(p.discountAmount || 0);
    statsByUid.set(uid, cur);
  }

  const totalAvailableCredit = purchases
    .filter((p) => p.status === "available")
    .reduce((s, p) => s + Number(p.discountAmount || 0), 0);

  const uTerm = userSearchTerm.trim().toLowerCase();
  const filteredUsers = uTerm
    ? users.filter(
        (u) =>
          (u.displayName || "").toLowerCase().includes(uTerm) ||
          (u.email || "").toLowerCase().includes(uTerm) ||
          (u.referenceCode || "").toLowerCase().includes(uTerm) ||
          (u.referredByCode || "").toLowerCase().includes(uTerm)
      )
    : users;

  const pTerm = purchaseSearchTerm.trim().toLowerCase();
  const filteredPurchases = purchases.filter((p) => {
    if (purchaseReferrerFilter !== "all" && p.referrerUid !== purchaseReferrerFilter) {
      return false;
    }
    if (!pTerm) return true;
    return (
      (p.productNameBn || "").toLowerCase().includes(pTerm) ||
      (p.productNameEn || "").toLowerCase().includes(pTerm) ||
      (p.referrerName || "").toLowerCase().includes(pTerm) ||
      (p.referrerCode || "").toLowerCase().includes(pTerm) ||
      (p.buyerName || "").toLowerCase().includes(pTerm) ||
      (p.orderId || "").toLowerCase().includes(pTerm)
    );
  });

  const selectedReferrerUser =
    purchaseReferrerFilter !== "all"
      ? users.find((u) => u.uid === purchaseReferrerFilter)
      : null;

  container.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><span>Registered Users</span><strong>${users.length}</strong></div>
      <div class="stat-card"><span>Active Reference Codes</span><strong>${users.filter((u) => Boolean(u.referenceCode)).length}</strong></div>
      <div class="stat-card"><span>Referred Product Purchases</span><strong>${purchases.length}</strong></div>
      <div class="stat-card"><span>Available Referral Credit</span><strong>${formatBDT(totalAvailableCredit)}</strong></div>
    </div>

    <!-- 1. Referral Discount Settings -->
    <div class="panel-card">
      <div class="panel-card-header">
        <div>
          <h3>Referral Discount Program Settings</h3>
          <small style="color:var(--text-muted);">Controls how much discount a referrer earns for each product purchased by someone they referred.</small>
        </div>
      </div>
      <form id="adminReferralSettingsForm">
        <label style="display:flex; align-items:center; gap:0.5rem; font-weight:700; margin-bottom:0.85rem;">
          <input id="refProgEnabled" type="checkbox" ${refCfg.enabled ? "checked" : ""} />
          Enable Referral Purchase Discounts
        </label>
        <div class="form-row">
          <div class="form-group">
            <label for="refRewardType">Discount Per Purchased Product</label>
            <select id="refRewardType" class="select">
              <option value="percent" ${refCfg.rewardType === "percent" ? "selected" : ""}>Percentage (%) of each product's price</option>
              <option value="fixed" ${refCfg.rewardType === "fixed" ? "selected" : ""}>Fixed BDT (৳) per product unit</option>
            </select>
          </div>
          <div class="form-group">
            <label for="refRewardValue">Discount Value (% or ৳)</label>
            <input id="refRewardValue" class="input" type="number" min="0" max="10000" required value="${refCfg.rewardValue}" />
          </div>
        </div>
        <button id="saveRefSettingsBtn" type="submit" class="btn btn-primary btn-sm">Save Referral Settings</button>
      </form>
    </div>

    <!-- 2. Users & Reference Codes Table -->
    <div class="panel-card">
      <div class="panel-card-header">
        <div>
          <h3>Users &amp; Reference Codes (${filteredUsers.length})</h3>
          <small style="color:var(--text-muted);">Edit or delete any user's reference code at any time.</small>
        </div>
        <input id="refUsersSearchInput" class="input" type="search" placeholder="Search user, email, code..." value="${escapeHtml(userSearchTerm)}" style="max-width:260px;" />
      </div>

      ${
        filteredUsers.length === 0
          ? `<p style="color:var(--text-muted);">No matching users found.</p>`
          : `<div class="data-table-wrap">
               <table class="data-table">
                 <thead>
                   <tr>
                     <th>User</th>
                     <th>Reference Code</th>
                     <th>Referred By</th>
                     <th>Referred Items</th>
                     <th>Available Discount</th>
                     <th>Actions</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${filteredUsers
                     .map((u) => {
                       const st = statsByUid.get(u.uid) || { count: 0, available: 0, total: 0 };
                       return `
                       <tr>
                         <td>
                           <strong>${escapeHtml(u.displayName || "Customer")}</strong>
                           <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(u.email || "")}</div>
                           ${u.phone ? `<div style="font-size:0.78rem;">${escapeHtml(u.phone)}</div>` : ""}
                         </td>
                         <td>
                           ${
                             u.referenceCode
                               ? `<code style="font-weight:700; font-size:0.9rem; color:var(--brand-green-900); background:var(--brand-green-50); padding:0.2rem 0.45rem; border-radius:4px;">${escapeHtml(u.referenceCode)}</code>`
                               : `<span class="status-pill status-cancelled">None / Deleted</span>`
                           }
                         </td>
                         <td>
                           ${
                             u.referredByCode
                               ? `<strong>${escapeHtml(u.referredByName || "Member")}</strong><div style="font-size:0.76rem; color:var(--text-muted);">${escapeHtml(u.referredByCode)}</div>`
                               : `<span style="color:var(--text-muted); font-size:0.82rem;">—</span>`
                           }
                         </td>
                         <td>
                           <strong>${st.count}</strong>
                           ${
                             st.count > 0
                               ? `<div><button type="button" class="filter-reset" data-filter-ref-uid="${escapeHtml(u.uid)}" style="font-size:0.76rem;">View list &darr;</button></div>`
                               : ""
                           }
                         </td>
                         <td>
                           <strong style="color:var(--success-600);">${formatBDT(st.available)}</strong>
                           <div style="font-size:0.74rem; color:var(--text-muted);">Total: ${formatBDT(st.total)}</div>
                         </td>
                         <td style="white-space:nowrap;">
                           <button type="button" class="btn btn-outline btn-sm" data-edit-refcode="${escapeHtml(u.uid)}">✏️ ${u.referenceCode ? "Edit Code" : "Assign Code"}</button>
                           ${
                             u.referenceCode
                               ? `<button type="button" class="btn btn-danger btn-sm" data-del-refcode="${escapeHtml(u.uid)}">🗑️ Delete Code</button>`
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

    <!-- 3. Reference Purchase List (All Users) -->
    <div class="panel-card">
      <div class="panel-card-header">
        <div>
          <h3>Reference Purchase List (${filteredPurchases.length})</h3>
          <small style="color:var(--text-muted);">Every product purchased via a reference code. Edit or delete any entry, or clear a user's list.</small>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:0.5rem;">
          <button id="adminAddRefPurchaseBtn" type="button" class="btn btn-primary btn-sm">+ Add Entry</button>
          ${
            selectedReferrerUser && filteredPurchases.length > 0
              ? `<button id="adminClearUserRefListBtn" type="button" class="btn btn-danger btn-sm">🗑️ Clear ${escapeHtml(selectedReferrerUser.displayName || "User")}'s List</button>`
              : ""
          }
        </div>
      </div>

      <div style="display:flex; flex-wrap:wrap; gap:0.65rem; margin-bottom:1rem;">
        <select id="refPurchaseReferrerSelect" class="select" style="max-width:280px;">
          <option value="all" ${purchaseReferrerFilter === "all" ? "selected" : ""}>All Referrers (${purchases.length} items)</option>
          ${users
            .map((u) => {
              const c = statsByUid.get(u.uid)?.count || 0;
              return `<option value="${escapeHtml(u.uid)}" ${purchaseReferrerFilter === u.uid ? "selected" : ""}>${escapeHtml(u.displayName || u.email || u.uid)} ${u.referenceCode ? `[${escapeHtml(u.referenceCode)}]` : ""} (${c})</option>`;
            })
            .join("")}
        </select>
        <input id="refPurchaseSearchInput" class="input" type="search" placeholder="Search product, buyer, order ID, code..." value="${escapeHtml(purchaseSearchTerm)}" style="flex:1; min-width:200px;" />
      </div>

      ${
        filteredPurchases.length === 0
          ? `<p style="color:var(--text-muted);">No reference purchases recorded in this filter.</p>`
          : `<div class="data-table-wrap">
               <table class="data-table">
                 <thead>
                   <tr>
                     <th>Date &amp; Order</th>
                     <th>Referrer &amp; Code</th>
                     <th>Buyer</th>
                     <th>Purchased Product</th>
                     <th>Discount</th>
                     <th>Status</th>
                     <th>Actions</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${filteredPurchases
                     .map((p) => {
                       const statusClass =
                         p.status === "available"
                           ? "status-confirmed"
                           : p.status === "redeemed"
                             ? "status-delivered"
                             : "status-cancelled";
                       return `
                       <tr>
                         <td>
                           <strong>${escapeHtml(p.orderId || "-")}</strong>
                           <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(formatDateTime(p.createdAt || p.createdAtMs))}</div>
                         </td>
                         <td>
                           <strong>${escapeHtml(p.referrerName || "Member")}</strong>
                           <div style="font-size:0.76rem; color:var(--brand-green-800); font-weight:700;">${escapeHtml(p.referrerCode || "-")}</div>
                         </td>
                         <td>
                           <strong>${escapeHtml(p.buyerName || "Customer")}</strong>
                           <div style="font-size:0.76rem; color:var(--text-muted);">${escapeHtml(p.buyerEmail || "")}</div>
                         </td>
                         <td>
                           <strong style="font-family:var(--font-bn);">${escapeHtml(p.productNameBn || p.productNameEn)}</strong>
                           <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(p.weightLabel || "")} &times; ${p.qty || 1} &bull; ${formatBDT(p.itemTotal)}</div>
                         </td>
                         <td><strong style="color:var(--success-600);">${formatBDT(p.discountAmount)}</strong></td>
                         <td>
                           <span class="status-pill ${statusClass}">${escapeHtml(p.status || "available")}</span>
                           ${
                             p.status === "redeemed" && p.redeemedOrderId
                               ? `<div style="font-size:0.72rem; color:var(--text-muted); margin-top:2px;">${escapeHtml(p.redeemedOrderId)}</div>`
                               : ""
                           }
                         </td>
                         <td style="white-space:nowrap;">
                           <button type="button" class="btn btn-outline btn-sm" data-edit-refpurchase="${escapeHtml(p.id)}">✏️ Edit</button>
                           <button type="button" class="btn btn-danger btn-sm" data-del-refpurchase="${escapeHtml(p.id)}">🗑️ Delete</button>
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

  // Wire Referral Program Settings
  document.getElementById("adminReferralSettingsForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("saveRefSettingsBtn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Saving...";
    }
    try {
      await savePromoSettings({
        referralProgram: {
          enabled: document.getElementById("refProgEnabled").checked,
          rewardType: document.getElementById("refRewardType").value,
          rewardValue: Number(document.getElementById("refRewardValue").value || 0),
        },
      });
      showToast("Referral discount settings saved.", "success");
    } catch (err) {
      showToast(err.message || "Could not save referral settings.", "error");
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Save Referral Settings";
      }
    }
  });

  // Search & filter bindings
  document.getElementById("refUsersSearchInput")?.addEventListener("input", (e) => {
    userSearchTerm = e.target.value;
    renderReferralsTab(container, state);
    const inp = document.getElementById("refUsersSearchInput");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  document.getElementById("refPurchaseReferrerSelect")?.addEventListener("change", (e) => {
    purchaseReferrerFilter = e.target.value;
    renderReferralsTab(container, state);
  });

  document.getElementById("refPurchaseSearchInput")?.addEventListener("input", (e) => {
    purchaseSearchTerm = e.target.value;
    renderReferralsTab(container, state);
    const inp = document.getElementById("refPurchaseSearchInput");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  container.querySelectorAll("[data-filter-ref-uid]").forEach((btn) =>
    btn.addEventListener("click", () => {
      purchaseReferrerFilter = btn.dataset.filterRefUid;
      renderReferralsTab(container, state);
      document.getElementById("refPurchaseReferrerSelect")?.scrollIntoView({ behavior: "smooth", block: "center" });
    })
  );

  // Edit / Delete User Reference Code
  container.querySelectorAll("[data-edit-refcode]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const userObj = users.find((u) => u.uid === btn.dataset.editRefcode);
      if (userObj) openEditRefCodeModal(userObj);
    })
  );

  container.querySelectorAll("[data-del-refcode]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const userObj = users.find((u) => u.uid === btn.dataset.delRefcode);
      if (userObj) openDeleteRefCodeModal(userObj);
    })
  );

  // Add / Edit / Delete Reference Purchase Entry
  document.getElementById("adminAddRefPurchaseBtn")?.addEventListener("click", () => {
    openEditRefPurchaseModal(null, users, state.products || []);
  });

  container.querySelectorAll("[data-edit-refpurchase]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const entry = purchases.find((p) => p.id === btn.dataset.editRefpurchase);
      if (entry) openEditRefPurchaseModal(entry, users, state.products || []);
    })
  );

  container.querySelectorAll("[data-del-refpurchase]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const entry = purchases.find((p) => p.id === btn.dataset.delRefpurchase);
      if (!entry) return;
      if (
        !confirm(
          `Delete referral purchase "${entry.productNameBn || entry.productNameEn}" (${formatBDT(entry.discountAmount)} discount) from ${entry.referrerName || "user"}'s list?`
        )
      ) {
        return;
      }
      try {
        await adminDeleteReferralPurchase(entry.id);
        showToast("Reference purchase entry deleted.", "success");
      } catch (err) {
        showToast(err.message || "Could not delete entry.", "error");
      }
    })
  );

  // Clear all reference purchases for selected user
  document.getElementById("adminClearUserRefListBtn")?.addEventListener("click", async () => {
    if (!selectedReferrerUser) return;
    if (
      !confirm(
        `Caution: Permanently delete ALL ${filteredPurchases.length} reference purchase entries for ${selectedReferrerUser.displayName || selectedReferrerUser.email}? This cannot be undone.`
      )
    ) {
      return;
    }
    try {
      await adminClearUserReferralPurchases(selectedReferrerUser.uid);
      showToast("User's reference purchase list cleared.", "success");
    } catch (err) {
      showToast(err.message || "Could not clear list.", "error");
    }
  });
}

// ==================== MODAL: EDIT / ASSIGN USER REFERENCE CODE ====================

function openEditRefCodeModal(userRecord) {
  const { backdrop, titleEl, bodyEl } = getActionModalEls();
  if (!backdrop || !bodyEl) return;

  titleEl.textContent = `Edit Reference Code — ${userRecord.displayName || userRecord.email || "User"}`;

  bodyEl.innerHTML = `
    <form id="editRefCodeForm">
      <div style="background:var(--brand-cream); border:1px solid var(--border-light); border-radius:var(--radius-sm); padding:0.75rem 0.9rem; margin-bottom:1rem; font-size:0.86rem;">
        <strong>${escapeHtml(userRecord.displayName || "Customer")}</strong>
        <div style="color:var(--text-muted);">${escapeHtml(userRecord.email || "")}</div>
        <div style="margin-top:0.25rem;">Current Code: <strong>${escapeHtml(userRecord.referenceCode || "None")}</strong></div>
      </div>

      <div class="form-group">
        <label for="newRefCodeInput">New Reference Code (Letters, numbers, hyphens — min 4 chars)</label>
        <div style="display:flex; gap:0.5rem;">
          <input id="newRefCodeInput" class="input" type="text" required minlength="4" maxlength="20" value="${escapeHtml(userRecord.referenceCode || generateRandomRefCode())}" style="text-transform:uppercase; font-family:monospace; font-weight:700;" />
          <button id="genRandomRefBtn" type="button" class="btn btn-outline btn-sm">🎲 Random</button>
        </div>
      </div>

      <button id="saveRefCodeSubmitBtn" type="submit" class="btn btn-primary btn-block">Save Reference Code</button>
    </form>
  `;

  backdrop.classList.remove("hidden");

  document.getElementById("genRandomRefBtn")?.addEventListener("click", () => {
    const inp = document.getElementById("newRefCodeInput");
    if (inp) inp.value = generateRandomRefCode();
  });

  document.getElementById("editRefCodeForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("saveRefCodeSubmitBtn");
    btn.disabled = true;
    btn.textContent = "Saving...";
    try {
      const code = normalizeRefCode(document.getElementById("newRefCodeInput").value);
      const saved = await adminUpdateUserReferenceCode(userRecord, code);
      showToast(`Reference code updated to "${saved}".`, "success");
      backdrop.classList.add("hidden");
    } catch (err) {
      showToast(err.message || "Could not update reference code.", "error");
      btn.disabled = false;
      btn.textContent = "Save Reference Code";
    }
  });
}

// ==================== MODAL: CAUTIOUS DELETE REFERENCE CODE ====================

function openDeleteRefCodeModal(userRecord) {
  const { backdrop, titleEl, bodyEl } = getActionModalEls();
  if (!backdrop || !bodyEl) return;

  titleEl.textContent = `Delete Reference Code — ${userRecord.referenceCode}`;

  bodyEl.innerHTML = `
    <div class="delete-caution-banner">
      <strong>⚠️ Caution: Delete User's Reference Code</strong>
      Deleting <code>${escapeHtml(userRecord.referenceCode)}</code> will deactivate this user's referral link immediately. New visitors clicking their old link will no longer register under this code. (You can assign a new code later if needed.)
    </div>
    <p style="font-size:0.88rem; margin-bottom:1rem;">
      User: <strong>${escapeHtml(userRecord.displayName || "Customer")}</strong> (${escapeHtml(userRecord.email || "")})
    </p>
    <div style="display:flex; gap:0.6rem;">
      <button id="confirmDelRefCodeBtn" type="button" class="btn btn-danger" style="flex:1;">🗑️ Delete Reference Code</button>
      <button id="cancelDelRefCodeBtn" type="button" class="btn btn-outline">Cancel</button>
    </div>
  `;

  backdrop.classList.remove("hidden");

  document.getElementById("cancelDelRefCodeBtn")?.addEventListener("click", () => {
    backdrop.classList.add("hidden");
  });

  document.getElementById("confirmDelRefCodeBtn")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "Deleting...";
    try {
      await adminDeleteUserReferenceCode(userRecord);
      showToast(`Reference code "${userRecord.referenceCode}" deleted.`, "success");
      backdrop.classList.add("hidden");
    } catch (err) {
      showToast(err.message || "Could not delete reference code.", "error");
      btn.disabled = false;
      btn.textContent = "🗑️ Delete Reference Code";
    }
  });
}

// ==================== MODAL: ADD / EDIT REFERENCE PURCHASE ENTRY ====================

function openEditRefPurchaseModal(entry, users = [], products = []) {
  const { backdrop, titleEl, bodyEl } = getActionModalEls();
  if (!backdrop || !bodyEl) return;

  titleEl.textContent = entry ? `Edit Reference Purchase (${entry.orderId || entry.id})` : "Add Reference Purchase Entry";

  bodyEl.innerHTML = `
    <form id="editRefPurchaseForm">
      <div class="form-row">
        <div class="form-group">
          <label for="rpReferrerUid">Referrer (Who Gets the Discount) *</label>
          <select id="rpReferrerUid" class="select" required>
            <option value="">-- Select user --</option>
            ${users
              .map(
                (u) => `<option value="${escapeHtml(u.uid)}" ${entry?.referrerUid === u.uid ? "selected" : ""}>${escapeHtml(u.displayName || u.email || u.uid)} ${u.referenceCode ? `(${escapeHtml(u.referenceCode)})` : ""}</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="form-group">
          <label for="rpStatus">Reward Status</label>
          <select id="rpStatus" class="select">
            ${["available", "redeemed", "cancelled"]
              .map((s) => `<option value="${s}" ${(entry?.status || "available") === s ? "selected" : ""}>${s}</option>`)
              .join("")}
          </select>
        </div>
      </div>

      ${
        !entry && products.length > 0
          ? `<div class="form-group">
               <label for="rpQuickProduct">Quick Fill From Catalog (Optional)</label>
               <select id="rpQuickProduct" class="select">
                 <option value="">-- Pick a product to auto-fill --</option>
                 ${products
                   .map((p) => {
                     const { sellingPrice } = getProductPricing(p);
                     return `<option value="${escapeHtml(p.id)}">${escapeHtml(p.nameBn)} (${escapeHtml(p.weightLabel)}) — ${formatBDT(sellingPrice)}</option>`;
                   })
                   .join("")}
               </select>
             </div>`
          : ""
      }

      <div class="form-row">
        <div class="form-group">
          <label for="rpProductName">Product Name *</label>
          <input id="rpProductName" class="input" type="text" required value="${escapeHtml(entry?.productNameBn || entry?.productNameEn || "")}" />
        </div>
        <div class="form-group">
          <label for="rpWeightLabel">Weight</label>
          <input id="rpWeightLabel" class="input" type="text" placeholder="e.g. 1 kg" value="${escapeHtml(entry?.weightLabel || "")}" />
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="rpQty">Quantity *</label>
          <input id="rpQty" class="input" type="number" min="1" required value="${entry?.qty ?? 1}" />
        </div>
        <div class="form-group">
          <label for="rpItemTotal">Purchased Item Total (৳) *</label>
          <input id="rpItemTotal" class="input" type="number" min="0" required value="${entry?.itemTotal ?? 0}" />
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="rpDiscountAmount">Referrer Discount Earned (৳) *</label>
          <input id="rpDiscountAmount" class="input" type="number" min="0" required value="${entry?.discountAmount ?? 0}" />
        </div>
        <div class="form-group">
          <label for="rpOrderId">Order ID</label>
          <input id="rpOrderId" class="input" type="text" placeholder="e.g. PH-261231-ABCD" value="${escapeHtml(entry?.orderId || "")}" />
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="rpBuyerName">Buyer Name</label>
          <input id="rpBuyerName" class="input" type="text" value="${escapeHtml(entry?.buyerName || "")}" />
        </div>
        <div class="form-group">
          <label for="rpRedeemedOrderId">Redeemed On Order ID (if redeemed)</label>
          <input id="rpRedeemedOrderId" class="input" type="text" value="${escapeHtml(entry?.redeemedOrderId || "")}" />
        </div>
      </div>

      <button id="saveRefPurchaseBtn" type="submit" class="btn btn-primary btn-block">${entry ? "Save Changes" : "Add Referral Purchase"}</button>
    </form>
  `;

  backdrop.classList.remove("hidden");

  document.getElementById("rpQuickProduct")?.addEventListener("change", (e) => {
    const prod = products.find((p) => p.id === e.target.value);
    if (!prod) return;
    const { sellingPrice } = getProductPricing(prod);
    document.getElementById("rpProductName").value = prod.nameBn || prod.nameEn;
    document.getElementById("rpWeightLabel").value = prod.weightLabel || "";
    document.getElementById("rpItemTotal").value = String(sellingPrice);
    document.getElementById("rpDiscountAmount").value = String(Math.max(1, Math.round(sellingPrice * 0.05)));
  });

  document.getElementById("editRefPurchaseForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("saveRefPurchaseBtn");
    btn.disabled = true;
    btn.textContent = "Saving...";
    try {
      const refUid = document.getElementById("rpReferrerUid").value;
      const refUser = users.find((u) => u.uid === refUid);
      const prodName = document.getElementById("rpProductName").value.trim();

      await adminSaveReferralPurchase({
        id: entry?.id,
        referrerUid: refUid,
        referrerCode: refUser?.referenceCode || entry?.referrerCode || "",
        referrerName: refUser?.displayName || refUser?.email || entry?.referrerName || "Member",
        buyerUid: entry?.buyerUid || "manual",
        buyerName: document.getElementById("rpBuyerName").value.trim() || "Customer",
        buyerEmail: entry?.buyerEmail || "",
        orderId: document.getElementById("rpOrderId").value.trim() || "MANUAL",
        productId: entry?.productId || "manual",
        productNameBn: prodName,
        productNameEn: prodName,
        weightLabel: document.getElementById("rpWeightLabel").value.trim(),
        qty: Number(document.getElementById("rpQty").value || 1),
        itemTotal: Number(document.getElementById("rpItemTotal").value || 0),
        discountAmount: Number(document.getElementById("rpDiscountAmount").value || 0),
        status: document.getElementById("rpStatus").value,
        redeemedOrderId: document.getElementById("rpRedeemedOrderId").value.trim(),
        createdAtMs: entry?.createdAtMs || Date.now(),
      });

      showToast(entry ? "Reference purchase updated." : "Reference purchase added.", "success");
      backdrop.classList.add("hidden");
    } catch (err) {
      showToast(err.message || "Could not save reference purchase.", "error");
      btn.disabled = false;
      btn.textContent = entry ? "Save Changes" : "Add Referral Purchase";
    }
  });
}
