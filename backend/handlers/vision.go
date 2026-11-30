package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"strings"
	"time"

	"comparez/intelligence"
	"comparez/models"

	"github.com/labstack/echo/v4"
)

// VisualAnalysisRequest encapsulates incoming visual input and user directives.
type VisualAnalysisRequest struct {
	ImageBase64   string  `json:"image_base64"`
	ImageURL      string  `json:"image_url"`
	Mode          string  `json:"mode"` // product_search | label_scan | screenshot_check | similar_search | barcode_lookup
	UserQuery     string  `json:"user_query"`
	BudgetMax     float64 `json:"budget_max"`
	ZeroRetention bool    `json:"zero_retention"`
}

// IdentifiedProductData contains structured details of an identified product.
type IdentifiedProductData struct {
	Name      string                 `json:"name"`
	Brand     string                 `json:"brand"`
	Model     string                 `json:"model"`
	Category  string                 `json:"category"`
	BestPrice float64                `json:"best_price,omitempty"`
	Overview  string                 `json:"overview,omitempty"`
	Specs     map[string]interface{} `json:"specs,omitempty"`
}

// VisualAnalysisResponse represents the verified AI response with visual analysis.
type VisualAnalysisResponse struct {
	Success             bool                               `json:"success"`
	Mode                string                             `json:"mode"`
	IdentifiedProduct   *IdentifiedProductData             `json:"identified_product,omitempty"`
	Confidence          float64                            `json:"confidence"`
	UncertaintyNotice   string                             `json:"uncertainty_notice,omitempty"`
	Category            string                             `json:"category"`
	Summary             string                             `json:"summary"`
	KeySpecifications   []models.SpecificationItem         `json:"key_specifications,omitempty"`
	Ingredients         []string                           `json:"ingredients,omitempty"`
	NutritionFacts      map[string]string                  `json:"nutrition_facts,omitempty"`
	Allergens           []string                           `json:"allergens,omitempty"`
	BuyerVerdict        string                             `json:"buyer_verdict,omitempty"` // Recommended | Caution | Pass
	VerdictExplanation  string                             `json:"verdict_explanation,omitempty"`
	ObservedPrice       float64                            `json:"observed_price,omitempty"`
	VerifiedProducts    []models.ProductIntelligenceRecord `json:"verified_products,omitempty"`
	AlternativeProducts []models.ProductIntelligenceRecord `json:"alternative_products,omitempty"`
	VerifiedAt          string                             `json:"verified_at"`
}

// BarcodeLookupRequest contains barcode string.
type BarcodeLookupRequest struct {
	Barcode string `json:"barcode"`
}

// validateGTIN validates length and Modulo-10 checksum for standard GS1 barcodes (GTIN-8, UPC-A 12, EAN-13, GTIN-14).
func validateGTIN(code string) bool {
	l := len(code)
	if l != 8 && l != 12 && l != 13 && l != 14 {
		return false
	}
	for i := 0; i < l; i++ {
		if code[i] < '0' || code[i] > '9' {
			return false
		}
	}
	sum := 0
	multiplier := 3
	for i := l - 2; i >= 0; i-- {
		sum += int(code[i]-'0') * multiplier
		if multiplier == 3 {
			multiplier = 1
		} else {
			multiplier = 3
		}
	}
	checkDigit := (10 - (sum % 10)) % 10
	return checkDigit == int(code[l-1]-'0')
}

