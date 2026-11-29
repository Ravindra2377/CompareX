package intelligence

import (
	"fmt"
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

// findBestCatalogMatch locates the most exact catalog record for a given target entity.
func findBestCatalogMatch(target string, catalog []models.ProductIntelligenceRecord) *models.ProductIntelligenceRecord {
	targetLower := strings.ToLower(strings.TrimSpace(target))
	if targetLower == "" {
		return nil
	}

	var bestMatch *models.ProductIntelligenceRecord
	bestScore := 0.0

	for i := range catalog {
		p := &catalog[i]
		score := 0.0
		prodNameLower := strings.ToLower(p.Name)
		prodIDLower := strings.ToLower(p.ID)

		// 1. Check for negative qualifier exclusion (e.g., Ultra requested vs non-Ultra)
		wantsUltra := strings.Contains(targetLower, "ultra")
		isUltra := strings.Contains(prodIDLower, "ultra") || strings.Contains(prodNameLower, "ultra")
		if wantsUltra != isUltra {
			// Severe penalty if user asked for base model and product is Ultra, or vice versa
			continue
		}

		wantsPro := strings.Contains(targetLower, "pro")
		isPro := strings.Contains(prodIDLower, "pro") || strings.Contains(prodNameLower, "pro")
		if wantsPro != isPro {
			continue
		}

		// 2. Exact aliases
		if strings.Contains(targetLower, "iphone 16") && prodIDLower == "iphone-16" {
			score += 200
		} else if (strings.Contains(targetLower, "s25") || strings.Contains(targetLower, "galaxy s25")) && prodIDLower == "samsung-galaxy-s25" {
			score += 200
		} else if strings.Contains(targetLower, "xm5") && strings.Contains(prodIDLower, "xm5") {
			score += 200
		}

		// 3. String containment
		if prodNameLower == targetLower {
			score += 150
		} else if strings.Contains(prodNameLower, targetLower) {
			score += 80
		} else if strings.Contains(targetLower, prodNameLower) {
			score += 80
		}

		// 4. Token overlap
		tokens := strings.Fields(targetLower)
		for _, t := range tokens {
			if len(t) > 1 {
				if strings.Contains(prodNameLower, t) {
					score += 20
				}
				if strings.Contains(strings.ToLower(p.Brand), t) {
					score += 10
				}
			}
		}

		if score > bestScore {
			bestScore = score
			bestMatch = p
		}
	}

	if bestScore >= 40 {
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

	// Key Feature Rows
	featureKeys := []string{"Display", "Refresh Rate", "Processor", "Camera System", "Battery Life", "OS & Support"}
	for _, fk := range featureKeys {
		sb.WriteString(fmt.Sprintf("| %s | ", fk))
		for _, p := range products {
			val := "Standard"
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
		sb.WriteString(fmt.Sprintf("₹%0.0f | ", p.BenchmarkPrice))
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
