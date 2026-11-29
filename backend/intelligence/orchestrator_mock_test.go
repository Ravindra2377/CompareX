package intelligence

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"comparez/models"
	"github.com/stretchr/testify/assert"
)

// ── 1. Mocked Provider: Streaming Failure Triggers Reset ──────────────────────

func TestMockProvider_StreamingFailureTriggersReset(t *testing.T) {
	origURL := groqChatURL
	defer func() { groqChatURL = origURL }()

	var requestCount int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&requestCount, 1)

		if count == 1 {
			// Tier 1 Primary model: stream partial tokens, then simulate an unexpected network failure
			w.Header().Set("Content-Type", "text/event-stream")
			w.WriteHeader(http.StatusOK)
			flusher, ok := w.(http.Flusher)
			if ok {
				// Stream starting chunk of summary
				fmt.Fprintf(w, "data: {\"choices\":[{\"delta\":{\"content\":\"{\\\"summary\\\":\\\"The Sony WH-1000XM5 features leading \"}}]}\n\n")
				flusher.Flush()
			}
			// Simulate abrupt connection drop by hijacking/closing
			hj, ok := w.(http.Hijacker)
			if ok {
				conn, _, _ := hj.Hijack()
				conn.Close()
				return
			}
			return
		}

		// Subsequent requests: return valid synthesis JSON
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		jsonPayload := `{"choices":[{"message":{"content":"{\"summary\":\"### Balanced Comparison\\n\\nComprehensive analysis across all tested categories.\",\"key_takeaways\":[\"Official MSRP verified\"],\"detailed_evidence\":\"Comparison matrix\",\"follow_up_questions\":[\"Alternative choices?\"]}"}}]}`
		w.Write([]byte(jsonPayload))
	}))
	defer server.Close()

	groqChatURL = server.URL

	resetInvoked := false
	tokensReceived := 0

	req := OrchestrationRequest{
		Query: "Sony WH-1000XM5 vs Bose QuietComfort Ultra",
		Mode:  "compare",
		OnReset: func() {
			resetInvoked = true
		},
		OnToken: func(token string) {
			tokensReceived++
		},
	}

	resp, err := ExecuteOrchestration(context.Background(), "mock-api-key", req)
	assert.NoError(t, err)
	assert.NotNil(t, resp)
	assert.True(t, resetInvoked, "Reset event MUST be invoked when Tier 1 emitted tokens before failing")
}

// ── 2. Mocked Provider: Active Inference Cancellation ─────────────────────────

