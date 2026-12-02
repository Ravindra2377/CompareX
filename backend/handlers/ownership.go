package handlers

import (
	"net/http"

	"comparez/intelligence"
	"comparez/models"

	"github.com/labstack/echo/v4"
)

// CalculateTrueOwnershipCost evaluates the deterministic total cost of ownership for Air Conditioners
// or Smartphones over a user-defined ownership period without LLM involvement.
// POST /ai/decisions/true-cost
func CalculateTrueOwnershipCost(c echo.Context) error {
	var req models.OwnershipCostRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{
			"error": "Invalid true cost request payload",
		})
	}

	comp, err := intelligence.CompareOwnershipCosts(req)
	if err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{
			"error": err.Error(),
		})
	}

	return c.JSON(http.StatusOK, comp)
}

// GetTrueCostPresets returns editable starter comparisons for Air Conditioners and Smartphones.
// GET /ai/decisions/true-cost/presets
func GetTrueCostPresets(c echo.Context) error {
	presets := intelligence.DefaultTrueCostPresets()
	return c.JSON(http.StatusOK, map[string]interface{}{
		"presets": presets,
	})
}
