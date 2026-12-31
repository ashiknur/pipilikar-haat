import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  sendEmailVerification,
  updateProfile,
  signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { auth, db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import {
  normalizeRefCode,
  getPendingReferralCode,
  clearPendingReferralCode,
  lookupReferralCode,
  reserveUniqueRefCodeForUser,
  syncLocalUserRecord,
} from "./referralService.js";

const googleProvider = new GoogleAuthProvider();
const localAuthListeners = new Set();

function notifyLocalAuth() {
  const user = localStore.get("local_user", null);
  const profile = user ? localStore.get(`user_profile_${user.uid}`, null) : null;
  const isAdmin = Boolean(user?.isLocalAdmin);
  localAuthListeners.forEach((cb) => cb({ user, profile, isAdmin }));
}

async function resolveReferralInfo(rawCode, selfUid) {
  const code = normalizeRefCode(rawCode);
  if (!code) return null;
  const found = await lookupReferralCode(code);
  if (!found || !found.uid) return null;
  if (found.uid === selfUid) return null;
  return {
    referredByUid: found.uid,
    referredByCode: found.code,
    referredByName: found.ownerName || "Member",
    referredAtMs: Date.now(),
  };
}

async function ensureUserDoc(user, extra = {}) {
  if (!isFirebaseConfigured || !db || !user) return null;
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);

  if (!snap.exists()) {
    const displayName = extra.displayName || user.displayName || "Customer";
    let referenceCode = "";
    try {
      referenceCode = await reserveUniqueRefCodeForUser(user.uid, displayName);
    } catch (err) {
      console.error("Could not reserve reference code:", err);
    }

    const candidateRefCode = normalizeRefCode(extra.referenceCode || getPendingReferralCode());
    const refInfo = candidateRefCode ? await resolveReferralInfo(candidateRefCode, user.uid) : null;
    if (candidateRefCode) {
      clearPendingReferralCode();
    }

    const newProfile = {
      uid: user.uid,
      email: (user.email || "").toLowerCase(),
      displayName,
      phone: extra.phone || "",
      address: extra.address || "",
      defaultZone: extra.defaultZone || "campus_pickup",
      orderCount: 0,
      referenceCode,
      referenceCodeDeletedByAdmin: false,
      referredByUid: refInfo?.referredByUid || "",
      referredByCode: refInfo?.referredByCode || "",
      referredByName: refInfo?.referredByName || "",
      referredAtMs: refInfo?.referredAtMs || null,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, newProfile);
    return { ...newProfile, orderCount: 0 };
  }

  // Existing user: backfill a random reference code ONLY if they never had one and admin did NOT delete it
  const existing = snap.data();
  if (!existing.referenceCode && !existing.referenceCodeDeletedByAdmin) {
    try {
      const code = await reserveUniqueRefCodeForUser(
        user.uid,
        existing.displayName || user.displayName || "Customer"
      );
      await setDoc(
        userRef,
        {
          uid: user.uid,
          orderCount: Number(existing.orderCount || 0),
          referenceCode: code,
          referenceCodeDeletedByAdmin: false,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      return { ...existing, referenceCode: code, referenceCodeDeletedByAdmin: false };
    } catch (err) {
      console.error("Backfill reference code error:", err);
    }
  }

  return existing;
}

export async function checkIsAdmin(user) {
  if (!user) return false;
  if (!isFirebaseConfigured) return Boolean(user.isLocalAdmin);
  try {
    const adminSnap = await getDoc(doc(db, "admins", user.uid));
    return adminSnap.exists() && adminSnap.data()?.active !== false;
  } catch {
    return false;
  }
}

export async function getUserProfile(uid) {
  if (!uid) return null;
  if (!isFirebaseConfigured) {
    return localStore.get(`user_profile_${uid}`, {
      uid,
      orderCount: 0,
      phone: "",
      address: "",
      defaultZone: "campus_pickup",
      referenceCode: "",
    });
  }
  try {
    const snap = await getDoc(doc(db, "users", uid));
    return snap.exists() ? snap.data() : null;
  } catch {
    return null;
  }
}

export async function updateUserProfile(uid, updates) {
  if (!uid) return;
  const allowedZones = ["campus_pickup", "inside", "outside"];
  const safeUpdates = {
    displayName: String(updates.displayName || "").trim().slice(0, 80),
    phone: String(updates.phone || "").trim().slice(0, 20),
    address: String(updates.address || "").trim().slice(0, 300),
    defaultZone: allowedZones.includes(updates.defaultZone) ? updates.defaultZone : "campus_pickup",
  };

  if (!isFirebaseConfigured) {
    const existing = localStore.get(`user_profile_${uid}`, { uid, orderCount: 0 });
    const next = { ...existing, ...safeUpdates };
    localStore.set(`user_profile_${uid}`, next);
    syncLocalUserRecord(next);
    notifyLocalAuth();
    return;
  }

  if (auth?.currentUser && safeUpdates.displayName) {
    await updateProfile(auth.currentUser, { displayName: safeUpdates.displayName }).catch(() => {});
  }

  const userRef = doc(db, "users", uid);
  const existing = await getDoc(userRef);
  const orderCount = existing.exists() ? Number(existing.data().orderCount || 0) : 0;

  await setDoc(
    userRef,
    {
      uid,
      ...safeUpdates,
      orderCount,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  // Keep ownerName in referral_codes synced if user has an active code
  const existingCode = existing.exists() ? normalizeRefCode(existing.data().referenceCode || "") : "";
  if (existingCode && safeUpdates.displayName) {
    await setDoc(
      doc(db, "referral_codes", existingCode),
      { uid, ownerName: safeUpdates.displayName, updatedAt: serverTimestamp() },
      { merge: true }
    ).catch(() => {});
  }
}

export function subscribeAuth(callback) {
  if (!isFirebaseConfigured || !auth) {
    localAuthListeners.add(callback);
    notifyLocalAuth();
    return () => localAuthListeners.delete(callback);
  }

  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      callback({ user: null, profile: null, isAdmin: false });
      return;
    }
    const [profile, isAdmin] = await Promise.all([
      ensureUserDoc(user),
      checkIsAdmin(user),
    ]);
    callback({ user, profile, isAdmin });
  });
}

export async function loginWithEmail(email, password) {
  if (!isFirebaseConfigured) {
    const uid = `local_${btoa(email.toLowerCase()).replace(/[^a-zA-Z0-9]/g, "").slice(0, 12)}`;
    const user = {
      uid,
      email: email.toLowerCase(),
      displayName: email.split("@")[0],
      emailVerified: true,
      isLocalAdmin: false,
    };
    localStore.set("local_user", user);
    let profile = localStore.get(`user_profile_${uid}`, null);
    if (!profile) {
      const code = await reserveUniqueRefCodeForUser(uid, user.displayName);
      profile = {
        uid,
        email: user.email,
        displayName: user.displayName,
        phone: "",
        address: "",
        defaultZone: "campus_pickup",
        orderCount: 0,
        referenceCode: code,
        referenceCodeDeletedByAdmin: false,
        referredByUid: "",
        referredByCode: "",
        referredByName: "",
        createdAtMs: Date.now(),
      };
      localStore.set(`user_profile_${uid}`, profile);
      syncLocalUserRecord(profile);
    }
    notifyLocalAuth();
    return user;
  }
  const cred = await signInWithEmailAndPassword(auth, email, password);
  await ensureUserDoc(cred.user);
  return cred.user;
}

export async function registerWithEmail({ name, email, password, phone, referenceCode = "" }) {
  const cleanRefInput = normalizeRefCode(referenceCode);
  if (cleanRefInput) {
    const validRef = await lookupReferralCode(cleanRefInput);
    if (!validRef) {
      throw new Error(`Reference code "${cleanRefInput}" was not found. Please check the code or leave it blank.`);
    }
  }

  if (!isFirebaseConfigured) {
    const uid = `local_${btoa(email.toLowerCase()).replace(/[^a-zA-Z0-9]/g, "").slice(0, 12)}`;
    const user = {
      uid,
      email: email.toLowerCase(),
      displayName: name.trim(),
      emailVerified: true,
      isLocalAdmin: false,
    };
    const myCode = await reserveUniqueRefCodeForUser(uid, user.displayName);
    const refInfo = cleanRefInput ? await resolveReferralInfo(cleanRefInput, uid) : null;
    if (cleanRefInput) clearPendingReferralCode();

    const profile = {
      uid,
      email: user.email,
      displayName: user.displayName,
      phone: phone || "",
      address: "",
      defaultZone: "campus_pickup",
      orderCount: 0,
      referenceCode: myCode,
      referenceCodeDeletedByAdmin: false,
      referredByUid: refInfo?.referredByUid || "",
      referredByCode: refInfo?.referredByCode || "",
      referredByName: refInfo?.referredByName || "",
      referredAtMs: refInfo?.referredAtMs || null,
      createdAtMs: Date.now(),
    };
    localStore.set("local_user", user);
    localStore.set(`user_profile_${uid}`, profile);
    syncLocalUserRecord(profile);
    notifyLocalAuth();
    return { user, profile, verificationSent: false };
  }

  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (name) {
    await updateProfile(cred.user, { displayName: name.trim() });
  }
  const profile = await ensureUserDoc(cred.user, {
    displayName: name.trim(),
    phone,
    referenceCode: cleanRefInput,
  });
  let verificationSent = false;
  try {
    await sendEmailVerification(cred.user);
    verificationSent = true;
  } catch {
    // Non-blocking
  }
  return { user: cred.user, profile, verificationSent };
}

export async function loginWithGoogle(optionalRefCode = "") {
  if (!isFirebaseConfigured) {
    throw new Error("Configure Firebase in js/config/firebase.js to use Google Sign-In.");
  }
  const cleanRefInput = normalizeRefCode(optionalRefCode || getPendingReferralCode());
  const cred = await signInWithPopup(auth, googleProvider);
  await ensureUserDoc(cred.user, { referenceCode: cleanRefInput });
  return cred.user;
}

export async function resendVerificationEmail() {
  if (!isFirebaseConfigured || !auth?.currentUser) return false;
  await sendEmailVerification(auth.currentUser);
  return true;
}

export async function logout() {
  if (!isFirebaseConfigured) {
    localStore.remove("local_user");
    notifyLocalAuth();
    return;
  }
  await signOut(auth);
}


export function subscribeUserProfile(uid, callback) {
  if (!uid) return () => {};
  if (!isFirebaseConfigured || !db) {
    callback(localStore.get(`user_profile_${uid}`, null));
    return () => {};
  }
  return onSnapshot(
    doc(db, "users", uid),
    (snap) => {
      if (snap.exists()) callback({ uid: snap.id, ...snap.data() });
    },
    (err) => console.error("User profile listener error:", err)
  );
}
