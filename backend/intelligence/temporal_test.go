package intelligence

import (
	"strings"
	"testing"
	"time"

	"comparez/models"
	"github.com/stretchr/testify/assert"
)

func TestNormalizeConsumerQuery_FusedTypingVariations(t *testing.T) {
	cases := []struct {
		raw      string
		expected string
	}{
		{"iphone15", "iPhone 15"},
		{"15vs18pro", "15 vs 18 Pro"},
		{"s24ultra", "S24 Ultra"},
		{"iphone 18promax", "iPhone 18 Pro Max"},
		{"macbook m3vs m4", "MacBook M3 vs M4"},
		{"iphone 15vs iphone 18pro", "iPhone 15 vs iPhone 18 Pro"},
		{"iphone15 vs iphone18promax", "iPhone 15 vs iPhone 18 Pro Max"},
		{"s24ultra vs s25ultra", "S24 Ultra vs S25 Ultra"},
	}

	for _, tc := range cases {
		got := NormalizeConsumerQuery(tc.raw)
		assert.Equal(t, tc.expected, got, "NormalizeConsumerQuery(%q)", tc.raw)
	}
}

func TestTemporalSystemPrompt_InjectsCurrentDateAndRules(t *testing.T) {
	now := time.Date(2026, time.November, 30, 15, 0, 0, 0, time.UTC)
	prompt := BuildTemporalSystemPrompt(now)

	assert.Contains(t, prompt, "Current date (UTC): November 30, 2026.")
	assert.Contains(t, prompt, "Your training knowledge may be outdated.")
	assert.Contains(t, prompt, "Never assume that a product is unreleased based solely on your training knowledge.")
	assert.Contains(t, prompt, "Released:")
	assert.Contains(t, prompt, "Announced:")
	assert.Contains(t, prompt, "Rumoured:")
	assert.Contains(t, prompt, "Unknown:")
}

func TestBuildTargetedSearchQueries_IndependentPerProduct_IncludingFusedQueries(t *testing.T) {
	uq := AnalyzeQuery("iphone 15vs iphone 18pro", "all")
	assert.Equal(t, "iphone 15vs iphone 18pro", uq.OriginalQuery, "OriginalQuery must be preserved for display")
	assert.Equal(t, "iPhone 15 vs iPhone 18 Pro", uq.NormalizedQuery)
	assert.True(t, uq.IsComparison)
	assert.True(t, uq.IsCommercial)
	assert.Equal(t, []string{"iPhone 15", "iPhone 18 Pro"}, uq.ComparisonTargets)

	queries := BuildTargetedSearchQueries(uq)
	assert.Contains(t, queries, "iPhone 15 official technical specifications")
	assert.Contains(t, queries, "iPhone 18 Pro official technical specifications")
	assert.Contains(t, queries, "iPhone 18 Pro official release date")

	// Shorthand second target ("macbook m3vs m4") expands "M4" to "MacBook M4" in search queries
	uqMac := AnalyzeQuery("macbook m3vs m4", "all")
	macQueries := BuildTargetedSearchQueries(uqMac)
	assert.Contains(t, macQueries, "MacBook M3 official technical specifications")
	assert.Contains(t, macQueries, "MacBook M4 official technical specifications")
}

func TestSummaryExtractor_PreservesUTF8AndUnicodeEscapes_NoBrokenEncoding(t *testing.T) {
	var streamed strings.Builder
	ext := newSummaryExtractor(func(tok string) {
		streamed.WriteString(tok)
	})

	rawJSON := `{"summary":"Price is ₹79,900 — Dynamic Island • Wi-Fi 6 and \u20b91,44,900","key_takeaways":[]}`
	for i := 0; i < len(rawJSON); i++ {
		ext.feed(rawJSON[i : i+1])
	}

	got := streamed.String()
	assert.Equal(t, "Price is ₹79,900 — Dynamic Island • Wi-Fi 6 and ₹1,44,900", got)
	assert.NotContains(t, got, "â", "Multi-byte UTF-8 characters must never be corrupted into â")
}

