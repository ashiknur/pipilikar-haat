# Pipilikar Haat — Modular Serverless E-Commerce Platform

A modular, security-focused, zero-build-step e-commerce web application built for **Pipilikar Haat (পিপীলিকার হাট)**, designed to run on free-tier cloud infrastructure (GitHub Pages / Cloudflare Pages + Firebase Auth & Firestore + optional Cloudflare Worker for future payment gateways).

---

## Project Structure

```text
pipilikar-haat/
├── index.html                        # Public storefront
├── admin.html                        # Protected Admin Panel
├── _headers                          # Cloudflare Pages HTTP security headers (CSP, HSTS-ready, X-Frame-Options)
├── assets/images/
│   ├── logo.jpg                      # Brand logo
│   └── favicon.png                   # Browser tab icon
├── css/
│   ├── variables.css                 # Brand color tokens & typography
│   ├── base.css                      # Reset, buttons, forms
│   ├── storefront.css                # Header, hero, filter sidebar, grid, footer
│   ├── components.css                # Product cards, cart drawer, modals, toasts
│   └── admin.css                     # Admin dashboard layout & controls
├── js/
│   ├── config/
│   │   ├── brand.js                  # Brand metadata, WhatsApp number, default products
│   │   └── firebase.js               # Firebase v13.5.1 SDK initialization
│   ├── utils/
│   │   ├── sanitize.js               # XSS escaping, URL & phone sanitization
│   │   └── format.js                 # BDT currency, weight (g/kg), dates, WhatsApp URL builder
│   ├── services/
│   │   ├── authService.js            # Auth (Email/Password + Google), email verification, admin check
│   │   ├── productService.js         # Real-time product catalog & Admin CRUD
│   │   ├── cartService.js            # Cart state + live Firestore sync (`active_carts/{uid}`)
│   │   ├── discountService.js        # Silent domain (@mbstu.ac.bd) & email discount engine
│   │   ├── giftService.js            # Silent first-order gift evaluator (Admin-controlled)
│   │   ├── orderService.js           # Transactional order placement & atomic orderCount increment
│   │   ├── settingsService.js        # Public settings (optional offer banner, delivery, payments) & private promos
│   │   ├── paymentService.js         # Modular PaymentGatewayRegistry (COD, WhatsApp, bKash, SSLCommerz)
│   │   └── notificationService.js    # Real-time admin cart alerts (toast, audio chime, browser notifications)
│   ├── ui/
│   │   ├── toast.js                  # Toast notifications
│   │   ├── filterUI.js               # Search, category, weight (chips + min/max g), price range, sort
│   │   ├── storefrontUI.js           # Product grid, product modal, optional admin banner, WhatsApp links
│   │   ├── cartUI.js                 # Cart drawer & checkout flow
│   │   ├── authUI.js                 # Sign-in, registration, profile & order history
│   │   └── adminUI.js                # 6-tab Admin Panel
│   ├── main.js                       # Storefront bootstrapper
│   └── adminMain.js                  # Admin bootstrapper
├── firebase/
│   ├── firestore.rules               # Hardened Firestore RBAC & anti-abuse security rules
│   ├── firestore.indexes.json        # Composite Firestore indexes
│   └── firebase.json                 # Firebase Hosting & Firestore CLI config
└── cloudflare-worker/
    ├── payment-worker.js             # Ready-to-extend backend proxy for bKash / SSLCommerz
    └── wrangler.toml                 # Wrangler Worker deployment config
```

---

## Quick Local Test (Before Firebase Setup)

Because the app uses native ES Modules (`<script type="module">`), open it through a local web server (not `file://`):

```bash
cd pipilikar-haat
python -m http.server 8080
```

Then open `http://localhost:8080` (storefront) and `http://localhost:8080/admin.html` (admin preview).

---

## Step-by-Step Setup & Deployment

### 1. Create & Configure Firebase (Free Spark Plan)
1. Go to [Firebase Console](https://console.firebase.google.com/) and create a project (e.g. `pipilikar-haat`).
2. Register a **Web App** and copy the `firebaseConfig` object into `js/config/firebase.js`.
3. Enable **Authentication** -> **Sign-in method**:
   - Enable **Email/Password**
   - Enable **Google**
4. Create **Firestore Database** in Production Mode (select region `asia-south1` Mumbai or `asia-southeast1` Singapore for lowest latency in Bangladesh).
5. Deploy Security Rules from `firebase/firestore.rules` (either paste into **Firestore -> Rules** tab and click **Publish**, or run `firebase deploy --only firestore:rules,firestore:indexes`).
6. **Grant Yourself Admin Access:**
   - Sign in once on your site using your owner email/Google account.
   - Go to **Authentication -> Users** and copy your **User UID**.
   - Go to **Firestore Database -> Start collection** -> Collection ID: `admins`.
   - Document ID: `<YOUR_USER_UID>`, Field: `active` (boolean) = `true`.
   - Now open `/admin.html` and click **Seed Default Products**.

### 2. Deploy Storefront for Free

#### Option A: Cloudflare Pages (Recommended — supports `_headers` security policy)
1. Push the `pipilikar-haat` folder to a GitHub repository.
2. In **Cloudflare Dashboard -> Workers & Pages -> Create application -> Pages -> Connect to Git**, select your repo.
3. Leave **Framework preset** as `None`, **Build command** blank (or `exit 0`), and **Build output directory** as `/` (or the subfolder containing `index.html`).
4. Click **Save and Deploy**. Your site goes live on `*.pages.dev` with free SSL.
5. Add your `*.pages.dev` (and custom domain) inside **Firebase Console -> Authentication -> Settings -> Authorized domains**.

#### Option B: GitHub Pages
1. Push all files to your GitHub repo (`index.html` at the root).
2. Go to **Repository Settings -> Pages -> Source: Deploy from a branch (`main` / `root`)**.
3. Add `<your-username>.github.io` to **Firebase Console -> Authentication -> Settings -> Authorized domains**.

#### Option C: Firebase Hosting
1. Install CLI: `npm install -g firebase-tools`
2. Inside `firebase/`: run `firebase login`, `firebase use --add`, and `firebase deploy`.

### 3. Lock Down Your API Key (Extra Security)
1. Open [Google Cloud Console -> Credentials](https://console.cloud.google.com/apis/credentials) for your Firebase project.
2. Edit your **Browser key** -> under **Application restrictions**, select **Websites** and allow only your deployed domain(s) (e.g. `https://pipilikarhaat.pages.dev/*`).
3. Enable **Firebase App Check** (reCAPTCHA v3) when your traffic grows to block automated bots.

### 4. Adding Online Payments Later (bKash / SSLCommerz)
1. Edit `cloudflare-worker/payment-worker.js` with your merchant API calls.
2. Add secrets using Wrangler (`npx wrangler secret put BKASH_APP_SECRET`, etc.) and run `npx wrangler deploy`.
3. Paste the Worker URL in **Admin Panel -> Gifts, Banner & Payments** and enable the bKash or SSLCommerz checkbox.
