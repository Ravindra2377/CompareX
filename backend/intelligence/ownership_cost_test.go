package intelligence

import (
	"testing"

	"comparez/models"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCompareOwnershipCosts_AirConditioner_3StarVs5Star(t *testing.T) {
	req := models.OwnershipCostRequest{
		Category:              models.CostCategoryAirConditioner,
		OwnershipYears:        5,
		ElectricityRatePerKwh: 8,
		Products: []models.OwnershipProductInput{
			{
				Name:                  "AC A — 3 Star",
				PurchasePrice:         30000,
				AnnualKwh:             1000,
				InstallationCost:      ptrFloat(2000),
				AnnualMaintenanceCost: ptrFloat(1000),
			},
			{
				Name:                  "AC B — 5 Star",
				PurchasePrice:         38000,
				AnnualKwh:             700,
				InstallationCost:      ptrFloat(2000),
				AnnualMaintenanceCost: ptrFloat(1000),
			},
		},
	}

	comp, err := CompareOwnershipCosts(req)
	require.NoError(t, err)
	assert.Equal(t, models.CostCategoryAirConditioner, comp.Category)
	assert.Equal(t, 5, comp.OwnershipYears)
	require.Len(t, comp.Estimates, 2)

	// AC A: 30,000 + 40,000 + 2,000 + 5,000 = 77,000
	assert.Equal(t, 77000.0, comp.Estimates[0].TotalCost)
	// AC B: 38,000 + 28,000 + 2,000 + 5,000 = 73,000
	assert.Equal(t, 73000.0, comp.Estimates[1].TotalCost)

	assert.Equal(t, 1, comp.RecommendedIndex)
	assert.Equal(t, "AC B — 5 Star", comp.RecommendedName)
	assert.Equal(t, 4000.0, comp.EstimatedSavings)
	assert.Equal(t, 8000.0, comp.UpfrontDifference)
	require.NotNil(t, comp.PaybackYears)
	assert.InDelta(t, 3.33, *comp.PaybackYears, 0.02)
	assert.Empty(t, comp.MissingInputs)
}

func TestCompareOwnershipCosts_Smartphone_NetCostWithResale(t *testing.T) {
	req := models.OwnershipCostRequest{
		Category:       models.CostCategorySmartphone,
		OwnershipYears: 4,
		Products: []models.OwnershipProductInput{
			{
				Name:                   "Mid-Range Phone",
				PurchasePrice:          35000,
				BatteryReplacementCost: ptrFloat(3500),
				ExpectedRepairCost:     ptrFloat(3000),
				AccessoriesCost:        ptrFloat(2000),
				EstimatedResaleValue:   ptrFloat(6000),
			},
			{
				Name:                   "Flagship Phone",
				PurchasePrice:          79900,
				BatteryReplacementCost: ptrFloat(8500),
				ExpectedRepairCost:     ptrFloat(5000),
				AccessoriesCost:        ptrFloat(3500),
				EstimatedResaleValue:   ptrFloat(28000),
			},
		},
	}

	comp, err := CompareOwnershipCosts(req)
	require.NoError(t, err)
	require.Len(t, comp.Estimates, 2)

	// Mid-Range: 35,000 + 3,500 + 3,000 + 2,000 - 6,000 = 37,500
	assert.Equal(t, 37500.0, comp.Estimates[0].TotalCost)
	assert.Equal(t, 6000.0, comp.Estimates[0].ResaleCredit)

	// Flagship: 79,900 + 8,500 + 5,000 + 3,500 - 28,000 = 68,900
	assert.Equal(t, 68900.0, comp.Estimates[1].TotalCost)
	assert.Equal(t, 28000.0, comp.Estimates[1].ResaleCredit)

	assert.Equal(t, 0, comp.RecommendedIndex)
	assert.Equal(t, 31400.0, comp.EstimatedSavings)
}

func TestCompareOwnershipCosts_FlagsMissingInputsWithoutFabricatingWinner(t *testing.T) {
	req := models.OwnershipCostRequest{
		Category:       models.CostCategoryAirConditioner,
		OwnershipYears: 5,
		Products: []models.OwnershipProductInput{
			{
				Name:          "Unknown AC",
				PurchasePrice: 0,
			},
		},
	}

	comp, err := CompareOwnershipCosts(req)
	require.NoError(t, err)
	assert.Equal(t, -1, comp.RecommendedIndex)
	assert.NotEmpty(t, comp.MissingInputs)
}

func TestCompareOwnershipCosts_RejectsUnsupportedCategory(t *testing.T) {
	_, err := CompareOwnershipCosts(models.OwnershipCostRequest{
		Category: "printers",
		Products: []models.OwnershipProductInput{{Name: "Printer A", PurchasePrice: 12000}},
	})
	assert.Error(t, err)
}

func TestDefaultTrueCostPresets_ValidDeterministicOutput(t *testing.T) {
	presets := DefaultTrueCostPresets()
	require.Len(t, presets, 2)
	assert.Equal(t, models.CostCategoryAirConditioner, presets[0].Category)
	assert.Equal(t, 4000.0, presets[0].Calculation.EstimatedSavings)
	assert.Equal(t, models.CostCategorySmartphone, presets[1].Category)
	assert.Greater(t, presets[1].Calculation.EstimatedSavings, 0.0)

	// V10.7.1 regression: overriding global electricity tariff on the preset MUST recalculate electricity costs
	overrideReq := presets[0].Request
	overrideReq.ElectricityRatePerKwh = 12
	overridden, err := CompareOwnershipCosts(overrideReq)
	require.NoError(t, err)
	// AC A: 30,000 + (1000*12*5 = 60,000) + 2,000 + 5,000 = 97,000
	assert.Equal(t, 97000.0, overridden.Estimates[0].TotalCost)
	// AC B: 38,000 + (700*12*5 = 42,000) + 2,000 + 5,000 = 87,000
	assert.Equal(t, 87000.0, overridden.Estimates[1].TotalCost)
	assert.Equal(t, 10000.0, overridden.EstimatedSavings)
}
