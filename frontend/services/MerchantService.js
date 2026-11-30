import { API_URL } from "../config/api";

const ALLOWED_MERCHANT_DOMAINS = [
  "apple.com",
  "samsung.com",
  "sony.co.in",
  "sony.com",
  "boseindia.com",
  "bose.com",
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
      if (m.includes("iphone 16")) return "https://www.apple.com/in/shop/buy-iphone/iphone-16";
      if (m.includes("iphone 15")) return "https://www.apple.com/in/shop/buy-iphone/iphone-15";
      if (m.includes("iphone")) return "https://www.apple.com/in/iphone/";
      if (m.includes("macbook")) return "https://www.apple.com/in/mac/";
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
    buildUrl: () => "https://www.sony.co.in/headphones",
  },
  {
    keywords: ["quietcomfort", "qc ultra", "bose"],
    brand: "Bose",
    domain: "boseindia.com",
    buildUrl: () => "https://www.boseindia.com/",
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
    keywords: ["punch ev", "nexon ev", "tata"],
    brand: "Tata Motors",
    domain: "tatamotors.com",
    buildUrl: () => "https://ev.tatamotors.com/",
  },
];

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

function resolveManufacturer(model, explicitBrand = "") {
  const combined = `${explicitBrand} ${model}`.toLowerCase();
  for (const entry of MANUFACTURERS) {
    if (entry.keywords.some((kw) => combined.includes(kw))) {
      return entry;
    }
  }
  return null;
}

export function buildDeterministicOffers({ query = "", brand = "", category = "", officialUrl = "" } = {}) {
  const cleanModel = normalizeProductQuery(query);
  if (!cleanModel) {
    return {
      query: "",
      normalized_model: "",
      brand: brand || "",
      category: category || "",
      offers: [],
      price_disclaimer: "Check the retailer for current price and availability.",
      affiliate_disclosure: "",
    };
  }

  const mfg = resolveManufacturer(cleanModel, brand);
  const resolvedBrand = brand || mfg?.brand || "";
  const fullModel =
    resolvedBrand && !cleanModel.toLowerCase().includes(resolvedBrand.toLowerCase())
      ? `${resolvedBrand} ${cleanModel}`
      : cleanModel;

  const catLower = String(category || "").toLowerCase();
  const isGrocery =
    catLower.includes("food") ||
    catLower.includes("grocer") ||
    catLower.includes("nutrition") ||
    /\b(milk|oil|rice|quinoa|atta|dal|butter|bread|paneer|curd|ghee)\b/i.test(fullModel);

  const offers = [];
  const nowIso = new Date().toISOString();

  if (mfg) {
    let mfgUrl = mfg.buildUrl(fullModel);
    if (
      officialUrl &&
      validateMerchantUrl(officialUrl) &&
      officialUrl.toLowerCase().includes(mfg.domain)
    ) {
      mfgUrl = officialUrl;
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
        link_type: "official_store",
        action_label: "View product",
        price_verified: false,
        is_affiliate: false,
        verified_at: nowIso,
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
      show: true,
    },
    {
      id: "flipkart",
      name: "Flipkart",
      type: "Online marketplace",
      domain: "flipkart.com",
      url: `https://www.flipkart.com/search?q=${encodeURIComponent(fullModel)}`,
      show: true,
    },
    {
      id: "croma",
      name: "Croma",
      type: "Electronics retailer",
      domain: "croma.com",
      url: `https://www.croma.com/searchB?q=${encodeURIComponent(fullModel)}%3Arelevance`,
      show: !isGrocery,
    },
    {
      id: "reliance_digital",
      name: "Reliance Digital",
      type: "Electronics retailer",
      domain: "reliancedigital.in",
      url: `https://www.reliancedigital.in/search?q=${encodeURIComponent(fullModel)}`,
      show: !isGrocery,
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
        action_label: "View product",
        price_verified: false,
        is_affiliate: false,
        verified_at: nowIso,
      });
    }
  }

  return {
    query,
    normalized_model: fullModel,
    brand: resolvedBrand,
    category: category || (isGrocery ? "Groceries & Nutrition" : "Consumer Electronics"),
    offers,
    price_disclaimer: "Check the retailer for current price and availability.",
    affiliate_disclosure: "",
  };
}

const MerchantService = {
  validateMerchantUrl,
  buildDeterministicOffers,

  async getOffers(params = {}) {
    const local = buildDeterministicOffers(params);
    if (!params?.query) return local;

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
            return { ...data, offers: validOffers };
          }
        }
      }
    } catch {}

    return local;
  },
};

export default MerchantService;
