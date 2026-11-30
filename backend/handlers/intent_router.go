package handlers

import (
	"regexp"
	"strings"

	"comparez/intelligence"
)

// QueryIntent represents the classified operational route for an AI request.
type QueryIntent string

const (
	IntentDirectAnswer QueryIntent = "direct_answer" // Coding, general knowledge, explanations, writing
	IntentCalculation  QueryIntent = "calculation"   // EMI, math, percentage, finance, unit conversion
	IntentShopping     QueryIntent = "shopping"      // Buying, price comparisons, products, deals, discounts
	IntentWebSearch    QueryIntent = "web_search"    // Live events, news, recent updates, real-time web facts
)

var pureMathSymbols = regexp.MustCompile(`^\s*[\d\.\,\s\+\-\*\/\^\(\)\%]+\s*$`)

// ClassifyQueryIntent delegates to the single shared query-understanding engine
// (intelligence.AnalyzeQuery, which normalizes fused user input first) so routing
// and orchestration never diverge.
func ClassifyQueryIntent(query, mode string) QueryIntent {
	cleanQuery := strings.TrimSpace(query)
	if pureMathSymbols.MatchString(cleanQuery) && strings.ContainsAny(cleanQuery, "+-*/^%") {
		return IntentCalculation
	}

	uq := intelligence.AnalyzeQuery(cleanQuery, mode)
	switch uq.Intent {
	case intelligence.IntentCalculation:
		return IntentCalculation
	case intelligence.IntentLiveWebSearch:
		return IntentWebSearch
	case intelligence.IntentProductComparison, intelligence.IntentBudgetDiscovery, intelligence.IntentProductReview:
		return IntentShopping
	case intelligence.IntentConceptualComparison:
		if strings.EqualFold(strings.TrimSpace(mode), "research") {
			return IntentWebSearch
		}
		return IntentDirectAnswer
	default:
		if uq.IsCommercial {
			return IntentShopping
		}
		return IntentDirectAnswer
	}
}
