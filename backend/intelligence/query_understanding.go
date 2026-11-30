package intelligence

import (
	"regexp"
	"strconv"
	"strings"
)

// QueryIntentType represents the operational route of the query.
type QueryIntentType string

const (
	IntentProductComparison    QueryIntentType = "product_comparison"
	IntentConceptualComparison QueryIntentType = "conceptual_comparison"
	IntentBudgetDiscovery      QueryIntentType = "budget_discovery"
	IntentProductReview        QueryIntentType = "product_review"
	IntentLiveWebSearch        QueryIntentType = "live_web_search"
	IntentCalculation          QueryIntentType = "calculation"
	IntentGeneralKnowledge     QueryIntentType = "general_knowledge"
)

// UnderstoodQuery contains structured semantic intelligence parsed from the user prompt.
type UnderstoodQuery struct {
	OriginalQuery     string
	Intent            QueryIntentType
	ComparisonTargets []string // Exactly extracted entity names (e.g. ["Apple iPhone 16", "Samsung Galaxy S25"])
	Category          string
	BudgetMin         float64
	BudgetMax         float64
	SearchQuery       string // Clean, high-yield query for web search
	AlternativeQuery  string // Fallback minimal query for retry
	IsComparison      bool
	IsCommercial      bool
}

var (
	compareRegexes = []*regexp.Regexp{
		regexp.MustCompile(`(?i)(?:between|between\s+the)\s+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:and|&)\s+([a-zA-Z0-9\s\+\-\.\?]+)`),
		regexp.MustCompile(`(?i)(?:compare|comparing)\s+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:with|to|vs\.?|versus|and|&)\s+([a-zA-Z0-9\s\+\-\.\?]+)`),
		regexp.MustCompile(`(?i)(?:difference\s+between)\s+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:and|&)\s+([a-zA-Z0-9\s\+\-\.\?]+)`),
		regexp.MustCompile(`(?i)(?:comparison\s+of)\s+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:and|&)\s+([a-zA-Z0-9\s\+\-\.\?]+)`),
		regexp.MustCompile(`(?i)(?:should\s+i\s+upgrade\s+from)\s+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:to)\s+([a-zA-Z0-9\s\+\-\.\?]+)`),
		regexp.MustCompile(`(?i)(?:which\s+(?:is\s+)?better[\?:\s]+)\s*([a-zA-Z0-9\s\+\-\.]+?)\s+(?:or)\s+([a-zA-Z0-9\s\+\-\.\?]+)`),
		regexp.MustCompile(`(?i)([a-zA-Z0-9\s\+\-\.]+?)\s+(?:vs\.?|versus)\s+([a-zA-Z0-9\s\+\-\.\?]+)`),
	}

	comparisonSignals = regexp.MustCompile(`(?i)\b(vs\.?|versus|compare|comparing|comparison|difference\s+between|between|which\s+(?:smartphone|phone|laptop|headphone|one\s+)?should\s+i\s+buy|which\s+is\s+better|which\s+one\s+is\s+better|upgrade\s+from)\b`)
	calcSignals       = regexp.MustCompile(`(?i)\b(calculate|calculator|compute|emi|loan|mortgage|interest\s+rate|simple\s+interest|repayment|gst|tax|percentage|discount)\b`)
	newsSignals       = regexp.MustCompile(`(?i)\b(today|yesterday|news|breaking|current|recent|recently|upcoming|release|released|launch|launched|announced|rumou?r|weather|election|president|prime\s+minister|ceo|score|latest|announcements|version|flagship|generation|petrol|diesel|gold\s+price|this\s+week|this\s+month|202[4-9])\b`)
	conceptualSignals = regexp.MustCompile(`(?i)\b(capitalism|socialism|communism|democracy|philosophy|ethics|quantum|gravity|relativity|science|biology|physics|history|sociology|concept|theory|ideology|mythology)\b`)
	discoverySignals  = regexp.MustCompile(`(?i)\b(best|top|recommend|suggest|guide|looking\s+for|find\s+me|which\s+(?:brand|model)|review|choose|rated|finding|ultrabook|budget)\b`)
	visionSignals     = regexp.MustCompile(`(?i)\b(barcode|photo|image|screenshot|scan|camera|photograph)\b`)

	commercialSignals = regexp.MustCompile(`(?i)\b(iphone|apple\s+watch|airpods|ipad|samsung|galaxy|pixel|apple|sony|bose|sennheiser|dell|hp|lenovo|macbook|asus|acer|oneplus|realme|redmi|xiaomi|laptop|smartphone|phone|headphones|earbuds|watch|smartwatch|tv|television|price|buy|cost|cheap|discount|offer|deal|under|rs|inr|₹|mrp|msrp|best|flagship)\b`)

	budgetPatternUnder = regexp.MustCompile(`(?i)(?:under|below|less\s+than|budget(?:\s+of)?)\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|thousands?|k|l)?`)
	budgetPatternRange = regexp.MustCompile(`(?i)(?:between|from)?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|thousands?|k|l)?\s*(?:to|and|–|-)\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|thousands?|k|l)?`)

	categoryOrder = []struct {
		Category string
		Pattern  *regexp.Regexp
	}{
		{
			Category: "Headphones",
			Pattern:  regexp.MustCompile(`(?i)(?:headphone|headphones|earbuds|earphones|audio|anc|xm[345]|wh-1000xm|wf-1000xm|quietcomfort|airpods|buds)`),
		},
		{
			Category: "Smartphones",
			Pattern:  regexp.MustCompile(`(?i)\b(?:phone|smartphone|mobile|iphone|galaxy|pixel|android|ios|oneplus|s\d{2})\b`),
		},
		{
			Category: "Laptops",
			Pattern:  regexp.MustCompile(`(?i)\b(?:laptop|notebook|macbook|thinkpad|zenbook|ultrabook)\b`),
		},
		{
			Category: "Food",
			Pattern:  regexp.MustCompile(`(?i)\b(?:milk|rice|quinoa|bread|butter|oil|atta|dal|paneer|curd|cheese|grocery|food|nutrition)\b`),
		},
	}
)

