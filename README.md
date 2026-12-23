# Pipilikar Haat — Modular Serverless E-Commerce Platform (v2)

A modular, security-focused, zero-build-step e-commerce web application built for **Pipilikar Haat (পিপীলিকার হাট)**, designed for free-tier hosting (GitHub Pages / Cloudflare Pages + Firebase Auth & Firestore + optional Firebase Storage & Cloudflare Worker for future payment gateways).

---

## Features Included
- **Offer Price & Actual Price:** Set both an Actual Price and an optional Offer Price; when both exist, the Actual Price is displayed crossed out (`line-through`) next to the Offer Price.
- **Dynamic Category Manager:** Admin can add new categories (with custom emoji icons) or remove categories directly from **Admin -> Products & Categories**.
- **Local Device Multi-Image Upload, Swap, Zoom & Preview:** Upload multiple product photos from your device (auto-compressed client-side; uploads to Firebase Storage if enabled or falls back seamlessly to compact inline images on the free Spark plan). Reorder/swap images, hover/click zoom, and open a fullscreen zoomable lightbox preview.
- **Per-Product Paid Gift Items:** Configure a custom list of optional gift add-ons (name + extra BDT price) per product. Customers can select one gift item before adding to cart, and the extra cost is carried through cart, checkout, WhatsApp, and order records.
- **MBSTU Campus Pickup (Free — ৳0):** Available at checkout and in user profile delivery preferences alongside Inside Khulna and Nationwide delivery.
- **Dedicated User Pages (`orders.html` & `profile.html`):**
  - `orders.html`: Real-time ordered items list with Order ID, visual status tracker (`Pending -> Confirmed -> Shipped -> Delivered`), item/gift breakdown, and zero Firestore composite index requirement.
  - `profile.html`: Dedicated page for updating full name, phone/WhatsApp, preferred delivery option, and saved address.
- **Explicit `orderId` Storage:** Every order stores `orderId` both as the Firestore document ID and as an explicit `orderId` field inside the document (and `lastOrderId` on the user profile).
- **Visitor Analytics & Daily Activity History:** Tracks all-time total visits & unique visitors since deployment, plus per-day visitor sessions and timestamped page/product/cart activity timelines selectable by any date in **Admin -> Visitors & Activity**.
- **Hidden Domain Discounts & Admin-Controlled First-Order Gift:** Silently evaluated for verified users; never advertised publicly unless you enable the optional storefront Offer Banner in Admin.

---

## Important Upgrade Steps (If Upgrading from v1)
1. **Update `js/config/firebase.js`** with your existing `FIREBASE_CONFIG` values before pushing to GitHub.
2. **Publish Updated Firestore Rules:** Copy the new `firebase/firestore.rules` into **Firebase Console -> Firestore Database -> Rules** and click **Publish**. (This adds rules for `categories`, `analytics`, `analytics_days`, and `orderId` validation.)
3. **Optional Firebase Storage Rules:** If you enable Firebase Storage, paste `firebase/storage.rules` into **Firebase Console -> Storage -> Rules**. If you stay on the free Spark plan without Storage, local image uploads still work automatically via client-side compression.
