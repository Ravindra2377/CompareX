import { API_URL } from "../config/api";

export const COST_CATEGORIES = {
  AIR_CONDITIONER: "air_conditioner",
  SMARTPHONE: "smartphone",
};

const roundINR = (v) => Math.round(Number(v) || 0);
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

export function calculateTrueCostLocal(req = {}) {
  const category =
    req.category === COST_CATEGORIES.SMARTPHONE
      ? COST_CATEGORIES.SMARTPHONE
      : COST_CATEGORIES.AIR_CONDITIONER;
  const years = Math.max(
    1,
    Math.min(15, Number(req.ownership_years) || (category === COST_CATEGORIES.AIR_CONDITIONER ? 5 : 4))
  );
  const globalRate = Number(req.electricity_rate_per_kwh) || 8;
  const products = Array.isArray(req.products) ? req.products : [];

  const allAssumptions = [];
  const allMissing = [];

  const estimates = products.map((p) => {
    const name = String(p?.name || "Unnamed Product").trim();
    const purchase = roundINR(Math.max(0, Number(p?.purchase_price) || 0));
    const missing = [];
    const assumptions = [];

    if (purchase <= 0) {
      missing.push(`${name}: purchase_price is required`);
    }

    if (category === COST_CATEGORIES.AIR_CONDITIONER) {
      const rate = globalRate > 0 ? globalRate : (Number(p?.electricity_rate_per_kwh) || 8);
      const annualKwh = Number(p?.annual_kwh) || 0;
      if (annualKwh <= 0) {
        missing.push(`${name}: annual_kwh is required for electricity cost`);
      }
      const electricity = roundINR(annualKwh * rate * years);
      const install = p?.installation_cost !== undefined && p?.installation_cost !== ""
        ? roundINR(Math.max(0, Number(p.installation_cost) || 0))
        : 2000;
      const annualMaint = p?.annual_maintenance_cost !== undefined && p?.annual_maintenance_cost !== ""
        ? Math.max(0, Number(p.annual_maintenance_cost) || 0)
        : 1000;
      const maintenance = roundINR(annualMaint * years);
      const repairs = roundINR(Math.max(0, Number(p?.expected_repair_cost) || 0));

      const breakdown = [
        { key: "purchase_price", label: "Purchase price", amount: purchase, is_estimate: false, basis: "Upfront purchase price" },
        { key: "electricity", label: "Electricity", amount: electricity, is_estimate: true, basis: `${annualKwh} kWh/yr × ₹${rate}/kWh × ${years} yrs` },
        { key: "installation", label: "Installation", amount: install, is_estimate: p?.installation_cost === undefined, basis: "Split AC installation" },
        { key: "maintenance", label: "Maintenance", amount: maintenance, is_estimate: p?.annual_maintenance_cost === undefined, basis: `₹${annualMaint}/yr × ${years} yrs` },
      ];
      if (repairs > 0) {
        breakdown.push({ key: "repairs", label: "Expected repairs", amount: repairs, is_estimate: false, basis: "Repair allowance" });
      }

      const grossCost = roundINR(purchase + electricity + install + maintenance + repairs);
      allMissing.push(...missing);
      assumptions.push(`Electricity tariff: ₹${rate}/kWh over ${years} years`);
      allAssumptions.push(...assumptions);

      return {
        id: p?.id || "",
        name,
        brand: p?.brand || "",
        variant: p?.variant || "",
        category,
        purchase_price: purchase,
        gross_cost: grossCost,
        resale_credit: 0,
        total_cost: grossCost,
        annual_cost: roundINR(grossCost / years),
        monthly_cost: roundINR(grossCost / (years * 12)),
        breakdown,
        assumptions,
        missing_inputs: missing,
      };
    }

    // Smartphone model
    const battery = p?.battery_replacement_cost !== undefined && p?.battery_replacement_cost !== ""
      ? roundINR(Math.max(0, Number(p.battery_replacement_cost) || 0))
      : years >= 3 ? 6500 : 0;
    const repairs = p?.expected_repair_cost !== undefined && p?.expected_repair_cost !== ""
      ? roundINR(Math.max(0, Number(p.expected_repair_cost) || 0))
      : 3500;
    const accessories = p?.accessories_cost !== undefined && p?.accessories_cost !== ""
      ? roundINR(Math.max(0, Number(p.accessories_cost) || 0))
      : 2500;
    const resale = p?.estimated_resale_value !== undefined && p?.estimated_resale_value !== ""
      ? roundINR(Math.max(0, Number(p.estimated_resale_value) || 0))
      : 0;

    const breakdown = [
      { key: "purchase_price", label: "Purchase price", amount: purchase, is_estimate: false, basis: "Upfront purchase price" },
      { key: "battery", label: "Battery replacement", amount: battery, is_estimate: p?.battery_replacement_cost === undefined, basis: `Over ${years} yrs` },
      { key: "repairs", label: "Repair allowance", amount: repairs, is_estimate: p?.expected_repair_cost === undefined, basis: "Screen/minor repair allowance" },
      { key: "accessories", label: "Accessories", amount: accessories, is_estimate: p?.accessories_cost === undefined, basis: "Case, screen guard & charger" },
      {
        key: "resale_value",
        label: resale > 0 ? "Estimated resale value" : "Estimated resale (not entered)",
        amount: -resale,
        is_credit: true,
        is_estimate: p?.estimated_resale_value === undefined,
        basis: p?.estimated_resale_value === undefined ? "Not entered (treated as ₹0 credit)" : `After ${years} yrs`,
      },
    ];

    const grossCost = roundINR(purchase + battery + repairs + accessories);
    const totalCost = roundINR(Math.max(0, grossCost - resale));
    allMissing.push(...missing);
    assumptions.push(`Smartphone net cost evaluated over ${years} years`);
    allAssumptions.push(...assumptions);

    return {
      id: p?.id || "",
      name,
      brand: p?.brand || "",
      variant: p?.variant || "",
      category,
      purchase_price: purchase,
      gross_cost: grossCost,
      resale_credit: resale,
      total_cost: totalCost,
      annual_cost: roundINR(totalCost / years),
      monthly_cost: roundINR(totalCost / (years * 12)),
      breakdown,
      assumptions,
      missing_inputs: missing,
    };
  });

  const uniqueAssumptions = Array.from(new Set(allAssumptions));

  const result = {
    category,
    ownership_years: years,
    currency: "INR",
    estimates,
    recommended_index: -1,
    recommended_name: "",
    estimated_savings: 0,
    upfront_difference: 0,
    payback_years: null,
    summary: "",
    disclaimer:
      "Estimated ownership costs depend on your inputs and tariff assumptions. Actual electricity, repair, and resale values vary.",
    assumptions: uniqueAssumptions,
    missing_inputs: allMissing,
    calculated_at: new Date().toISOString(),
  };

  if (allMissing.length > 0) {
    result.summary =
      "Some required cost inputs are missing. Enter purchase prices and usage details for a reliable comparison.";
    return result;
  }

  if (estimates.length === 1) {
    const e = estimates[0];
    result.recommended_index = 0;
    result.recommended_name = e.name;
    result.summary = `Over ${years} years, ${e.name} has an estimated true ownership cost of ₹${e.total_cost.toLocaleString("en-IN")} (approx. ₹${e.monthly_cost.toLocaleString("en-IN")}/month).`;
    return result;
  }

  if (estimates.length >= 2) {
    let bestIdx = 0;
    let worstIdx = 0;
    for (let i = 1; i < estimates.length; i += 1) {
      if (estimates[i].total_cost < estimates[bestIdx].total_cost) bestIdx = i;
      if (estimates[i].total_cost > estimates[worstIdx].total_cost) worstIdx = i;
    }
    const best = estimates[bestIdx];
    const other = estimates[worstIdx];
    const savings = roundINR(other.total_cost - best.total_cost);
    const upfrontDiff = roundINR(best.purchase_price - other.purchase_price);

    result.estimated_savings = savings;
    result.upfront_difference = upfrontDiff;

    if (savings <= 0) {
      result.summary = `Both options have the same estimated ${years}-year ownership cost of ₹${best.total_cost.toLocaleString("en-IN")}.`;
      return result;
    }

    result.recommended_index = bestIdx;
    result.recommended_name = best.name;

    if (upfrontDiff > 0) {
      const bestRun = (best.total_cost - best.purchase_price) / years;
      const otherRun = (other.total_cost - other.purchase_price) / years;
      const annualSav = otherRun - bestRun;
      if (annualSav > 0) {
        result.payback_years = round2(upfrontDiff / annualSav);
      }
      result.summary = `Although ${best.name} costs ₹${upfrontDiff.toLocaleString("en-IN")} more upfront, lower running/net ownership costs save an estimated ₹${savings.toLocaleString("en-IN")} over ${years} years.`;
    } else {
      result.summary = `${best.name} is more economical over ${years} years, saving an estimated ₹${savings.toLocaleString("en-IN")} in total ownership cost compared with ${other.name}.`;
    }
  }

  return result;
}

