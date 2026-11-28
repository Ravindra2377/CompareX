// ─────────────────────────────────────────────────────────────────────────────
// VisualIntelligenceService.js — CompareZ Visual Shopping Intelligence (V8)
// Powers visual product identification, label reading, screenshot analysis,
// and barcode lookup.
// ─────────────────────────────────────────────────────────────────────────────

import { API_URL } from "../config/api";
import ProductIntelligenceService from "./ProductIntelligenceService";

export const VISUAL_MODES = {
  PRODUCT_SEARCH: "product_search",
  LABEL_SCAN: "label_scan",
  SCREENSHOT_CHECK: "screenshot_check",
  SIMILAR_SEARCH: "similar_search",
  BARCODE_LOOKUP: "barcode_lookup",
};

export const VISUAL_CAPABILITIES = [
  {
    id: VISUAL_MODES.PRODUCT_SEARCH,
    title: "Visual Product Search",
    badge: "CAMERA / PHOTO",
    badgeColor: "#3B82F6",
    icon: "camera-outline",
    subtitle: "Identify brand, exact model, specifications & benchmark pricing.",
    promptTemplate:
      "Identify this product from the photograph. Extract its exact brand, model, variant, verified hardware specifications, benchmark reference price, and top alternatives.",
    demoSample: {
      name: "Sony WH-1000XM5 Headphones",
      imageUrl:
        "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=600&q=80",
    },
  },
  {
    id: VISUAL_MODES.LABEL_SCAN,
    title: "Smart Label Scanner",
    badge: "NUTRITION & INGREDIENTS",
    badgeColor: "#10B981",
    icon: "nutrition-outline",
    subtitle: "Decode ingredients, nutritional info, allergens & health claims.",
    promptTemplate:
      "Analyze this product packaging label. Provide a complete breakdown of ingredients, macronutrient values per serving, allergen warnings, and certified standard approvals.",
    demoSample: {
      name: "Organic Mustard Oil Nutrition Label",
      imageUrl:
        "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=600&q=80",
    },
  },
  {
    id: VISUAL_MODES.SCREENSHOT_CHECK,
    title: "Screenshot Intelligence",
    badge: "BUYER VERDICT",
    badgeColor: "#8B5CF6",
    icon: "phone-portrait-outline",
    subtitle: "Upload a shopping screenshot to evaluate if it's worth purchasing.",
    promptTemplate:
      "Analyze this shopping screenshot. Evaluate whether this deal is genuinely worth purchasing at the listed price, highlight hidden cons, and suggest 2 better-value alternatives.",
    demoSample: {
      name: "E-Commerce Flagship Phone Deal",
      imageUrl:
        "https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?auto=format&fit=crop&w=600&q=80",
    },
  },
  {
    id: VISUAL_MODES.SIMILAR_SEARCH,
    title: "Find Similar Within Budget",
    badge: "ALTERNATIVES",
    badgeColor: "#F59E0B",
    icon: "search-outline",
    subtitle: "Discover alternative products and cheaper equivalents from photo.",
    promptTemplate:
      "Find similar product alternatives to the item shown in this image within a reasonable budget, comparing specifications and value.",
    demoSample: {
      name: "Travel ANC Wireless Headphones",
      imageUrl:
        "https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=600&q=80",
    },
  },
  {
    id: VISUAL_MODES.BARCODE_LOOKUP,
    title: "Barcode Scanner",
    badge: "EAN / UPC",
    badgeColor: "#EC4899",
    icon: "barcode-outline",
    subtitle: "Identify products instantly via barcode against verified databases.",
    promptTemplate:
      "Look up this barcode and extract verified manufacturer identity, certified specifications, and benchmark retail price.",
    demoSample: {
      name: "Standard Retail Barcode 8901030381023",
      imageUrl: null,
      barcode: "8901030381023",
    },
  },
];

const VisualIntelligenceService = {
  /**
   * Returns list of supported visual capabilities.
   */
  getCapabilities() {
    return VISUAL_CAPABILITIES;
  },

  /**
   * Generates a structured research query for a visual intelligence task.
   */
  buildVisualResearchQuery({ mode, customNotes, imageUrl, barcode }) {
    const capability = VISUAL_CAPABILITIES.find((c) => c.id === mode);
    const basePrompt = capability ? capability.promptTemplate : "Analyze this product image:";
    const notesPart = customNotes?.trim() ? ` User priorities: ${customNotes.trim()}.` : "";
    const barcodePart = barcode ? ` Barcode: ${barcode}.` : "";
    const imagePart = imageUrl ? ` [Image: ${imageUrl}]` : "";

    return `${basePrompt}${barcodePart}${imagePart}${notesPart}`;
  },

  /**
   * Looks up barcode across local product records or web search.
   */
  async lookupBarcode(barcode) {
    if (!barcode) return null;
    try {
      const resp = await fetch(`${API_URL}/ai/products/discover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: barcode }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data.products && data.products.length > 0) {
          return data.products[0];
        }
      }
    } catch {}

    // Fallback lookup
    const fallback = await ProductIntelligenceService.discoverProducts({ query: barcode });
    return fallback && fallback.length > 0 ? fallback[0] : null;
  },
};

export default VisualIntelligenceService;