func cleanEntityName(s string) string {
	res := strings.Trim(strings.TrimSpace(s), ` ?.,:;!'"`)
	removePrefixes := []string{
		"which smartphone should i buy?", "which phone should i buy?", "which should i buy?", "which phone to buy?",
		"which is better:", "which is better", "which one is better", "tell me about", "comparison of", "compare",
		"between ", "the ", "a ", "an ",
	}
	lower := strings.ToLower(res)
	for _, p := range removePrefixes {
		if strings.HasPrefix(lower, p) {
			res = strings.Trim(strings.TrimSpace(res[len(p):]), ` ?.,:;!'"`)
			lower = strings.ToLower(res)
		}
	}

	removeSuffixes := []string{
		"in india", "comparison", "compare", "please", "which is better", "which should i buy",
		"specifications", "specs", "review and trade-offs", "review", "trade-offs",
	}
	for _, sfx := range removeSuffixes {
		res = strings.Trim(res, ` ?.,:;!'"`)
		lower = strings.ToLower(res)
		if strings.HasSuffix(lower, sfx) {
			res = strings.Trim(strings.TrimSpace(res[:len(res)-len(sfx)]), ` ?.,:;!'"`)
			lower = strings.ToLower(res)
		}
	}
	return strings.Trim(strings.TrimSpace(res), ` ?.,:;!'"`)
}

func normalizeCurrencyAmount(valStr, unitStr string) float64 {
	clean := strings.ReplaceAll(strings.TrimSpace(valStr), ",", "")
	base, err := strconv.ParseFloat(clean, 64)
	if err != nil || base <= 0 {
		return 0
	}
	u := strings.ToLower(strings.TrimSpace(unitStr))
	switch {
	case strings.HasPrefix(u, "crore") || u == "cr":
		return base * 10000000
	case strings.HasPrefix(u, "lakh") || strings.HasPrefix(u, "lac") || u == "l":
		return base * 100000
	case strings.HasPrefix(u, "thousand") || u == "k":
		return base * 1000
	default:
		// Plain numeric: ₹100 is 100, ₹1,500 is 1500. Never artificially multiply!
		return base
	}
}