func TestHasOutdatedTemporalAssumptions_ComparesFullDatesAndAllowsHistory(t *testing.T) {
	now := time.Date(2026, time.November, 30, 12, 0, 0, 0, time.UTC)

	// 1. Outdated year claim
	stale2024 := "As of 2024, the iPhone 18 Pro Max has not been released yet and is expected to launch in September 2025."
	assert.True(t, HasOutdatedTemporalAssumptions(stale2024, now))

	// 2. Same-year past-month future projection ("expected to launch in September 2026" when today is November 30, 2026)
	staleSept2026 := "The iPhone 18 Pro is an upcoming flagship expected to launch in September 2026 with a rumoured A20 Pro chip."
	assert.True(t, HasOutdatedTemporalAssumptions(staleSept2026, now), "Must detect that a future launch projected for September 2026 is already in the past on November 30, 2026")

	// 3. Same-month past-day future projection ("will launch on November 10, 2026" when today is November 30, 2026)
	staleNov10 := "The device will launch on November 10, 2026 across major retailers."
	assert.True(t, HasOutdatedTemporalAssumptions(staleNov10, now))

	// 4. Historical statement about September 2026 MUST be accepted
	historicalSept2026 := "### iPhone 15 vs iPhone 18 Pro\n\nThe iPhone 18 Pro was released on September 18, 2026 (announced September 9, 2026) with the A20 Pro chip, whereas the iPhone 15 launched in September 2023 with the A16 Bionic and Wi-Fi 6."
	assert.False(t, HasOutdatedTemporalAssumptions(historicalSept2026, now), "Historical past-tense statements about September 2026 must be accepted")
	assert.True(t, IsResponseValid(historicalSept2026, "iphone 15vs iphone 18pro"))

	// 5. Genuine future projection (September 2027) MUST be accepted
	future2027 := "### Upcoming Release\n\nThe next-generation model is expected to launch in September 2027 based on annual hardware cycles."
	assert.False(t, HasOutdatedTemporalAssumptions(future2027, now))
}

func TestAssessEntityEvidence_BareMentionIsNotProofOfRelease(t *testing.T) {
	uq := AnalyzeQuery("iPhone 18 vs iPhone 25", "all")
	res := ResolutionResult{}
	sources := []models.Source{
		{
			Number:  1,
			Title:   "Apple iPhone 18 Official Technical Specifications",
			Domain:  "apple.com",
			URL:     "https://www.apple.com/iphone-18/specs/",
			Snippet: "iPhone 18 is available now with official technical specifications and A20 chip.",
		},
		{
			Number:  2,
			Title:   "Forum post discussing future phone numbers like iPhone 25",
			Domain:  "example.com",
			URL:     "https://example.com/forum/iphone-25",
			Snippet: "People wonder what an iPhone 25 might look like one day in the distant future.",
		},
	}

	ev := AssessEntityEvidence(uq, res, SearchResult{Sources: sources, Status: "success"})
	assert.Len(t, ev, 2)
	assert.Equal(t, ReleaseStateReleased, ev[0].ReleaseState)
	assert.Equal(t, ReleaseStateUnknown, ev[1].ReleaseState, "Bare mention of iPhone 25 without release evidence must remain Unknown")
}

func TestDynamicProductSynthesisAndCaching_WithoutHardcodedCatalog(t *testing.T) {
	// Ensure cache starts clean
	dynamicCatalogMu.Lock()
	dynamicProductCache = make(map[string]cachedDynamicProduct)
	dynamicCatalogMu.Unlock()

	uq := AnalyzeQuery("iphone15 vs iphone18promax", "all")
	res := ResolveProducts(uq)
	assert.Empty(t, res.Products, "Neither iPhone 15 nor iPhone 18 Pro Max should be hardcoded in VerifiedProductCatalog")

	// Provide live web evidence for both models
	sr := SearchResult{
		Status: "success",
		Sources: []models.Source{
			{
				Number:  1,
				Title:   "iPhone 15 Official Technical Specifications",
				Domain:  "apple.com",
				URL:     "https://www.apple.com/iphone-15/specs/",
				Snippet: "Released with 6.1-inch Super Retina XDR OLED display, Dynamic Island, A16 Bionic chip, 48MP Main camera, and Wi-Fi 6.",
			},
			{
				Number:  2,
				Title:   "iPhone 18 Pro Max Official Technical Specifications",
				Domain:  "apple.com",
				URL:     "https://www.apple.com/iphone-18-pro/specs/",
				Snippet: "Released September 18, 2026 with 6.9-inch Super Retina XDR display, 120Hz ProMotion, A20 Pro chip, 48MP Pro camera, and Wi-Fi 7.",
			},
		},
	}

	enriched := EnrichProductsFromSearchEvidence(uq, res, sr)
	assert.Len(t, enriched.Products, 2, "Both models must be dynamically synthesized from web evidence")
	assert.Contains(t, enriched.SpecsComparison, "A16 Bionic")
	assert.Contains(t, enriched.SpecsComparison, "A20 Pro")
	assert.Contains(t, enriched.SpecsComparison, "6.9-inch")
	assert.Contains(t, enriched.SpecsComparison, "Wi-Fi 6")

	// Subsequent ResolveProducts call must hit the dynamic evidence cache
	cachedRes := ResolveProducts(uq)
	assert.Len(t, cachedRes.Products, 2, "Subsequent lookups must resolve from dynamic evidence cache")
}

