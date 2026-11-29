package intelligence

import (
	"context"
	"strings"
	"testing"

	"comparez/models"
	"github.com/stretchr/testify/assert"
)

// ── 1. Query Understanding Tests across Universal Scenarios ───────────────────

func TestQueryUnderstanding_UniversalScenarios(t *testing.T) {
	// Scenario: Hi -> Natural greeting
	uqHi := AnalyzeQuery("Hi", "all")
	assert.Equal(t, IntentGeneralKnowledge, uqHi.Intent)
	assert.False(t, uqHi.IsComparison)

	// Scenario: Explain gravity -> Direct explanation, non-commercial
	uqGravity := AnalyzeQuery("Explain gravity", "all")
	assert.Equal(t, IntentGeneralKnowledge, uqGravity.Intent)
	assert.False(t, uqGravity.IsCommercial)
	assert.False(t, uqGravity.IsComparison)
	assert.Empty(t, uqGravity.ComparisonTargets)

	// Scenario: iPhone 16 vs Galaxy S25 -> Exactly two requested models
	uqPhones := AnalyzeQuery("iPhone 16 vs Galaxy S25", "compare")
	assert.Equal(t, IntentProductComparison, uqPhones.Intent)
	assert.True(t, uqPhones.IsComparison)
	assert.True(t, uqPhones.IsCommercial)
	assert.Len(t, uqPhones.ComparisonTargets, 2)
	assert.Equal(t, "iPhone 16", uqPhones.ComparisonTargets[0])
	assert.Equal(t, "Galaxy S25", uqPhones.ComparisonTargets[1])

	// Scenario: iPhone 17 Pro vs S25 Ultra -> Correct generations without hardcoded defaults
	uqVariants := AnalyzeQuery("iPhone 17 Pro vs S25 Ultra", "compare")
	assert.Len(t, uqVariants.ComparisonTargets, 2)
	assert.Equal(t, "iPhone 17 Pro", uqVariants.ComparisonTargets[0])
	assert.Equal(t, "S25 Ultra", uqVariants.ComparisonTargets[1])

	// Scenario: Sony XM5 vs Bose QC Ultra -> Audio-specific comparison
	uqAudio := AnalyzeQuery("Sony WH-1000XM5 vs Bose QuietComfort Ultra", "compare")
	assert.True(t, uqAudio.IsComparison)
	assert.Equal(t, "Headphones", uqAudio.Category)
	assert.Len(t, uqAudio.ComparisonTargets, 2)

	// Scenario: Best laptop under ₹60,000 -> Budget parsing with category
	uqLaptop := AnalyzeQuery("Best laptop under ₹60,000", "shopping")
	assert.Equal(t, IntentBudgetDiscovery, uqLaptop.Intent)
	assert.Equal(t, "Laptops", uqLaptop.Category)
	assert.Equal(t, float64(60000), uqLaptop.BudgetMax)

	// Scenario: Rice vs quinoa -> Nutritional comparison
	uqFood := AnalyzeQuery("Rice vs quinoa", "compare")
	assert.True(t, uqFood.IsComparison)
	assert.Equal(t, "Food", uqFood.Category)
	assert.True(t, uqFood.IsCommercial)

	// Scenario: Capitalism vs socialism -> Conceptual comparison, no commercial intent
	uqConcept := AnalyzeQuery("Capitalism vs socialism", "compare")
	assert.True(t, uqConcept.IsComparison)
	assert.False(t, uqConcept.IsCommercial, "Conceptual queries must not be treated as commercial products")

	// Scenario: Calculate EMI for ₹10 lakh -> Mathematical calculation
	uqCalc := AnalyzeQuery("Calculate EMI for ₹10 lakh", "all")
	assert.Equal(t, IntentCalculation, uqCalc.Intent)
}

// ── 2. Product Resolver Tests: Generation Matching & Budget Enforcement ──────

func TestProductResolver_ExactMatching_NoVariantPollution(t *testing.T) {
	q := "Which smartphone should I buy? Apple iPhone 16 vs Samsung Galaxy S25 comparison"
	uq := AnalyzeQuery(q, "all")
	res := ResolveProducts(uq)

	assert.Len(t, res.Products, 2, "Expected exactly 2 products, without S25 Ultra variant pollution")

	productIDs := []string{res.Products[0].ID, res.Products[1].ID}
	assert.Contains(t, productIDs, "iphone-16")
	assert.Contains(t, productIDs, "samsung-galaxy-s25")
	assert.NotContains(t, productIDs, "samsung-galaxy-s25-ultra")
}

