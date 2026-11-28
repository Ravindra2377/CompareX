package models

import (
	"encoding/json"
	"time"
)

// SpecificationItem represents a structured technical specification feature and its verified value.
type SpecificationItem struct {
	Feature     string `json:"feature"`
	Value       string `json:"value"`
	Category    string `json:"category,omitempty"`
	EvidenceURL string `json:"evidence_url,omitempty"`
	SourceTitle string `json:"source_title,omitempty"`
}

// SourceReference points to verified manufacturer documentation or benchmark registries.
type SourceReference struct {
	Title            string `json:"title"`
	URL              string `json:"url"`
	Domain           string `json:"domain"`
	VerificationType string `json:"verification_type"`
	VerifiedAt       string `json:"verified_at"`
}

// ProductIntelligenceRecord holds comprehensive verified intelligence for an exact product model.
type ProductIntelligenceRecord struct {
	ID                 string              `json:"id"`
	Name               string              `json:"name"`
	Brand              string              `json:"brand"`
	Category           string              `json:"category"`
	ImageURL           string              `json:"image_url"`
	BenchmarkPrice     float64             `json:"benchmark_price"`
	PriceLabel         string              `json:"price_label"`
	VerificationStatus string              `json:"verification_status"`
	Overview           string              `json:"overview"`
	Specifications     []SpecificationItem `json:"specifications"`
	Pros               []string            `json:"pros"`
	Cons               []string            `json:"cons"`
	SuitableUseCases   []string            `json:"suitable_use_cases"`
	Alternatives       []string            `json:"alternatives"`
	SourceLinks        []SourceReference   `json:"source_links"`
	ScoreRatings       map[string]float64  `json:"score_ratings"` // Dimension -> Score (0-10)
	VerifiedAt         string              `json:"verified_at"`
}

// ProductRecordSQL represents cached verified product intelligence records in PostgreSQL.
type ProductRecordSQL struct {
	ID                 string    `gorm:"primaryKey;size:128" json:"id"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`
	Name               string    `gorm:"size:255;not null;index" json:"name"`
	Brand              string    `gorm:"size:128;index" json:"brand"`
	Category           string    `gorm:"size:128;index" json:"category"`
	ImageURL           string    `gorm:"size:1024" json:"image_url"`
	BenchmarkPrice     float64   `gorm:"index" json:"benchmark_price"`
	PriceLabel         string    `gorm:"size:128" json:"price_label"`
	VerificationStatus string    `gorm:"size:128" json:"verification_status"`
	Overview           string    `gorm:"type:text" json:"overview"`
	SpecsJSON          string    `gorm:"type:text" json:"specs_json"`
	ProsJSON           string    `gorm:"type:text" json:"pros_json"`
	ConsJSON           string    `gorm:"type:text" json:"cons_json"`
	UseCasesJSON       string    `gorm:"type:text" json:"use_cases_json"`
	AlternativesJSON   string    `gorm:"type:text" json:"alternatives_json"`
	SourcesJSON        string    `gorm:"type:text" json:"sources_json"`
	ScoresJSON         string    `gorm:"type:text" json:"scores_json"`
	VerifiedAt         string    `gorm:"size:64" json:"verified_at"`
}

// ToRecord converts a database-backed ProductRecordSQL into a ProductIntelligenceRecord.
func (p *ProductRecordSQL) ToRecord() ProductIntelligenceRecord {
	var specs []SpecificationItem
	_ = json.Unmarshal([]byte(p.SpecsJSON), &specs)

	var pros []string
	_ = json.Unmarshal([]byte(p.ProsJSON), &pros)

	var cons []string
	_ = json.Unmarshal([]byte(p.ConsJSON), &cons)

	var useCases []string
	_ = json.Unmarshal([]byte(p.UseCasesJSON), &useCases)

	var alts []string
	_ = json.Unmarshal([]byte(p.AlternativesJSON), &alts)

	var sources []SourceReference
	_ = json.Unmarshal([]byte(p.SourcesJSON), &sources)

	var scores map[string]float64
	_ = json.Unmarshal([]byte(p.ScoresJSON), &scores)

	return ProductIntelligenceRecord{
		ID:                 p.ID,
		Name:               p.Name,
		Brand:              p.Brand,
		Category:           p.Category,
		ImageURL:           p.ImageURL,
		BenchmarkPrice:     p.BenchmarkPrice,
		PriceLabel:         p.PriceLabel,
		VerificationStatus: p.VerificationStatus,
		Overview:           p.Overview,
		Specifications:     specs,
		Pros:               pros,
		Cons:               cons,
		SuitableUseCases:   useCases,
		Alternatives:       alts,
		SourceLinks:        sources,
		ScoreRatings:       scores,
		VerifiedAt:         p.VerifiedAt,
	}
}

