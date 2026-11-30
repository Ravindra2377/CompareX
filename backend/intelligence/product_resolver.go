package intelligence

import (
	"fmt"
	"regexp"
	"strings"
	"sync"
	"time"

	"comparez/database"
	"comparez/models"
)

type cachedDynamicProduct struct {
	record    models.ProductIntelligenceRecord
	expiresAt time.Time
}

var (
	dynamicCatalogMu    sync.RWMutex
	dynamicProductCache = make(map[string]cachedDynamicProduct)
	dynamicProductTTL   = 6 * time.Hour

	chipSpecRe    = regexp.MustCompile(`(?i)\b(A\d{2}\s*(?:Pro|Bionic)?|M[1-6]\s*(?:Pro|Max|Ultra)?|Snapdragon\s+[0-9A-Za-z\s\+]+?(?:Elite|Gen\s*\d)|Dimensity\s+\d{4}[A-Za-z]*|Tensor\s+G\d|Core\s+Ultra\s+\d)\b`)
	displaySpecRe = regexp.MustCompile(`(?i)\b(\d\.\d[\-\s]?inch(?:es)?(?:\s+(?:Super\s+Retina\s+XDR|Dynamic\s+AMOLED|LTPO|OLED|Liquid\s+Retina|ProMotion))?)\b`)
	refreshSpecRe = regexp.MustCompile(`(?i)\b(120\s*Hz|60\s*Hz|144\s*Hz|ProMotion)\b`)
	cameraSpecRe  = regexp.MustCompile(`(?i)\b(\d{2,3}\s*MP(?:\s+[A-Za-z0-9\-\s]{2,25})?)\b`)
	wifiSpecRe    = regexp.MustCompile(`(?i)\b(Wi-Fi\s*[67](?:E)?)\b`)
	batterySpecRe = regexp.MustCompile(`(?i)\b(\d{4,5}\s*mAh|up\s+to\s+\d{1,2}\s+hours)\b`)
)

// ResolutionResult holds verified product models and formatted comparison metadata.
type ResolutionResult struct {
	Products          []models.ProductIntelligenceRecord
	SpecsComparison   string
	ProductDataStatus string // "verified", "cached", "none"
}

var (
	modelNumRegex   = regexp.MustCompile(`\b(\d+)\b`)
	modelTokenRegex = regexp.MustCompile(`(?i)\b([a-z]{0,4}\d+[a-z]{0,4})\b`)
)

// extractModelTokens extracts normalized alphanumeric model tokens (e.g., s25, xm5, m3, 16, qc45)
func extractModelTokens(s string) []string {
	var tokens []string
	matches := modelTokenRegex.FindAllString(s, -1)
	for _, m := range matches {
		cleaned := strings.ToLower(strings.TrimSpace(m))
		if len(cleaned) > 0 {
			tokens = append(tokens, cleaned)
		}
	}
	return tokens
}

