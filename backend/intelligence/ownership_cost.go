package intelligence

import (
	"fmt"
	"math"
	"strings"
	"time"

	"comparez/models"
)

const (
	defaultACYears                = 5
	defaultSmartphoneYears        = 4
	defaultElectricityRateINR     = 8.0
	defaultACInstallationINR      = 2000.0
	defaultACAnnualMaintenanceINR = 1000.0
	defaultSmartphoneBatteryINR   = 6500.0
	defaultSmartphoneRepairINR    = 3500.0
	defaultSmartphoneAccessINR    = 2500.0
)

func roundINR(v float64) float64 {
	return math.Round(v)
}

func roundTwoDecimals(v float64) float64 {
	return math.Round(v*100) / 100
}

// NormalizeCostCategory maps user-supplied category labels to supported V10.7 categories.
func NormalizeCostCategory(raw models.OwnershipCostCategory) (models.OwnershipCostCategory, bool) {
	c := strings.ToLower(strings.TrimSpace(string(raw)))
	switch {
	case c == "air_conditioner" || c == "ac" || c == "acs" || strings.Contains(c, "air conditioner") || strings.Contains(c, "split ac"):
		return models.CostCategoryAirConditioner, true
	case c == "smartphone" || c == "smartphones" || c == "phone" || c == "mobile":
		return models.CostCategorySmartphone, true
	default:
		return "", false
	}
}

