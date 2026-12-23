import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  increment,
  serverTimestamp,
  orderBy,
  query,
  limit,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db, isFirebaseConfigured, localStore } from "../config/firebase.js";
import { getLocalDateKey } from "../utils/format.js";

let sessionInfo = null;
let pendingActivities = [];
let flushTimer = null;

function getOrCreateVisitorId() {
  let id = localStore.get("visitor_uid", null);
  if (!id) {
    id = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStore.set("visitor_uid", id);
  }
  return id;
}

function getOrCreateSessionId(todayKey) {
  const storageKey = `ph_session_${todayKey}`;
  let sid = null;
  try {
    sid = sessionStorage.getItem(storageKey);
    if (!sid) {
      sid = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      sessionStorage.setItem(storageKey, sid);
    }
  } catch {
    sid = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }
  return sid;
}

function detectDevice() {
  const ua = navigator.userAgent || "";
  if (/Mobi|Android|iPhone|iPad/i.test(ua)) return "Mobile";
  return "Desktop";
}

function detectBrowser() {
  const ua = navigator.userAgent || "";
  if (ua.includes("Edg")) return "Edge";
  if (ua.includes("Chrome")) return "Chrome";
  if (ua.includes("Firefox")) return "Firefox";
  if (ua.includes("Safari")) return "Safari";
  return "Browser";
}

function getReferrerHost() {
  if (!document.referrer) return "Direct";
  try {
    const host = new URL(document.referrer).hostname;
    if (host === window.location.hostname) return "Internal";
    return host;
  } catch {
    return "Direct";
  }
}

/**
 * Initializes visitor tracking for the current page visit.
 * Tracks:
 * - Total visits & unique visitors since first deployment (`analytics/summary`)
 * - Daily visits & unique visitors (`analytics_days/{YYYY-MM-DD}`)
 * - Per-visitor session & activity trail (`analytics_days/{YYYY-MM-DD}/visitors/{sessionId}`)
 */