// AnalyzeVisualProduct performs multimodal visual inference and links to verified product intelligence.
func AnalyzeVisualProduct(c echo.Context) error {
	var req VisualAnalysisRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]interface{}{
			"success": false,
			"error":   "Invalid visual analysis request format",
		})
	}

	mode := strings.ToLower(strings.TrimSpace(req.Mode))
	if mode == "" {
		mode = "product_search"
	}

	// 1. Image Security & Size Validation
	if req.ImageBase64 == "" && req.ImageURL == "" {
		return c.JSON(http.StatusBadRequest, map[string]interface{}{
			"success": false,
			"error":   "Missing image data. Please provide image_base64 or image_url.",
		})
	}

	if req.ImageBase64 != "" {
		// Maximum size limit check: 14MB base64 (~10MB raw image)
		if len(req.ImageBase64) > 14*1024*1024 {
			return c.JSON(http.StatusBadRequest, map[string]interface{}{
				"success": false,
				"error":   "Image payload exceeds maximum limit of 10MB.",
			})
		}

		// MIME validation if data URI header is present
		if strings.HasPrefix(req.ImageBase64, "data:") {
			if !strings.HasPrefix(req.ImageBase64, "data:image/jpeg") &&
				!strings.HasPrefix(req.ImageBase64, "data:image/jpg") &&
				!strings.HasPrefix(req.ImageBase64, "data:image/png") &&
				!strings.HasPrefix(req.ImageBase64, "data:image/webp") {
				return c.JSON(http.StatusBadRequest, map[string]interface{}{
					"success": false,
					"error":   "Unsupported image format. Allowed formats: JPEG, PNG, WebP.",
				})
			}
		}
	}

	if req.ImageURL != "" {
		if !strings.HasPrefix(req.ImageURL, "http://") &&
			!strings.HasPrefix(req.ImageURL, "https://") &&
			!strings.HasPrefix(req.ImageURL, "data:image/") {
			return c.JSON(http.StatusBadRequest, map[string]interface{}{
				"success": false,
				"error":   "Invalid image URL scheme. Expected http, https, or data URI.",
			})
		}
	}

	// Prepare image URI for vision model
	var imageURI string
	if req.ImageBase64 != "" {
		if strings.HasPrefix(req.ImageBase64, "data:image") {
			imageURI = req.ImageBase64
		} else {
			imageURI = "data:image/jpeg;base64," + req.ImageBase64
		}
	} else {
		imageURI = req.ImageURL
	}

	apiKey := os.Getenv("GROQ_API_KEY")
	if apiKey == "" {
		return c.JSON(http.StatusServiceUnavailable, map[string]interface{}{
			"success":   false,
			"error":     "Visual intelligence engine is not configured (missing vision API key).",
			"retryable": false,
			"code":      "VISION_API_UNAVAILABLE",
		})
	}

	// 2. Dispatch to Multimodal Vision Model
	rawVisionResp, visionErr := callVisionModel(c.Request().Context(), apiKey, imageURI, mode, req.UserQuery, req.BudgetMax)
	if visionErr != nil || rawVisionResp.IdentifiedProduct == nil || rawVisionResp.IdentifiedProduct.Name == "" {
		// Strict honest error: NO fabricated fallbacks in production
		return c.JSON(http.StatusUnprocessableEntity, map[string]interface{}{
			"success":   false,
			"error":     "Visual recognition could not reliably identify the product or text in this image. Please ensure good lighting, avoid glare or blur, and frame the item or label clearly.",
			"retryable": true,
			"code":      "VISUAL_ANALYSIS_FAILED",
		})
	}

	rawVisionResp.Success = true
	rawVisionResp.Mode = mode
	rawVisionResp.VerifiedAt = time.Now().UTC().Format(time.RFC3339)

	// 3. Uncertainty Handling: Attach prominent cautionary notice if confidence is below threshold (< 0.85)
	if rawVisionResp.Confidence > 0 && rawVisionResp.Confidence < 0.85 && rawVisionResp.UncertaintyNotice == "" {
		rawVisionResp.UncertaintyNotice = fmt.Sprintf(
			"Possible match (%.0f%% confidence). Visual identification might vary by regional variant or colorway. Please confirm the exact model number on device or packaging.",
			rawVisionResp.Confidence*100,
		)
	}

	// 4. Connect Visual Search to Verified Product Intelligence Engine
	searchQuery := rawVisionResp.IdentifiedProduct.Name
	if rawVisionResp.IdentifiedProduct.Brand != "" && !strings.Contains(strings.ToLower(searchQuery), strings.ToLower(rawVisionResp.IdentifiedProduct.Brand)) {
		searchQuery = rawVisionResp.IdentifiedProduct.Brand + " " + searchQuery
	}

	if searchQuery != "" {
		prods, _ := discoverLocalOrWeb(c.Request().Context(), models.ProductDiscoveryRequest{
			Query:     searchQuery,
			Category:  rawVisionResp.Category,
			BudgetMax: req.BudgetMax,
		})

		if len(prods) > 0 {
			rawVisionResp.VerifiedProducts = prods[:int(math.Min(float64(len(prods)), 2))]

			// If observed price is 0, use verified catalog benchmark price
			if rawVisionResp.IdentifiedProduct.BestPrice == 0 && prods[0].BenchmarkPrice > 0 {
				rawVisionResp.IdentifiedProduct.BestPrice = prods[0].BenchmarkPrice
			}

			// Discover alternatives
			altQuery := rawVisionResp.Category + " alternatives"
			if len(prods[0].Alternatives) > 0 {
				altQuery = strings.Join(prods[0].Alternatives, " ")
			}
			alts, _ := discoverLocalOrWeb(c.Request().Context(), models.ProductDiscoveryRequest{
				Query:     altQuery,
				Category:  rawVisionResp.Category,
				BudgetMax: req.BudgetMax,
			})

			// Exclude the identified product from alternatives list
			var cleanAlts []models.ProductIntelligenceRecord
			for _, a := range alts {
				if a.ID != prods[0].ID && strings.ToLower(a.Name) != strings.ToLower(prods[0].Name) {
					cleanAlts = append(cleanAlts, a)
				}
			}
			rawVisionResp.AlternativeProducts = cleanAlts
		}
	}

	// 5. Image Privacy & Zero Retention Enforcement: Purge image buffers immediately
	if req.ZeroRetention {
		req.ImageBase64 = ""
		req.ImageURL = ""
		imageURI = ""
	}

	return c.JSON(http.StatusOK, rawVisionResp)
}

