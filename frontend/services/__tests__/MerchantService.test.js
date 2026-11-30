import MerchantService, {
  buildDeterministicOffers,
  validateMerchantUrl,
} from "../MerchantService";

describe("MerchantService (V10.6 Where to Buy)", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it("validates approved HTTPS manufacturer and retailer URLs and rejects untrusted links", () => {
    expect(validateMerchantUrl("https://www.apple.com/in/shop/buy-iphone/iphone-15")).toBe(true);
    expect(validateMerchantUrl("https://www.amazon.in/s?k=Apple+iPhone+15")).toBe(true);
    expect(validateMerchantUrl("https://www.flipkart.com/search?q=Apple+iPhone+15")).toBe(true);
    expect(validateMerchantUrl("https://www.croma.com/searchB?q=Apple+iPhone+15")).toBe(true);
    expect(validateMerchantUrl("https://www.reliancedigital.in/search?q=Apple+iPhone+15")).toBe(true);

    expect(validateMerchantUrl("http://www.amazon.in/s?k=test")).toBe(false);
    expect(validateMerchantUrl("https://fake-hallucinated-store.example/buy")).toBe(false);
  });

  it("builds manufacturer-first validated offers without unverified prices", () => {
    const res = buildDeterministicOffers({
      query: "iphone15",
      brand: "Apple",
      category: "Smartphones",
    });

    expect(res.normalized_model).toBe("Apple iPhone 15");
    expect(res.offers.length).toBeGreaterThanOrEqual(5);
    expect(res.offers[0].merchant_name).toBe("Apple");
    expect(res.offers[0].merchant_type).toBe("Manufacturer");
    expect(res.offers[1].merchant_name).toBe("Amazon");
    expect(res.offers[2].merchant_name).toBe("Flipkart");
    expect(res.offers[3].merchant_name).toBe("Croma");
    expect(res.offers[4].merchant_name).toBe("Reliance Digital");

    for (const offer of res.offers) {
      expect(validateMerchantUrl(offer.url)).toBe(true);
      expect(offer.price_verified).toBe(false);
      expect(offer.action_label).toBe("View product");
    }
    expect(res.price_disclaimer).toBe("Check the retailer for current price and availability.");
  });

  it("fetches backend offers when available and filters out any invalid URLs", async () => {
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
            action_label: "View product",
            price_verified: false,
          },
          {
            merchant_id: "untrusted",
            merchant_name: "Bad Link",
            url: "https://untrusted-domain.invalid/item",
          },
        ],
        price_disclaimer: "Check the retailer for current price and availability.",
      }),
    });

    const res = await MerchantService.getOffers({ query: "Sony WH-1000XM5" });
    expect(res.offers).toHaveLength(1);
    expect(res.offers[0].merchant_name).toBe("Sony");
  });
});