// CalculateOwnershipCost computes the deterministic total cost of ownership for a single product
// (Air Conditioner or Smartphone) without any LLM involvement.
func CalculateOwnershipCost(cat models.OwnershipCostCategory, years int, globalRate float64, input models.OwnershipProductInput) models.OwnershipCostEstimate {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		name = "Unnamed Product"
	}

	est := models.OwnershipCostEstimate{
		ID:            strings.TrimSpace(input.ID),
		Name:          name,
		Brand:         strings.TrimSpace(input.Brand),
		Variant:       strings.TrimSpace(input.Variant),
		Category:      string(cat),
		PurchasePrice: roundINR(math.Max(0, input.PurchasePrice)),
	}

	if input.PurchasePrice <= 0 {
		est.MissingInputs = append(est.MissingInputs, fmt.Sprintf("%s: purchase_price is required", name))
	}

	if cat == models.CostCategoryAirConditioner {
		if years <= 0 {
			years = defaultACYears
		}
		rate := input.ElectricityRatePerKwh
		rateAssumed := false
		if rate <= 0 {
			if globalRate > 0 {
				rate = globalRate
			} else {
				rate = defaultElectricityRateINR
				rateAssumed = true
			}
		}

		// Determine annual kWh from direct BEE annual_kwh OR daily hours × wattage × months
		annualKwh := input.AnnualKwh
		kwhBasis := ""
		kwhEstimated := false
		if annualKwh > 0 {
			kwhBasis = fmt.Sprintf("%.0f kWh/yr × ₹%.1f/kWh × %d yrs", annualKwh, rate, years)
			if rateAssumed {
				kwhEstimated = true
			}
		} else if input.DailyUsageHours > 0 && input.PowerWatts > 0 {
			months := input.UsageMonthsPerYear
			if months <= 0 {
				months = 8 // Typical Indian summer/humid season AC usage
				kwhEstimated = true
			}
			annualKwh = (input.PowerWatts / 1000.0) * input.DailyUsageHours * (months * 30.0)
			kwhBasis = fmt.Sprintf("%.0fW × %.1fh/day × %.0f mos/yr × ₹%.1f/kWh × %d yrs",
				input.PowerWatts, input.DailyUsageHours, months, rate, years)
		} else {
			est.MissingInputs = append(est.MissingInputs, fmt.Sprintf("%s: annual_kwh (or power_watts + daily_usage_hours) is required for electricity cost", name))
			kwhBasis = "Missing annual electricity consumption input"
			kwhEstimated = true
		}

		electricityCost := roundINR(annualKwh * rate * float64(years))

		installCost := defaultACInstallationINR
		installEst := true
		installBasis := "Assumed standard split AC installation (editable)"
		if input.InstallationCost != nil {
			installCost = roundINR(math.Max(0, *input.InstallationCost))
			installEst = false
			installBasis = "User-supplied installation cost"
		} else {
			est.Assumptions = append(est.Assumptions, fmt.Sprintf("%s installation assumed at ₹%.0f", name, installCost))
		}

		annualMaint := defaultACAnnualMaintenanceINR
		maintEst := true
		maintBasis := fmt.Sprintf("Assumed ₹%.0f/yr routine servicing × %d yrs (editable)", annualMaint, years)
		if input.AnnualMaintenanceCost != nil {
			annualMaint = math.Max(0, *input.AnnualMaintenanceCost)
			maintEst = false
			maintBasis = fmt.Sprintf("₹%.0f/yr servicing × %d yrs", annualMaint, years)
		} else {
			est.Assumptions = append(est.Assumptions, fmt.Sprintf("%s annual servicing assumed at ₹%.0f/yr", name, annualMaint))
		}
		maintenanceTotal := roundINR(annualMaint * float64(years))

		repairCost := 0.0
		repairEst := false
		if input.ExpectedRepairCost != nil && *input.ExpectedRepairCost > 0 {
			repairCost = roundINR(*input.ExpectedRepairCost)
		}

		if rateAssumed {
			est.Assumptions = append(est.Assumptions, fmt.Sprintf("Electricity tariff assumed at ₹%.1f/kWh", rate))
		}

		est.Breakdown = []models.CostLineItem{
			{Key: "purchase_price", Label: "Purchase price", Amount: est.PurchasePrice, IsEstimate: false, Basis: "Upfront purchase price"},
			{Key: "electricity", Label: "Electricity", Amount: electricityCost, IsEstimate: kwhEstimated || rateAssumed, Basis: kwhBasis},
			{Key: "installation", Label: "Installation", Amount: installCost, IsEstimate: installEst, Basis: installBasis},
			{Key: "maintenance", Label: "Maintenance", Amount: maintenanceTotal, IsEstimate: maintEst, Basis: maintBasis},
		}
		if repairCost > 0 {
			est.Breakdown = append(est.Breakdown, models.CostLineItem{
				Key: "repairs", Label: "Expected repairs", Amount: repairCost, IsEstimate: repairEst, Basis: "User-supplied repair allowance",
			})
		}

		est.GrossCost = roundINR(est.PurchasePrice + electricityCost + installCost + maintenanceTotal + repairCost)
		est.TotalCost = est.GrossCost
		est.AnnualCost = roundINR(est.TotalCost / float64(years))
		est.MonthlyCost = roundINR(est.TotalCost / float64(years*12))
		return est
	}

	// Smartphone ownership model: Purchase + Battery replacement + Repair + Accessories - Resale value
	if years <= 0 {
		years = defaultSmartphoneYears
	}

	batteryCost := 0.0
	batteryEst := false
	batteryBasis := "Not typically needed for under 3 years"
	if input.BatteryReplacementCost != nil {
		batteryCost = roundINR(math.Max(0, *input.BatteryReplacementCost))
		batteryBasis = "User-supplied battery replacement cost"
	} else if years >= 3 {
		batteryCost = defaultSmartphoneBatteryINR
		batteryEst = true
		batteryBasis = fmt.Sprintf("Assumed 1 battery replacement over %d yrs (editable)", years)
		est.Assumptions = append(est.Assumptions, fmt.Sprintf("%s battery replacement assumed at ₹%.0f", name, batteryCost))
	}

	repairCost := defaultSmartphoneRepairINR
	repairEst := true
	repairBasis := "Assumed screen/minor repair allowance (editable)"
	if input.ExpectedRepairCost != nil {
		repairCost = roundINR(math.Max(0, *input.ExpectedRepairCost))
		repairEst = false
		repairBasis = "User-supplied repair allowance"
	} else {
		est.Assumptions = append(est.Assumptions, fmt.Sprintf("%s repair allowance assumed at ₹%.0f", name, repairCost))
	}

	accessoriesCost := defaultSmartphoneAccessINR
	accessEst := true
	accessBasis := "Assumed case, screen guard & charger (editable)"
	if input.AccessoriesCost != nil {
		accessoriesCost = roundINR(math.Max(0, *input.AccessoriesCost))
		accessEst = false
		accessBasis = "User-supplied accessories budget"
	} else {
		est.Assumptions = append(est.Assumptions, fmt.Sprintf("%s accessories assumed at ₹%.0f", name, accessoriesCost))
	}

	resaleValue := 0.0
	resaleEst := true
	resaleBasis := "Not provided (enter expected resale value to include)"
	if input.EstimatedResaleValue != nil {
		resaleValue = roundINR(math.Max(0, *input.EstimatedResaleValue))
		resaleEst = false
		resaleBasis = fmt.Sprintf("User-supplied resale estimate after %d yrs", years)
	} else {
		est.Assumptions = append(est.Assumptions, fmt.Sprintf("%s resale value not supplied (treated as ₹0 until entered)", name))
	}

	est.Breakdown = []models.CostLineItem{
		{Key: "purchase_price", Label: "Purchase price", Amount: est.PurchasePrice, IsEstimate: false, Basis: "Upfront purchase price"},
		{Key: "battery", Label: "Battery replacement", Amount: batteryCost, IsEstimate: batteryEst, Basis: batteryBasis},
		{Key: "repairs", Label: "Repair allowance", Amount: repairCost, IsEstimate: repairEst, Basis: repairBasis},
		{Key: "accessories", Label: "Accessories", Amount: accessoriesCost, IsEstimate: accessEst, Basis: accessBasis},
		{Key: "resale_value", Label: "Estimated resale value", Amount: -resaleValue, IsCredit: true, IsEstimate: resaleEst, Basis: resaleBasis},
	}

	est.GrossCost = roundINR(est.PurchasePrice + batteryCost + repairCost + accessoriesCost)
	est.ResaleCredit = resaleValue
	est.TotalCost = roundINR(math.Max(0, est.GrossCost-resaleValue))
	est.AnnualCost = roundINR(est.TotalCost / float64(years))
	est.MonthlyCost = roundINR(est.TotalCost / float64(years*12))
	return est
}

