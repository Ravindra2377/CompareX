import { API_URL } from "../config/api";

const ALLOWED_MERCHANT_DOMAINS = [
  "apple.com",
  "samsung.com",
  "sony.co.in",
  "sony.com",
  "boseindia.com",
  "bose.com",
  "jbl.com",
  "in.jbl.com",
  "boat-lifestyle.com",
  "sennheiser-hearing.com",
  "oneplus.in",
  "oneplus.com",
  "mi.com",
  "store.google.com",
  "dell.com",
  "lenovo.com",
  "asus.com",
  "hp.com",
  "acer.com",
  "lg.com",
  "philips.co.in",
  "tatamotors.com",
  "amazon.in",
  "flipkart.com",
  "croma.com",
  "reliancedigital.in",
  "vijaysales.com",
  "bigbasket.com",
  "blinkit.com",
  "zeptonow.com",
  "linksredirect.com",
  "ad.admitad.com",
];

const MANUFACTURERS = [
  {
    keywords: ["iphone", "ipad", "macbook", "airpods", "apple watch", "apple"],
    brand: "Apple",
    domain: "apple.com",
    buildUrl: (model) => {
      const m = model.toLowerCase();
      if (m.includes("iphone")) return "https://www.apple.com/in/iphone/";
      if (m.includes("macbook") || m.includes("imac") || m.includes("mac ")) {
        return "https://www.apple.com/in/mac/";
      }
      if (m.includes("ipad")) return "https://www.apple.com/in/ipad/";
      if (m.includes("watch")) return "https://www.apple.com/in/watch/";
      if (m.includes("airpods")) return "https://www.apple.com/in/airpods/";
      return "https://www.apple.com/in/";
    },
  },
  {
    keywords: ["galaxy", "samsung"],
    brand: "Samsung",
    domain: "samsung.com",
    buildUrl: (model) =>
      `https://www.samsung.com/in/aisearch/?searchvalue=${encodeURIComponent(model)}`,
  },
  {
    keywords: ["wh-1000", "wf-1000", "bravia", "sony"],
    brand: "Sony",
    domain: "sony.co.in",
    buildUrl: (model) => {
      const m = String(model || "").toLowerCase();
      if (m.includes("bravia") || m.includes("tv")) return "https://www.sony.co.in/bravia";
      if (m.includes("wh-") || m.includes("wf-") || m.includes("headphone") || m.includes("earbud")) {
        return "https://www.sony.co.in/headphones";
      }
      return "https://www.sony.co.in/";
    },
  },
  {
    keywords: ["quietcomfort", "qc ultra", "bose"],
    brand: "Bose",
    domain: "boseindia.com",
    buildUrl: () => "https://www.boseindia.com/",
  },
  {
    keywords: ["jbl", "c150si", "tune", "wave"],
    brand: "JBL",
    domain: "in.jbl.com",
    buildUrl: () => "https://in.jbl.com/",
  },
  {
    keywords: ["boat", "airdopes", "rockerz", "bassheads"],
    brand: "boAt",
    domain: "boat-lifestyle.com",
    buildUrl: () => "https://www.boat-lifestyle.com/",
  },
  {
    keywords: ["momentum", "sennheiser"],
    brand: "Sennheiser",
    domain: "sennheiser-hearing.com",
    buildUrl: () => "https://www.sennheiser-hearing.com/en-IN/",
  },
  {
    keywords: ["oneplus"],
    brand: "OnePlus",
    domain: "oneplus.in",
    buildUrl: () => "https://www.oneplus.in/",
  },
  {
    keywords: ["redmi", "xiaomi"],
    brand: "Xiaomi",
    domain: "mi.com",
    buildUrl: () => "https://www.mi.com/in/",
  },
  {
    keywords: ["pixel", "google"],
    brand: "Google",
    domain: "store.google.com",
    buildUrl: () => "https://store.google.com/in/",
  },
  {
    keywords: ["thinkpad", "lenovo"],
    brand: "Lenovo",
    domain: "lenovo.com",
    buildUrl: () => "https://www.lenovo.com/in/en/",
  },
  {
    keywords: ["zenbook", "rog", "asus"],
    brand: "ASUS",
    domain: "asus.com",
    buildUrl: () => "https://www.asus.com/in/",
  },
  {
    keywords: ["xps", "dell"],
    brand: "Dell",
    domain: "dell.com",
    buildUrl: () => "https://www.dell.com/en-in",
  },
  {
    keywords: ["hp"],
    brand: "HP",
    domain: "hp.com",
    buildUrl: () => "https://www.hp.com/in-en/home.html",
  },
  {
    keywords: ["philips"],
    brand: "Philips",
    domain: "philips.co.in",
    buildUrl: () => "https://www.philips.co.in/",
  },
  {
    keywords: ["punch ev", "nexon ev", "tiago ev", "tata"],
    brand: "Tata Motors",
    domain: "tatamotors.com",
    buildUrl: () => "https://ev.tatamotors.com/",
  },
];

