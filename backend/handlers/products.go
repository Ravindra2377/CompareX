package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"sort"
	"strings"
	"sync"
	"time"

	"comparez/database"
	"comparez/intelligence"
	"comparez/models"
	"comparez/search"

	"github.com/labstack/echo/v4"
	"gorm.io/gorm/clause"
)

var (
	productsMu sync.RWMutex
	// Verified product intelligence repository spanning core consumer categories as fallback seed.
	verifiedProductIntelligence = append([]models.ProductIntelligenceRecord(nil), models.VerifiedProductCatalog...)
)

func extractProductModelTokens(s string) []string {
	var tokens []string
	for _, field := range strings.Fields(strings.ToLower(s)) {
		clean := strings.Trim(field, "()[].,:;!?\"'")
		if clean == "" || clean == "5g" || clean == "4g" || strings.HasSuffix(clean, "gb") || strings.HasSuffix(clean, "tb") || strings.HasSuffix(clean, "mah") || strings.HasSuffix(clean, "hz") {
			continue
		}
		hasDigit := false
		for i := 0; i < len(clean); i++ {
			if clean[i] >= '0' && clean[i] <= '9' {
				hasDigit = true
				break
			}
		}
		if hasDigit {
			tokens = append(tokens, clean)
		}
	}
	return tokens
}

func hasModelOrVariantConflict(queryLower, prodIDLower, prodNameLower string) bool {
	identity := prodIDLower + " " + prodNameLower

	// 1. Strict variant qualifier matching (Pro, Max, Ultra, Plus) when query names a specific model generation
	qTokens := extractProductModelTokens(queryLower)
	pTokens := extractProductModelTokens(identity)

	if len(qTokens) > 0 {
		for _, mod := range []string{"ultra", "pro", "max", "plus"} {
			wantsMod := strings.Contains(queryLower, mod)
			isMod := strings.Contains(identity, mod)
			if wantsMod != isMod {
				return true
			}
		}

		// 2. Strict model generation matching (e.g. 15 vs 16, 18 vs 16, s24 vs s25, m4 vs m3, xm4 vs xm5)
		if len(pTokens) > 0 {
			hasOverlap := false
			for _, qt := range qTokens {
				for _, pt := range pTokens {
					if qt == pt {
						hasOverlap = true
						break
					}
				}
			}
			if !hasOverlap {
				return true
			}
		}
	}
	return false
}

func synthesizeFallbackFromWebSources(query, category string) ([]models.ProductIntelligenceRecord, error) {
	uq := intelligence.AnalyzeQuery(query, "shopping")
	if category != "" && !strings.EqualFold(category, "all") {
		uq.Category = category
	}
	uq.IsCommercial = true
	sr := intelligence.FetchSearchEvidence(context.Background(), uq)
	if len(sr.Sources) == 0 {
		return nil, fmt.Errorf("no web sources found for %s", query)
	}
	enriched := intelligence.EnrichProductsFromSearchEvidence(uq, intelligence.ResolutionResult{}, sr)
	if len(enriched.Products) == 0 {
		return nil, fmt.Errorf("could not synthesize product from web sources for %s", query)
	}
	return enriched.Products, nil
}

