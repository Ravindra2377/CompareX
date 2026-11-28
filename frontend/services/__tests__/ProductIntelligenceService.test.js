import ProductIntelligenceService from "../ProductIntelligenceService";
import AsyncStorage from "@react-native-async-storage/async-storage";

describe("ProductIntelligenceService", () => {
  let storage = {};

  beforeEach(() => {
    jest.clearAllMocks();
    storage = {};
    AsyncStorage.getItem.mockImplementation(async (key) => storage[key] || null);
    AsyncStorage.setItem.mockImplementation(async (key, val) => {
      storage[key] = String(val);
    });
    AsyncStorage.removeItem.mockImplementation(async (key) => {
      delete storage[key];
    });
    global.fetch = jest.fn();
  });

  describe("discoverProducts", () => {
    it("returns dynamic products from backend when fetch succeeds", async () => {
      const mockBackendProducts = [
        { id: "sony-wh1000xm5", name: "Sony WH-1000XM5", category: "Headphones" },
      ];
      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ products: mockBackendProducts }),
      });

      const res = await ProductIntelligenceService.discoverProducts({ category: "Headphones" });
      expect(res).toEqual(mockBackendProducts);
    });

    it("returns honest empty array when backend reports 0 products found", async () => {
      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ products: [], total_count: 0 }),
      });

      const res = await ProductIntelligenceService.discoverProducts({
        category: "Headphones",
        budget_max: 2000,
      });
      expect(res).toEqual([]);
    });

    it("honors budget filter when offline and returns empty if no items match", async () => {
      global.fetch.mockRejectedValueOnce(new Error("Offline"));

      const res = await ProductIntelligenceService.discoverProducts({
        category: "Headphones",
        budget_max: 2000,
      });
      // Fallback catalog headphones are > 25,000, so honest result is empty
      expect(res).toEqual([]);
    });
  });

  describe("getProduct", () => {
    it("returns full product dossier by id", async () => {
      const prod = await ProductIntelligenceService.getProduct("sony-wh1000xm5");
      expect(prod).toBeTruthy();
      expect(prod.name).toBe("Sony WH-1000XM5");
      expect(prod.specifications.length).toBeGreaterThan(0);
      expect(prod.pros.length).toBeGreaterThan(0);
      expect(prod.cons.length).toBeGreaterThan(0);
    });

    it("returns null for non-existent product", async () => {
      const prod = await ProductIntelligenceService.getProduct("non-existent-xyz-999");
      expect(prod).toBeNull();
    });
  });

  describe("compareProducts", () => {
    it("builds a multi-product comparison matrix", async () => {
      const matrix = await ProductIntelligenceService.compareProducts([
        "sony-wh1000xm5",
        "bose-qc-ultra",
      ]);
      expect(matrix).toBeTruthy();
      expect(matrix.products.length).toBe(2);
      expect(matrix.attributes.length).toBeGreaterThan(0);
      expect(matrix.verdict).toBeTruthy();
    });

    it("supports three-way headphone comparison including Sennheiser Momentum 4", async () => {
      const matrix = await ProductIntelligenceService.compareProducts([
        "sony-wh1000xm5",
        "bose-qc-ultra",
        "sennheiser-momentum-4",
      ]);
      expect(matrix).toBeTruthy();
      expect(matrix.products.length).toBe(3);
      const names = matrix.products.map((p) => p.name);
      expect(names).toContain("Sony WH-1000XM5");
      expect(names).toContain("Bose QuietComfort Ultra");
      expect(names).toContain("Sennheiser Momentum 4 Wireless");
      expect(matrix.attributes.length).toBeGreaterThan(0);
      expect(matrix.verdict).toBeTruthy();
    });
  });

  describe("getPersonalizedRecommendations", () => {
    it("calculates personalized ranking with custom weights", async () => {
      const rec = await ProductIntelligenceService.getPersonalizedRecommendations({
        category: "Headphones",
        weights: { battery: 50, sound: 30, comfort: 20 },
      });
      expect(rec).toBeTruthy();
      expect(rec.ranked_products.length).toBeGreaterThan(0);
      expect(rec.ranked_products[0].overall_score).toBeGreaterThan(0);
      expect(rec.ranked_products[0].score_breakdown).toBeDefined();

      // Ensure ranked products are sorted descending
      const scores = rec.ranked_products.map((r) => r.overall_score);
      for (let i = 0; i < scores.length - 1; i++) {
        expect(scores[i]).toBeGreaterThanOrEqual(scores[i + 1]);
      }
    });
  });

  describe("saveProduct & getSavedProducts", () => {
    it("saves and retrieves products from storage", async () => {
      const testProd = { id: "test-item-1", name: "Test Product", category: "Audio" };
      const saved = await ProductIntelligenceService.saveProduct(testProd);
      expect(saved).toBe(true);

      const list = await ProductIntelligenceService.getSavedProducts();
      expect(list.length).toBe(1);
      expect(list[0].id).toBe("test-item-1");

      const removed = await ProductIntelligenceService.removeSavedProduct("test-item-1");
      expect(removed).toBe(true);

      const afterRemove = await ProductIntelligenceService.getSavedProducts();
      expect(afterRemove.length).toBe(0);
    });
  });
});