const OFFER_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const offerCache = new Map();
const inFlightRequests = new Map();

export function clearMerchantOfferCache() {
  offerCache.clear();
  inFlightRequests.clear();
}

export function normalizeProductQuery(raw = "") {
  return String(raw || "")
    .trim()
    .replace(/\b(iphone|ipad|airpods|macbook|galaxy|pixel|oneplus|redmi|realme|xiaomi)(\d+[a-z]*)/gi, "$1 $2")
    .replace(/\b(\d+)\s*pro\s*max\b/gi, "$1 Pro Max")
    .replace(/\b([a-z]{0,3}\d+)(pro|max|ultra|plus|mini|air|fe|lite)\b/gi, "$1 $2")
    .replace(/\biphone\b/gi, "iPhone")
    .replace(/\bipad\b/gi, "iPad")
    .replace(/\bmacbook\b/gi, "MacBook")
    .replace(/\bairpods\b/gi, "AirPods")
    .replace(/\boneplus\b/gi, "OnePlus")
    .replace(/\b(pro|max|ultra|plus|mini|air)\b/gi, (m) => m.charAt(0).toUpperCase() + m.slice(1).toLowerCase())
    .replace(/\s+/g, " ")
    .trim();
}

export function validateMerchantUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || "").trim());
    if (u.protocol !== "https:" || !u.hostname) return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_MERCHANT_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

export function isDirectProductUrl(rawUrl) {
  if (!validateMerchantUrl(rawUrl)) return false;
  try {
    const u = new URL(String(rawUrl || "").trim());
    const p = (u.pathname || "").toLowerCase();
    if (!p || p === "/" || p === "/in" || p === "/in/" || p === "/en-in" || p === "/en-in/") {
      return false;
    }
    if (
      p.includes("/search") ||
      p.startsWith("/s") ||
      p.includes("/ps/") ||
      p.includes("/aisearch")
    ) {
      return false;
    }
    if (u.searchParams.get("k") || u.searchParams.get("q") || u.searchParams.get("searchvalue")) {
      return false;
    }
    const segments = p.split("/").filter(Boolean);
    return segments.length >= 2;
  } catch {
    return false;
  }
}

