export const BRAND = {
  nameEn: "Pipilikar Haat",
  nameBn: "পিপীলিকার হাট",
  taglineBn: "১০০% খাঁটি ও ঘরোয়া খাদ্য",
  whatsappNumber: "8801908391269",
  whatsappDisplay: "01908391269",
  currencySymbol: "৳",
  logoPath: "./assets/images/logo.jpg",
  city: "Khulna",
};

export const DEFAULT_CATEGORIES = [
  { id: "honey", name: "Honey", emoji: "🍯" },
  { id: "pickle", name: "Pickle", emoji: "🫙" },
  { id: "jelly", name: "Jelly", emoji: "🍓" },
  { id: "semai", name: "Semai", emoji: "🍜" },
  { id: "other", name: "Other", emoji: "🌿" },
];

export const CATEGORY_EMOJI = {
  Honey: "🍯",
  Pickle: "🫙",
  Jelly: "🍓",
  Semai: "🍜",
  Other: "🌿",
};

export const DELIVERY_ZONES = {
  campus_pickup: {
    id: "campus_pickup",
    label: "MBSTU Campus Pickup (Free)",
    addressLabel: "Hall / Department / Pickup Point at MBSTU *",
    addressPlaceholder: "e.g., ICT Dept / Bangabandhu Hall, MBSTU",
  },
  inside: {
    id: "inside",
    label: `Inside ${BRAND.city}`,
    addressLabel: "Full Delivery Address *",
    addressPlaceholder: "House, road, area, Khulna",
  },
  outside: {
    id: "outside",
    label: `Outside ${BRAND.city} — Nationwide`,
    addressLabel: "Full Delivery Address *",
    addressPlaceholder: "House, road, area, thana, district",
  },
};

export const STANDARD_WEIGHTS = [
  { grams: 100, label: "100g", slug: "100g" },
  { grams: 250, label: "250g", slug: "250g" },
  { grams: 400, label: "400g", slug: "400g" },
  { grams: 500, label: "500g", slug: "500g" },
  { grams: 1000, label: "1 kg", slug: "1kg" },
];

export const DEFAULT_CATALOG_VERSION = 4;

