// ─────────────────────────────────────────────────────────────────────────────
// DiscoverService.js — CompareZ V9 Intelligent Discover Engine
// Provides curated editorial intelligence, daily comparisons, guides, and caching
// ─────────────────────────────────────────────────────────────────────────────

import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_URL } from "../config/api";

const BOOKMARKS_STORAGE_KEY = "@comparez_discover_bookmarks_v1";

export const DISCOVER_TABS = [
  { id: "for_you", label: "For You" },
  { id: "trending", label: "Trending" },
  { id: "technology", label: "Technology" },
  { id: "lifestyle", label: "Lifestyle" },
  { id: "auto", label: "Auto" },
];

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
      "Diminishing returns in camera sensors: 85% of users post exclusively to compressed social feeds",
      "Flagship silicon (Snapdragon 8 Elite, A18) operates at <30% load during standard messaging and streaming",
      "Sub-flagships priced under ₹40,000 now offer identical 120Hz LTPO OLED displays and 65W charging",
    ],
    sections: [
      {
        heading: "The ₹80,000+ Question",
        content: "In 2026, the gap between top-tier flagship smartphones (₹80,000 to ₹1,30,000) and upper-midrange phones (₹35,000 to ₹50,000) has narrowed to niche hardware: periscope zoom lenses, titanium frame materials, and wireless desktop modes. For standard consumer workflows, the perceptible delta has declined significantly.",
        key_takeaway: "Unless periscope concert zoom or multi-window productivity is critical, sub-flagships deliver 90% of the daily experience at 50% of the investment.",
      },
      {
        heading: "Sustained Performance vs Peak Benchmarks",
        content: "Synthetic benchmarks celebrate 3nm peak multi-core scores, but thermal throttling in ultra-slim chassis forces chipsets to throttle down within 8 to 12 minutes of sustained 3D gaming. Value phones with vapor chambers frequently sustain higher FPS in actual gaming sessions.",
        key_takeaway: "Peak benchmarks mislead. Look for sustained thermal throttle percentages over 30-minute stress tests.",
      },
    ],
    comparison_product_ids: ["iphone-16", "samsung-galaxy-s25", "samsung-galaxy-s25-ultra"],
    ai_research_prompt: "Are flagship smartphones like iPhone 16 and Galaxy S25 worth the premium in India? Compare real-world benefits vs mid-range phones under 40k.",
    published_at: "2026-11-29T08:00:00Z",
    bookmarks_count: 342,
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
      "Bose leads in deep low-frequency engine drone attenuation and folding headband portability",
      "Sony XM5 wins on custom EQ precision, LDAC wireless lossless audio, and 30-hour battery life",
    ],
    sections: [
      {
        heading: "Acoustic Tuning & Cancellation Dynamics",
        content: "Both headphones sit at the pinnacle of consumer ANC. Bose's custom ear-canal acoustic pulse calibrates in real-time, effectively eliminating engine rumble. Sony counters with eight microphones and dual processors, delivering superior mid-frequency speech isolation.",
        key_takeaway: "Choose Bose for airplane travel; choose Sony for office productivity and audiophile EQ control.",
      },
    ],
    ai_research_prompt: "Compare Sony WH-1000XM5 vs Bose QuietComfort Ultra: which one has better noise cancellation and comfort for long flights?",
    published_at: "2026-11-29T06:00:00Z",
    bookmarks_count: 580,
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
   * Retrieves Discover feed by category.
   */
  async getDiscoverFeed(category = "for_you") {
    try {
      const resp = await fetch(`${API_URL}/ai/discover/feed?category=${encodeURIComponent(category)}`);
      if (resp.ok) {
        const data = await resp.json();
        if (data && (data.today_intelligence || data.comparison_of_the_day)) {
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
      const resp = await fetch(`${API_URL}/ai/discover/article/${id}`);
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
   * Checks if an article is bookmarked locally.
   */
  async isArticleBookmarked(articleId) {
    if (!articleId) return false;
    try {
      const raw = await AsyncStorage.getItem(BOOKMARKS_STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return list.includes(articleId);
    } catch {
      return false;
    }
  },

  /**
   * Toggles bookmark state for an article.
   */
  async toggleBookmark(articleId) {
    if (!articleId) return false;
    try {
      const raw = await AsyncStorage.getItem(BOOKMARKS_STORAGE_KEY);
      let list = raw ? JSON.parse(raw) : [];
      let newState = false;

      if (list.includes(articleId)) {
        list = list.filter((id) => id !== articleId);
        newState = false;
      } else {
        list.push(articleId);
        newState = true;
      }

      await AsyncStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(list));

      // Attempt remote sync in background
      try {
        fetch(`${API_URL}/ai/discover/article/${articleId}/bookmark`, { method: "POST" });
      } catch {}

      return newState;
    } catch {
      return false;
    }
  },

  /**
   * Gets list of all bookmarked article IDs.
   */
  async getBookmarks() {
    try {
      const raw = await AsyncStorage.getItem(BOOKMARKS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },
};

export default DiscoverService;