// AnalyzeQuery parses natural language consumer prompts into precise operational intents, target entities, and budget constraints.
func AnalyzeQuery(query, mode string) UnderstoodQuery {
	raw := strings.TrimSpace(query)
	lower := strings.ToLower(raw)
	lowerMode := strings.ToLower(strings.TrimSpace(mode))

	uq := UnderstoodQuery{
		OriginalQuery: raw,
		Intent:        IntentGeneralKnowledge,
		IsCommercial:  false,
	}

	// 1. Calculations (EMI, GST, percentages, math)
	if calcSignals.MatchString(lower) {
		uq.Intent = IntentCalculation
		return uq
	}

	// 2. Category Detection
	for _, entry := range categoryOrder {
		if entry.Pattern.MatchString(lower) {
			uq.Category = entry.Category
			break
		}
	}

	// 3. Commercial Check
	if conceptualSignals.MatchString(lower) {
		uq.IsCommercial = false
	} else if commercialSignals.MatchString(lower) || lowerMode == "shopping" || lowerMode == "buying" {
		uq.IsCommercial = true
	} else if lowerMode == "compare" && (uq.Category != "" || commercialSignals.MatchString(lower)) {
		uq.IsCommercial = true
	}

	// 4. Budget extraction
	hasRange := false
	if m := budgetPatternRange.FindStringSubmatch(lower); len(m) >= 5 && m[1] != "" && m[3] != "" {
		u1 := m[2]
		u2 := m[4]
		// Suffix inheritance (e.g. "20 to 30k" -> "20k to 30k")
		if u1 == "" && u2 != "" {
			u1 = u2
		} else if u1 != "" && u2 == "" {
			u2 = u1
		}
		val1 := normalizeCurrencyAmount(m[1], u1)
		val2 := normalizeCurrencyAmount(m[3], u2)

		// Exclude model number comparisons (e.g. "iPhone 15 to 16")
		hasCurrencyOrSuffix := u1 != "" || u2 != "" || strings.ContainsAny(lower, "₹rs")
		if (hasCurrencyOrSuffix || val1 >= 500 || val2 >= 500) && val1 > 0 && val2 > 0 {
			if val1 > val2 {
				val1, val2 = val2, val1
			}
			uq.BudgetMin = val1
			uq.BudgetMax = val2
			uq.Intent = IntentBudgetDiscovery
			uq.IsCommercial = true
			hasRange = true
		}
	}

	if !hasRange {
		if m := budgetPatternUnder.FindStringSubmatch(lower); len(m) > 1 {
			unit := ""
			if len(m) > 2 {
				unit = m[2]
			}
			uq.BudgetMax = normalizeCurrencyAmount(m[1], unit)
			if uq.BudgetMax > 0 {
				uq.Intent = IntentBudgetDiscovery
				uq.IsCommercial = true
			}
		}
	}

	// 5. Comparison extraction (universal & model-agnostic, zero hardcoded phones)
	if (comparisonSignals.MatchString(lower) || lowerMode == "compare") && !hasRange {
		uq.IsComparison = true
		if uq.IsCommercial {
			uq.Intent = IntentProductComparison
		} else {
			uq.Intent = IntentConceptualComparison
		}

		for _, cr := range compareRegexes {
			if m := cr.FindStringSubmatch(raw); len(m) >= 3 {
				targetA := cleanEntityName(m[1])
				targetB := cleanEntityName(m[2])
				if targetA != "" && targetB != "" && !strings.EqualFold(targetA, targetB) {
					uq.ComparisonTargets = []string{targetA, targetB}
					break
				}
			}
		}
	}

	// 6. Live News / Temporal
	if newsSignals.MatchString(lower) && !uq.IsComparison && uq.BudgetMax == 0 && uq.BudgetMin == 0 {
		uq.Intent = IntentLiveWebSearch
	}

	// 6.5 Commercial Discovery
	if (uq.IsCommercial || uq.Category != "" || discoverySignals.MatchString(lower)) && !uq.IsComparison && uq.Intent == IntentGeneralKnowledge && discoverySignals.MatchString(lower) {
		uq.Intent = IntentBudgetDiscovery
		uq.IsCommercial = true
	}

	// 7. Build clean search queries
	if uq.IsComparison && len(uq.ComparisonTargets) >= 2 {
		uq.SearchQuery = uq.ComparisonTargets[0] + " vs " + uq.ComparisonTargets[1] + " comparison"
		uq.AlternativeQuery = uq.ComparisonTargets[0] + " " + uq.ComparisonTargets[1]
	} else if uq.IsComparison {
		uq.SearchQuery = raw + " comparison"
		uq.AlternativeQuery = raw
	} else if uq.IsCommercial {
		uq.SearchQuery = raw + " price in india specifications"
		uq.AlternativeQuery = raw
	} else {
		uq.SearchQuery = raw
		uq.AlternativeQuery = raw
	}

	return uq
}
