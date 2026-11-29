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
	modelNumRegex = regexp.MustCompile(`\b(\d+)\b`)
)

// findBestCatalogMatch locates the most exact catalog record for a given target entity.
func findBestCatalogMatch(target string, catalog []models.ProductIntelligenceRecord) *models.ProductIntelligenceRecord {
	targetLower := strings.ToLower(strings.TrimSpace(target))
	if targetLower == "" {
		return nil
	}

	var bestMatch *models.ProductIntelligenceRecord
	bestScore := 0.0

	targetNums := modelNumRegex.FindAllString(targetLower, -1)

	for i := range catalog {
		p := &catalog[i]
		score := 0.0
		prodNameLower := strings.ToLower(p.Name)
		prodIDLower := strings.ToLower(p.ID)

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

		// 2. Strict generation / model number matching:
		// If user specified an explicit numeric generation (e.g. "17", "15", "24"), do not match a different generation (e.g. "16", "25").
		prodNums := modelNumRegex.FindAllString(prodIDLower, -1)
		if len(targetNums) > 0 && len(prodNums) > 0 {
			hasOverlap := false
			for _, tn := range targetNums {
				for _, pn := range prodNums {
					if tn == pn {
						hasOverlap = true
						break
					}
				}
			}
			if !hasOverlap {
				// Different explicit generation number -> reject match
				continue
			}
			score += 100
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
	catalog := models.VerifiedProductCatalog

	// If database is available, hydrate from DB cache if present
	if database.GormDB != nil {
		var sqlRecords []models.ProductRecordSQL
		if err := database.GormDB.Find(&sqlRecords).Error; err == nil && len(sqlRecords) > 0 {
			var dbRecords []models.ProductIntelligenceRecord
			for _, r := range sqlRecords {
				dbRecords = append(dbRecords, r.ToRecord())
			}
			if len(dbRecords) > len(catalog) {
				catalog = dbRecords
			}
		}
	}

	var matched []models.ProductIntelligenceRecord
	seenIDs := make(map[string]bool)

	if uq.IsComparison && len(uq.ComparisonTargets) > 0 {
		for _, target := range uq.ComparisonTargets {
			match := findBestCatalogMatch(target, catalog)
			if match != nil && !seenIDs[match.ID] {
				seenIDs[match.ID] = true
				matched = append(matched, *match)
			}
		}
	} else if uq.IsCommercial {
		// Single product match
		match := findBestCatalogMatch(uq.OriginalQuery, catalog)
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
