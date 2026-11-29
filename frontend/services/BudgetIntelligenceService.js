// ─────────────────────────────────────────────────────────────────────────────
// BudgetIntelligenceService.js — CompareZ V8.2
// High-precision budget parser supporting Lakhs, Thousands, and Price Ranges
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Normalizes a numeric token with suffixes (k, thousand, lakh, lac, L) into a float number in INR.
 * Examples:
 *  "1.5 lakh" -> 150000
 *  "15 lakhs" -> 1500000
 *  "2 lac"    -> 200000
 *  "25k"      -> 25000
 *  "30 thousand" -> 30000
 *  "28,990"   -> 28990
 */
export function normalizeCurrencyAmount(rawStr) {
  if (!rawStr) return null;
  const s = String(rawStr).toLowerCase().replace(/,/g, "").trim();

  // Handle Lakh / Lac suffix (e.g. "1.5 lakh", "1.5lakh", "1.5lac", "2l")
  const lakhMatch = s.match(/^([0-9]+(?:\.[0-9]+)?)\s*(?:lakhs?|lacs?|l)$/i);
  if (lakhMatch) {
    const val = parseFloat(lakhMatch[1]);
    return isNaN(val) ? null : Math.round(val * 100000);
  }

  // Handle Thousand / K suffix (e.g. "25k", "25 thousand", "25 thousands")
  const thousandMatch = s.match(/^([0-9]+(?:\.[0-9]+)?)\s*(?:k|thousands?)$/i);
  if (thousandMatch) {
    const val = parseFloat(thousandMatch[1]);
    return isNaN(val) ? null : Math.round(val * 1000);
  }

  // Plain numeric
  const val = parseFloat(s);
  return isNaN(val) ? null : Math.round(val);
}

/**
 * Parses user queries to extract:
 * 1. budgetMin & budgetMax (supporting ranges, upper limits, lower limits, lakhs, thousands)
 * 2. cleanQuery (query stripped of budget phrasing)
 * 3. detectedCategory (Smartphones, Headphones, Laptops, Nutrition, Appliances, Automotive)
 */
export function parseBudgetIntelligence(text) {
  if (!text || typeof text !== "string") {
    return { cleanQuery: "", budgetMin: null, budgetMax: null, detectedCategory: null };
  }

  const original = text.trim();
  let cleanQuery = original;
  let budgetMin = null;
  let budgetMax = null;

  // Amount token regex pattern: currency symbol optional, digits, optional decimal, suffix (k, thousand, lakh, lac)
  const amtPattern = `(?:₹|rs\\.?|inr)?\\s*([0-9]+(?:,[0-9]+)*(?:\\.[0-9]+)?\\s*(?:lakhs?|lacs?|thousands?|k|l)?)`;

  // 1. Check Range Patterns:
  // "between <amt1> and <amt2>"
  // "from <amt1> to <amt2>"
  // "<amt1> to <amt2>"
  // "<amt1> - <amt2>"
  const rangeRegex = new RegExp(
    `(?:between|from)?\\s*${amtPattern}\\s*(?:and|to|–|-)\\s*${amtPattern}`,
    "i"
  );
  const rangeMatch = cleanQuery.match(rangeRegex);

  if (rangeMatch) {
    const val1 = normalizeCurrencyAmount(rangeMatch[1]);
    const val2 = normalizeCurrencyAmount(rangeMatch[2]);
    if (val1 !== null && val2 !== null) {
      budgetMin = Math.min(val1, val2);
      budgetMax = Math.max(val1, val2);
      cleanQuery = cleanQuery.replace(rangeMatch[0], "").replace(/\s+/g, " ").trim();
    }
  }

  // 2. If no range matched, check Upper Bound Patterns:
  // "under <amt>", "below <amt>", "within <amt>", "budget <amt>", "max <amt>", "upto <amt>", "less than <amt>"
  if (budgetMax === null && budgetMin === null) {
    const upperRegex = new RegExp(
      `(?:under|below|within|budget|max|upto|up to|less than|around|approx|approximately)\\s*${amtPattern}`,
      "i"
    );
    const upperMatch = cleanQuery.match(upperRegex);
    if (upperMatch) {
      const val = normalizeCurrencyAmount(upperMatch[1]);
      if (val !== null) {
        budgetMax = val;
        cleanQuery = cleanQuery.replace(upperMatch[0], "").replace(/\s+/g, " ").trim();
      }
    }
  }

  // 3. Check Lower Bound Patterns:
  // "above <amt>", "more than <amt>", "greater than <amt>", "min <amt>", "at least <amt>"
  if (budgetMax === null && budgetMin === null) {
    const lowerRegex = new RegExp(
      `(?:above|more than|greater than|min|minimum|at least|starting from)\\s*${amtPattern}`,
      "i"
    );
    const lowerMatch = cleanQuery.match(lowerRegex);
    if (lowerMatch) {
      const val = normalizeCurrencyAmount(lowerMatch[1]);
      if (val !== null) {
        budgetMin = val;
        cleanQuery = cleanQuery.replace(lowerMatch[0], "").replace(/\s+/g, " ").trim();
      }
    }
  }

  // Detect consumer categories (Check headphones before phone to prevent 'headphones' matching 'phone')
  let detectedCategory = null;
  const lower = original.toLowerCase();
  if (
    lower.includes("headphone") ||
    lower.includes("earphone") ||
    lower.includes("earbuds") ||
    lower.includes("audio") ||
    lower.includes("anc")
  ) {
    detectedCategory = "Headphones";
  } else if (
    lower.includes("smartphones") ||
    lower.includes("smartphone") ||
    lower.includes("mobile") ||
    (/\bphones?\b/i.test(lower))
  ) {
    detectedCategory = "Smartphones";
  } else if (lower.includes("laptop") || lower.includes("macbook") || lower.includes("notebook")) {
    detectedCategory = "Laptops & Computing";
  } else if (
    lower.includes("oil") ||
    lower.includes("food") ||
    lower.includes("grocery") ||
    lower.includes("nutrition") ||
    lower.includes("organic")
  ) {
    detectedCategory = "Groceries & Nutrition";
  } else if (lower.includes("air fryer") || lower.includes("appliance") || lower.includes("fryer")) {
    detectedCategory = "Home Appliances";
  } else if (lower.includes("ev") || lower.includes("electric car") || lower.includes("suv") || lower.includes("car")) {
    detectedCategory = "Automotive";
  }

  return {
    cleanQuery: cleanQuery || original,
    budgetMin,
    budgetMax,
    detectedCategory,
  };
}

export default {
  normalizeCurrencyAmount,
  parseBudgetIntelligence,
};
