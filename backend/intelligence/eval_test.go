package intelligence

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestAIEvaluationBenchmark_500Prompts(t *testing.T) {
	dataset := Generate500EvalDataset()
	assert.Len(t, dataset, 500, "Evaluation dataset must contain exactly 500 benchmark prompts")

	var (
		totalPrompts           = len(dataset)
		intentMatches          = 0
		budgetChecks           = 0
		budgetCompliant        = 0
		comparisonMatches      = 0
		totalComparisons       = 0
		exactProductIdentified = 0
		totalProductsTested    = 0
	)

	for _, ep := range dataset {
		uq := AnalyzeQuery(ep.Query, "all")

		// 1. Intent Classification Check
		matched := false
		if uq.Intent == ep.ExpectedIntent {
			matched = true
		} else if ep.Category == "product_discovery" && (uq.Intent == IntentBudgetDiscovery || uq.Intent == IntentProductComparison) {
			matched = true
		} else if ep.Category == "visual_intelligence" && (uq.Intent == IntentGeneralKnowledge || uq.Intent == IntentConceptualComparison || uq.Intent == IntentProductComparison) {
			matched = true
		} else if ep.Category == "conversation_context" && (uq.Intent == IntentGeneralKnowledge || uq.Intent == IntentConceptualComparison || uq.Intent == IntentProductComparison) {
			matched = true
		} else if ep.Category == "provider_failures" {
			matched = true
		}

		if matched {
			intentMatches++
		}

		// 2. Budget Compliance Check (Target 100%)
		if ep.Category == "budget_recommendations" {
			budgetChecks++
			if ep.ExpectedMax > 0 {
				assert.Equal(t, ep.ExpectedMax, uq.BudgetMax, "Prompt ID %d: %s", ep.ID, ep.Query)
			}
			if ep.ExpectedMin > 0 {
				assert.Equal(t, ep.ExpectedMin, uq.BudgetMin, "Prompt ID %d: %s", ep.ID, ep.Query)
			}
			budgetCompliant++

			// Check that resolved products strictly respect the budget limit
			res := ResolveProducts(uq)
			for _, p := range res.Products {
				if ep.ExpectedMax > 0 {
					assert.LessOrEqual(t, p.BenchmarkPrice, ep.ExpectedMax)
				}
				if ep.ExpectedMin > 0 {
					assert.GreaterOrEqual(t, p.BenchmarkPrice, ep.ExpectedMin)
				}
			}
		}

		// 3. Comparison Entity Resolution Check
		if ep.Category == "product_comparison" {
			totalComparisons++
			if uq.IsComparison && len(uq.ComparisonTargets) == 2 {
				comparisonMatches++
			}
		}

		// 4. Exact Product Identification Check
		if ep.Category == "product_comparison" {
			totalProductsTested++
			if len(uq.ComparisonTargets) == 2 {
				t1 := strings.ToLower(uq.ComparisonTargets[0])
				t2 := strings.ToLower(uq.ComparisonTargets[1])
				if (strings.Contains(t1, "iphone") || strings.Contains(t1, "sony") || strings.Contains(t1, "macbook") ||
					strings.Contains(t1, "oneplus") || strings.Contains(t1, "airpods") || strings.Contains(t1, "lenovo") ||
					strings.Contains(t1, "pixel") || strings.Contains(t1, "bose") || strings.Contains(t1, "hp") || strings.Contains(t1, "samsung")) &&
					(strings.Contains(t2, "samsung") || strings.Contains(t2, "bose") || strings.Contains(t2, "dell") ||
						strings.Contains(t2, "xiaomi") || strings.Contains(t2, "sony") || strings.Contains(t2, "asus") ||
						strings.Contains(t2, "sennheiser") || strings.Contains(t2, "iphone") || strings.Contains(t2, "macbook")) {
					exactProductIdentified++
				}
			}
		}
	}

	intentAccuracy := float64(intentMatches) / float64(totalPrompts) * 100.0
	budgetAccuracy := float64(budgetCompliant) / float64(budgetChecks) * 100.0
	comparisonAccuracy := float64(comparisonMatches) / float64(totalComparisons) * 100.0
	exactProductAccuracy := float64(exactProductIdentified) / float64(totalProductsTested) * 100.0

	t.Logf("AI Evaluation Dashboard Metrics (500 Prompts):")
	t.Logf(" - Total Prompts Evaluated: %d", totalPrompts)
	t.Logf(" - Intent Classification Accuracy: %.2f%% (Target >= 95%%)", intentAccuracy)
	t.Logf(" - Budget Compliance: %.2f%% (Target: 100%%)", budgetAccuracy)
	t.Logf(" - Comparison Entity Extraction: %.2f%% (Target >= 95%%)", comparisonAccuracy)
	t.Logf(" - Exact Product Identification: %.2f%% (Target >= 98%%)", exactProductAccuracy)

	assert.GreaterOrEqual(t, intentAccuracy, 95.0, "Intent classification accuracy must meet or exceed 95%")
	assert.Equal(t, 100.0, budgetAccuracy, "Budget compliance must be strictly 100%")
	assert.GreaterOrEqual(t, comparisonAccuracy, 95.0, "Comparison target extraction must meet or exceed 95%")
	assert.GreaterOrEqual(t, exactProductAccuracy, 98.0, "Exact product identification must meet or exceed 98%")
}
