# Pipilikar Haat — Modular Serverless E-Commerce Platform (v4)

A modular, security-focused, zero-build-step e-commerce web application built for **Pipilikar Haat (পিপীলিকার হাট)**, designed for free-tier hosting (Cloudflare Pages / Workers Assets + Firebase Auth, Firestore & optional Storage).

---

## Features Included
- **55 Separate Weight Cards (11 Products × 5 Weights):** Every starter product comes pre-configured in **100g, 250g, 400g, 500g, and 1 kg** cards with your given prices set as the **Offer Price** and higher crossed-out **Actual Prices**. Edit or remove any variant anytime in Admin.
- **Offer Price & Actual Price (Strikethrough):** Displays the offer price prominently with the actual price crossed out on storefront cards and detail modals.
- **Product-Selectable Paid Gift Add-Ons:** When creating or editing a product, pick any available product from your catalog (or add a custom label), set its extra cost, and customers can choose one gift add-on before adding to cart.
- **Dynamic Category Manager:** Add or remove product categories with custom emoji icons directly in **Admin -> Products & Categories**.
- **Local Device Multi-Image Upload, Swap, Zoom & Preview:** Upload multiple product photos from your device (auto-compressed client-side; uploads to Firebase Storage if enabled or falls back seamlessly to compact inline images on the free Spark plan). Reorder/swap images, hover/click zoom, and open a fullscreen zoomable lightbox preview.
- **Queue Messaging via WhatsApp & Email (Individual + Bulk BCC):** Message customers in your active order queue (`Pending`, `Confirmed`, `Shipped`) individually or all at once via WhatsApp or privacy-safe **Email BCC** with editable Bengali templates and subject lines.
- **Post-Order Editor:** Admin can edit any customer's products, quantities, individual prices, gift add-ons, delivery fee, discount, email, or total after an order is placed—syncing live to `orders.html`.
- **MBSTU Campus Pickup (Free — ৳0):** Available at checkout and in user profile preferences alongside Inside Khulna and Nationwide delivery.
- **Dedicated User Pages (`orders.html` & `profile.html`):** Real-time order tracking with explicit `orderId` storage and a separate personal information update page.
- **Visitor Analytics & Daily Activity History:** All-time total & unique visitors plus per-day visitor timelines in **Admin -> Visitors & Activity**.

---

## Quick Deploy Checklist
1. Extract this ZIP into your `pipilikar-haat` folder (your live Firebase config with `storage` exported is already wired in `js/config/firebase.js`).
2. Ensure `firebase/firestore.rules` is published in **Firebase Console -> Firestore Database -> Rules**.
3. Push to GitHub (`git add . && git commit -m "Update Pipilikar Haat v4" && git push origin main`) or run `npx wrangler deploy`.
4. Open `/admin` and click **Seed Default Products** once to populate all 55 product weight cards in Firestore.