// findBestCatalogMatch locates the most exact catalog record for a given target entity.
func findBestCatalogMatch(target string, catalog []models.ProductIntelligenceRecord, budgetMax float64) *models.ProductIntelligenceRecord {
	targetLower := strings.ToLower(strings.TrimSpace(target))
	if targetLower == "" {
		return nil
	}

	var bestMatch *models.ProductIntelligenceRecord
	bestScore := 0.0

	targetTokens := extractModelTokens(targetLower)

	for i := range catalog {
		p := &catalog[i]
		score := 0.0
		prodNameLower := strings.ToLower(p.Name)
		prodIDLower := strings.ToLower(p.ID)

		// 0. Budget filter: If user specified budgetMax, reject items exceeding it
		if budgetMax > 0 && p.BenchmarkPrice > budgetMax {
			continue
		}

		// 1. Check for negative qualifier exclusion (e.g., Ultra requested vs non-Ultra)
		wantsUltra := strings.Contains(targetLower, "ultra")
		isUltra := strings.Contains(prodIDLower, "ultra") || strings.Contains(prodNameLower, "ultra")
		if wantsUltra != isUltra {
			continue
		}

		wantsPro := strings.Contains(targetLower, "pro")
		isPro := strings.Contains(prodIDLower, "pro") || strings.Contains(prodNameLower, "pro")
		if wantsPro != isPro {
			continue
		}

		wantsPlus := strings.Contains(targetLower, "plus") || strings.Contains(targetLower, "+")
		isPlus := strings.Contains(prodIDLower, "plus") || strings.Contains(prodNameLower, "plus")
		if wantsPlus != isPlus {
			continue
		}

		wantsMax := strings.Contains(targetLower, "max")
		isMax := strings.Contains(prodIDLower, "max") || strings.Contains(prodNameLower, "max")
		if wantsMax != isMax {
			continue
		}

		// 2. Strict generation and model identifier matching (e.g., S25 vs S24, XM5 vs XM4, M3 vs M2, 17 vs 16)
		prodTokens := extractModelTokens(prodIDLower + " " + prodNameLower)
		if len(targetTokens) > 0 && len(prodTokens) > 0 {
			hasOverlap := false
			hasConflict := false
			for _, tt := range targetTokens {
				for _, pt := range prodTokens {
					if tt == pt {
						hasOverlap = true
					} else if len(tt) > 1 && len(pt) > 1 && (tt[0] == pt[0] || (tt[len(tt)-1] == pt[len(pt)-1])) {
						// Conflicting model generation (e.g., s25 vs s24, xm5 vs xm4, m3 vs m2)
						hasConflict = true
					}
				}
			}
			if hasConflict && !hasOverlap {
				continue
			}
			if hasOverlap {
				score += 120
			}
		}

		// 3. Exact brand matching
		brandLower := strings.ToLower(p.Brand)
		if strings.Contains(targetLower, brandLower) {
			score += 40
		}

		// 4. Common exact aliases
		if strings.Contains(targetLower, "qc ultra") && strings.Contains(prodIDLower, "bose-qc-ultra") {
			score += 150
		} else if strings.Contains(targetLower, "xm5") && strings.Contains(prodIDLower, "xm5") {
			score += 150
		} else if strings.Contains(targetLower, "momentum 4") && strings.Contains(prodIDLower, "momentum-4") {
			score += 150
		}

		// 5. String containment
		if prodNameLower == targetLower {
			score += 150
		} else if strings.Contains(prodNameLower, targetLower) {
			score += 70
		} else if strings.Contains(targetLower, prodNameLower) {
			score += 70
		}

		// 6. Token overlap
		tokens := strings.Fields(targetLower)
		for _, t := range tokens {
			if len(t) > 1 {
				if strings.Contains(prodNameLower, t) {
					score += 15
				}
			}
		}

		if score > bestScore {
			bestScore = score
			bestMatch = p
		}
	}

	if bestScore >= 50 {
		return bestMatch
	}
	return nil
}

