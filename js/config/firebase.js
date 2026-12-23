import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js";

/**
 * Firebase Web App configuration for Pipilikar Haat.
 * Secured via Firestore Security Rules (firebase/firestore.rules)
 * and HTTP referrer restrictions in Google Cloud Console.
 */
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDMuYlTTaVsX-RwjLKpUlFG8ZXi8-i7ETw",
  authDomain: "pipilikar-haat.firebaseapp.com",
  projectId: "pipilikar-haat",
  storageBucket: "pipilikar-haat.firebasestorage.app",
  messagingSenderId: "367067965658",
  appId: "1:367067965658:web:486fbaf937067ee66f5de3",
};

export const isFirebaseConfigured =
  Boolean(FIREBASE_CONFIG.apiKey) &&
  !FIREBASE_CONFIG.apiKey.startsWith("YOUR_") &&
  Boolean(FIREBASE_CONFIG.projectId) &&
  !FIREBASE_CONFIG.projectId.startsWith("YOUR_");

let app = null;
let auth = null;
let db = null;
let storage = null;

if (isFirebaseConfigured) {
  app = initializeApp(FIREBASE_CONFIG);
  auth = getAuth(app);
  db = getFirestore(app);
  try {
    storage = getStorage(app);
  } catch {
    storage = null;
  }
} else {
  console.info(
    "[Pipilikar Haat] Running in local preview mode. Paste your Firebase config in js/config/firebase.js to activate cloud sync and authentication."
  );
}

export { app, auth, db, storage };

/**
 * Safe localStorage wrapper used for guest carts and local-preview fallback.
 */
export const localStore = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(`ph_${key}`);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`ph_${key}`, JSON.stringify(value));
    } catch {
      // Ignore quota errors
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(`ph_${key}`);
    } catch {
      // Ignore
    }
  },
};