// CompareOwnershipCosts runs the deterministic True Cost Intelligence engine across 1 or 2 products
// and produces a transparent savings, payback, and assumption summary.
func CompareOwnershipCosts(req models.OwnershipCostRequest) (models.OwnershipCostComparison, error) {
	cat, ok := NormalizeCostCategory(req.Category)
	if !ok {
		return models.OwnershipCostComparison{}, fmt.Errorf("unsupported category %q: V10.7 supports air_conditioner and smartphone", req.Category)
	}
	if len(req.Products) == 0 {
		return models.OwnershipCostComparison{}, fmt.Errorf("at least one product is required")
	}

	years := req.OwnershipYears
	if years <= 0 {
		if cat == models.CostCategoryAirConditioner {
			years = defaultACYears
		} else {
			years = defaultSmartphoneYears
		}
	}
	if years > 15 {
		years = 15
	}

	estimates := make([]models.OwnershipCostEstimate, 0, len(req.Products))
	var allAssumptions []string
	var allMissing []string
	seenAssump := make(map[string]bool)

	for _, p := range req.Products {
		est := CalculateOwnershipCost(cat, years, req.ElectricityRatePerKwh, p)
		estimates = append(estimates, est)
		for _, a := range est.Assumptions {
			if !seenAssump[a] {
				seenAssump[a] = true
				allAssumptions = append(allAssumptions, a)
			}
		}
		allMissing = append(allMissing, est.MissingInputs...)
	}

	comp := models.OwnershipCostComparison{
		Category:         cat,
		OwnershipYears:   years,
		Currency:         "INR",
		Estimates:        estimates,
		RecommendedIndex: -1,
		Assumptions:      allAssumptions,
		MissingInputs:    allMissing,
		Disclaimer:       "Estimated ownership costs depend on your inputs and tariff assumptions. Actual electricity, repair, and resale values vary.",
		CalculatedAt:     time.Now().UTC().Format(time.RFC3339),
	}

	if len(allMissing) > 0 {
		comp.Summary = "Some required cost inputs are missing. Enter purchase prices and consumption details for a reliable comparison."
		return comp, nil
	}

	if len(estimates) == 1 {
		e := estimates[0]
		comp.RecommendedIndex = 0
		comp.RecommendedName = e.Name
		comp.Summary = fmt.Sprintf(
			"Over %d years, %s has an estimated true ownership cost of ₹%.0f (approx. ₹%.0f/month).",
			years, e.Name, e.TotalCost, e.MonthlyCost,
		)
		return comp, nil
	}

	// Compare lowest total cost among products
	bestIdx := 0
	worstIdx := 0
	for i := 1; i < len(estimates); i++ {
		if estimates[i].TotalCost < estimates[bestIdx].TotalCost {
			bestIdx = i
		}
		if estimates[i].TotalCost > estimates[worstIdx].TotalCost {
			worstIdx = i
		}
	}

	best := estimates[bestIdx]
	other := estimates[worstIdx]
	savings := roundINR(other.TotalCost - best.TotalCost)
	upfrontDiff := roundINR(best.PurchasePrice - other.PurchasePrice)
	comp.EstimatedSavings = savings
	comp.UpfrontDifference = upfrontDiff

	if savings <= 0 {
		comp.RecommendedIndex = -1
		comp.Summary = fmt.Sprintf(
			"Both options have the same estimated %d-year ownership cost of ₹%.0f.",
			years, best.TotalCost,
		)
		return comp, nil
	}

	comp.RecommendedIndex = bestIdx
	comp.RecommendedName = best.Name

	if upfrontDiff > 0 {
		// Higher upfront cost but lower total cost over ownership period -> calculate payback period
		bestRunningPerYear := (best.TotalCost - best.PurchasePrice) / float64(years)
		otherRunningPerYear := (other.TotalCost - other.PurchasePrice) / float64(years)
		annualRunningSavings := otherRunningPerYear - bestRunningPerYear
		if annualRunningSavings > 0 {
			pb := roundTwoDecimals(upfrontDiff / annualRunningSavings)
			comp.PaybackYears = &pb
		}
		comp.Summary = fmt.Sprintf(
			"Although %s costs ₹%.0f more upfront, lower running/net ownership costs save an estimated ₹%.0f over %d years.",
			best.Name, upfrontDiff, savings, years,
		)
	} else {
		comp.Summary = fmt.Sprintf(
			"%s is more economical over %d years, saving an estimated ₹%.0f in total ownership cost compared with %s.",
			best.Name, years, savings, other.Name,
		)
	}

	return comp, nil
}