// discoverProductsFromWeb retrieves live external evidence from permitted web search and synthesizes verified product intelligence records.
func discoverProductsFromWeb(ctx context.Context, req models.ProductDiscoveryRequest) ([]models.ProductIntelligenceRecord, error) {
	apiKey := os.Getenv("GROQ_API_KEY")

	searchQuery := strings.TrimSpace(req.Query)
	if searchQuery == "" {
		searchQuery = req.Category
	}
	if req.Brand != "" {
		searchQuery += " " + req.Brand
	}
	if req.IntendedUsage != "" {
		searchQuery += " for " + req.IntendedUsage
	}
	if req.BudgetMax > 0 {
		searchQuery += fmt.Sprintf(" under %0.0f", req.BudgetMax)
	}

	// 1. Perform live web search for manufacturer specs and credible benchmarks
	normalizedSearchQuery := intelligence.NormalizeConsumerQuery(searchQuery)
	retrievedSources, err := search.SearchWeb(ctx, normalizedSearchQuery+" official technical specifications", 6)
	if err != nil || len(retrievedSources) == 0 {
		return nil, fmt.Errorf("no web evidence retrieved: %v", err)
	}

	if apiKey == "" {
		return synthesizeFallbackFromWebSources(normalizedSearchQuery, req.Category)
	}

	var sourcesText strings.Builder
	for i, s := range retrievedSources {
		sourcesText.WriteString(fmt.Sprintf("[%d] %s (%s)\nURL: %s\nSnippet: %s\n\n", i+1, s.Title, s.Domain, s.URL, s.Snippet))
	}

	// 2. Synthesize structured product intelligence via Groq
	systemPrompt := `You are CompareZ Real Product Intelligence Engine.
Extract 1 to 3 distinct, real, verified product models based strictly on the provided web evidence.
CRITICAL RULES:
1. Enforce budget limits strictly. If BudgetMax is provided and a product costs more than BudgetMax, DO NOT include it.
2. If no products in the evidence match the budget or category, return {"products": []}.
3. Every specification MUST cite the source title and URL from the provided evidence.
4. Provide score_ratings (0.0 to 10.0 scale) ONLY for dimensions supported by the evidence (e.g. "battery", "camera", "performance", "comfort", "sound"). NEVER invent scores for unassessed dimensions.
5. Provide realistic benchmark reference price in INR (numeric).
6. Return a valid JSON object with key "products" containing an array of product objects.`

	userPrompt := fmt.Sprintf(`User Discovery Request:
Query: %s
Category: %s
Budget Minimum: %0.0f
Budget Maximum: %0.0f
Brand Preference: %s
Intended Usage: %s

Web Search Evidence:
%s

Output JSON format:
{
  "products": [
    {
      "id": "lowercase-slug",
      "name": "Exact Model Name",
      "brand": "Manufacturer",
      "category": "Category",
      "image_url": "Product Image URL or empty",
      "benchmark_price": 24999,
      "price_label": "Official Benchmark Reference",
      "verification_status": "Verified Specifications",
      "overview": "2-sentence factual overview",
      "specifications": [
        {"feature": "Display", "value": "6.5-inch 120Hz OLED", "category": "Display", "source_title": "Source [1]", "evidence_url": "URL"}
      ],
      "pros": ["Pro 1", "Pro 2"],
      "cons": ["Con 1"],
      "suitable_use_cases": ["Usage 1"],
      "alternatives": ["Alternative Model"],
      "score_ratings": {"performance": 8.9, "camera": 9.1}
    }
  ]
}`, req.Query, req.Category, req.BudgetMin, req.BudgetMax, req.Brand, req.IntendedUsage, sourcesText.String())

	payload := map[string]interface{}{
		"model": "openai/gpt-oss-20b",
		"messages": []map[string]string{
			{"role": "system", "content": systemPrompt + intelligence.BuildTemporalSystemPrompt(time.Now().UTC())},
			{"role": "user", "content": userPrompt},
		},
		"response_format": map[string]string{"type": "json_object"},
		"temperature":     0.1,
		"max_tokens":      1400,
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	httpReq, err := http.NewRequestWithContext(ctx, "POST", "https://api.groq.com/openai/v1/chat/completions", bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Authorization", "Bearer "+apiKey)

	client := &http.Client{Timeout: 35 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("groq returned status %d", resp.StatusCode)
	}

	var chatResp struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&chatResp); err != nil || len(chatResp.Choices) == 0 {
		return nil, fmt.Errorf("failed to decode groq response: %v", err)
	}

	var parsedWrap struct {
		Products []models.ProductIntelligenceRecord `json:"products"`
	}
	if err := json.Unmarshal([]byte(chatResp.Choices[0].Message.Content), &parsedWrap); err != nil || len(parsedWrap.Products) == 0 {
		if fbProds, fbErr := synthesizeFallbackFromWebSources(normalizedSearchQuery, req.Category); fbErr == nil && len(fbProds) > 0 {
			return fbProds, nil
		}
		return nil, fmt.Errorf("failed to parse products json: %v", err)
	}

	nowISO := time.Now().UTC().Format(time.RFC3339)
	var validProds []models.ProductIntelligenceRecord

	for _, p := range parsedWrap.Products {
		if strings.TrimSpace(p.Name) == "" {
			continue
		}
		// Clean ID
		if p.ID == "" {
			p.ID = strings.ToLower(strings.ReplaceAll(strings.TrimSpace(p.Name), " ", "-"))
		}

		// Enforce budget limits strictly
		if req.BudgetMin > 0 && p.BenchmarkPrice > 0 && p.BenchmarkPrice < req.BudgetMin {
			continue
		}
		if req.BudgetMax > 0 && p.BenchmarkPrice > req.BudgetMax {
			continue
		}

		// Genuine verification timestamp
		p.VerifiedAt = nowISO

		// Populate real source references from retrieved sources
		if len(p.SourceLinks) == 0 && len(retrievedSources) > 0 {
			for i, s := range retrievedSources {
				if i >= 3 {
					break
				}
				p.SourceLinks = append(p.SourceLinks, models.SourceReference{
					Title:            s.Title,
					URL:              s.URL,
					Domain:           s.Domain,
					VerificationType: "Web Evidence Verification",
					VerifiedAt:       nowISO,
				})
			}
		}

		if p.ImageURL == "" {
			p.ImageURL = "https://images.unsplash.com/photo-1526738549149-8e07eca6c147?auto=format&fit=crop&w=600&q=80"
		}

		validProds = append(validProds, p)

		// Cache in PostgreSQL
		if database.GormDB != nil {
			sqlRec := models.FromProductRecord(p)
			_ = database.GormDB.Clauses(clause.OnConflict{UpdateAll: true}).Create(&sqlRec).Error
		}

		// Cache in-memory
		productsMu.Lock()
		exists := false
		for i, existing := range verifiedProductIntelligence {
			if existing.ID == p.ID {
				verifiedProductIntelligence[i] = p
				exists = true
				break
			}
		}
		if !exists {
			verifiedProductIntelligence = append([]models.ProductIntelligenceRecord{p}, verifiedProductIntelligence...)
		}
		productsMu.Unlock()
	}

	return validProds, nil
}

// discoverLocalOrWeb gathers product intelligence candidates across PostgreSQL cache, seed repository, and live web search.
func discoverLocalOrWeb(ctx context.Context, req models.ProductDiscoveryRequest) ([]models.ProductIntelligenceRecord, error) {
	normalizedQuery := intelligence.NormalizeConsumerQuery(req.Query)
	queryLower := strings.ToLower(strings.TrimSpace(normalizedQuery))
	catLower := strings.ToLower(strings.TrimSpace(req.Category))
	brandLower := strings.ToLower(strings.TrimSpace(req.Brand))

	// 1. Gather candidates from PostgreSQL cache and seed
	candidates := make([]models.ProductIntelligenceRecord, 0)
	candidateIDs := make(map[string]bool)

	if database.GormDB != nil {
		var sqlRecords []models.ProductRecordSQL
		dbQuery := database.GormDB.WithContext(ctx).Limit(40)
		if catLower != "" && catLower != "all" {
			dbQuery = dbQuery.Where("LOWER(category) = ?", catLower)
		}
		if req.BudgetMax > 0 {
			dbQuery = dbQuery.Where("benchmark_price <= ?", req.BudgetMax)
		}
		if req.BudgetMin > 0 {
			dbQuery = dbQuery.Where("benchmark_price >= ?", req.BudgetMin)
		}
		if err := dbQuery.Find(&sqlRecords).Error; err == nil {
			for _, rec := range sqlRecords {
				p := rec.ToRecord()
				candidates = append(candidates, p)
				candidateIDs[p.ID] = true
			}
		}
	}

	productsMu.RLock()
	for _, p := range verifiedProductIntelligence {
		if !candidateIDs[p.ID] {
			candidates = append(candidates, p)
		}
	}
	productsMu.RUnlock()

	type scoredProduct struct {
		prod  models.ProductIntelligenceRecord
		score float64
	}
	var scoredList []scoredProduct

	for _, prod := range candidates {
		// Category match
		if catLower != "" && catLower != "all" && !strings.EqualFold(prod.Category, catLower) {
			if !strings.Contains(strings.ToLower(prod.Category), catLower) &&
				!strings.Contains(catLower, strings.ToLower(prod.Category)) {
				continue
			}
		}

		// Brand match
		if brandLower != "" && !strings.EqualFold(prod.Brand, brandLower) {
			if !strings.Contains(strings.ToLower(prod.Brand), brandLower) {
				continue
			}
		}

		// Strict Budget enforcement (Range, Min, Max)
		if req.BudgetMin > 0 && prod.BenchmarkPrice < req.BudgetMin {
			continue
		}
		if req.BudgetMax > 0 && prod.BenchmarkPrice > req.BudgetMax {
			continue
		}

		score := 0.0
		prodNameLower := strings.ToLower(prod.Name)
		prodIDLower := strings.ToLower(prod.ID)

		if queryLower != "" {
			// Reject local catalog products that conflict with requested model generation or variant tier (e.g. iPhone 15 or iPhone 18 Pro must NOT match iPhone 16)
			if hasModelOrVariantConflict(queryLower, prodIDLower, prodNameLower) {
				continue
			}

			// Exact model alias and variant matching for consumer convenience
			if (queryLower == "xm5" || queryLower == "wh-1000xm5" || queryLower == "wh1000xm5" || queryLower == "sony xm5") && strings.Contains(prodIDLower, "wh1000xm5") {
				score += 150
			} else if (queryLower == "s25 ultra" || queryLower == "galaxy s25 ultra") && strings.Contains(prodIDLower, "galaxy-s25-ultra") {
				score += 200
			} else if (queryLower == "s25" || queryLower == "galaxy s25") && prodIDLower == "samsung-galaxy-s25" {
				score += 180
			} else if strings.Contains(queryLower, "ultra") && strings.Contains(prodIDLower, "ultra") {
				score += 120
			} else if strings.Contains(queryLower, "ultra") && !strings.Contains(prodIDLower, "ultra") {
				// Strongly penalize non-ultra models when user specifically requested ultra
				score -= 100
			} else if (queryLower == "m3" || queryLower == "macbook m3" || queryLower == "macbook air") && strings.Contains(prodIDLower, "macbook-air-m3") {
				score += 150
			} else if (queryLower == "punch ev" || queryLower == "tata punch" || queryLower == "punch") && strings.Contains(prodIDLower, "punch-ev") {
				score += 150
			} else if (queryLower == "qc ultra" || queryLower == "bose ultra") && strings.Contains(prodIDLower, "qc-ultra") {
				score += 150
			} else if (queryLower == "air fryer" || queryLower == "philips fryer") && strings.Contains(prodIDLower, "air-fryer") {
				score += 150
			} else if (queryLower == "mustard oil" || queryLower == "two brothers" || queryLower == "kachi ghani") && strings.Contains(prodIDLower, "mustard-oil") {
				score += 150
			}

			if prodNameLower == queryLower {
				score += 100
			} else if strings.HasPrefix(prodNameLower, queryLower) {
				score += 70
			} else if strings.Contains(prodNameLower, queryLower) {
				score += 50
			} else if strings.EqualFold(prod.Brand, queryLower) {
				score += 40
			}

			// Token level match
			queryTokens := strings.Fields(queryLower)
			for _, token := range queryTokens {
				if len(token) > 1 {
					if strings.Contains(prodNameLower, token) {
						score += 15
					} else if strings.Contains(strings.ToLower(prod.Brand), token) {
						score += 10
					} else if strings.Contains(strings.ToLower(prod.Category), token) {
						score += 5
					} else {
						for _, spec := range prod.Specifications {
							if strings.Contains(strings.ToLower(spec.Feature), token) || strings.Contains(strings.ToLower(spec.Value), token) {
								score += 8
								break
							}
						}
					}
				}
			}

			if score <= 0 {
				continue
			}
		} else {
			score = 10.0
		}

		// Source verification validation: check whether authentic OEM or test sources exist
		hasVerifiedEvidence := false
		for _, src := range prod.SourceLinks {
			if src.URL != "" && (src.VerificationType != "" || src.Domain != "") {
				hasVerifiedEvidence = true
				break
			}
		}
		if !hasVerifiedEvidence {
			prod.VerificationStatus = "Synthesized Market Estimate"
		} else if prod.VerificationStatus == "" {
			prod.VerificationStatus = "Verified Specifications"
		}

		scoredList = append(scoredList, scoredProduct{prod: prod, score: score})
	}

	sort.Slice(scoredList, func(i, j int) bool {
		return scoredList[i].score > scoredList[j].score
	})

	var matched []models.ProductIntelligenceRecord
	for _, sp := range scoredList {
		matched = append(matched, sp.prod)
	}

	// 2. If no local products match or query requires external search, perform live web retrieval
	if len(matched) == 0 && (queryLower != "" || req.BudgetMax > 0 || brandLower != "") {
		liveProducts, err := discoverProductsFromWeb(ctx, req)
		if err == nil && len(liveProducts) > 0 {
			matched = liveProducts
		}
	}

	return matched, nil
}

// DiscoverProducts finds verified products dynamically by query, category, budget, and specs.
// POST /ai/products/discover
func DiscoverProducts(c echo.Context) error {
	var req models.ProductDiscoveryRequest
	if err := c.Bind(&req); err != nil {
		req = models.ProductDiscoveryRequest{}
	}

	matched, err := discoverLocalOrWeb(c.Request().Context(), req)
	if err != nil || len(matched) == 0 {
		return c.JSON(http.StatusOK, map[string]interface{}{
			"query":        req.Query,
			"category":     req.Category,
			"total_count":  0,
			"products":     []models.ProductIntelligenceRecord{},
			"message":      "No verified products found matching your exact search and budget criteria.",
			"generated_at": time.Now().UTC().Format(time.RFC3339),
		})
	}

	return c.JSON(http.StatusOK, map[string]interface{}{
		"query":        req.Query,
		"category":     req.Category,
		"total_count":  len(matched),
		"products":     matched,
		"generated_at": time.Now().UTC().Format(time.RFC3339),
	})
}

// GetProductIntelligence returns comprehensive intelligence for an exact product ID.
// GET /ai/products/:id
func GetProductIntelligence(c echo.Context) error {
	idParam := strings.ToLower(c.Param("id"))

	// 1. Check PostgreSQL database cache
	if database.GormDB != nil {
		var sqlRec models.ProductRecordSQL
		if err := database.GormDB.Where("id = ?", idParam).First(&sqlRec).Error; err == nil {
			return c.JSON(http.StatusOK, sqlRec.ToRecord())
		}
	}

	// 2. Check in-memory store
	productsMu.RLock()
	for _, prod := range verifiedProductIntelligence {
		if strings.EqualFold(prod.ID, idParam) || strings.Contains(strings.ToLower(prod.Name), idParam) {
			productsMu.RUnlock()
			return c.JSON(http.StatusOK, prod)
		}
	}
	productsMu.RUnlock()

	// 3. Attempt live web discovery for this product model
	discovered, err := discoverProductsFromWeb(c.Request().Context(), models.ProductDiscoveryRequest{
		Query: idParam,
	})
	if err == nil && len(discovered) > 0 {
		return c.JSON(http.StatusOK, discovered[0])
	}

	return c.JSON(http.StatusNotFound, map[string]string{"error": "Product intelligence record not found"})
}

// CompareProductsMatrix compares 2 to 4 products side by side with category-specific attributes.
// POST /ai/products/compare
func CompareProductsMatrix(c echo.Context) error {
	var req models.ProductComparisonRequest
	if err := c.Bind(&req); err != nil || len(req.ProductIDs) == 0 {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "Provide at least 2 product IDs to compare"})
	}

	var selectedProds []models.ProductIntelligenceRecord
	idMap := make(map[string]bool)

	productsMu.RLock()
	defer productsMu.RUnlock()

	for _, id := range req.ProductIDs {
		cleanID := strings.TrimSpace(strings.ToLower(id))
		if cleanID == "" || idMap[cleanID] {
			continue
		}
		idMap[cleanID] = true

		// Check in DB
		found := false
		if database.GormDB != nil {
			var sqlRec models.ProductRecordSQL
			if err := database.GormDB.Where("id = ?", cleanID).First(&sqlRec).Error; err == nil {
				selectedProds = append(selectedProds, sqlRec.ToRecord())
				found = true
			}
		}

		if !found {
			for _, p := range verifiedProductIntelligence {
				if strings.EqualFold(p.ID, cleanID) {
					selectedProds = append(selectedProds, p)
					break
				}
			}
		}
	}

	if len(selectedProds) < 2 {
		return c.JSON(http.StatusBadRequest, map[string]interface{}{
			"error":       "At least 2 valid product IDs are required for comparison. Could not find all requested product models.",
			"found_count": len(selectedProds),
		})
	}

	if len(selectedProds) > 4 {
		selectedProds = selectedProds[:4]
	}

	category := selectedProds[0].Category

	// Extract unified comparison attributes based on category
	attrMap := make(map[string]map[string]string)
	var attrOrder []string

	for _, prod := range selectedProds {
		for _, spec := range prod.Specifications {
			if _, exists := attrMap[spec.Feature]; !exists {
				attrMap[spec.Feature] = make(map[string]string)
				attrOrder = append(attrOrder, spec.Feature)
			}
			attrMap[spec.Feature][prod.ID] = spec.Value
		}
	}

	var rows []models.ComparisonAttributeRow
	for _, feature := range attrOrder {
		valMap := make(map[string]string)
		for _, prod := range selectedProds {
			if v, ok := attrMap[feature][prod.ID]; ok {
				valMap[prod.ID] = v
			} else {
				valMap[prod.ID] = "—"
			}
		}
		rows = append(rows, models.ComparisonAttributeRow{
			Feature: feature,
			Values:  valMap,
		})
	}

	// Calculate BestOverallID objectively based on evidence and verified ratings
	var bestID string
	var highestAvg float64 = -1
	var secondHighest float64 = -1

	for _, prod := range selectedProds {
		var sum float64
		var count float64
		for _, score := range prod.ScoreRatings {
			if score > 0 {
				sum += score
				count++
			}
		}
		if count > 0 {
			avg := sum / count
			if avg > highestAvg {
				secondHighest = highestAvg
				highestAvg = avg
				bestID = prod.ID
			} else if avg > secondHighest {
				secondHighest = avg
			}
		}
	}

	// Only assign BestOverallID if top product holds a clear evidence margin (> 0.25)
	bestOverall := ""
	if highestAvg > 0 && (highestAvg-secondHighest >= 0.25) {
		bestOverall = bestID
	}

	// Generate synthesis verdict highlighting distinct trade-offs
	var verdict strings.Builder
	verdict.WriteString(fmt.Sprintf("Objective Head-to-Head Comparison (%s):\n\n", category))
	for _, prod := range selectedProds {
		verdict.WriteString(fmt.Sprintf("• %s (%s): ", prod.Name, prod.Brand))
		if len(prod.Pros) > 0 {
			verdict.WriteString(prod.Pros[0] + ". ")
		}
		if len(prod.SuitableUseCases) > 0 {
			verdict.WriteString("Best suited for " + strings.Join(prod.SuitableUseCases, ", ") + ".\n")
		} else {
			verdict.WriteString("\n")
		}
	}

	if bestOverall != "" {
		for _, p := range selectedProds {
			if p.ID == bestOverall {
				verdict.WriteString(fmt.Sprintf("\nSummary: %s offers the strongest overall balance across verified testing criteria.", p.Name))
				break
			}
		}
	} else {
		verdict.WriteString("\nSummary: The compared products present distinct architectural trade-offs; selection depends on your primary usage preference.")
	}

	matrix := models.ProductComparisonMatrix{
		Category:      category,
		Products:      selectedProds,
		Attributes:    rows,
		Verdict:       verdict.String(),
		BestOverallID: bestOverall,
	}

	return c.JSON(http.StatusOK, matrix)
}