export function getDefaultTrueCostPresets() {
  const acRequest = {
    category: COST_CATEGORIES.AIR_CONDITIONER,
    ownership_years: 5,
    electricity_rate_per_kwh: 8,
    products: [
      {
        id: "ac-3star-15t",
        name: "1.5 Ton 3-Star Split AC",
        variant: "3 Star · Editable estimate",
        purchase_price: 30000,
        annual_kwh: 1000,
        installation_cost: 2000,
        annual_maintenance_cost: 1000,
      },
      {
        id: "ac-5star-15t",
        name: "1.5 Ton 5-Star Split AC",
        variant: "5 Star · Editable estimate",
        purchase_price: 38000,
        annual_kwh: 700,
        installation_cost: 2000,
        annual_maintenance_cost: 1000,
      },
    ],
  };

  const phoneRequest = {
    category: COST_CATEGORIES.SMARTPHONE,
    ownership_years: 4,
    products: [
      {
        id: "smartphone-midrange",
        name: "Mid-Range 5G Phone",
        variant: "256GB · Editable estimate",
        purchase_price: 35000,
        battery_replacement_cost: 3500,
        expected_repair_cost: 3000,
        accessories_cost: 2000,
        estimated_resale_value: 6000,
      },
      {
        id: "smartphone-flagship",
        name: "Flagship Smartphone",
        variant: "256GB · Editable estimate",
        purchase_price: 79900,
        battery_replacement_cost: 8500,
        expected_repair_cost: 5000,
        accessories_cost: 3500,
        estimated_resale_value: 28000,
      },
    ],
  };

  return [
    {
      id: "ac-3star-vs-5star",
      title: "3-Star vs 5-Star 1.5 Ton Split AC",
      subtitle: "5-year ownership at ₹8/kWh (editable assumptions)",
      category: COST_CATEGORIES.AIR_CONDITIONER,
      request: acRequest,
      calculation: calculateTrueCostLocal(acRequest),
    },
    {
      id: "smartphone-midrange-vs-flagship",
      title: "Mid-Range vs Flagship Smartphone",
      subtitle: "4-year net cost including battery, repairs & resale",
      category: COST_CATEGORIES.SMARTPHONE,
      request: phoneRequest,
      calculation: calculateTrueCostLocal(phoneRequest),
    },
  ];
}

const DecisionService = {
  COST_CATEGORIES,
  calculateTrueCostLocal,
  getDefaultTrueCostPresets,

  async calculateTrueCost(request) {
    const local = calculateTrueCostLocal(request);
    try {
      const resp = await fetch(`${API_URL}/ai/decisions/true-cost`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data && Array.isArray(data.estimates) && data.estimates.length > 0) {
          return data;
        }
      }
    } catch {}
    return local;
  },
};

export default DecisionService;