// ResolveProducts matches query entities strictly against verified product data.
func ResolveProducts(uq UnderstoodQuery) ResolutionResult {
	// Merge seed catalog and database records into a single catalog map
	catalogMap := make(map[string]models.ProductIntelligenceRecord)
	for _, p := range models.VerifiedProductCatalog {
		catalogMap[p.ID] = p
	}

	if database.GormDB != nil {
		var sqlRecords []models.ProductRecordSQL
		if err := database.GormDB.Find(&sqlRecords).Error; err == nil && len(sqlRecords) > 0 {
			for _, r := range sqlRecords {
				rec := r.ToRecord()
				catalogMap[rec.ID] = rec // Merge database records without discarding seed catalog
			}
		}
	}

	now := time.Now()
	dynamicCatalogMu.RLock()
	for id, entry := range dynamicProductCache {
		if now.Before(entry.expiresAt) {
			catalogMap[id] = entry.record
		}
	}
	dynamicCatalogMu.RUnlock()

	catalog := make([]models.ProductIntelligenceRecord, 0, len(catalogMap))
	for _, p := range catalogMap {
		catalog = append(catalog, p)
	}

	var matched []models.ProductIntelligenceRecord
	seenIDs := make(map[string]bool)

	if uq.IsComparison && len(uq.ComparisonTargets) > 0 {
		for _, target := range uq.ComparisonTargets {
			match := findBestCatalogMatch(target, catalog, uq.BudgetMax)
			if match != nil && !seenIDs[match.ID] {
				seenIDs[match.ID] = true
				matched = append(matched, *match)
			}
		}
	} else if uq.IsCommercial {
		// Single product match
		match := findBestCatalogMatch(uq.OriginalQuery, catalog, uq.BudgetMax)
		if match != nil {
			matched = append(matched, *match)
		} else if uq.BudgetMax > 0 && uq.Category != "" {
			// Budget-based catalog retrieval
			catLower := strings.ToLower(uq.Category)
			for _, p := range catalog {
				if strings.Contains(strings.ToLower(p.Category), catLower) && p.BenchmarkPrice <= uq.BudgetMax {
					if !seenIDs[p.ID] {
						seenIDs[p.ID] = true
						matched = append(matched, p)
					}
					if len(matched) >= 3 {
						break
					}
				}
			}
		}
	}

	// Strictly enforce budget constraints on EVERY returned product
	if uq.BudgetMax > 0 || uq.BudgetMin > 0 {
		var budgetCompliant []models.ProductIntelligenceRecord
		for _, p := range matched {
			if uq.BudgetMax > 0 && p.BenchmarkPrice > uq.BudgetMax {
				continue
			}
			if uq.BudgetMin > 0 && p.BenchmarkPrice < uq.BudgetMin {
				continue
			}
			budgetCompliant = append(budgetCompliant, p)
		}

		// If matched items exceeded budget, fallback to budget-compliant alternatives in category
		if len(budgetCompliant) == 0 && uq.BudgetMax > 0 && uq.Category != "" {
			catLower := strings.ToLower(uq.Category)
			for _, p := range catalog {
				if strings.Contains(strings.ToLower(p.Category), catLower) {
					if (uq.BudgetMax == 0 || p.BenchmarkPrice <= uq.BudgetMax) &&
						(uq.BudgetMin == 0 || p.BenchmarkPrice >= uq.BudgetMin) {
						if !seenIDs[p.ID] {
							seenIDs[p.ID] = true
							budgetCompliant = append(budgetCompliant, p)
						}
						if len(budgetCompliant) >= 3 {
							break
						}
					}
				}
			}
		}
		matched = budgetCompliant
	}

	res := ResolutionResult{
		Products:          matched,
		ProductDataStatus: "none",
	}

	if len(matched) > 0 {
		res.ProductDataStatus = "verified"
		res.SpecsComparison = buildSpecsComparisonTable(matched)
	}

	return res
}

// EnrichProductsFromSearchEvidence synthesizes and caches evidence-backed product records
// from retrieved web sources for any target entities that are not in the static catalog,
// provided the sources contain explicit release or announcement evidence.
func EnrichProductsFromSearchEvidence(uq UnderstoodQuery, res ResolutionResult, sr SearchResult) ResolutionResult {
	if !uq.IsCommercial || len(sr.Sources) == 0 {
		return res
	}

	targets := uq.ComparisonTargets
	if len(targets) == 0 && strings.TrimSpace(uq.NormalizedQuery) != "" {
		targets = []string{uq.NormalizedQuery}
	}
	if len(targets) == 0 {
		return res
	}

	updated := false
	for i, rawTarget := range targets {
		target := strings.TrimSpace(rawTarget)
		if i == 1 && len(targets) >= 2 {
			target = expandShorthandTarget(targets[0], target)
		}
		if findBestCatalogMatch(target, res.Products, uq.BudgetMax) != nil {
			continue
		}

		_, state := classifyEntityFromSources(target, sr.Sources, false)
		if state != ReleaseStateReleased && state != ReleaseStateAnnounced {
			continue
		}

		rec, ok := synthesizeRecordFromSources(target, uq.Category, state, sr.Sources)
		if !ok {
			continue
		}

		dynamicCatalogMu.Lock()
		dynamicProductCache[rec.ID] = cachedDynamicProduct{
			record:    rec,
			expiresAt: time.Now().Add(dynamicProductTTL),
		}
		dynamicCatalogMu.Unlock()

		res.Products = append(res.Products, rec)
		updated = true
	}

	if updated && len(res.Products) > 0 {
		if res.ProductDataStatus == "none" {
			res.ProductDataStatus = "cached"
		}
		res.SpecsComparison = buildSpecsComparisonTable(res.Products)
	}
	return res
}