func ptrFloat(v float64) *float64 { return &v }

// DefaultTrueCostPresets returns the two V10.7 starter comparisons (Air Conditioner 3-Star vs 5-Star
// and Smartphone Value vs Flagship) with all assumed inputs transparently labelled.
func DefaultTrueCostPresets() []models.TrueCostPreset {
	acReq := models.OwnershipCostRequest{
		Category:              models.CostCategoryAirConditioner,
		OwnershipYears:        5,
		ElectricityRatePerKwh: 8,
		Products: []models.OwnershipProductInput{
			{
				ID:                    "ac-3star-15t",
				Name:                  "1.5 Ton 3-Star Inverter Split AC",
				Variant:               "3 Star · Illustrative",
				PurchasePrice:         30000,
				AnnualKwh:             1000,
				ElectricityRatePerKwh: 8,
				InstallationCost:      ptrFloat(2000),
				AnnualMaintenanceCost: ptrFloat(1000),
			},
			{
				ID:                    "ac-5star-15t",
				Name:                  "1.5 Ton 5-Star Inverter Split AC",
				Variant:               "5 Star · Illustrative",
				PurchasePrice:         38000,
				AnnualKwh:             700,
				ElectricityRatePerKwh: 8,
				InstallationCost:      ptrFloat(2000),
				AnnualMaintenanceCost: ptrFloat(1000),
			},
		},
	}
	acCalc, _ := CompareOwnershipCosts(acReq)

	phoneReq := models.OwnershipCostRequest{
		Category:       models.CostCategorySmartphone,
		OwnershipYears: 4,
		Products: []models.OwnershipProductInput{
			{
				ID:                     "smartphone-midrange",
				Name:                   "Mid-Range 5G Smartphone",
				Variant:                "256GB · Illustrative",
				PurchasePrice:          35000,
				BatteryReplacementCost: ptrFloat(3500),
				ExpectedRepairCost:     ptrFloat(3000),
				AccessoriesCost:        ptrFloat(2000),
				EstimatedResaleValue:   ptrFloat(6000),
			},
			{
				ID:                     "smartphone-flagship",
				Name:                   "Flagship Smartphone",
				Variant:                "256GB · Illustrative",
				PurchasePrice:          79900,
				BatteryReplacementCost: ptrFloat(8500),
				ExpectedRepairCost:     ptrFloat(5000),
				AccessoriesCost:        ptrFloat(3500),
				EstimatedResaleValue:   ptrFloat(28000),
			},
		},
	}
	phoneCalc, _ := CompareOwnershipCosts(phoneReq)

	return []models.TrueCostPreset{
		{
			ID:          "ac-3star-vs-5star",
			Title:       "3-Star vs 5-Star 1.5 Ton Split AC",
			Subtitle:    "5-year ownership at ₹8/kWh (editable assumptions)",
			Category:    models.CostCategoryAirConditioner,
			Request:     acReq,
			Calculation: acCalc,
		},
		{
			ID:          "smartphone-midrange-vs-flagship",
			Title:       "Mid-Range vs Flagship Smartphone",
			Subtitle:    "4-year net cost including battery, repairs & resale",
			Category:    models.CostCategorySmartphone,
			Request:     phoneReq,
			Calculation: phoneCalc,
		},
	}
}