func TestProductResolver_GenerationIsolation(t *testing.T) {
	// Querying iPhone 17 Pro must NOT falsely resolve to iPhone 16
	uq := AnalyzeQuery("iPhone 17 Pro vs S25 Ultra", "compare")
	res := ResolveProducts(uq)

	for _, p := range res.Products {
		assert.NotEqual(t, "iphone-16", p.ID, "iPhone 17 Pro must not resolve to iPhone 16")
	}
}

func TestProductResolver_BudgetEnforcement(t *testing.T) {
	uq := AnalyzeQuery("Best laptop under ₹60,000", "shopping")
	res := ResolveProducts(uq)

	for _, p := range res.Products {
		assert.LessOrEqual(t, p.BenchmarkPrice, float64(60000), "Resolved products must satisfy budget maximum")
	}
}

// ── 3. Category-Aware Fallback Engine Tests ──────────────────────────────────

func TestFallbackEngine_HeadphonesCategoryAwareness(t *testing.T) {
	uq := AnalyzeQuery("Sony WH-1000XM5 vs Bose QuietComfort Ultra", "compare")
	res := ResolveProducts(uq)

	resp := BuildAuthenticFallback(uq, res, nil)

	// Must contain audio comparison attributes
	assert.Contains(t, resp.Summary, "Noise Cancellation")
	assert.Contains(t, resp.Summary, "Sound Quality")
	assert.Contains(t, resp.Summary, "Battery Life")

	// Must NOT contain smartphone attributes or false ecosystem claims
	assert.NotContains(t, resp.Summary, "120Hz display")
	assert.NotContains(t, resp.Summary, "telephoto camera")
	assert.NotContains(t, resp.Summary, "iOS ecosystem")

	// Unknown specifications must NEVER be labeled "Standard"
	assert.NotContains(t, resp.Summary, "| Standard |")
	assert.NotContains(t, resp.Summary, "Standard specifications")
}

func TestFallbackEngine_FoodNutritionalCategory(t *testing.T) {
	uq := AnalyzeQuery("Rice vs quinoa", "compare")
	res := ResolveProducts(uq)

	resp := BuildAuthenticFallback(uq, res, nil)

	// Food category fallback must emphasize nutrition
	assert.Contains(t, resp.Summary, "Nutritional")
	assert.NotContains(t, resp.Summary, "Processor")
	assert.NotContains(t, resp.Summary, "Megapixels")
}

func TestFallbackEngine_ConceptualComparison_NoProductCards(t *testing.T) {
	uq := AnalyzeQuery("Capitalism vs socialism", "compare")
	res := ResolveProducts(uq)

	resp := BuildAuthenticFallback(uq, res, nil)

	// Must not emit fake commercial products
	assert.Empty(t, resp.VerifiedProducts)
	assert.NotContains(t, resp.Summary, "Verified Specification Cards")
}

func TestFallbackEngine_EmptyResultsHonesty(t *testing.T) {
	uq := AnalyzeQuery("xyzzyqwerty unknown item 9876", "all")
	res := ResolutionResult{}

	resp := BuildAuthenticFallback(uq, res, nil)

	// Must honestly report absence of verified data instead of fabricating specs
	assert.Empty(t, resp.VerifiedProducts)
	assert.Contains(t, resp.Summary, "No verified benchmark specifications")
	assert.Equal(t, "no_verified_consumer_data", resp.Metadata.AIStatus)
}

// ── 4. Response Validator Tests ──────────────────────────────────────────────

