import MerchantService, {
  buildDeterministicOffers,
  clearMerchantOfferCache,
  isDirectProductUrl,
  validateExactVariantMatch,
  validateMerchantUrl,
} from "../MerchantService";

describe("MerchantService (V10.6.1 Where to Buy QA)", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    clearMerchantOfferCache();
  });

  it("validates approved HTTPS manufacturer and retailer URLs and rejects untrusted links", () => {
    expect(validateMerchantUrl("https://www.apple.com/in/iphone/")).toBe(true);
    expect(validateMerchantUrl("https://www.amazon.in/s?k=Apple+iPhone+15")).toBe(true);
    expect(validateMerchantUrl("https://www.flipkart.com/search?q=Apple+iPhone+15")).toBe(true);
    expect(validateMerchantUrl("https://www.croma.com/searchB?q=Apple+iPhone+15")).toBe(true);
    expect(validateMerchantUrl("https://www.reliancedigital.in/search?q=Apple+iPhone+15")).toBe(true);

    expect(validateMerchantUrl("http://www.amazon.in/s?k=test")).toBe(false);
    expect(validateMerchantUrl("https://fake-hallucinated-store.example/buy")).toBe(false);
  });

  it("distinguishes direct product URLs from search pages and enforces exact variant matching", () => {
    expect(isDirectProductUrl("https://www.amazon.in/s?k=Apple+iPhone+15")).toBe(false);
    expect(isDirectProductUrl("https://www.apple.com/in/")).toBe(false);
    expect(isDirectProductUrl("https://www.amazon.in/Apple-iPhone-15-128GB-Blue/dp/B0CHX2F5QT")).toBe(true);

    expect(validateExactVariantMatch("Apple iPhone 15 128GB", "Apple iPhone 15 (128GB) Blue")).toBe(true);
    expect(validateExactVariantMatch("Apple iPhone 15 256GB", "Apple iPhone 15 (128GB) Blue")).toBe(false);
    expect(validateExactVariantMatch("Apple iPhone 15 256GB", "Apple iPhone 15 - Blue")).toBe(false);
    expect(validateExactVariantMatch("Apple iPhone 18 Pro", "Apple iPhone 18 Pro Max")).toBe(false);
  });

  it("builds manufacturer-first offers with 'Official store' and 'Search product' labels and category filtering", () => {
    const res = buildDeterministicOffers({
      query: "iphone15",
      brand: "Apple",
      category: "Smartphones",
    });

    expect(res.normalized_model).toBe("Apple iPhone 15");
    expect(res.offers.length).toBeGreaterThanOrEqual(5);
    expect(res.offers[0].merchant_name).toBe("Apple");
    expect(res.offers[0].merchant_type).toBe("Manufacturer");
    expect(res.offers[0].action_label).toBe("Official store");
    expect(res.offers[0].listing_verified).toBe(false);
    expect(res.offers[0].generated_at).toBeTruthy();

    expect(res.offers[1].merchant_name).toBe("Amazon");
    expect(res.offers[2].merchant_name).toBe("Flipkart");
    expect(res.offers[3].merchant_name).toBe("Croma");
    expect(res.offers[4].merchant_name).toBe("Reliance Digital");

    for (let i = 1; i < res.offers.length; i += 1) {
      const offer = res.offers[i];
      expect(validateMerchantUrl(offer.url)).toBe(true);
      expect(offer.price_verified).toBe(false);
      expect(offer.action_label).toBe("Search product");
    }
    expect(res.price_disclaimer).toBe(
      "Prices and availability must be confirmed on the retailer's website."
    );

    // Non-electronics products exclude Croma & Reliance Digital
    const shoes = buildDeterministicOffers({
      query: "Nike Pegasus 41",
      category: "Footwear",
    });
    const shoeMerchants = shoes.offers.map((o) => o.merchant_name);
    expect(shoeMerchants).toContain("Amazon");
    expect(shoeMerchants).toContain("Flipkart");
    expect(shoeMerchants).not.toContain("Croma");
    expect(shoeMerchants).not.toContain("Reliance Digital");
  });

  it("caches backend offers and tracks clicks without sending private user prompts", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        query: "Sony WH-1000XM5",
        normalized_model: "Sony WH-1000XM5",
        offers: [
          {
            merchant_id: "manufacturer",
            merchant_name: "Sony",
            merchant_type: "Manufacturer",
            url: "https://www.sony.co.in/headphones",
            link_type: "official_store",
            action_label: "Official store",
            price_verified: false,
          },
          {
            merchant_id: "untrusted",
            merchant_name: "Bad Link",
            url: "https://untrusted-domain.invalid/item",
          },
        ],
        price_disclaimer: "Prices and availability must be confirmed on the retailer's website.",
      }),
    });

    const res1 = await MerchantService.getOffers({ query: "Sony WH-1000XM5" });
    expect(res1.offers).toHaveLength(1);
    expect(res1.offers[0].merchant_name).toBe("Sony");

    // Second call hits in-memory cache without re-fetching
    const res2 = await MerchantService.getOffers({ query: "Sony WH-1000XM5" });
    expect(res2.offers).toHaveLength(1);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ status: "recorded" }) });
    await MerchantService.trackClick({
      merchantId: "amazon_in",
      merchantName: "Amazon",
      linkType: "retailer_search",
      category: "Audio",
      brand: "Sony",
      surface: "ai_research",
    });

    expect(global.fetch).toHaveBeenCalledTimes(2);
    const clickCallBody = JSON.parse(global.fetch.mock.calls[1][1].body);
    expect(clickCallBody.merchant_id).toBe("amazon_in");
    expect(clickCallBody.query).toBeUndefined();
    expect(clickCallBody.prompt).toBeUndefined();
  });
});
