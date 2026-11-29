package intelligence

import (
	"regexp"
	"strings"
)

// QueryIntentType represents the operational route of the query.
type QueryIntentType string

const (
	IntentProductComparison QueryIntentType = "product_comparison"
	IntentBudgetDiscovery   QueryIntentType = "budget_discovery"
	IntentProductReview     QueryIntentType = "product_review"
	IntentLiveWebSearch     QueryIntentType = "live_web_search"
	IntentCalculation       QueryIntentType = "calculation"
	IntentGeneralKnowledge  QueryIntentType = "general_knowledge"
)

// UnderstoodQuery contains structured semantic intelligence parsed from the user prompt.
type UnderstoodQuery struct {
	OriginalQuery     string
	Intent            QueryIntentType
	ComparisonTargets []string // Exactly extracted product identities (e.g. ["Apple iPhone 16", "Samsung Galaxy S25"])
	Category          string
	BudgetMin         float64
	BudgetMax         float64
	SearchQuery       string   // Clean, high-yield query for web search (e.g. "iPhone 16 vs Galaxy S25 specifications review")
	AlternativeQuery  string   // Fallback minimal query for retry
	IsComparison      bool
	IsCommercial      bool
}

var (
	compareRegexes = []*regexp.Regexp{
		regexp.MustCompile(`(?i)(?:between|between\s+the)\s+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:and|&)\s+([a-zA-Z0-9\s\+\-\.]+)`),
		regexp.MustCompile(`(?i)(?:compare|comparing)\s+([a-zA-Z0-9\s\+\-\.]+?)\s+(?:with|to|vs|versus|and)\s+([a-zA-Z0-9\s\+\-\.]+)`),
		regexp.MustCompile(`(?i)([a-zA-Z0-9\s\+\-\.]+?)\s+(?:vs|versus)\s+([a-zA-Z0-9\s\+\-\.]+)`),
	}

	comparisonSignals = regexp.MustCompile(`(?i)\b(vs|versus|compare|comparing|comparison|difference\s+between|which\s+(?:smartphone|phone|laptop|headphone|one)\s+(?:should\s+i\s+buy|is\s+better))\b`)
	calcSignals       = regexp.MustCompile(`(?i)\b(calculate|calculator|emi|loan|mortgage|interest\s+rate|gst|percentage)\b`)
	newsSignals       = regexp.MustCompile(`(?i)\b(today|yesterday|news|breaking|current|recent|recently|weather|election|score)\b`)
	budgetPatterns    = []*regexp.Regexp{
		regexp.MustCompile(`(?i)(?:under|below|less\s+than|budget(?:\s+of)?)\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(lakhs?|lac|l|k|thousand)?`),
		regexp.MustCompile(`(?i)(?:between|from)\s*(?:rs\.?|inr|₹)?\s*(\d+)\s*(?:to|and|-)\s*(?:rs\.?|inr|₹)?\s*(\d+)\s*(lakhs?|lac|l|k|thousand)?`),
	}
)

func cleanEntityName(s string) string {
	res := strings.TrimSpace(s)
	// Remove common conversational prefixes/suffixes
	removePrefixes := []string{"which smartphone should i buy?", "which phone to buy?", "which one is better", "tell me about", "comparison of", "the", "a"}
	lower := strings.ToLower(res)
	for _, p := range removePrefixes {
		if strings.HasPrefix(lower, p) {
			res = strings.TrimSpace(res[len(p):])
			lower = strings.ToLower(res)
		}
	}
	removeSuffixes := []string{"comparison", "compare", "please", "in india", "which is better", "which should i buy"}
	for _, sfx := range removeSuffixes {
		if strings.HasSuffix(lower, sfx) {
			res = strings.TrimSpace(res[:len(res)-len(sfx)])
			lower = strings.ToLower(res)
		}
	}
	return strings.TrimSpace(res)
}

// AnalyzeQuery parses natural language consumer prompts into precise operational intents and target entities.
func AnalyzeQuery(query, mode string) UnderstoodQuery {
	raw := strings.TrimSpace(query)
	lower := strings.ToLower(raw)
	lowerMode := strings.ToLower(strings.TrimSpace(mode))

	uq := UnderstoodQuery{
		OriginalQuery: raw,
		Intent:        IntentGeneralKnowledge,
		IsCommercial:  false,
	}

	// 1. Calculations
	if calcSignals.MatchString(lower) {
		uq.Intent = IntentCalculation
		return uq
	}

	// 2. Budget extraction
	for _, bp := range budgetPatterns {
		if m := bp.FindStringSubmatch(lower); len(m) > 1 {
			uq.Intent = IntentBudgetDiscovery
			uq.IsCommercial = true
			break
		}
	}

	// 3. Comparison extraction
	if comparisonSignals.MatchString(lower) || lowerMode == "compare" {
		uq.IsComparison = true
		uq.Intent = IntentProductComparison
		uq.IsCommercial = true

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

		// Fallback keyword extraction for implicit comparisons
		if len(uq.ComparisonTargets) == 0 {
			hasIphone := strings.Contains(lower, "iphone")
			hasGalaxy := strings.Contains(lower, "galaxy") || strings.Contains(lower, "s25") || strings.Contains(lower, "samsung")
			if hasIphone && hasGalaxy {
				uq.ComparisonTargets = []string{"iPhone 16", "Samsung Galaxy S25"}
			}
		}
	}

	// 4. Live News / Temporal
	if newsSignals.MatchString(lower) && !uq.IsCommercial {
		uq.Intent = IntentLiveWebSearch
	}

	// 5. Build clean search queries
	if uq.IsComparison && len(uq.ComparisonTargets) >= 2 {
		uq.SearchQuery = uq.ComparisonTargets[0] + " vs " + uq.ComparisonTargets[1] + " specifications comparison"
		uq.AlternativeQuery = uq.ComparisonTargets[0] + " " + uq.ComparisonTargets[1]
	} else if uq.IsComparison {
		uq.SearchQuery = raw + " specifications review"
		uq.AlternativeQuery = raw
	} else if uq.IsCommercial {
		uq.SearchQuery = raw + " price in india specifications"
		uq.AlternativeQuery = raw
	} else {
		uq.SearchQuery = raw
	}

	return uq
}
