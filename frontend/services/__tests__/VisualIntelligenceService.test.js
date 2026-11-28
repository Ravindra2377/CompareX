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
      barcode: "8901030381027",
    });

    expect(query).toContain("Look up this barcode");
    expect(query).toContain("8901030381027");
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
        barcode: "8901030381027",
        product_name: "Amul Taaza Homogenised Toned Milk 1L",
        brand: "Amul",
        category: "Dairy & Eggs",
        confidence: 0.98,
      }),
    });

    const result = await VisualIntelligenceService.lookupBarcode("8901030381027");

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/ai/visual/barcode"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ barcode: "8901030381027" }),
      })
    );
    expect(result.product_name).toContain("Amul Taaza");
    expect(result.confidence).toBe(0.98);
  });

  it("returns an honest error response without fabricated fallbacks when backend vision service fails", async () => {
    global.fetch = jest.fn().mockRejectedValueOnce(new Error("Network failed"));

    const errorResult = await VisualIntelligenceService.analyzeImage({
      mode: VISUAL_MODES.PRODUCT_SEARCH,
    });

    expect(errorResult).toBeDefined();
    expect(errorResult.success).toBe(false);
    expect(errorResult.retryable).toBe(true);
    expect(errorResult.error).toContain("Unable to reach visual intelligence service");
    expect(errorResult.identified_product).toBeUndefined();
  });

  it("validates GS1 GTIN Modulo-10 checksums accurately", () => {
    // Valid GTIN-13
    expect(VisualIntelligenceService.validateGTIN("8901030381027")).toBe(true);
    // Valid UPC-A (12 digits)
    expect(VisualIntelligenceService.validateGTIN("012345678905")).toBe(true);
    // Invalid checksum digit
    expect(VisualIntelligenceService.validateGTIN("8901030381024")).toBe(false);
    // Invalid length (not 8, 12, 13, 14)
    expect(VisualIntelligenceService.validateGTIN("12345")).toBe(false);
    // Non-numeric
    expect(VisualIntelligenceService.validateGTIN("890103038102A")).toBe(false);
    // Empty string
    expect(VisualIntelligenceService.validateGTIN("")).toBe(false);
  });
});
