// ─────────────────────────────────────────────────────────────────────────────
// DiscoverService.js — CompareZ V9 Intelligent Discover Engine
// Provides curated editorial intelligence, daily comparisons, guides, preferences and isolated bookmarks
// ─────────────────────────────────────────────────────────────────────────────

import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_URL } from "../config/api";
import { secureStorage } from "./secureStorage";

export const DISCOVER_TABS = [
  { id: "for_you", label: "For You" },
  { id: "trending", label: "Trending" },
  { id: "technology", label: "Technology" },
  { id: "lifestyle", label: "Lifestyle" },
  { id: "auto", label: "Auto" },
];

let cachedDeviceId = null;
export async function getDeviceId() {
  if (cachedDeviceId) return cachedDeviceId;
  try {
    let id = await AsyncStorage.getItem("@comparez_device_id");
    if (!id) {
      id = "dev_" + Math.random().toString(36).substring(2, 12) + Date.now().toString(36);
      await AsyncStorage.setItem("@comparez_device_id", id);
    }
    cachedDeviceId = id;
    return id;
  } catch {
    return "client_default";
  }
}

async function getAccountStorageKey(prefix) {
  try {
    const rawUser = await secureStorage.getItem("userData");
    if (rawUser) {
      const user = JSON.parse(rawUser);
      const uid = user?.id || user?.email || user?.userId;
      if (uid) return `${prefix}_user_${uid}`;
    }
  } catch {}
  const devId = await getDeviceId();
  return `${prefix}_dev_${devId}`;
}

export async function getPreferencesStorageKey() {
  return getAccountStorageKey("@comparez_discover_preferences");
}

async function getAuthHeaders() {
  const devId = await getDeviceId();
  const headers = {
    "Content-Type": "application/json",
    "X-Device-ID": devId,
  };
  try {
    const token = await secureStorage.getItem("userToken");
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
  } catch {}
  return headers;
}

