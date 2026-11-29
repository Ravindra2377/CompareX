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
		regexp.MustCompile(`(?i)(?:between|between\s+the)\s+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:and|&)\s+([a-zA-Z0-9\s\+\-\.]+)`),
		regexp.MustCompile(`(?i)(?:compare|comparing)\s+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:with|to|vs\.?|versus|and|&)\s+([a-zA-Z0-9\s\+\-\.]+)`),
		regexp.MustCompile(`(?i)(?:difference\s+between)\s+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:and|&)\s+([a-zA-Z0-9\s\+\-\.]+)`),
		regexp.MustCompile(`(?i)([a-zA-Z0-9\s\+\-\.]+?)\s+(?:vs\.?|versus)\s+([a-zA-Z0-9\s\+\-\.]+)`),
		regexp.MustCompile(`(?i)(?:which\s+is\s+better|which\s+should\s+i\s+buy)[\?:\s]+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:or)\s+([a-zA-Z0-9\s\+\-\.]+)`),
	}

	comparisonSignals = regexp.MustCompile(`(?i)\b(vs\.?|versus|compare|comparing|comparison|difference\s+between|which\s+(?:smartphone|phone|laptop|headphone|one)\s+(?:should\s+i\s+buy|is\s+better))\b`)
	calcSignals       = regexp.MustCompile(`(?i)\b(calculate|calculator|emi|loan|mortgage|interest\s+rate|gst|percentage)\b`)
	newsSignals       = regexp.MustCompile(`(?i)\b(today|yesterday|news|breaking|current|recent|recently|weather|election|score)\b`)
	conceptualSignals = regexp.MustCompile(`(?i)\b(capitalism|socialism|communism|democracy|philosophy|ethics|quantum|gravity|relativity|science|biology|physics|history|sociology|concept|theory|ideology|mythology)\b`)

	commercialSignals = regexp.MustCompile(`(?i)\b(iphone|samsung|galaxy|pixel|apple|sony|bose|sennheiser|dell|hp|lenovo|macbook|asus|acer|oneplus|realme|redmi|xiaomi|laptop|smartphone|phone|headphones|earbuds|tv|television|price|buy|cost|cheap|discount|offer|deal|under|rs|inr|₹|mrp|msrp|best)\b`)

	budgetPatternUnder = regexp.MustCompile(`(?i)(?:under|below|less\s+than|budget(?:\s+of)?)\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(lakhs?|lac|l|k|thousand)?`)
	budgetPatternRange = regexp.MustCompile(`(?i)(?:between|from)\s*(?:rs\.?|inr|₹)?\s*(\d+)\s*(?:to|and|-)\s*(?:rs\.?|inr|₹)?\s*(\d+)\s*(lakhs?|lac|l|k|thousand)?`)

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
	res := strings.TrimSpace(s)
	removePrefixes := []string{
		"which smartphone should i buy?", "which phone should i buy?", "which should i buy?", "which phone to buy?",
		"which one is better", "which is better", "tell me about", "comparison of", "the", "a", "an",
	}
	lower := strings.ToLower(res)
	for _, p := range removePrefixes {
		if strings.HasPrefix(lower, p) {
			res = strings.TrimSpace(res[len(p):])
			lower = strings.ToLower(res)
		}
	}

	removeSuffixes := []string{
		"comparison", "compare", "please", "in india", "which is better", "which should i buy",
		"specifications", "specs", "review",
	}
	for _, sfx := range removeSuffixes {
		if strings.HasSuffix(lower, sfx) {
			res = strings.TrimSpace(res[:len(res)-len(sfx)])
			lower = strings.ToLower(res)
		}
	}
	return strings.TrimSpace(res)
}

func parseBudgetMultiplier(valStr, unitStr string) float64 {
	base, err := strconv.ParseFloat(valStr, 64)
	if err != nil {
		return 0
	}
	u := strings.ToLower(strings.TrimSpace(unitStr))
	switch u {
	case "lakh", "lakhs", "lac", "l":
		return base * 100000
	case "k", "thousand":
		return base * 1000
	default:
		// If base is a small integer like 30 or 50 without unit, assume thousands if in consumer electronics context
		if base < 500 && base >= 10 {
			return base * 1000
		}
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
	if m := budgetPatternUnder.FindStringSubmatch(lower); len(m) > 1 {
		unit := ""
		if len(m) > 2 {
			unit = m[2]
		}
		uq.BudgetMax = parseBudgetMultiplier(m[1], unit)
		if uq.BudgetMax > 0 {
			uq.Intent = IntentBudgetDiscovery
			uq.IsCommercial = true
		}
	} else if m := budgetPatternRange.FindStringSubmatch(lower); len(m) > 2 {
		unit := ""
		if len(m) > 3 {
			unit = m[3]
		}
		uq.BudgetMin = parseBudgetMultiplier(m[1], unit)
		uq.BudgetMax = parseBudgetMultiplier(m[2], unit)
		if uq.BudgetMax > 0 {
			uq.Intent = IntentBudgetDiscovery
			uq.IsCommercial = true
		}
	}

	// 5. Comparison extraction (universal & model-agnostic, zero hardcoded phones)
	if comparisonSignals.MatchString(lower) || lowerMode == "compare" {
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
	if newsSignals.MatchString(lower) && !uq.IsCommercial {
		uq.Intent = IntentLiveWebSearch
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