func synthesizeRecordFromSources(target, category string, state ProductReleaseState, sources []models.Source) (models.ProductIntelligenceRecord, bool) {
	targetLower := strings.ToLower(strings.TrimSpace(target))
	modelTokens := extractModelTokens(targetLower)
	wordTokens := strings.Fields(targetLower)

	var matchedSources []models.Source
	var combinedBuilder strings.Builder
	for _, src := range sources {
		textLower := strings.ToLower(src.Title + " " + src.Snippet + " " + src.URL)
		if sourceMentionsEntity(textLower, targetLower, modelTokens, wordTokens) {
			matchedSources = append(matchedSources, src)
			combinedBuilder.WriteString(src.Title)
			combinedBuilder.WriteString(". ")
			combinedBuilder.WriteString(src.Snippet)
			combinedBuilder.WriteString(" ")
		}
	}
	if len(matchedSources) == 0 {
		return models.ProductIntelligenceRecord{}, false
	}

	combined := combinedBuilder.String()
	primarySrc := matchedSources[0]

	var specs []models.SpecificationItem
	addedFeatures := make(map[string]bool)
	addSpec := func(feature, value, cat string) {
		val := strings.TrimSpace(value)
		key := strings.ToLower(feature)
		if val == "" || addedFeatures[key] {
			return
		}
		addedFeatures[key] = true
		specs = append(specs, models.SpecificationItem{
			Feature:     feature,
			Value:       val,
			Category:    cat,
			EvidenceURL: primarySrc.URL,
			SourceTitle: primarySrc.Title,
		})
	}

	addSpec("Release Status", string(state), "General")

	// 1. Parse structured "Official technical specifications: Key: Val; Key: Val" blocks if present
	if idx := strings.Index(combined, "Official technical specifications:"); idx >= 0 {
		specBlock := combined[idx+len("Official technical specifications:"):]
		for _, entry := range strings.Split(specBlock, ";") {
			colonIdx := strings.Index(entry, ":")
			if colonIdx <= 0 {
				continue
			}
			k := strings.TrimSpace(entry[:colonIdx])
			v := strings.TrimSpace(entry[colonIdx+1:])
			if idxDot := strings.Index(v, " Official technical specifications"); idxDot > 0 {
				v = strings.TrimSpace(v[:idxDot])
			}
			switch strings.ToLower(k) {
			case "released":
				addSpec("Release Date", v, "General")
			case "processor":
				addSpec("Processor", v, "Performance")
			case "display":
				addSpec("Display", v, "Display")
			case "ram":
				addSpec("RAM & Memory", v, "Performance")
			case "storage":
				addSpec("Storage", v, "Performance")
			case "rear camera":
				addSpec("Camera System", v, "Camera")
			case "battery":
				addSpec("Battery Life", v, "Battery")
			case "connectivity":
				addSpec("Connectivity", v, "Connectivity")
			case "os":
				addSpec("OS & Support", v, "Software")
			}
		}
	}

	// 2. Regex fallback for unstructured snippets
	if m := chipSpecRe.FindString(combined); m != "" {
		addSpec("Processor", m, "Performance")
	}
	if m := displaySpecRe.FindString(combined); m != "" {
		addSpec("Display", m, "Display")
	}
	if m := refreshSpecRe.FindString(combined); m != "" {
		addSpec("Refresh Rate", m, "Display")
	}
	if m := cameraSpecRe.FindString(combined); m != "" {
		addSpec("Camera System", m, "Camera")
	}
	if m := wifiSpecRe.FindString(combined); m != "" {
		addSpec("Connectivity", m, "Connectivity")
	}
	if m := batterySpecRe.FindString(combined); m != "" {
		addSpec("Battery Life", m, "Battery")
	}

	var refs []models.SourceReference
	for _, s := range matchedSources {
		refs = append(refs, models.SourceReference{
			Title:            s.Title,
			URL:              s.URL,
			Domain:           s.Domain,
			VerificationType: "Live Web Evidence",
			VerifiedAt:       time.Now().UTC().Format("2006-01-02"),
		})
	}

	slug := regexp.MustCompile(`[^a-z0-9]+`).ReplaceAllString(targetLower, "-")
	slug = strings.Trim(slug, "-")
	cat := category
	if cat == "" {
		cat = "Consumer Electronics"
	}

	return models.ProductIntelligenceRecord{
		ID:                 "dyn-" + slug,
		Name:               NormalizeConsumerQuery(target),
		Category:           cat,
		PriceLabel:         "Check Verified Retailers",
		VerificationStatus: "Web Evidence Verified (" + string(state) + ")",
		Overview:           primarySrc.Snippet,
		Specifications:     specs,
		SourceLinks:        refs,
		VerifiedAt:         time.Now().UTC().Format("2006-01-02"),
	}, true
}