export const FALLBACK_DISCOVER_FEED = {
  today_intelligence: {
    id: "today-flagship-premium",
    category: "technology",
    type: "editorial",
    tag: "TODAY'S INTELLIGENCE",
    title: "Are flagship phones worth the premium?",
    subtitle: "Understand what you are actually paying for and discover better-value alternatives.",
    hero_image: "https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=1200&q=80",
    source_domain: "chinamobilemag.de",
    source_url: "https://chinamobilemag.de/tests/flagship-premium-2026",
    estimated_read_time: "4 min read",
    highlights: [
      "High-tier cameras excel in challenging low light and 5x optical periscope zoom",
      "Flagship silicon (Snapdragon 8 Elite, Apple A18) provides long-term performance headroom and guaranteed driver updates",
      "Sub-flagships priced under ₹40,000 provide equivalent 120Hz LTPO AMOLED displays and rapid fast charging for everyday tasks",
    ],
    sections: [
      {
        heading: "The Flagship Hardware Delta",
        content: "In 2026, the gap between top-tier flagship smartphones (₹80,000 to ₹1,30,000) and upper-midrange phones (₹35,000 to ₹50,000) centers on specialized hardware: periscope optical zoom, titanium materials, ultrasonic fingerprint biometric security, and dedicated desktop video out modes. For standard consumer workflows, the perceptible delta has narrowed.",
        key_takeaway: "Unless dedicated telephoto concert zoom or multi-window productivity is critical, sub-flagships deliver strong daily performance at significant savings.",
      },
      {
        heading: "Sustained Performance vs Peak Benchmarks",
        content: "Synthetic benchmarks measure short peak multi-core scores, but thermal dynamics in slim chassis govern real-world performance. Value-oriented devices with dedicated vapor-chamber cooling and balanced power curves frequently sustain steady frame rates during prolonged multitasking sessions.",
        key_takeaway: "Look for sustained thermal stability over extended use rather than short synthetic peak benchmarks.",
      },
      {
        heading: "Software Longevity: Guaranteed Update Windows",
        content: "A measurable advantage of top-tier flagships is extended manufacturer support: Apple, Samsung, and Google provide 5 to 7 years of full operating system and security patches. For users holding devices for 4 or more years, the annualized cost of an iPhone 16 or Galaxy S25 drops noticeably.",
        key_takeaway: "Evaluate the cost per year of software support rather than only the initial acquisition price.",
      },
    ],
    comparison_product_ids: ["iphone-16", "samsung-galaxy-s25", "samsung-galaxy-s25-ultra"],
    ai_research_prompt: "Are flagship smartphones like iPhone 16 and Galaxy S25 worth the premium in India? Compare real-world benefits vs mid-range phones under 40k.",
    published_at: "2026-11-29T08:00:00Z",
  },
  comparison_of_the_day: {
    id: "compare-day-xm5-qc-ultra",
    category: "technology",
    type: "comparison_of_the_day",
    tag: "COMPARISON OF THE DAY",
    title: "Sony WH-1000XM5 vs Bose QuietComfort Ultra",
    subtitle: "Active noise cancellation, soundstage & comfort comparison for long flights and hybrid work.",
    hero_image: "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=1200&q=80",
    source_domain: "audiolab.org",
    source_url: "https://audiolab.org/tests/xm5-vs-qc-ultra",
    estimated_read_time: "3 min read",
    comparison_left_name: "Sony XM5",
    comparison_left_image: "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=600&q=80",
    comparison_right_name: "Bose QC Ultra",
    comparison_right_image: "https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=600&q=80",
    comparison_product_ids: ["sony-wh1000xm5", "bose-qc-ultra"],
    highlights: [
      "Bose QuietComfort Ultra features a collapsible folding headband design and CustomTune ear-canal acoustic calibration",
      "Sony WH-1000XM5 delivers LDAC high-resolution wireless streaming, 30-hour battery life, and comprehensive custom EQ control",
      "Bose plush cushions provide lower lateral clamping force for extended travel comfort",
    ],
    sections: [
      {
        heading: "Acoustic Noise Reduction Standards",
        content: "Both headphones lead consumer active noise cancellation. Bose's custom ear-canal pulse provides deep low-frequency attenuation ideal for airplane engine hum. Sony uses eight microphones with dual processors (V1 + QN1), offering sharp attenuation across mid-frequency office speech and transit noise.",
        key_takeaway: "Bose excels in folding travel portability; Sony leads in codec fidelity and battery duration.",
      },
    ],
    ai_research_prompt: "Compare Sony WH-1000XM5 vs Bose QuietComfort Ultra: which one has better noise cancellation and comfort for long flights?",
    published_at: "2026-11-29T06:00:00Z",
  },
  buying_guides: [
    {
      id: "guide-laptop-buying-2026",
      category: "technology",
      type: "buying_guide",
      tag: "BUYING INTELLIGENCE",
      title: "What matters when buying a laptop?",
      subtitle: "AI buying guide to balance processor efficiency, display quality, and long-term repairability.",
      hero_image: "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=600&q=80",
      source_domain: "techradar.com",
      source_url: "https://techradar.com/guides/laptop-buying-priorities",
      estimated_read_time: "5 min read",
      comparison_product_ids: ["macbook-air-m3"],
      ai_research_prompt: "What should I look for when buying a laptop in India under 1.5 lakh? Guide on RAM, battery life, and processors.",
    },
    {
      id: "guide-auto-ev-vs-petrol",
      category: "auto",
      type: "buying_guide",
      tag: "AUTOMOTIVE INTELLIGENCE",
      title: "Electric cars vs Petrol cars: Total cost of ownership",
      subtitle: "Explore the difference between sticker price, monthly running costs, and actual 5-year value.",
      hero_image: "https://images.unsplash.com/photo-1563720223185-11003d516935?auto=format&fit=crop&w=600&q=80",
      source_domain: "autocarindia.com",
      source_url: "https://autocarindia.com/cost-comparison/ev-vs-petrol",
      estimated_read_time: "6 min read",
      comparison_product_ids: ["tata-punch-ev"],
      ai_research_prompt: "Tata Punch EV vs petrol car total cost of ownership in India: detailed breakdown of running costs, maintenance and resale value.",
    },
  ],
  consumer_awareness: [
    {
      id: "awareness-organic-food-claims",
      category: "lifestyle",
      type: "awareness",
      tag: "CONSUMER AWARENESS",
      title: "Are expensive organic foods actually better?",
      subtitle: "Understand certified chemical testing, FSSAI Jaivik Bharat norms, and cold-pressed lab benchmarks.",
      hero_image: "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=600&q=80",
      source_domain: "fssai.gov.in",
      source_url: "https://fssai.gov.in/consumer-standards/organic-truth",
      estimated_read_time: "4 min read",
      comparison_product_ids: ["two-brothers-mustard-oil"],
      ai_research_prompt: "Are organic certified foods and cold-pressed oils actually worth 3x the price? FSSAI norms, pesticide tests, and evidence-backed facts.",
    },
    {
      id: "guide-air-fryers-worth-it",
      category: "lifestyle",
      type: "buying_guide",
      tag: "BUYING INTELLIGENCE",
      title: "Air Fryers vs Convection Ovens: Health claims vs reality",
      subtitle: "Do air fryers genuinely cut calories, and do you need one if you already own a microwave convection oven?",
      hero_image: "https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&w=600&q=80",
      source_domain: "consumerreports.org",
      source_url: "https://consumerreports.org/appliances/air-fryer-truth",
      estimated_read_time: "3 min read",
      comparison_product_ids: ["philips-air-fryer-na230"],
      ai_research_prompt: "Is an air fryer worth buying in an Indian kitchen? Energy use, health benefits, and comparison with microwave convection ovens.",
    },
  ],
  trending_topics: [],
};

