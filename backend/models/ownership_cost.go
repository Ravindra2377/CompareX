package models

// OwnershipCostCategory defines supported V10.7 True Cost Intelligence categories.
type OwnershipCostCategory string

const (
	CostCategoryAirConditioner OwnershipCostCategory = "air_conditioner"
	CostCategorySmartphone     OwnershipCostCategory = "smartphone"
)

// OwnershipProductInput holds the user-supplied or explicitly labelled assumption inputs
// for a single product's true ownership cost calculation.
type OwnershipProductInput struct {
	ID                     string  `json:"id,omitempty"`
	Name                   string  `json:"name"`
	Brand                  string  `json:"brand,omitempty"`
	Variant                string  `json:"variant,omitempty"`
	PurchasePrice          float64 `json:"purchase_price"`
	// Air conditioner parameters
	AnnualKwh              float64 `json:"annual_kwh,omitempty"`
	DailyUsageHours        float64 `json:"daily_usage_hours,omitempty"`
	UsageMonthsPerYear     float64 `json:"usage_months_per_year,omitempty"`
	PowerWatts             float64 `json:"power_watts,omitempty"`
	ElectricityRatePerKwh  float64 `json:"electricity_rate_per_kwh,omitempty"`
	InstallationCost       *float64 `json:"installation_cost,omitempty"`
	AnnualMaintenanceCost  *float64 `json:"annual_maintenance_cost,omitempty"`
	// Smartphone parameters
	BatteryReplacementCost *float64 `json:"battery_replacement_cost,omitempty"`
	AccessoriesCost        *float64 `json:"accessories_cost,omitempty"`
	EstimatedResaleValue   *float64 `json:"estimated_resale_value,omitempty"`
	// Shared parameters
	ExpectedRepairCost     *float64 `json:"expected_repair_cost,omitempty"`
}

// OwnershipCostRequest evaluates 1 or 2 products over a specified ownership period.
type OwnershipCostRequest struct {
	Category              OwnershipCostCategory   `json:"category"`
	OwnershipYears        int                     `json:"ownership_years"`
	ElectricityRatePerKwh float64                 `json:"electricity_rate_per_kwh,omitempty"`
	Products              []OwnershipProductInput `json:"products"`
}

// CostLineItem represents a single transparent line item in the total cost of ownership.
type CostLineItem struct {
	Key        string  `json:"key"`
	Label      string  `json:"label"`
	Amount     float64 `json:"amount"`      // Positive for cost, negative for resale credit
	IsCredit   bool    `json:"is_credit,omitempty"`
	IsEstimate bool    `json:"is_estimate"` // True when derived from an editable default assumption
	Basis      string  `json:"basis"`       // Human-readable formula or source basis
}

// OwnershipCostEstimate is the deterministic ownership cost result for a single product.
type OwnershipCostEstimate struct {
	ID            string         `json:"id,omitempty"`
	Name          string         `json:"name"`
	Brand         string         `json:"brand,omitempty"`
	Variant       string         `json:"variant,omitempty"`
	Category      string         `json:"category"`
	PurchasePrice float64        `json:"purchase_price"`
	GrossCost     float64        `json:"gross_cost"`
	ResaleCredit  float64        `json:"resale_credit"`
	TotalCost     float64        `json:"total_cost"`
	AnnualCost    float64        `json:"annual_cost"`
	MonthlyCost   float64        `json:"monthly_cost"`
	Breakdown     []CostLineItem `json:"breakdown"`
	Assumptions   []string       `json:"assumptions"`
	MissingInputs []string       `json:"missing_inputs,omitempty"`
}

// OwnershipCostComparison is the complete response for V10.7 True Cost Intelligence.
type OwnershipCostComparison struct {
	Category            OwnershipCostCategory   `json:"category"`
	OwnershipYears      int                     `json:"ownership_years"`
	Currency            string                  `json:"currency"`
	Estimates           []OwnershipCostEstimate `json:"estimates"`
	RecommendedIndex    int                     `json:"recommended_index"` // -1 if tie or insufficient inputs
	RecommendedName     string                  `json:"recommended_name,omitempty"`
	EstimatedSavings    float64                 `json:"estimated_savings"`
	UpfrontDifference   float64                 `json:"upfront_difference"`
	PaybackYears        *float64                `json:"payback_years,omitempty"`
	Summary             string                  `json:"summary"`
	Disclaimer          string                  `json:"disclaimer"`
	Assumptions         []string                `json:"assumptions"`
	MissingInputs       []string                `json:"missing_inputs,omitempty"`
	CalculatedAt        string                  `json:"calculated_at"`
}

// TrueCostPreset provides an editable starter comparison for AC or Smartphone ownership cost.
type TrueCostPreset struct {
	ID          string               `json:"id"`
	Title       string               `json:"title"`
	Subtitle    string               `json:"subtitle"`
	Category    OwnershipCostCategory `json:"category"`
	Request     OwnershipCostRequest `json:"request"`
	Calculation OwnershipCostComparison `json:"calculation"`
}
