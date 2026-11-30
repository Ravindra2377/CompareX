package handlers

import (
	"net/http"
	"strings"

	"comparez/merchants"
	"comparez/models"

	"github.com/labstack/echo/v4"
)

// GetMerchantOffers returns validated official manufacturer and retailer purchase links for a product.
// GET /ai/merchants/offers?query=...&brand=...&category=...
// POST /ai/merchants/offers
func GetMerchantOffers(c echo.Context) error {
	var req models.WhereToBuyRequest
	if err := c.Bind(&req); err != nil {
		req = models.WhereToBuyRequest{}
	}

	if strings.TrimSpace(req.Query) == "" {
		req.Query = strings.TrimSpace(c.QueryParam("query"))
	}
	if strings.TrimSpace(req.Brand) == "" {
		req.Brand = strings.TrimSpace(c.QueryParam("brand"))
	}
	if strings.TrimSpace(req.Category) == "" {
		req.Category = strings.TrimSpace(c.QueryParam("category"))
	}
	if strings.TrimSpace(req.ProductID) == "" {
		req.ProductID = strings.TrimSpace(c.QueryParam("product_id"))
	}
	if strings.TrimSpace(req.OfficialURL) == "" {
		req.OfficialURL = strings.TrimSpace(c.QueryParam("official_url"))
	}

	// If only a product_id was supplied, resolve its name/brand/category from the local catalog
	if strings.TrimSpace(req.Query) == "" && strings.TrimSpace(req.ProductID) != "" {
		productsMu.RLock()
		for _, p := range verifiedProductIntelligence {
			if strings.EqualFold(p.ID, req.ProductID) {
				req.Query = p.Name
				if req.Brand == "" {
					req.Brand = p.Brand
				}
				if req.Category == "" {
					req.Category = p.Category
				}
				break
			}
		}
		productsMu.RUnlock()
	}

	if strings.TrimSpace(req.Query) == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{
			"error": "Product query is required",
		})
	}

	resp := merchants.DiscoverMerchantOffers(c.Request().Context(), req)
	return c.JSON(http.StatusOK, resp)
}