const DiscoverService = {
  /**
   * Retrieves Discover feed by category with client and account isolation.
   */
  async getDiscoverFeed(category = "for_you") {
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(`${API_URL}/ai/discover/feed?category=${encodeURIComponent(category)}`, {
        headers,
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data && (data.today_intelligence || data.comparison_of_the_day || data.buying_guides?.length)) {
          return data;
        }
      }
    } catch {}

    // Offline / fallback feed with category filtering
    const cat = category.toLowerCase();
    if (cat === "for_you" || cat === "trending") {
      return FALLBACK_DISCOVER_FEED;
    }

    const filteredGuides = (FALLBACK_DISCOVER_FEED.buying_guides || []).filter(
      (g) => g.category === cat || (cat === "technology" && g.category === "tech")
    );
    const filteredAwareness = (FALLBACK_DISCOVER_FEED.consumer_awareness || []).filter(
      (a) => a.category === cat
    );

    return {
      category: cat,
      today_intelligence:
        cat === "technology" || cat === "tech"
          ? FALLBACK_DISCOVER_FEED.today_intelligence
          : null,
      comparison_of_the_day:
        cat === "technology" || cat === "tech"
          ? FALLBACK_DISCOVER_FEED.comparison_of_the_day
          : null,
      buying_guides: filteredGuides,
      consumer_awareness: filteredAwareness,
      trending_topics: [],
      cached: true,
    };
  },

  /**
   * Retrieves single Discover article by ID.
   */
  async getArticle(id) {
    if (!id) return null;
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(`${API_URL}/ai/discover/article/${id}`, {
        headers,
      });
      if (resp.ok) {
        return await resp.json();
      }
    } catch {}

    // Check fallback
    if (FALLBACK_DISCOVER_FEED.today_intelligence?.id === id) {
      return FALLBACK_DISCOVER_FEED.today_intelligence;
    }
    if (FALLBACK_DISCOVER_FEED.comparison_of_the_day?.id === id) {
      return FALLBACK_DISCOVER_FEED.comparison_of_the_day;
    }
    const guide = (FALLBACK_DISCOVER_FEED.buying_guides || []).find((g) => g.id === id);
    if (guide) return guide;
    const aw = (FALLBACK_DISCOVER_FEED.consumer_awareness || []).find((a) => a.id === id);
    if (aw) return aw;

    return null;
  },

  /**
   * Checks if an article is bookmarked locally with account isolation.
   */
  async isArticleBookmarked(articleId) {
    if (!articleId) return false;
    try {
      const key = await getAccountStorageKey("@comparez_discover_bookmarks");
      const raw = await AsyncStorage.getItem(key);
      const list = raw ? JSON.parse(raw) : [];
      return list.includes(articleId);
    } catch {
      return false;
    }
  },

  /**
   * Toggles bookmark state for an article with user/device isolation.
   */
  async toggleBookmark(articleId) {
    if (!articleId) return false;
    try {
      const key = await getAccountStorageKey("@comparez_discover_bookmarks");
      const raw = await AsyncStorage.getItem(key);
      let list = raw ? JSON.parse(raw) : [];
      let newState = false;

      if (list.includes(articleId)) {
        list = list.filter((id) => id !== articleId);
        newState = false;
      } else {
        list.push(articleId);
        newState = true;
      }

      await AsyncStorage.setItem(key, JSON.stringify(list));

      // Authoritative remote sync with account auth headers
      try {
        const headers = await getAuthHeaders();
        fetch(`${API_URL}/ai/discover/article/${articleId}/bookmark`, {
          method: "POST",
          headers,
        });
      } catch {}

      return newState;
    } catch {
      return false;
    }
  },

  /**
   * Gets list of all bookmarked article IDs for current user/device.
   * Syncs from PostgreSQL authoritative state when online.
   */
  async getBookmarks() {
    const key = await getAccountStorageKey("@comparez_discover_bookmarks");

    // 1. Check authoritative backend state
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(`${API_URL}/ai/discover/bookmarks`, { headers });
      if (resp.ok) {
        const data = await resp.json();
        if (data && Array.isArray(data.bookmarks)) {
          await AsyncStorage.setItem(key, JSON.stringify(data.bookmarks));
          return data.bookmarks;
        }
      }
    } catch {}

    // 2. Fallback to account-isolated local storage
    try {
      const raw = await AsyncStorage.getItem(key);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  /**
   * Saves consumer interests, spending habit, and AI memory settings.
   */
  async savePreferences(preferences) {
    try {
      const key = await getAccountStorageKey("@comparez_discover_preferences");
      await AsyncStorage.setItem(key, JSON.stringify(preferences));

      const headers = await getAuthHeaders();
      const resp = await fetch(`${API_URL}/ai/discover/preferences`, {
        method: "POST",
        headers,
        body: JSON.stringify(preferences),
      });
      if (!resp.ok) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Retrieves saved consumer preferences.
   */
  async getPreferences() {
    const key = await getAccountStorageKey("@comparez_discover_preferences");
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(`${API_URL}/ai/discover/preferences`, { headers });
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.success) {
          const prefs = {
            interests: data.interests || ["tech", "auto", "lifestyle"],
            spending_habit: data.spending_habit || "value_for_money",
            preferred_brands: data.preferred_brands || [],
            ai_memory_enabled: data.ai_memory_enabled !== false,
          };
          await AsyncStorage.setItem(key, JSON.stringify(prefs));
          return prefs;
        }
      }
    } catch {}

    try {
      const raw = await AsyncStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch {}

    return {
      interests: ["tech", "auto", "lifestyle"],
      spending_habit: "value_for_money",
      preferred_brands: [],
      ai_memory_enabled: true,
    };
  },

  /**
   * Refreshes Discover feed on demand.
   */
  async refreshFeed() {
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(`${API_URL}/ai/discover/refresh`, {
        method: "POST",
        headers,
      });
      return resp.ok;
    } catch {
      return false;
    }
  },
};

export default DiscoverService;