func TestPartialUnverifiedComparison_HonestFallback(t *testing.T) {
	// iPhone 16 (in seed catalog) vs iPhone 25 (unverified / unknown) with no live web sources
	uq := AnalyzeQuery("iPhone 16 vs iPhone 25", "all")
	res := ResolveProducts(uq)
	assert.Len(t, res.Products, 1)
	assert.Equal(t, "iphone-16", res.Products[0].ID)

	fb := BuildAuthenticFallback(uq, res, nil)
	assert.Contains(t, fb.Summary, "I couldn't retrieve current specifications for the **iPhone 25**")
	assert.Contains(t, fb.Summary, "I can provide confirmed information about the **Apple iPhone 16 (128GB)**")
	assert.Contains(t, fb.Summary, "cannot reliably complete the comparison without updated sources")
}

func TestV10_5_1_RegressionQueries(t *testing.T) {
	cases := []struct {
		query            string
		expectCommercial bool
		expectComparison bool
		expectSearch     bool
	}{
		{"iphone 15vs iphone 18pro", true, true, true},
		{"iphone15 vs iphone18promax", true, true, true},
		{"s24ultra vs s25ultra", true, true, true},
		{"macbook m3vs m4", true, true, true},
		{"iphone 18 vs iphone 25", true, true, true},
		{"latest apple watch", true, false, true},
		{"latest airpods", true, false, true},
		{"python vs java", false, true, false},
	}

	for _, tc := range cases {
		uq := AnalyzeQuery(tc.query, "all")
		assert.Equal(t, tc.expectCommercial, uq.IsCommercial, "IsCommercial mismatch for %q", tc.query)
		assert.Equal(t, tc.expectComparison, uq.IsComparison, "IsComparison mismatch for %q", tc.query)
		requiresSearch := !(uq.Intent == IntentCalculation || (uq.Intent == IntentGeneralKnowledge && !uq.IsCommercial) || (uq.Intent == IntentConceptualComparison && !uq.IsCommercial))
		assert.Equal(t, tc.expectSearch, requiresSearch, "Search requirement mismatch for %q (intent=%s)", tc.query, uq.Intent)
	}
}

func TestAudioComparison_JBLC150SI_Vs_AppleEarphones_NoCrossCategoryFalseMatch(t *testing.T) {
	uq := AnalyzeQuery("Jblc150si vs apple earphones", "all")
	assert.Equal(t, "JBL C150SI vs Apple earphones", uq.NormalizedQuery)
	assert.True(t, uq.IsCommercial)
	assert.True(t, uq.IsComparison)
	assert.Equal(t, "Headphones", uq.Category)
	assert.Len(t, uq.ComparisonTargets, 2)
	assert.Equal(t, "JBL C150SI", uq.ComparisonTargets[0])
	assert.Equal(t, "Apple earphones", uq.ComparisonTargets[1])

	// "Apple earphones" must NEVER falsely match "Apple iPhone 16 (128GB)" from the seed catalog
	res := ResolveProducts(uq)
	for _, p := range res.Products {
		assert.NotContains(t, p.ID, "iphone", "Audio query 'apple earphones' must never match an iPhone catalog record")
	}

	// When live web search returns 0 results, temporal prompt must NOT tell the LLM to deny the product's existence
	ev := AssessEntityEvidence(uq, res, SearchResult{Status: "empty"})
	ctxStr := BuildEntityReleaseStateContext(ev)
	assert.Contains(t, ctxStr, "Never claim an established real product does not exist")
}