func TestMockProvider_ActiveInferenceCancellation(t *testing.T) {
	origURL := groqChatURL
	defer func() { groqChatURL = origURL }()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Simulate upstream LLM taking 300ms to generate
		time.Sleep(300 * time.Millisecond)
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"choices":[{"message":{"content":"{}"}}]}`))
	}))
	defer server.Close()

	groqChatURL = server.URL

	// Cancel context 50ms into the active inference request
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()

	req := OrchestrationRequest{
		Query: "Best laptop under ₹60,000",
		Mode:  "shopping",
	}

	_, err := ExecuteOrchestration(ctx, "mock-api-key", req)
	assert.Error(t, err, "Orchestration must terminate when context is cancelled during active inference")
	assert.Equal(t, context.DeadlineExceeded, err, "Must return deadline exceeded without falling through to fallback tiers")
}

// ── 3. High-Precision Budget Edge Cases ───────────────────────────────────────

func TestBudgetIntelligence_EdgeCases(t *testing.T) {
	// 1. ₹100 must be ₹100, not ₹1 lakh
	uq100 := AnalyzeQuery("Product under ₹100", "shopping")
	assert.Equal(t, float64(100), uq100.BudgetMax, "₹100 must parse as 100 INR, never multiplied by 1000")

	// 2. ₹1,500 with commas must parse as 1500, not 1
	uq1500 := AnalyzeQuery("Product under ₹1,500", "shopping")
	assert.Equal(t, float64(1500), uq1500.BudgetMax, "₹1,500 with commas must parse as 1500 INR")

	// 3. 1 crore must parse as 10,000,000, not 1
	uqCrore := AnalyzeQuery("Car under 1 crore", "shopping")
	assert.Equal(t, float64(10000000), uqCrore.BudgetMax, "1 crore must parse as 10,000,000 INR")

	// 4. 1.5 cr must parse as 15,000,000
	uq15Cr := AnalyzeQuery("Car under 1.5 cr", "shopping")
	assert.Equal(t, float64(15000000), uq15Cr.BudgetMax, "1.5 cr must parse as 15,000,000 INR")

	// 5. Between ₹20k and ₹30k must inherit suffix and establish range [20000, 30000]
	uqRange := AnalyzeQuery("Product between ₹20k and ₹30k", "shopping")
	assert.Equal(t, float64(20000), uqRange.BudgetMin)
	assert.Equal(t, float64(30000), uqRange.BudgetMax)

	// 6. Between 50000 and 70000
	uqPlainRange := AnalyzeQuery("Laptop between 50000 and 70000", "shopping")
	assert.Equal(t, float64(50000), uqPlainRange.BudgetMin)
	assert.Equal(t, float64(70000), uqPlainRange.BudgetMax)
}

func TestBudgetEnforcement_StrictPriceCompliance(t *testing.T) {
	// Query for laptop under ₹60,000
	uq := AnalyzeQuery("Best laptop under ₹60,000", "shopping")
	res := ResolveProducts(uq)

	for _, p := range res.Products {
		assert.LessOrEqual(t, p.BenchmarkPrice, float64(60000), "Every resolved product must strictly satisfy budget maximum")
	}

	// Query with impossible budget: no items can exceed budget
	uqLow := UnderstoodQuery{
		OriginalQuery: "MacBook under ₹5,000",
		Category:      "Laptops",
		BudgetMax:     5000,
		IsCommercial:  true,
	}
	resLow := ResolveProducts(uqLow)
	for _, p := range resLow.Products {
		assert.LessOrEqual(t, p.BenchmarkPrice, float64(5000), "No item exceeding ₹5,000 may be returned")
	}
}

// ── 4. Alphanumeric Model and Variant Matching ────────────────────────────────

func TestAlphanumericModelMatching(t *testing.T) {
	// S25 vs S24: Model token conflict check
	uqS25 := AnalyzeQuery("Samsung S25 vs S24", "compare")
	assert.Contains(t, uqS25.ComparisonTargets, "Samsung S25")
	assert.Contains(t, uqS25.ComparisonTargets, "S24")

	// Resolve target "Samsung S25" against catalog
	res := ResolveProducts(uqS25)
	for _, p := range res.Products {
		assert.NotContains(t, p.ID, "s24", "S25 request must not match S24 model")
	}

	// XM5 vs XM4: Alphanumeric model conflict check
	uqXM5 := AnalyzeQuery("Sony XM5 vs XM4", "compare")
	resXM5 := ResolveProducts(uqXM5)
	for _, p := range resXM5.Products {
		assert.NotContains(t, p.ID, "xm4", "XM5 request must not match XM4 model")
	}

	// M3 vs M2
	targetTokensM3 := extractModelTokens("MacBook Air M3")
	targetTokensM2 := extractModelTokens("MacBook Air M2")
	assert.Contains(t, targetTokensM3, "m3")
	assert.Contains(t, targetTokensM2, "m2")
	assert.NotEqual(t, targetTokensM3, targetTokensM2)
}

// ── 5. Claim-Level Numerical and Factual Verification ──────────────────────────

func TestEvidenceValidator_NumericalClaimVerification(t *testing.T) {
	sources := []models.Source{
		{
			Number:  1,
			Title:   "Sony WH-1000XM5 Official Specifications",
			Snippet: "The headset utilizes eight beamforming microphones and two processors for superior active noise reduction.",
			Domain:  "sony.co.in",
		},
		{
			Number:  2,
			Title:   "Laptop Launch Price",
			Snippet: "The laptop launched at an introductory price of ₹54,990 with 16GB of DDR5 RAM.",
			Domain:  "gadgets360.com",
		},
	}

	// Case A: Factual number match (8 microphones matches source snippet "eight")
	truthClaim := "The Sony headset features eight beamforming microphones for crystal-clear calls [1]."
	validatedTruth := ValidateAndSanitizeCitations(truthClaim, sources)
	assert.Contains(t, validatedTruth, "[1]", "Citation [1] must be preserved when numerical assertion matches source")

	// Case B: Numerical hallucination / conflict (16 microphones does NOT match source snippet "eight")
	falseClaim := "The Sony headset features sixteen beamforming microphones for crystal-clear calls [1]."
	validatedFalse := ValidateAndSanitizeCitations(falseClaim, sources)
	assert.NotContains(t, validatedFalse, "[1]", "Citation [1] must be STRIPPED when numerical claim (16) conflicts with source fact (eight)")

	// Case C: Numerical price match
	truthPrice := "The introductory price is ₹54,990 for the 16GB model [2]."
	validatedPrice := ValidateAndSanitizeCitations(truthPrice, sources)
	assert.Contains(t, validatedPrice, "[2]", "Price citation [2] must be preserved when numbers match")

	// Case D: Numerical price mismatch
	falsePrice := "The introductory price is ₹34,990 for the base model [2]."
	validatedFalsePrice := ValidateAndSanitizeCitations(falsePrice, sources)
	assert.NotContains(t, validatedFalsePrice, "[2]", "Price citation [2] must be STRIPPED when price number (34990) does not match source (54990)")
}
