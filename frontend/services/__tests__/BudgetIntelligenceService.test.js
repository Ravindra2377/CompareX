import {
  normalizeCurrencyAmount,
  parseBudgetIntelligence,
} from "../BudgetIntelligenceService";

describe("BudgetIntelligenceService", () => {
  describe("normalizeCurrencyAmount", () => {
    it("converts lakhs correctly into numbers", () => {
      expect(normalizeCurrencyAmount("1.5 lakh")).toBe(150000);
      expect(normalizeCurrencyAmount("15 lakhs")).toBe(1500000);
      expect(normalizeCurrencyAmount("2 lac")).toBe(200000);
      expect(normalizeCurrencyAmount("2l")).toBe(200000);
      expect(normalizeCurrencyAmount("0.5 lakh")).toBe(50000);
    });

    it("converts thousands correctly into numbers", () => {
      expect(normalizeCurrencyAmount("25k")).toBe(25000);
      expect(normalizeCurrencyAmount("30 thousand")).toBe(30000);
      expect(normalizeCurrencyAmount("15 thousands")).toBe(15000);
    });

    it("converts raw numbers with commas", () => {
      expect(normalizeCurrencyAmount("28,990")).toBe(28990);
      expect(normalizeCurrencyAmount("1,449,000")).toBe(1449000);
    });
  });

  describe("parseBudgetIntelligence", () => {
    it("extracts upper bounds in lakhs and cleans query", () => {
      const res = parseBudgetIntelligence("laptop under 1.5 lakh");
      expect(res.budgetMax).toBe(150000);
      expect(res.budgetMin).toBeNull();
      expect(res.cleanQuery).toBe("laptop");
      expect(res.detectedCategory).toBe("Laptops & Computing");
    });

    it("extracts upper bounds in thousands (k) and cleans query", () => {
      const res = parseBudgetIntelligence("phone under 25k");
      expect(res.budgetMax).toBe(25000);
      expect(res.budgetMin).toBeNull();
      expect(res.cleanQuery).toBe("phone");
      expect(res.detectedCategory).toBe("Smartphones");
    });

    it("extracts price ranges with 'between ... and ...'", () => {
      const res = parseBudgetIntelligence("headphones between 20k and 30k");
      expect(res.budgetMin).toBe(20000);
      expect(res.budgetMax).toBe(30000);
      expect(res.cleanQuery).toBe("headphones");
      expect(res.detectedCategory).toBe("Headphones");
    });

    it("extracts price ranges with 'from ... to ...'", () => {
      const res = parseBudgetIntelligence("phone from 15000 to 25000");
      expect(res.budgetMin).toBe(15000);
      expect(res.budgetMax).toBe(25000);
      expect(res.cleanQuery).toBe("phone");
    });

    it("extracts price ranges with hyphen e.g. '40000 - 60000'", () => {
      const res = parseBudgetIntelligence("laptop 40000 - 60000");
      expect(res.budgetMin).toBe(40000);
      expect(res.budgetMax).toBe(60000);
      expect(res.cleanQuery).toBe("laptop");
    });

    it("extracts price ranges in lakhs e.g. 'car between 10 lakh and 15 lakh'", () => {
      const res = parseBudgetIntelligence("car between 10 lakh and 15 lakh");
      expect(res.budgetMin).toBe(1000000);
      expect(res.budgetMax).toBe(1500000);
      expect(res.cleanQuery).toBe("car");
      expect(res.detectedCategory).toBe("Automotive");
    });

    it("extracts lower bounds e.g. 'headphones above 10000'", () => {
      const res = parseBudgetIntelligence("headphones above 10000");
      expect(res.budgetMin).toBe(10000);
      expect(res.budgetMax).toBeNull();
      expect(res.cleanQuery).toBe("headphones");
    });

    it("handles crore budgets e.g. 'car under 1 crore'", () => {
      const res = parseBudgetIntelligence("car under 1 crore");
      expect(res.budgetMax).toBe(10000000);
      expect(res.budgetMin).toBeNull();
      expect(res.cleanQuery).toBe("car");
      expect(res.detectedCategory).toBe("Automotive");
    });

    it("inherits suffix in ranges e.g. 'headphones 20–30k'", () => {
      const res = parseBudgetIntelligence("headphones 20–30k");
      expect(res.budgetMin).toBe(20000);
      expect(res.budgetMax).toBe(30000);
      expect(res.cleanQuery).toBe("headphones");
      expect(res.detectedCategory).toBe("Headphones");
    });

    it("does not treat model numbers like 'iPhone 15 to 16' as price ranges", () => {
      const res = parseBudgetIntelligence("iPhone 15 to 16");
      expect(res.budgetMin).toBeNull();
      expect(res.budgetMax).toBeNull();
      expect(res.cleanQuery).toBe("iPhone 15 to 16");
    });

    it("treats 'around ₹30,000' as a price range window instead of strict maximum", () => {
      const res = parseBudgetIntelligence("phone around ₹30,000");
      expect(res.budgetMin).toBe(25500);
      expect(res.budgetMax).toBe(34500);
      expect(res.cleanQuery).toBe("phone");
      expect(res.detectedCategory).toBe("Smartphones");
    });

    it("handles plain queries without budget limits", () => {
      const res = parseBudgetIntelligence("Sony WH-1000XM5");
      expect(res.budgetMin).toBeNull();
      expect(res.budgetMax).toBeNull();
      expect(res.cleanQuery).toBe("Sony WH-1000XM5");
    });
  });
});