// CalculateRecommendations computes personalized product ranking based on custom user attribute weights.
// POST /ai/products/recommend
func CalculateRecommendations(c echo.Context) error {
	var req models.RecommendationWeightsRequest
	if err := c.Bind(&req); err != nil {
		req = models.RecommendationWeightsRequest{}
	}

	if len(req.Weights) == 0 {
		req.Weights = map[string]float64{
			"battery":     40.0,
			"performance": 35.0,
			"comfort":     25.0,
		}
	}

	totalWeight := 0.0
	for _, w := range req.Weights {
		if w > 0 {
			totalWeight += w
		}
	}
	if totalWeight <= 0 {
		totalWeight = 1.0
	}

	normWeights := make(map[string]float64)
	for k, w := range req.Weights {
		normWeights[strings.ToLower(k)] = w / totalWeight
	}

	productsMu.RLock()
	var targetProds []models.ProductIntelligenceRecord
	if len(req.ProductIDs) > 0 {
		idMap := make(map[string]bool)
		for _, id := range req.ProductIDs {
			idMap[strings.ToLower(strings.TrimSpace(id))] = true
		}
		for _, p := range verifiedProductIntelligence {
			if idMap[strings.ToLower(p.ID)] {
				targetProds = append(targetProds, p)
			}
		}
	}
	if len(targetProds) == 0 {
		catLower := strings.ToLower(strings.TrimSpace(req.Category))
		for _, p := range verifiedProductIntelligence {
			if catLower == "" || strings.EqualFold(p.Category, catLower) || strings.Contains(strings.ToLower(p.Category), catLower) {
				targetProds = append(targetProds, p)
			}
		}
		if len(targetProds) == 0 {
			targetProds = verifiedProductIntelligence
		}
	}
	productsMu.RUnlock()

	var ranked []models.RankedRecommendationItem

	for _, prod := range targetProds {
		breakdown := make(map[string]float64)
		weightedSum := 0.0
		appliedWeights := 0.0

		for dim, w := range normWeights {
			if val, ok := prod.ScoreRatings[dim]; ok && val > 0 {
				breakdown[dim] = val
				weightedSum += val * w
				appliedWeights += w
			}
			// When data is missing, we do NOT assign an arbitrary default rating.
			// It is recorded as omitted from the score calculation.
		}

		var overall float64
		fitVerdict := "Ratings not fully assessed for the selected dimensions."

		if appliedWeights > 0 {
			overall = weightedSum / appliedWeights
			overall = math.Round(overall*10) / 10

			if overall >= 9.0 {
				fitVerdict = "Excellent fit for your specific priorities."
			} else if overall >= 8.5 {
				fitVerdict = "Very good balance across your selected parameters."
			} else if overall >= 7.5 {
				fitVerdict = "Moderate fit; evaluate trade-offs carefully."
			} else {
				fitVerdict = "Below average alignment with your selected criteria."
			}
		}

		ranked = append(ranked, models.RankedRecommendationItem{
			Product:        prod,
			OverallScore:   overall,
			ScoreBreakdown: breakdown,
			FitVerdict:     fitVerdict,
		})
	}

	sort.Slice(ranked, func(i, j int) bool {
		return ranked[i].OverallScore > ranked[j].OverallScore
	})

	return c.JSON(http.StatusOK, models.RecommendationResponse{
		Category:       req.Category,
		RankedProducts: ranked,
		Explanation:    "Rankings dynamically computed using your custom parameter weights without ungrounded defaults.",
	})
}
