import VisualIntelligenceService, {
  VISUAL_CAPABILITIES,
  VISUAL_MODES,
} from "../VisualIntelligenceService";

describe("VisualIntelligenceService", () => {
  it("exports valid capabilities covering all 5 core V8 visual tasks", () => {
    const caps = VisualIntelligenceService.getCapabilities();
    expect(Array.isArray(caps)).toBe(true);
    expect(caps.length).toBe(5);

    const ids = caps.map((c) => c.id);
    expect(ids).toContain(VISUAL_MODES.PRODUCT_SEARCH);
    expect(ids).toContain(VISUAL_MODES.LABEL_SCAN);
    expect(ids).toContain(VISUAL_MODES.SCREENSHOT_CHECK);
    expect(ids).toContain(VISUAL_MODES.SIMILAR_SEARCH);
    expect(ids).toContain(VISUAL_MODES.BARCODE_LOOKUP);
  });

  it("builds a structured visual research prompt for visual product search", () => {
    const query = VisualIntelligenceService.buildVisualResearchQuery({
      mode: VISUAL_MODES.PRODUCT_SEARCH,
      imageUrl: "https://example.com/headphone.jpg",
      customNotes: "Focus on battery and ANC",
    });

    expect(query).toContain("Identify this product from the photograph");
    expect(query).toContain("https://example.com/headphone.jpg");
    expect(query).toContain("Focus on battery and ANC");
  });

  it("builds a structured visual research prompt for label scanning", () => {
    const query = VisualIntelligenceService.buildVisualResearchQuery({
      mode: VISUAL_MODES.LABEL_SCAN,
      imageUrl: "https://example.com/nutrition.jpg",
    });

    expect(query).toContain("Analyze this product packaging label");
    expect(query).toContain("https://example.com/nutrition.jpg");
  });

  it("builds a structured prompt for barcode lookup", () => {
    const query = VisualIntelligenceService.buildVisualResearchQuery({
      mode: VISUAL_MODES.BARCODE_LOOKUP,
      barcode: "8901030381023",
    });

    expect(query).toContain("Look up this barcode");
    expect(query).toContain("8901030381023");
  });

  it("analyzeImage calls backend vision endpoint and returns structured response", async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        identified_product: {
          name: "Sony WH-1000XM5",
          brand: "Sony",
          confidence: 0.94,
          best_price: 28990,
        },
        confidence: 0.94,
        uncertainty_notice: "",
        alternatives: [{ name: "Bose QC Ultra", price: 34900 }],
      }),
    });

    const result = await VisualIntelligenceService.analyzeImage({
      imageBase64: "base64data...",
      mode: VISUAL_MODES.PRODUCT_SEARCH,
      userQuery: "Identify headphones",
      zeroRetention: true,
    });

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/ai/visual/analyze"),
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
    );
    expect(result.identified_product.name).toBe("Sony WH-1000XM5");
    expect(result.confidence).toBe(0.94);
  });

  it("lookupBarcode calls dedicated backend barcode endpoint", async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        barcode: "8901030381023",
        product_name: "Amul Taaza Homogenised Toned Milk 1L",
        brand: "Amul",
        category: "Dairy & Eggs",
        confidence: 0.98,
      }),
    });

    const result = await VisualIntelligenceService.lookupBarcode("8901030381023");

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/ai/visual/barcode"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ barcode: "8901030381023" }),
      })
    );
    expect(result.product_name).toContain("Amul Taaza");
    expect(result.confidence).toBe(0.98);
  });

  it("handles offline fallback when backend vision service errors", async () => {
    global.fetch = jest.fn().mockRejectedValueOnce(new Error("Network failed"));

    const fallbackResult = await VisualIntelligenceService.analyzeImage({
      mode: VISUAL_MODES.PRODUCT_SEARCH,
    });

    expect(fallbackResult).toBeDefined();
    expect(fallbackResult.confidence).toBeGreaterThan(0.8);
    expect(fallbackResult.uncertainty_notice).toBeDefined();
  });
});
