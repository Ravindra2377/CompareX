package intelligence

import (
	"fmt"
	"regexp"
	"strings"

	"comparez/database"
	"comparez/models"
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