// FromProductRecord converts a ProductIntelligenceRecord into a ProductRecordSQL.
func FromProductRecord(r ProductIntelligenceRecord) ProductRecordSQL {
	specsBytes, _ := json.Marshal(r.Specifications)
	prosBytes, _ := json.Marshal(r.Pros)
	consBytes, _ := json.Marshal(r.Cons)
	useCasesBytes, _ := json.Marshal(r.SuitableUseCases)
	altsBytes, _ := json.Marshal(r.Alternatives)
	sourcesBytes, _ := json.Marshal(r.SourceLinks)
	scoresBytes, _ := json.Marshal(r.ScoreRatings)

	return ProductRecordSQL{
		ID:                 r.ID,
		Name:               r.Name,
		Brand:              r.Brand,
		Category:           r.Category,
		ImageURL:           r.ImageURL,
		BenchmarkPrice:     r.BenchmarkPrice,
		PriceLabel:         r.PriceLabel,
		VerificationStatus: r.VerificationStatus,
		Overview:           r.Overview,
		SpecsJSON:          string(specsBytes),
		ProsJSON:           string(prosBytes),
		ConsJSON:           string(consBytes),
		UseCasesJSON:       string(useCasesBytes),
		AlternativesJSON:   string(altsBytes),
		SourcesJSON:        string(sourcesBytes),
		ScoresJSON:         string(scoresBytes),
		VerifiedAt:         r.VerifiedAt,
	}
}

// ProductDiscoveryRequest specifies multi-criteria filters for dynamic product finding.
type ProductDiscoveryRequest struct {
	Query         string   `json:"query"`
	Category      string   `json:"category"`
	BudgetMin     float64  `json:"budget_min"`
	BudgetMax     float64  `json:"budget_max"`
	IntendedUsage string   `json:"intended_usage"`
	Brand         string   `json:"brand"`
	Specs         []string `json:"specs"`
}

// ProductComparisonRequest represents request to compare 2-4 products dynamically.
type ProductComparisonRequest struct {
	Category   string   `json:"category"`
	ProductIDs []string `json:"product_ids"`
	Query      string   `json:"query,omitempty"`
}

// ComparisonAttributeRow is an attribute row in a multi-product comparison matrix.
type ComparisonAttributeRow struct {
	Feature       string            `json:"feature"`
	Category      string            `json:"category,omitempty"`
	Values        map[string]string `json:"values"` // product ID -> spec value
	WinnerProduct string            `json:"winner_product,omitempty"`
}

// ProductComparisonMatrix holds full side-by-side data for 2-4 products.
type ProductComparisonMatrix struct {
	Category      string                      `json:"category"`
	Products      []ProductIntelligenceRecord `json:"products"`
	Attributes    []ComparisonAttributeRow    `json:"attributes"`
	Verdict       string                      `json:"verdict"`
	BestValueID   string                      `json:"best_value_id,omitempty"`
	BestOverallID string                      `json:"best_overall_id,omitempty"`
}

// RecommendationWeightsRequest accepts user preference weights for personalized scoring.
type RecommendationWeightsRequest struct {
	Category   string             `json:"category"`
	ProductIDs []string           `json:"product_ids,omitempty"`
	Weights    map[string]float64 `json:"weights"` // e.g. "battery": 40, "performance": 35, "comfort": 25
}

// RankedRecommendationItem represents a product ranked by weighted user preferences.
type RankedRecommendationItem struct {
	Product        ProductIntelligenceRecord `json:"product"`
	OverallScore   float64                   `json:"overall_score"` // 0.0 - 10.0 scale
	ScoreBreakdown map[string]float64        `json:"score_breakdown"`
	FitVerdict     string                    `json:"fit_verdict"`
}

// RecommendationResponse returns personalized ranked recommendations.
type RecommendationResponse struct {
	Category       string                     `json:"category"`
	RankedProducts []RankedRecommendationItem `json:"ranked_products"`
	Explanation    string                     `json:"explanation"`
}