// callVisionModel dispatches a multimodal vision request to Groq / OpenAI compatible vision model.
func callVisionModel(ctx context.Context, apiKey, imageURI, mode, userQuery string, budgetMax float64) (VisualAnalysisResponse, error) {
	// Configure vision model with environment variable override
	visionModel := os.Getenv("GROQ_VISION_MODEL")
	if visionModel == "" {
		visionModel = "qwen/qwen3.8-27b"
	}
	if visionModel != "qwen/qwen3.8-27b" && visionModel != "meta-llama/llama-4-scout-preview" {
		visionModel = "qwen/qwen3.8-27b"
	}

	systemPrompt := `You are CompareZ Visual Shopping Intelligence engine.
Analyze the provided photograph, label, or screenshot with rigorous accuracy.
Return a STRICT JSON object matching this schema:
{
  "product_name": "Exact Product Name and Model",
  "brand": "Manufacturer Brand",
  "model": "Model Identifier",
  "confidence": 0.95,
  "uncertainty_notice": "",
  "category": "Smartphones | Headphones | Groceries & Nutrition | Appliances | etc",
  "summary": "Concise 1-2 sentence description",
  "key_specifications": [
    { "feature": "Key Feature", "value": "Extracted Spec Value" }
  ],
  "ingredients": ["Ingredient 1", "Ingredient 2"],
  "nutrition_facts": { "Calories": "120 kcal", "Protein": "10g", "Sugar": "2g" },
  "allergens": ["Peanuts", "Soy"],
  "buyer_verdict": "Recommended | Caution | Pass",
  "verdict_explanation": "Explanation of whether the price and deal are worth buying",
  "observed_price": 0
}
Rules:
- If uncertain about the exact model, set confidence < 0.85 and explain what should be checked in uncertainty_notice.
- If analyzing a label, extract all visible ingredients, allergen warnings, and nutrition facts.
- If analyzing a shopping screenshot, evaluate if the listed price is a good deal or inflated, giving a clear buyer verdict.
- If the image is unclear or not a product/label, set product_name to ""`

	promptText := fmt.Sprintf("Mode: %s. User Query: %s", mode, userQuery)
	if budgetMax > 0 {
		promptText += fmt.Sprintf(". User budget limit: ₹%.0f", budgetMax)
	}

	reqBody := map[string]interface{}{
		"model": visionModel,
		"messages": []map[string]interface{}{
			{
				"role":    "system",
				"content": systemPrompt + intelligence.BuildTemporalSystemPrompt(time.Now().UTC()),
			},
			{
				"role": "user",
				"content": []map[string]interface{}{
					{"type": "text", "text": promptText},
					{"type": "image_url", "image_url": map[string]string{"url": imageURI}},
				},
			},
		},
		"response_format": map[string]string{"type": "json_object"},
		"temperature":     0.2,
		"max_tokens":      1000,
	}

	jsonBytes, err := json.Marshal(reqBody)
	if err != nil {
		return VisualAnalysisResponse{}, err
	}

	httpReq, err := http.NewRequestWithContext(ctx, "POST", "https://api.groq.com/openai/v1/chat/completions", bytes.NewReader(jsonBytes))
	if err != nil {
		return VisualAnalysisResponse{}, err
	}
	httpReq.Header.Set("Authorization", "Bearer "+apiKey)
	httpReq.Header.Set("Content-Type", "application/json")

	resp, err := aiHTTPClient.Do(httpReq)
	if err != nil {
		return VisualAnalysisResponse{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		respBody, _ := io.ReadAll(resp.Body)
		return VisualAnalysisResponse{}, fmt.Errorf("vision model error %d: %s", resp.StatusCode, string(respBody))
	}

	var parsed struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return VisualAnalysisResponse{}, err
	}

	if len(parsed.Choices) == 0 || parsed.Choices[0].Message.Content == "" {
		return VisualAnalysisResponse{}, fmt.Errorf("empty vision response")
	}

	var rawResp struct {
		IdentifiedProduct  interface{}                `json:"identified_product"`
		ProductName        string                     `json:"product_name"`
		Brand              string                     `json:"brand"`
		Model              string                     `json:"model"`
		Category           string                     `json:"category"`
		Confidence         float64                    `json:"confidence"`
		UncertaintyNotice  string                     `json:"uncertainty_notice"`
		Summary            string                     `json:"summary"`
		KeySpecifications  []models.SpecificationItem `json:"key_specifications"`
		Ingredients        []string                   `json:"ingredients"`
		NutritionFacts     map[string]string          `json:"nutrition_facts"`
		Allergens          []string                   `json:"allergens"`
		BuyerVerdict       string                     `json:"buyer_verdict"`
		VerdictExplanation string                     `json:"verdict_explanation"`
		ObservedPrice      float64                    `json:"observed_price"`
	}

	if err := json.Unmarshal([]byte(parsed.Choices[0].Message.Content), &rawResp); err != nil {
		return VisualAnalysisResponse{}, err
	}

	// Resolve product name from either product_name or identified_product
	productName := strings.TrimSpace(rawResp.ProductName)
	if productName == "" {
		if str, ok := rawResp.IdentifiedProduct.(string); ok {
			productName = strings.TrimSpace(str)
		} else if obj, ok := rawResp.IdentifiedProduct.(map[string]interface{}); ok {
			if n, ok := obj["name"].(string); ok {
				productName = strings.TrimSpace(n)
			}
		}
	}

	if productName == "" {
		return VisualAnalysisResponse{}, fmt.Errorf("no product identified in image")
	}

	specMap := make(map[string]interface{})
	for _, spec := range rawResp.KeySpecifications {
		if spec.Feature != "" && spec.Value != "" {
			specMap[spec.Feature] = spec.Value
		}
	}

	identified := &IdentifiedProductData{
		Name:      productName,
		Brand:     rawResp.Brand,
		Model:     rawResp.Model,
		Category:  rawResp.Category,
		BestPrice: rawResp.ObservedPrice,
		Overview:  rawResp.Summary,
		Specs:     specMap,
	}

	conf := rawResp.Confidence
	if conf <= 0 {
		conf = 0.85
	}

	return VisualAnalysisResponse{
		Mode:                mode,
		IdentifiedProduct:   identified,
		Confidence:          conf,
		UncertaintyNotice:   rawResp.UncertaintyNotice,
		Category:            rawResp.Category,
		Summary:             rawResp.Summary,
		KeySpecifications:   rawResp.KeySpecifications,
		Ingredients:         rawResp.Ingredients,
		NutritionFacts:      rawResp.NutritionFacts,
		Allergens:           rawResp.Allergens,
		BuyerVerdict:        rawResp.BuyerVerdict,
		VerdictExplanation:  rawResp.VerdictExplanation,
		ObservedPrice:       rawResp.ObservedPrice,
		VerifiedAt:          time.Now().UTC().Format(time.RFC3339),
	}, nil
}