const BASE_PRODUCTS = [
  {
    slug: "sundarbans-pure-honey",
    nameBn: "সুন্দরবনের খাঁটি মধু",
    nameEn: "Sundarbans Pure Honey",
    category: "Honey",
    stock: 25,
    description: "সুন্দরবন থেকে সংগৃহীত ১০০% খাঁটি ও প্রাকৃতিক মধু। কোনো কৃত্রিম চিনি বা প্রিজারভেটিভ নেই।",
    variants: {
      100: { offer: 180, actual: 220 },
      250: { offer: 450, actual: 540 },
      400: { offer: 720, actual: 850 },
      500: { offer: 900, actual: 1050 },
      1000: { offer: 1800, actual: 2100 },
    },
  },
  {
    slug: "kewra-jelly",
    nameBn: "সুন্দরবনের কেওড়া জেলি",
    nameEn: "Sundarbans Kewra Jelly",
    category: "Jelly",
    stock: 30,
    description: "সুন্দরবনের টাটকা কেওড়া ফল থেকে ঘরোয়াভাবে তৈরি সুস্বাদু ও কেমিক্যালমুক্ত জেলি।",
    variants: {
      100: { offer: 150, actual: 180 },
      250: { offer: 375, actual: 450 },
      400: { offer: 600, actual: 700 },
      500: { offer: 750, actual: 900 },
      1000: { offer: 1500, actual: 1750 },
    },
  },
  {
    slug: "roselle-jelly",
    nameBn: "রোজেলা জেলি",
    nameEn: "Roselle Jelly",
    category: "Jelly",
    stock: 30,
    description: "প্রাকৃতিক রোজেলা ফুলের নির্যাস থেকে তৈরি স্বাস্থ্যসম্মত ঘরোয়া জেলি।",
    variants: {
      100: { offer: 110, actual: 140 },
      250: { offer: 275, actual: 330 },
      400: { offer: 440, actual: 520 },
      500: { offer: 550, actual: 650 },
      1000: { offer: 1100, actual: 1300 },
    },
  },
  {
    slug: "olive-jelly",
    nameBn: "জলপাইয়ের জেলি",
    nameEn: "Olive Jelly",
    category: "Jelly",
    stock: 30,
    description: "দেশি জলপাই থেকে ঘরোয়া পরিবেশে তৈরি টক-মিষ্টি জেলি।",
    variants: {
      100: { offer: 120, actual: 150 },
      250: { offer: 300, actual: 360 },
      400: { offer: 480, actual: 570 },
      500: { offer: 600, actual: 700 },
      1000: { offer: 1200, actual: 1400 },
    },
  },
  {
    slug: "laccha-semai",
    nameBn: "ঘরোয়া লাচ্ছা সেমাই",
    nameEn: "Homemade Laccha Semai",
    category: "Semai",
    stock: 40,
    description: "স্বাস্থ্যসম্মত উপায়ে হাতে তৈরি মুচমুচে ও সুস্বাদু লাচ্ছা সেমাই।",
    variants: {
      100: { offer: 65, actual: 80 },
      250: { offer: 165, actual: 200 },
      400: { offer: 265, actual: 320 },
      500: { offer: 335, actual: 400 },
      1000: { offer: 665, actual: 800 },
    },
  },
  {
    slug: "garlic-pickle",
    nameBn: "রসুনের আচার",
    nameEn: "Garlic Pickle",
    category: "Pickle",
    stock: 20,
    description: "খাঁটি সরিষার তেল ও ঘরোয়া মসলায় তৈরি রসালো রসুনের আচার।",
    variants: {
      100: { offer: 120, actual: 150 },
      250: { offer: 300, actual: 360 },
      400: { offer: 480, actual: 570 },
      500: { offer: 600, actual: 700 },
      1000: { offer: 1200, actual: 1400 },
    },
  },
  {
    slug: "mango-pickle",
    nameBn: "আমের আচার",
    nameEn: "Mango Pickle",
    category: "Pickle",
    stock: 20,
    description: "রোদে শুকানো কাঁচা আম ও খাঁটি সরিষার তেলে তৈরি ঐতিহ্যবাহী ঘরোয়া আমের আচার।",
    variants: {
      100: { offer: 80, actual: 100 },
      250: { offer: 200, actual: 240 },
      400: { offer: 320, actual: 380 },
      500: { offer: 400, actual: 480 },
      1000: { offer: 800, actual: 950 },
    },
  },
  {
    slug: "amla-pickle",
    nameBn: "আমলকীর আচার",
    nameEn: "Amla Pickle",
    category: "Pickle",
    stock: 18,
    description: "ভিটামিন-সি সমৃদ্ধ টাটকা আমলকী দিয়ে তৈরি কেমিক্যালমুক্ত ঘরোয়া আচার।",
    variants: {
      100: { offer: 100, actual: 120 },
      250: { offer: 250, actual: 300 },
      400: { offer: 400, actual: 480 },
      500: { offer: 500, actual: 590 },
      1000: { offer: 1000, actual: 1200 },
    },
  },
  {
    slug: "olive-pickle-spicy-sour",
    nameBn: "জলপাইয়ের আচার (ঝাল ও টক)",
    nameEn: "Olive Pickle (Spicy & Sour)",
    category: "Pickle",
    stock: 25,
    description: "ঝাল ও টক স্বাদের খাঁটি সরিষার তেলে তৈরি ঘরোয়া জলপাইয়ের আচার।",
    variants: {
      100: { offer: 70, actual: 90 },
      250: { offer: 170, actual: 210 },
      400: { offer: 275, actual: 330 },
      500: { offer: 345, actual: 410 },
      1000: { offer: 690, actual: 850 },
    },
  },
  {
    slug: "olive-pickle-sweet-sour",
    nameBn: "জলপাইয়ের আচার (মিষ্টি ও টক)",
    nameEn: "Olive Pickle (Sweet & Sour)",
    category: "Pickle",
    stock: 25,
    description: "মিষ্টি ও টক স্বাদের দারুণ সমন্বয়ে ঘরোয়া জলপাইয়ের আচার।",
    variants: {
      100: { offer: 75, actual: 90 },
      250: { offer: 190, actual: 230 },
      400: { offer: 300, actual: 360 },
      500: { offer: 375, actual: 450 },
      1000: { offer: 750, actual: 900 },
    },
  },
  {
    slug: "olive-pickle-mixed",
    nameBn: "জলপাইয়ের আচার (ঝাল, টক ও মিষ্টি)",
    nameEn: "Olive Pickle (Spicy, Sour & Sweet)",
    category: "Pickle",
    stock: 25,
    description: "ঝাল, টক ও মিষ্টি — তিন স্বাদের অনন্য মিশ্রণে তৈরি ঘরোয়া জলপাইয়ের আচার।",
    variants: {
      100: { offer: 75, actual: 90 },
      250: { offer: 190, actual: 230 },
      400: { offer: 300, actual: 360 },
      500: { offer: 375, actual: 450 },
      1000: { offer: 750, actual: 900 },
    },
  },
];

export const DEFAULT_PRODUCTS = BASE_PRODUCTS.flatMap((base, pIdx) =>
  STANDARD_WEIGHTS.map((w, wIdx) => {
    const pricing = base.variants[w.grams];
    return {
      id: `${base.slug}-${w.slug}`,
      nameBn: base.nameBn,
      nameEn: base.nameEn,
      category: base.category,
      weightGrams: w.grams,
      weightLabel: w.label,
      actualPrice: pricing.actual,
      offerPrice: pricing.offer,
      price: pricing.offer,
      stock: base.stock,
      imageUrl: "",
      images: [],
      giftOptions: [],
      description: base.description,
      sortOrder: pIdx * 10 + wIdx + 1,
      active: true,
    };
  })
);

export const DEFAULT_DISCOUNT_RULES = [
  {
    id: "domain-mbstu",
    matchType: "domain",
    target: "@mbstu.ac.bd",
    discountType: "percent",
    value: 10,
    minOrder: 0,
    label: "Special Member Discount",
    active: true,
  },
];

export const DEFAULT_PUBLIC_SETTINGS = {
  offerBanner: {
    enabled: false,
    text: "",
  },
  deliveryFeeInside: 60,
  deliveryFeeOutside: 120,
  campusPickupEnabled: true,
  paymentWorkerUrl: "",
  paymentMethods: {
    cod: true,
    whatsapp: true,
    bkash: false,
    sslcommerz: false,
  },
};

export const DEFAULT_PROMO_SETTINGS = {
  firstOrderGift: {
    enabled: false,
    productId: "",
    giftName: "",
    giftWeight: "",
  },
  referralProgram: {
    enabled: true,
    rewardType: "percent", // "percent" of each purchased product price | "fixed" BDT per item unit
    rewardValue: 5,
  },
};
