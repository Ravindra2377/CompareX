package intelligence

import (
	"context"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestQueryUnderstanding_Comparison(t *testing.T) {
	q := "Which smartphone should I buy? Apple iPhone 16 vs Samsung Galaxy S25 comparison"
	uq := AnalyzeQuery(q, "all")

	assert.Equal(t, IntentProductComparison, uq.Intent)
	assert.True(t, uq.IsComparison)
	assert.True(t, uq.IsCommercial)
	assert.Len(t, uq.ComparisonTargets, 2)
	assert.Contains(t, strings.ToLower(uq.ComparisonTargets[0]), "iphone")
	assert.Contains(t, strings.ToLower(uq.ComparisonTargets[1]), "galaxy s25")
}

func TestProductResolver_ExactMatching_NoVariantPollution(t *testing.T) {
	q := "Which smartphone should I buy? Apple iPhone 16 vs Samsung Galaxy S25 comparison"
	uq := AnalyzeQuery(q, "all")
	res := ResolveProducts(uq)

	// Must resolve exactly 2 products: Apple iPhone 16 and Samsung Galaxy S25
	assert.Len(t, res.Products, 2, "Expected exactly 2 products, without S25 Ultra variant pollution")

	productIDs := []string{res.Products[0].ID, res.Products[1].ID}
	assert.Contains(t, productIDs, "iphone-16")
	assert.Contains(t, productIDs, "samsung-galaxy-s25")
	assert.NotContains(t, productIDs, "samsung-galaxy-s25-ultra", "S25 Ultra must NOT be included when only S25 was requested")
}

func TestProductResolver_UltraRequested(t *testing.T) {
	q := "iPhone 16 vs Samsung Galaxy S25 Ultra"
	uq := AnalyzeQuery(q, "compare")
	res := ResolveProducts(uq)

	assert.Len(t, res.Products, 2)
	productIDs := []string{res.Products[0].ID, res.Products[1].ID}
	assert.Contains(t, productIDs, "iphone-16")
	assert.Contains(t, productIDs, "samsung-galaxy-s25-ultra")
}

func TestResponseValidator_RejectsFiller(t *testing.T) {
	badSummary := "Direct research synthesis for 'test'. Live web search returned no immediate external matches."
	assert.False(t, IsResponseValid(badSummary), "Must reject circular filler template")

	goodSummary := "### iPhone 16 vs Galaxy S25\n\nBoth devices are top-tier flagship phones. The iPhone 16 features Apple A18 while the Galaxy S25 features Snapdragon 8 Elite."
	assert.True(t, IsResponseValid(goodSummary), "Must accept rich comparison summary")
}

func TestSanitizeFollowUpQuestions_EliminatesRedundantSuggestions(t *testing.T) {
	raw := []string{
		"Compare product specifications",
		"Which has a better camera?",
		"Compare specifications",
		"Which is better for gaming?",
	}
	cleaned := SanitizeFollowUpQuestions(raw, true)

	for _, q := range cleaned {
		lower := strings.ToLower(q)
		assert.NotEqual(t, "compare product specifications", lower)
		assert.NotEqual(t, "compare specifications", lower)
	}
	assert.Contains(t, cleaned, "Which has a better camera?")
	assert.Contains(t, cleaned, "Which is better for gaming?")
}

func TestAuthenticFallback_ProducesHonestAnswer(t *testing.T) {
	q := "Which smartphone should I buy? Apple iPhone 16 vs Samsung Galaxy S25 comparison"
	uq := AnalyzeQuery(q, "all")
	res := ResolveProducts(uq)

	resp := BuildAuthenticFallback(uq, res, nil)

	// Meaningful summary with both products and specifications
	assert.Contains(t, resp.Summary, "iPhone 16")
	assert.Contains(t, resp.Summary, "Galaxy S25")
	assert.Contains(t, resp.Summary, "Which Should You Buy?")
	assert.NotContains(t, resp.Summary, "Direct research synthesis for")

	// Exactly 2 verified products
	assert.Len(t, resp.VerifiedProducts, 2)

	// Honest metadata limitations
	assert.NotNil(t, resp.Metadata)
	assert.Equal(t, "partial_success", resp.Metadata.Status)
	assert.Contains(t, resp.Metadata.Limitations[0], "Live price verification is temporarily unavailable")
}

func TestOrchestration_OfflineFallbackResilience(t *testing.T) {
	// Calling ExecuteOrchestration with an empty API key must gracefully produce authentic fallback
	req := OrchestrationRequest{
		Query: "Which smartphone should I buy? Apple iPhone 16 vs Samsung Galaxy S25 comparison",
		Mode:  "all",
	}

	resp, err := ExecuteOrchestration(context.Background(), "", req)
	assert.NoError(t, err)
	assert.NotEmpty(t, resp.Summary)
	assert.Len(t, resp.VerifiedProducts, 2)
	assert.NotNil(t, resp.Metadata)
	assert.Equal(t, "no_api_key_deterministic", resp.Metadata.AIStatus)
}