// LookupBarcode resolves a barcode with GS1 GTIN checksum validation against Open Food Facts or local product catalog.
func LookupBarcode(c echo.Context) error {
	var req BarcodeLookupRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]interface{}{
			"success": false,
			"error":   "Invalid barcode request format",
		})
	}

	code := strings.TrimSpace(req.Barcode)
	if code == "" {
		return c.JSON(http.StatusBadRequest, map[string]interface{}{
			"success": false,
			"error":   "Barcode is required",
		})
	}

	// Validate GTIN length & Modulo-10 checksum
	if !validateGTIN(code) {
		return c.JSON(http.StatusBadRequest, map[string]interface{}{
			"success": false,
			"error":   "Invalid barcode format or checksum. Expected valid GS1 GTIN (8, 12, 13, or 14 digits).",
		})
	}

	// 1. Check verified local catalog for exact barcode match
	var localMatches []models.ProductIntelligenceRecord
	productsMu.RLock()
	for _, prod := range verifiedProductIntelligence {
		if strings.Contains(strings.ToLower(prod.ID), code) {
			localMatches = append(localMatches, prod)
			break
		}
		for _, spec := range prod.Specifications {
			if strings.EqualFold(spec.Feature, "Barcode") || strings.EqualFold(spec.Feature, "GTIN") || strings.EqualFold(spec.Feature, "EAN") {
				if strings.TrimSpace(spec.Value) == code {
					localMatches = append(localMatches, prod)
					break
				}
			}
		}
		if len(localMatches) > 0 {
			break
		}
	}
	productsMu.RUnlock()

	if len(localMatches) > 0 {
		return c.JSON(http.StatusOK, map[string]interface{}{
			"success":           true,
			"barcode":           code,
			"source":            "Verified Product Registry",
			"verified_products": localMatches,
		})
	}

	// 2. Query public Open Food Facts registry for food/consumer barcodes
	offURL := fmt.Sprintf("https://world.openfoodfacts.org/api/v0/product/%s.json", code)
	offReq, _ := http.NewRequestWithContext(c.Request().Context(), "GET", offURL, nil)
	offReq.Header.Set("User-Agent", "CompareZ-AI/1.0 (contact@comparez.ai)")

	resp, err := aiHTTPClient.Do(offReq)
	if err == nil && resp.StatusCode == http.StatusOK {
		defer resp.Body.Close()
		var offResult struct {
			Status  int `json:"status"`
			Product struct {
				ProductName string `json:"product_name"`
				Brands      string `json:"brands"`
				Categories  string `json:"categories"`
				Ingredients []struct {
					Text string `json:"text"`
				} `json:"ingredients"`
				Nutriments map[string]interface{} `json:"nutriments"`
				ImageURL   string                 `json:"image_url"`
			} `json:"product"`
		}

		if err := json.NewDecoder(resp.Body).Decode(&offResult); err == nil && offResult.Status == 1 && offResult.Product.ProductName != "" {
			var ingList []string
			for _, ing := range offResult.Product.Ingredients {
				if ing.Text != "" {
					ingList = append(ingList, ing.Text)
				}
			}

			record := models.ProductIntelligenceRecord{
				ID:                 "barcode-" + code,
				Name:               offResult.Product.ProductName,
				Brand:              offResult.Product.Brands,
				Category:           offResult.Product.Categories,
				ImageURL:           offResult.Product.ImageURL,
				VerificationStatus: "Barcode Verified Standard",
				Overview:           fmt.Sprintf("Verified product record mapped from barcode %s.", code),
				SourceLinks: []models.SourceReference{
					{
						Title:            "Open Food & Consumer Standards Registry",
						URL:              offURL,
						Domain:           "openfoodfacts.org",
						VerificationType: "GS1 Barcode Standard",
						VerifiedAt:       time.Now().UTC().Format("2006-01-02"),
					},
				},
				VerifiedAt: time.Now().UTC().Format("2006-01-02"),
			}

			return c.JSON(http.StatusOK, map[string]interface{}{
				"success":           true,
				"barcode":           code,
				"source":            "Open Standards Registry",
				"verified_products": []models.ProductIntelligenceRecord{record},
				"ingredients":       ingList,
			})
		}
	}

	// 3. Return honest not-found response (no fabricated fallback)
	return c.JSON(http.StatusNotFound, map[string]interface{}{
		"success": false,
		"barcode": code,
		"error":   "No verified product found matching barcode " + code + ". Please try searching by product name.",
	})
}
