import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js";

/**
 * Replace these placeholder values with your Firebase Web App config
 * from Firebase Console -> Project Settings -> Your Apps -> Web App.
 */
export const FIREBASE_CONFIG = {
  apiKey: "YOUR_FIREBASE_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID",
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
