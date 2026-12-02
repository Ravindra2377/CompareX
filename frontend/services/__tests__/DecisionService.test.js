import DecisionService, {
  COST_CATEGORIES,
  calculateTrueCostLocal,
  getDefaultTrueCostPresets,
} from "../DecisionService";

describe("DecisionService (V10.7 True Cost Intelligence)", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it("calculates 5-year 3-Star vs 5-Star AC true ownership cost deterministically", () => {
    const res = calculateTrueCostLocal({
      category: COST_CATEGORIES.AIR_CONDITIONER,
      ownership_years: 5,
      electricity_rate_per_kwh: 8,
      products: [
        {
          name: "AC A — 3 Star",
          purchase_price: 30000,
          annual_kwh: 1000,
          installation_cost: 2000,
          annual_maintenance_cost: 1000,
        },
        {
          name: "AC B — 5 Star",
          purchase_price: 38000,
          annual_kwh: 700,
          installation_cost: 2000,
          annual_maintenance_cost: 1000,
        },
      ],
    });

    expect(res.estimates[0].total_cost).toBe(77000);
    expect(res.estimates[1].total_cost).toBe(73000);
    expect(res.recommended_index).toBe(1);
    expect(res.estimated_savings).toBe(4000);
    expect(res.payback_years).toBeCloseTo(3.33, 1);
  });

  it("calculates 4-year smartphone net ownership cost including resale value", () => {
    const presets = getDefaultTrueCostPresets();
    const phonePreset = presets.find((p) => p.category === COST_CATEGORIES.SMARTPHONE);
    expect(phonePreset).toBeTruthy();
    expect(phonePreset.calculation.estimates[0].total_cost).toBe(37500);
    expect(phonePreset.calculation.estimates[1].total_cost).toBe(68900);
    expect(phonePreset.calculation.estimated_savings).toBe(31400);
  });

  it("calls backend /ai/decisions/true-cost and falls back to local deterministic calculation offline", async () => {
    global.fetch.mockRejectedValueOnce(new Error("offline"));
    const presets = getDefaultTrueCostPresets();
    const res = await DecisionService.calculateTrueCost(presets[0].request);
    expect(res.estimated_savings).toBe(4000);
  });
});
