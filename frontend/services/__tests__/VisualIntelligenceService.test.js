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
});