func TestResponseValidator_RejectsFillerAndOffTopic(t *testing.T) {
	badSummary := "Direct research synthesis for 'test'. Live web search returned no immediate external matches."
	assert.False(t, IsResponseValid(badSummary, "test"), "Must reject circular filler template")

	// Off-topic response
	offTopicSummary := "The weather in Seattle is rainy and cold during the month of November with heavy winds."
	assert.False(t, IsResponseValid(offTopicSummary, "iPhone 16 vs Galaxy S25"), "Must reject off-topic summary")

	// Valid on-topic response
	goodSummary := "### iPhone 16 vs Galaxy S25\n\nBoth devices are top-tier flagship phones. The iPhone 16 features Apple A18 while the Galaxy S25 features Snapdragon 8 Elite."
	assert.True(t, IsResponseValid(goodSummary, "iPhone 16 vs Galaxy S25"), "Must accept rich on-topic summary")
}

func TestSanitizeFollowUpQuestions_CategorySpecific(t *testing.T) {
	raw := []string{
		"Compare product specifications",
		"Which has better noise cancellation?",
		"Compare specifications",
	}
	cleaned := SanitizeFollowUpQuestions(raw, true, "Headphones")

	for _, q := range cleaned {
		lower := strings.ToLower(q)
		assert.NotEqual(t, "compare product specifications", lower)
		assert.NotEqual(t, "compare specifications", lower)
	}
	assert.Contains(t, cleaned, "Which has better noise cancellation?")
}

// ── 5. Evidence Validator Tests: Citation Support Verification ───────────────

func TestEvidenceValidator_CitationSupportVerification(t *testing.T) {
	sources := []models.Source{
		{
			Number:  1,
			Title:   "Sony WH-1000XM5 Review",
			Snippet: "The Sony WH-1000XM5 features industry-leading noise cancelling with two processors and eight microphones.",
			Domain:  "techradar.com",
		},
		{
			Number:  2,
			Title:   "Bose QuietComfort Ultra",
			Snippet: "Bose QC Ultra offers spatial audio and premium comfort for long flights.",
			Domain:  "rtings.com",
		},
	}

	// Sentence supported by source 1 snippet keywords (noise, microphones)
	supportedText := "The Sony headphones use eight microphones for superior noise cancelling [1]."
	cleanSupported := ValidateAndSanitizeCitations(supportedText, sources)
	assert.Contains(t, cleanSupported, "[1]", "Citation [1] must be preserved when source snippet contains supporting keywords")

	// Sentence with citation [2] but totally unsupported claim (e.g. quantum battery)
	unsupportedText := "The headset uses a revolutionary quantum battery made of kryptonite [2]."
	cleanUnsupported := ValidateAndSanitizeCitations(unsupportedText, sources)
	assert.NotContains(t, cleanUnsupported, "[2]", "Citation [2] must be stripped when source snippet does not support the claim")

	// Out of bounds citation [99]
	oobText := "This statement references a ghost citation [99]."
	cleanOOB := ValidateAndSanitizeCitations(oobText, sources)
	assert.NotContains(t, cleanOOB, "[99]", "Out-of-bounds citations must be removed")
}

// ── 6. Streaming Retry Reset Signal Tests ────────────────────────────────────

func TestStreamingRetry_ResetTriggeredOnFailure(t *testing.T) {
	resetInvoked := false
	onReset := func() {
		resetInvoked = true
	}

	req := OrchestrationRequest{
		Query:   "iPhone 16 vs Galaxy S25",
		Mode:    "compare",
		OnReset: onReset,
		OnToken: func(token string) {},
	}

	// Executing orchestration with empty API key will cause Tier 4 fallback without streaming tokens
	resp, err := ExecuteOrchestration(context.Background(), "", req)
	assert.NoError(t, err)
	assert.NotNil(t, resp)
	assert.Equal(t, "no_api_key_deterministic", resp.Metadata.AIStatus)
	assert.False(t, resetInvoked, "Reset is only emitted when partial tokens were streamed before failure")
}

// ── 7. Provider Failure & Context Cancellation Tests ─────────────────────────

func TestOrchestration_OfflineFallbackResilience(t *testing.T) {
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

func TestOrchestration_ContextCancellation(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel() // Cancel immediately

	req := OrchestrationRequest{
		Query: "Sony WH-1000XM5 vs Bose QuietComfort Ultra",
		Mode:  "compare",
	}

	_, err := ExecuteOrchestration(ctx, "mock-key", req)
	assert.Error(t, err)
	assert.Equal(t, context.Canceled, err, "Orchestration must immediately exit when context is cancelled")
}
