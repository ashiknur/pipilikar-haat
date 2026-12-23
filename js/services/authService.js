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
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { auth, db, isFirebaseConfigured, localStore } from "../config/firebase.js";

const googleProvider = new GoogleAuthProvider();
const localAuthListeners = new Set();

function notifyLocalAuth() {
  const user = localStore.get("local_user", null);
  const profile = user ? localStore.get(`user_profile_${user.uid}`, null) : null;
  const isAdmin = Boolean(user?.isLocalAdmin);
  localAuthListeners.forEach((cb) => cb({ user, profile, isAdmin }));
}

async function ensureUserDoc(user, extra = {}) {
  if (!isFirebaseConfigured || !db || !user) return null;
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) {
    const newProfile = {
      uid: user.uid,
      email: (user.email || "").toLowerCase(),
      displayName: extra.displayName || user.displayName || "Customer",
      phone: extra.phone || "",
      address: extra.address || "",
      defaultZone: extra.defaultZone || "inside",
      orderCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, newProfile);
    return { ...newProfile, orderCount: 0 };
  }
  return snap.data();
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
      defaultZone: "inside",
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
    defaultZone: allowedZones.includes(updates.defaultZone) ? updates.defaultZone : "inside",
  };

  if (!isFirebaseConfigured) {
    const existing = localStore.get(`user_profile_${uid}`, { uid, orderCount: 0 });
    localStore.set(`user_profile_${uid}`, { ...existing, ...safeUpdates });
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
    if (!localStore.get(`user_profile_${uid}`, null)) {
      localStore.set(`user_profile_${uid}`, {
        uid,
        email: user.email,
        displayName: user.displayName,
        phone: "",
        address: "",
        defaultZone: "inside",
        orderCount: 0,
      });
    }
    notifyLocalAuth();
    return user;
  }
  const cred = await signInWithEmailAndPassword(auth, email, password);
  await ensureUserDoc(cred.user);
  return cred.user;
}

export async function registerWithEmail({ name, email, password, phone }) {
  if (!isFirebaseConfigured) {
    const uid = `local_${btoa(email.toLowerCase()).replace(/[^a-zA-Z0-9]/g, "").slice(0, 12)}`;
    const user = {
      uid,
      email: email.toLowerCase(),
      displayName: name.trim(),
      emailVerified: true,
      isLocalAdmin: false,
    };
    localStore.set("local_user", user);
    localStore.set(`user_profile_${uid}`, {
      uid,
      email: user.email,
      displayName: user.displayName,
      phone: phone || "",
      address: "",
      defaultZone: "inside",
      orderCount: 0,
    });
    notifyLocalAuth();
    return { user, verificationSent: false };
  }

  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (name) {
    await updateProfile(cred.user, { displayName: name.trim() });
  }
  await ensureUserDoc(cred.user, { displayName: name.trim(), phone });
  let verificationSent = false;
  try {
    await sendEmailVerification(cred.user);
    verificationSent = true;
  } catch {
    // Non-blocking
  }
  return { user: cred.user, verificationSent };
}

export async function loginWithGoogle() {
  if (!isFirebaseConfigured) {
    throw new Error("Configure Firebase in js/config/firebase.js to use Google Sign-In.");
  }
  const cred = await signInWithPopup(auth, googleProvider);
  await ensureUserDoc(cred.user);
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