func buildSpecsComparisonTable(products []models.ProductIntelligenceRecord) string {
	if len(products) == 0 {
		return ""
	}

	var sb strings.Builder
	sb.WriteString("\nVERIFIED PRODUCT SPECIFICATION MATRIX:\n")

	// Header
	sb.WriteString("| Feature | ")
	for _, p := range products {
		sb.WriteString(fmt.Sprintf("%s | ", p.Name))
	}
	sb.WriteString("\n|---|")
	for range products {
		sb.WriteString("---|")
	}
	sb.WriteString("\n")

	cat := strings.ToLower(products[0].Category)
	var featureKeys []string
	if strings.Contains(cat, "phone") || strings.Contains(cat, "smartphone") {
		featureKeys = []string{"Display", "Refresh Rate", "Processor", "Camera System", "Battery Life", "OS & Support"}
	} else if strings.Contains(cat, "headphone") || strings.Contains(cat, "audio") || strings.Contains(cat, "earbuds") {
		featureKeys = []string{"ANC Quality", "Driver Size", "Battery Life", "Fast Charging", "Bluetooth & Codecs", "Weight & Design"}
	} else if strings.Contains(cat, "laptop") || strings.Contains(cat, "computer") {
		featureKeys = []string{"Processor", "RAM & Memory", "Storage", "Display", "Graphics", "Battery Endurance", "Operating System"}
	} else if strings.Contains(cat, "food") || strings.Contains(cat, "grocery") {
		featureKeys = []string{"Ingredients", "Nutritional Value", "Dietary Profile", "Certifications", "Shelf Life"}
	} else {
		// Union of actual specs across products
		seen := make(map[string]bool)
		for _, p := range products {
			for _, s := range p.Specifications {
				if !seen[s.Feature] {
					seen[s.Feature] = true
					featureKeys = append(featureKeys, s.Feature)
				}
			}
		}
	}

	// Include any additional verified specification features present on the products (e.g. Release Status, Connectivity)
	existingKeys := make(map[string]bool, len(featureKeys))
	for _, fk := range featureKeys {
		existingKeys[strings.ToLower(fk)] = true
	}
	for _, p := range products {
		for _, s := range p.Specifications {
			kLower := strings.ToLower(s.Feature)
			if !existingKeys[kLower] {
				existingKeys[kLower] = true
				featureKeys = append(featureKeys, s.Feature)
			}
		}
	}

	for _, fk := range featureKeys {
		sb.WriteString(fmt.Sprintf("| %s | ", fk))
		for _, p := range products {
			val := "Unavailable / Not specified"
			for _, s := range p.Specifications {
				if strings.EqualFold(s.Feature, fk) || strings.Contains(strings.ToLower(s.Feature), strings.ToLower(fk)) {
					val = s.Value
					break
				}
			}
			sb.WriteString(fmt.Sprintf("%s | ", val))
		}
		sb.WriteString("\n")
	}

	// Benchmark Price Row
	sb.WriteString("| Benchmark MSRP | ")
	for _, p := range products {
		if p.BenchmarkPrice > 0 {
			sb.WriteString(fmt.Sprintf("₹%0.0f | ", p.BenchmarkPrice))
		} else {
			sb.WriteString("Unlisted | ")
		}
	}
	sb.WriteString("\n")

	// Pros Row
	sb.WriteString("\nKEY PROS:\n")
	for _, p := range products {
		sb.WriteString(fmt.Sprintf("**%s**:\n", p.Name))
		for _, pro := range p.Pros {
			sb.WriteString(fmt.Sprintf("- %s\n", pro))
		}
	}

	return sb.String()
}