export async function initVisitorTracking(pageName = "Storefront") {
  const todayKey = getLocalDateKey();
  const visitorId = getOrCreateVisitorId();
  const sessionId = getOrCreateSessionId(todayKey);

  const isGlobalUnique = !localStore.get("counted_global_visit", false);
  const isDailyUnique = !localStore.get(`counted_day_${todayKey}`, false);

  let isNewSession = true;
  try {
    isNewSession = !sessionStorage.getItem(`ph_session_logged_${todayKey}`);
    sessionStorage.setItem(`ph_session_logged_${todayKey}`, "1");
  } catch {
    isNewSession = true;
  }

  localStore.set("counted_global_visit", true);
  localStore.set(`counted_day_${todayKey}`, true);

  sessionInfo = {
    date: todayKey,
    visitorId,
    sessionId,
    device: detectDevice(),
    browser: detectBrowser(),
    referrer: getReferrerHost(),
    landingPage: window.location.pathname || "/index.html",
    userEmail: "",
    userName: "Guest",
    uid: "",
    firstSeenMs: Date.now(),
    lastActiveMs: Date.now(),
    activities: [
      {
        action: `Visited ${pageName}`,
        at: Date.now(),
      },
    ],
  };

  if (!isFirebaseConfigured || !db) {
    // Local preview analytics storage
    const summary = localStore.get("analytics_summary", {
      totalVisits: 0,
      uniqueVisitors: 0,
      firstDeployedAtMs: Date.now(),
    });
    if (isNewSession) summary.totalVisits += 1;
    if (isGlobalUnique) summary.uniqueVisitors += 1;
    localStore.set("analytics_summary", summary);

    const days = localStore.get("analytics_days", {});
    const dayDoc = days[todayKey] || { date: todayKey, totalVisits: 0, uniqueVisitors: 0, pageViews: 0 };
    if (isNewSession) dayDoc.totalVisits += 1;
    if (isDailyUnique) dayDoc.uniqueVisitors += 1;
    dayDoc.pageViews += 1;
    days[todayKey] = dayDoc;
    localStore.set("analytics_days", days);

    const visitorsByDay = localStore.get("analytics_visitors", {});
    const dayMap = visitorsByDay[todayKey] || {};
    const existing = dayMap[sessionId];
    if (existing) {
      existing.lastActiveMs = Date.now();
      existing.activities = [...(existing.activities || []), ...sessionInfo.activities].slice(-50);
      dayMap[sessionId] = existing;
    } else {
      dayMap[sessionId] = sessionInfo;
    }
    visitorsByDay[todayKey] = dayMap;
    localStore.set("analytics_visitors", visitorsByDay);
    return;
  }

  try {
    // 1. Update global summary counters
    if (isNewSession || isGlobalUnique) {
      await setDoc(
        doc(db, "analytics", "summary"),
        {
          totalVisits: increment(isNewSession ? 1 : 0),
          uniqueVisitors: increment(isGlobalUnique ? 1 : 0),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }

    // 2. Update daily counters
    await setDoc(
      doc(db, "analytics_days", todayKey),
      {
        date: todayKey,
        totalVisits: increment(isNewSession ? 1 : 0),
        uniqueVisitors: increment(isDailyUnique ? 1 : 0),
        pageViews: increment(1),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    // 3. Create/update session visitor doc
    const visitorRef = doc(db, "analytics_days", todayKey, "visitors", sessionId);
    const prevActivities = localStore.get(`session_acts_${todayKey}_${sessionId}`, []);
    const merged = [...prevActivities, ...sessionInfo.activities].slice(-50);
    localStore.set(`session_acts_${todayKey}_${sessionId}`, merged);
    sessionInfo.activities = merged;

    await setDoc(
      visitorRef,
      {
        visitorId: sessionInfo.visitorId,
        sessionId: sessionInfo.sessionId,
        date: todayKey,
        device: sessionInfo.device,
        browser: sessionInfo.browser,
        referrer: sessionInfo.referrer,
        landingPage: sessionInfo.landingPage,
        userName: sessionInfo.userName,
        userEmail: sessionInfo.userEmail,
        uid: sessionInfo.uid,
        firstSeenMs: prevActivities[0]?.at || sessionInfo.firstSeenMs,
        lastActiveMs: Date.now(),
        activities: merged,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn("[Analytics] Non-blocking tracking warning:", err?.message);
  }
}

export function attachVisitorIdentity(user, profile) {
  if (!sessionInfo || !user) return;
  sessionInfo.uid = user.uid || "";
  sessionInfo.userEmail = user.email || "";
  sessionInfo.userName = profile?.displayName || user.displayName || user.email || "Signed-in User";
  scheduleFlush();
}

export function logVisitorActivity(actionText) {
  if (!sessionInfo || !actionText) return;
  const clean = String(actionText).trim().slice(0, 140);
  pendingActivities.push({ action: clean, at: Date.now() });
  scheduleFlush();
}

function scheduleFlush() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(flushActivities, 1500);
}

async function flushActivities() {
  if (!sessionInfo) return;
  const { date, sessionId } = sessionInfo;
  const storageKey = `session_acts_${date}_${sessionId}`;
  const prev = localStore.get(storageKey, sessionInfo.activities || []);
  const merged = [...prev, ...pendingActivities].slice(-50);
  pendingActivities = [];
  sessionInfo.activities = merged;
  sessionInfo.lastActiveMs = Date.now();
  localStore.set(storageKey, merged);

  if (!isFirebaseConfigured || !db) {
    const visitorsByDay = localStore.get("analytics_visitors", {});
    const dayMap = visitorsByDay[date] || {};
    dayMap[sessionId] = { ...sessionInfo };
    visitorsByDay[date] = dayMap;
    localStore.set("analytics_visitors", visitorsByDay);
    return;
  }

  try {
    await setDoc(
      doc(db, "analytics_days", date, "visitors", sessionId),
      {
        visitorId: sessionInfo.visitorId,
        sessionId: sessionInfo.sessionId,
        date,
        userName: sessionInfo.userName,
        userEmail: sessionInfo.userEmail,
        uid: sessionInfo.uid,
        lastActiveMs: sessionInfo.lastActiveMs,
        activities: merged,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Non-blocking
  }
}

// ==================== ADMIN ANALYTICS QUERIES ====================

export async function getAnalyticsSummary() {
  if (!isFirebaseConfigured || !db) {
    return localStore.get("analytics_summary", {
      totalVisits: 0,
      uniqueVisitors: 0,
    });
  }
  const snap = await getDoc(doc(db, "analytics", "summary"));
  return snap.exists()
    ? snap.data()
    : { totalVisits: 0, uniqueVisitors: 0 };
}

export async function getRecentAnalyticsDays(maxDays = 30) {
  if (!isFirebaseConfigured || !db) {
    const days = localStore.get("analytics_days", {});
    return Object.values(days)
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
      .slice(0, maxDays);
  }
  const q = query(
    collection(db, "analytics_days"),
    orderBy("date", "desc"),
    limit(maxDays)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getDayAnalytics(dateKey) {
  if (!isFirebaseConfigured || !db) {
    const days = localStore.get("analytics_days", {});
    const visitorsByDay = localStore.get("analytics_visitors", {});
    const dayStats = days[dateKey] || { date: dateKey, totalVisits: 0, uniqueVisitors: 0, pageViews: 0 };
    const visitors = Object.values(visitorsByDay[dateKey] || {}).sort(
      (a, b) => (b.lastActiveMs || 0) - (a.lastActiveMs || 0)
    );
    return { dayStats, visitors };
  }

  const [daySnap, visitorsSnap] = await Promise.all([
    getDoc(doc(db, "analytics_days", dateKey)),
    getDocs(collection(db, "analytics_days", dateKey, "visitors")),
  ]);

  const dayStats = daySnap.exists()
    ? daySnap.data()
    : { date: dateKey, totalVisits: 0, uniqueVisitors: 0, pageViews: 0 };

  const visitors = visitorsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.lastActiveMs || 0) - (a.lastActiveMs || 0));

  return { dayStats, visitors };
}
