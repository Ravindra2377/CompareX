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
      name: "Standard Retail Barcode 8901030381027",
      imageUrl: null,
      barcode: "8901030381027",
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
   * Validates standard GS1 barcode format and Modulo-10 checksum (GTIN-8, UPC-A 12, EAN-13, GTIN-14).
   */
  validateGTIN(code) {
    if (!code) return false;
    const clean = String(code).trim();
    const l = clean.length;
    if (l !== 8 && l !== 12 && l !== 13 && l !== 14) {
      return false;
    }
    for (let i = 0; i < l; i++) {
      if (clean[i] < "0" || clean[i] > "9") {
        return false;
      }
    }
    let sum = 0;
    let multiplier = 3;
    for (let i = l - 2; i >= 0; i--) {
      sum += parseInt(clean[i], 10) * multiplier;
      multiplier = multiplier === 3 ? 1 : 3;
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    return checkDigit === parseInt(clean[l - 1], 10);
  },

  /**
   * Performs end-to-end visual analysis by transmitting the image to the backend vision model.
   * Supports AbortSignal for user cancellation.
   */
  async analyzeImage({
    imageBase64,
    imageUrl,
    mode = VISUAL_MODES.PRODUCT_SEARCH,
    userQuery = "",
    budgetMax = 0,
    zeroRetention = true,
    signal,
  } = {}) {
    try {
      const resp = await fetch(`${API_URL}/ai/visual/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image_base64: imageBase64,
          image_url: imageUrl,
          mode,
          user_query: userQuery,
          budget_max: budgetMax,
          zero_retention: zeroRetention,
        }),
        signal,
      });

      if (resp.ok) {
        const data = await resp.json();
        return {
          ...data,
          success: true,
        };
      }

      const errData = await resp.json().catch(() => ({}));
      return {
        success: false,
        error: errData.error || "Visual recognition could not identify this product. Please ensure good lighting and try again.",
        retryable: errData.retryable !== false,
        code: errData.code || "ANALYSIS_FAILED",
      };
    } catch (err) {
      if (err?.name === "AbortError" || signal?.aborted) {
        throw err;
      }
      return {
        success: false,
        error: "Unable to reach visual intelligence service. Please check your network connection.",
        retryable: true,
        code: "NETWORK_ERROR",
      };
    }
  },

  /**
   * Looks up barcode across verified databases and open food standards registry.
   */
  async lookupBarcode(barcode, signal) {
    if (!barcode) return null;
    const clean = String(barcode).trim();

    // Check GTIN checksum
    if (!this.validateGTIN(clean)) {
      return {
        success: false,
        barcode: clean,
        error: `Invalid barcode format or checksum. Expected valid GS1 GTIN (8, 12, 13, or 14 digits).`,
        retryable: true,
      };
    }

    try {
      const resp = await fetch(`${API_URL}/ai/visual/barcode`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barcode: clean }),
        signal,
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data.verified_products && data.verified_products.length > 0) {
          const item = data.verified_products[0];
          return {
            ...item,
            name: item.name || item.product_name,
            product_name: item.product_name || item.name,
            confidence: item.confidence || 0.98,
            source: data.source || "Verified Product Registry",
            ingredients: data.ingredients || [],
            success: true,
          };
        }
        return {
          ...data,
          name: data.name || data.product_name,
          product_name: data.product_name || data.name,
          confidence: data.confidence || 0.98,
          success: true,
        };
      }

      const errData = await resp.json().catch(() => ({}));
      return {
        success: false,
        barcode: clean,
        error: errData.error || `No verified product found matching barcode ${clean}.`,
        retryable: true,
      };
    } catch (err) {
      if (err?.name === "AbortError" || signal?.aborted) {
        throw err;
      }
      return {
        success: false,
        barcode: clean,
        error: "Could not connect to barcode registry.",
        retryable: true,
      };
    }
  },
};

export default VisualIntelligenceService;

