package intelligence

import (
	"strings"
	"testing"
	"time"

	"comparez/models"
	"github.com/stretchr/testify/assert"
)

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

func TestBuildTargetedSearchQueries_IndependentPerProduct(t *testing.T) {
	uq := AnalyzeQuery("iPhone 15 vs iPhone 18 Pro Max", "all")
	assert.True(t, uq.IsComparison)
	assert.True(t, uq.IsCommercial)
	assert.Equal(t, []string{"iPhone 15", "iPhone 18 Pro Max"}, uq.ComparisonTargets)

	queries := BuildTargetedSearchQueries(uq)
	assert.GreaterOrEqual(t, len(queries), 4)
	assert.Contains(t, queries, "iPhone 15 official technical specifications")
	assert.Contains(t, queries, "iPhone 18 Pro Max official technical specifications")
	assert.Contains(t, queries, "iPhone 18 Pro Max official release date")
}

func TestSummaryExtractor_PreservesUTF8AndUnicodeEscapes_NoBrokenEncoding(t *testing.T) {
	var streamed strings.Builder
	ext := newSummaryExtractor(func(tok string) {
		streamed.WriteString(tok)
	})

	// Split multi-byte UTF-8 characters (₹ = E2 82 B9, — = E2 80 94, • = E2 80 A2) right across chunk boundaries
	// and include a JSON \u20b9 escape sequence.
	rawJSON := `{"summary":"Price is ₹79,900 — Dynamic Island • Wi-Fi 6 and \u20b91,44,900","key_takeaways":[]}`
	// Feed byte-by-byte to simulate arbitrary TCP/SSE chunk splits in the middle of 3-byte UTF-8 runes
	for i := 0; i < len(rawJSON); i++ {
		ext.feed(rawJSON[i : i+1])
	}

	got := streamed.String()
	assert.Equal(t, "Price is ₹79,900 — Dynamic Island • Wi-Fi 6 and ₹1,44,900", got)
	assert.NotContains(t, got, "â", "Multi-byte UTF-8 characters must never be corrupted into â")
}

func TestHasOutdatedTemporalAssumptions_RejectsStaleYears(t *testing.T) {
	now := time.Date(2026, time.November, 30, 0, 0, 0, 0, time.UTC)

	stale1 := "As of 2024, the iPhone 18 Pro Max has not been released yet and is expected to launch in September 2025."
	assert.True(t, HasOutdatedTemporalAssumptions(stale1, now))
	assert.False(t, IsResponseValid(stale1, "iPhone 15 vs iPhone 18 Pro Max"))

	stale2 := "The device is projected to release in 2025 with an A19 Pro processor."
	assert.True(t, HasOutdatedTemporalAssumptions(stale2, now))

	valid2026 := "### iPhone 15 vs iPhone 18 Pro Max\n\nBoth devices are released Apple smartphones as of November 2026. The iPhone 15 uses the A16 Bionic with Wi-Fi 6, while the iPhone 18 Pro Max (released September 18, 2026) features the A20 Pro and a 6.9-inch display."
	assert.False(t, HasOutdatedTemporalAssumptions(valid2026, now))
	assert.True(t, IsResponseValid(valid2026, "iPhone 15 vs iPhone 18 Pro Max"))
}

func TestIPhone15VsIPhone18ProMax_FactualResolutionAndFallback(t *testing.T) {
	uq := AnalyzeQuery("iPhone 15 vs iPhone 18 Pro Max", "all")
	res := ResolveProducts(uq)

	assert.Len(t, res.Products, 2, "Both iPhone 15 and iPhone 18 Pro Max must resolve accurately")
	fb := BuildAuthenticFallback(uq, res, nil)

	assert.Contains(t, fb.Summary, "Apple iPhone 15")
	assert.Contains(t, fb.Summary, "Apple iPhone 18 Pro Max")
	assert.Contains(t, fb.Summary, "A20 Pro")
	assert.Contains(t, fb.Summary, "6.9-inch")
	assert.Contains(t, fb.Summary, "Dynamic Island")
	assert.NotContains(t, fb.Summary, "Not released")
	assert.NotContains(t, fb.Summary, "Expected September 2025")
}

func TestPartialUnverifiedComparison_HonestFallback(t *testing.T) {
	// iPhone 15 (verified in catalog) vs iPhone 25 (unverified / unknown) with no live web sources
	uq := AnalyzeQuery("iPhone 15 vs iPhone 25", "all")
	res := ResolveProducts(uq)
	assert.Len(t, res.Products, 1)
	assert.Equal(t, "iphone-15", res.Products[0].ID)

	fb := BuildAuthenticFallback(uq, res, nil)
	assert.Contains(t, fb.Summary, "I couldn't retrieve current specifications for the **iPhone 25**")
	assert.Contains(t, fb.Summary, "I can provide confirmed information about the **Apple iPhone 15 (128GB)**")
	assert.Contains(t, fb.Summary, "cannot reliably complete the comparison without updated sources")
}

func TestAssessEntityEvidence_ReleaseStates(t *testing.T) {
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
	}

	ev := AssessEntityEvidence(uq, res, SearchResult{Sources: sources, Status: "success"})
	assert.Len(t, ev, 2)
	assert.Equal(t, ReleaseStateReleased, ev[0].ReleaseState)
	assert.Equal(t, ReleaseStateUnknown, ev[1].ReleaseState)
}

func TestRegressionQueries_AllRouteToGroundedSearchOrComparison(t *testing.T) {
	cases := []struct {
		query          string
		expectSearch   bool
	}{
		{"iPhone 15 vs iPhone 18 Pro Max", true},
		{"iPhone 18 vs iPhone 25", true},
		{"Latest Apple Watch", true},
		{"Latest AirPods", true},
		{"Samsung's latest flagship", true},
		{"Current petrol price", true},
		{"Today's technology news", true},
		{"Latest Android version", true},
		{"Who is the current US president?", true},
		{"Upcoming iPhone release", true},
	}

	for _, tc := range cases {
		uq := AnalyzeQuery(tc.query, "all")
		requiresSearch := !(uq.Intent == IntentCalculation || (uq.Intent == IntentGeneralKnowledge && !uq.IsCommercial))
		assert.Equal(t, tc.expectSearch, requiresSearch, "Query %q must require grounded search (got intent=%s isCommercial=%v)", tc.query, uq.Intent, uq.IsCommercial)
	}
}