export function validateExactVariantMatch(requested = "", candidate = "") {
  const reqLower = String(requested || "").toLowerCase().trim();
  const candLower = String(candidate || "").toLowerCase().trim();
  if (!reqLower || !candLower) return false;

  const hasWord = (str, word) => new RegExp(`\\b${word}\\b`, "i").test(str);
  for (const mod of ["ultra", "pro", "max", "plus", "mini", "fe", "lite"]) {
    if (hasWord(reqLower, mod) !== hasWord(candLower, mod)) {
      return false;
    }
  }

  const extractStorage = (str) =>
    Array.from(str.matchAll(/\b(\d+)\s*(gb|tb)\b/gi)).map((m) => `${m[1]}${m[2].toLowerCase()}`);
  const reqStorage = extractStorage(reqLower);
  const candStorage = extractStorage(candLower);
  if (reqStorage.length > 0) {
    if (candStorage.length === 0 || !reqStorage.every((rs) => candStorage.includes(rs))) {
      return false;
    }
  }

  const extractModelTokens = (str) =>
    str
      .replace(/\b\d+\s*(gb|tb|mah|hz)\b/gi, " ")
      .split(/\s+/)
      .map((t) => t.replace(/^[()[\].,:;!?"']+|[()[\].,:;!?"']+$/g, ""))
      .filter((t) => t && t !== "5g" && t !== "4g" && /\d/.test(t));

  const reqTokens = extractModelTokens(reqLower);
  const candTokens = extractModelTokens(candLower);
  if (reqTokens.length > 0) {
    if (candTokens.length === 0) return false;
    if (!reqTokens.every((rt) => candTokens.includes(rt))) {
      return false;
    }
  }
  return true;
}

function resolveManufacturer(model, explicitBrand = "") {
  const combined = `${explicitBrand} ${model}`.toLowerCase();
  for (const entry of MANUFACTURERS) {
    if (entry.keywords.some((kw) => combined.includes(kw))) {
      return entry;
    }
  }
  return null;
}

export function isGroceryCategory(category = "", model = "") {
  const c = String(category || "").toLowerCase();
  return (
    c.includes("food") ||
    c.includes("grocer") ||
    c.includes("nutrition") ||
    c.includes("pantry") ||
    c.includes("dairy") ||
    /\b(milk|oil|rice|quinoa|atta|dal|butter|bread|paneer|curd|ghee|oats)\b/i.test(model)
  );
}

export function isAutomotiveCategory(category = "", model = "") {
  const c = String(category || "").toLowerCase();
  return (
    c.includes("automotive") ||
    c.includes("mobility") ||
    c.includes("electric vehicle") ||
    /\b(punch ev|nexon ev|tiago ev)\b/i.test(model)
  );
}

export function isElectronicsOrApplianceCategory(category = "", model = "") {
  if (isGroceryCategory(category, model) || isAutomotiveCategory(category, model)) {
    return false;
  }
  const c = String(category || "").toLowerCase();
  if (
    /smart|phone|mobile|laptop|comput|audio|headphone|earbud|electro|appliance|tv|television|camera|watch|wearable|tablet|gaming/i.test(
      c
    )
  ) {
    return true;
  }
  return /\b(iphone|ipad|macbook|airpods|galaxy|pixel|oneplus|redmi|xiaomi|thinkpad|zenbook|xps|headphone|earbud|wh-1000|wf-1000|quietcomfort|momentum|airfryer|refrigerator|washing machine|bravia|laptop|smartphone|watch|tv)\b/i.test(
    model
  );
}

export function buildDeterministicOffers({
  query = "",
  brand = "",
  category = "",
  officialUrl = "",
  officialTitle = "",
} = {}) {
  const cleanModel = normalizeProductQuery(query);
  if (!cleanModel) {
    return {
      query: "",
      normalized_model: "",
      brand: brand || "",
      category: category || "",
      offers: [],
      price_disclaimer: "Prices and availability must be confirmed on the retailer's website.",
      affiliate_disclosure: "",
      generated_at: new Date().toISOString(),
    };
  }

  const mfg = resolveManufacturer(cleanModel, brand);
  const resolvedBrand = brand || mfg?.brand || "";
  const fullModel =
    resolvedBrand && !cleanModel.toLowerCase().includes(resolvedBrand.toLowerCase())
      ? `${resolvedBrand} ${cleanModel}`
      : cleanModel;

  const isAuto = isAutomotiveCategory(category, fullModel);
  const isGrocery = !isAuto && isGroceryCategory(category, fullModel);
  const isElectronics = !isAuto && !isGrocery && isElectronicsOrApplianceCategory(category, fullModel);

  const offers = [];
  const nowIso = new Date().toISOString();

  if (mfg) {
    let mfgUrl = mfg.buildUrl(fullModel);
    let linkType = "official_store";
    let actionLabel = "Official store";
    let listingVerified = false;
    let verifiedAt = "";

    if (
      officialUrl &&
      officialTitle &&
      validateMerchantUrl(officialUrl) &&
      officialUrl.toLowerCase().includes(mfg.domain) &&
      isDirectProductUrl(officialUrl) &&
      validateExactVariantMatch(fullModel, officialTitle)
    ) {
      mfgUrl = officialUrl;
      linkType = "verified_product";
      actionLabel = "View product";
      listingVerified = true;
      verifiedAt = nowIso;
    }

    if (validateMerchantUrl(mfgUrl)) {
      offers.push({
        merchant_id: "manufacturer",
        merchant_name: mfg.brand,
        merchant_type: "Manufacturer",
        product_query: fullModel,
        exact_variant: fullModel,
        domain: mfg.domain,
        url: mfgUrl,
        link_type: linkType,
        action_label: actionLabel,
        listing_verified: listingVerified,
        price_verified: false,
        is_affiliate: false,
        generated_at: nowIso,
        ...(verifiedAt ? { verified_at: verifiedAt } : {}),
      });
    }
  }

  const retailers = [
    {
      id: "amazon_in",
      name: "Amazon",
      type: "Online marketplace",
      domain: "amazon.in",
      url: `https://www.amazon.in/s?k=${encodeURIComponent(fullModel)}`,
      show: !isAuto,
    },
    {
      id: "flipkart",
      name: "Flipkart",
      type: "Online marketplace",
      domain: "flipkart.com",
      url: `https://www.flipkart.com/search?q=${encodeURIComponent(fullModel)}`,
      show: !isAuto,
    },
    {
      id: "croma",
      name: "Croma",
      type: "Electronics retailer",
      domain: "croma.com",
      url: `https://www.croma.com/searchB?q=${encodeURIComponent(fullModel)}%3Arelevance`,
      show: isElectronics,
    },
    {
      id: "reliance_digital",
      name: "Reliance Digital",
      type: "Electronics retailer",
      domain: "reliancedigital.in",
      url: `https://www.reliancedigital.in/search?q=${encodeURIComponent(fullModel)}`,
      show: isElectronics,
    },
    {
      id: "bigbasket",
      name: "BigBasket",
      type: "Grocery retailer",
      domain: "bigbasket.com",
      url: `https://www.bigbasket.com/ps/?q=${encodeURIComponent(fullModel)}`,
      show: isGrocery,
    },
    {
      id: "blinkit",
      name: "Blinkit",
      type: "Grocery retailer",
      domain: "blinkit.com",
      url: `https://blinkit.com/s/?q=${encodeURIComponent(fullModel)}`,
      show: isGrocery,
    },
  ];

  for (const r of retailers) {
    if (r.show && validateMerchantUrl(r.url)) {
      offers.push({
        merchant_id: r.id,
        merchant_name: r.name,
        merchant_type: r.type,
        product_query: fullModel,
        exact_variant: fullModel,
        domain: r.domain,
        url: r.url,
        link_type: "retailer_search",
        action_label: "Search product",
        listing_verified: false,
        price_verified: false,
        is_affiliate: false,
        generated_at: nowIso,
      });
    }
  }

  const resolvedCategory =
    category ||
    (isAuto
      ? "Automotive & Mobility"
      : isGrocery
        ? "Groceries & Nutrition"
        : isElectronics
          ? "Consumer Electronics"
          : "General Merchandise");

  return {
    query,
    normalized_model: fullModel,
    brand: resolvedBrand,
    category: resolvedCategory,
    offers,
    price_disclaimer: "Prices and availability must be confirmed on the retailer's website.",
    affiliate_disclosure: "",
    generated_at: nowIso,
  };
}

function getCacheKey(params = {}) {
  const q = normalizeProductQuery(params.query || "").toLowerCase();
  const b = String(params.brand || "").trim().toLowerCase();
  const c = String(params.category || "").trim().toLowerCase();
  return `${q}|${b}|${c}`;
}

const MerchantService = {
  validateMerchantUrl,
  isDirectProductUrl,
  validateExactVariantMatch,
  buildDeterministicOffers,
  clearMerchantOfferCache,

  async getOffers(params = {}) {
    const local = buildDeterministicOffers(params);
    if (!params?.query) return local;

    const cacheKey = getCacheKey(params);
    const cached = offerCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < OFFER_CACHE_TTL_MS) {
      return cached.data;
    }

    if (inFlightRequests.has(cacheKey)) {
      return inFlightRequests.get(cacheKey);
    }

    const reqPromise = (async () => {
      try {
        const qs = new URLSearchParams({
          query: params.query || "",
          brand: params.brand || "",
          category: params.category || "",
          official_url: params.officialUrl || "",
        }).toString();
        const resp = await fetch(`${API_URL}/ai/merchants/offers?${qs}`);
        if (resp.ok) {
          const data = await resp.json();
          if (data && Array.isArray(data.offers) && data.offers.length > 0) {
            const validOffers = data.offers.filter((o) => validateMerchantUrl(o.url));
            if (validOffers.length > 0) {
              const result = { ...data, offers: validOffers };
              offerCache.set(cacheKey, { data: result, timestamp: Date.now() });
              return result;
            }
          }
        }
      } catch {}
      offerCache.set(cacheKey, { data: local, timestamp: Date.now() });
      return local;
    })();

    inFlightRequests.set(cacheKey, reqPromise);
    try {
      return await reqPromise;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  },

  async trackClick({
    merchantId = "",
    merchantName = "",
    linkType = "retailer_search",
    category = "",
    brand = "",
    surface = "",
    isAffiliate = false,
  } = {}) {
    if (!merchantId) return;
    try {
      await fetch(`${API_URL}/ai/merchants/click`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Deliberately excludes raw user prompt or search query to protect user privacy
        body: JSON.stringify({
          merchant_id: merchantId,
          merchant_name: merchantName,
          link_type: linkType,
          category,
          brand,
          surface,
          is_affiliate: Boolean(isAffiliate),
        }),
      });
    } catch {}
  },
};

export default MerchantService;
