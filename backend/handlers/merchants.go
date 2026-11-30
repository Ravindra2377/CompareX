package handlers

import (
	"net/http"
	"strings"
	"sync"
	"time"

	"comparez/merchants"
	"comparez/models"

	"github.com/labstack/echo/v4"
)

var (
	merchantClickMu    sync.RWMutex
	merchantClickStats = make(map[string]int64)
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
	if strings.TrimSpace(req.OfficialTitle) == "" {
		req.OfficialTitle = strings.TrimSpace(c.QueryParam("official_title"))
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

// TrackMerchantClick records an outbound merchant redirect without storing private user prompts or raw queries.
// POST /ai/merchants/click
func TrackMerchantClick(c echo.Context) error {
	var evt models.MerchantClickEvent
	if err := c.Bind(&evt); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{
			"error": "Invalid click payload",
		})
	}

	merchantID := strings.ToLower(strings.TrimSpace(evt.MerchantID))
	if merchantID == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{
			"error": "merchant_id is required",
		})
	}

	linkType := strings.TrimSpace(evt.LinkType)
	if linkType == "" {
		linkType = "retailer_search"
	}

	merchantClickMu.Lock()
	merchantClickStats[merchantID]++
	merchantClickStats["total"]++
	count := merchantClickStats[merchantID]
	merchantClickMu.Unlock()

	return c.JSON(http.StatusOK, map[string]interface{}{
		"status":      "recorded",
		"merchant_id": merchantID,
		"link_type":   linkType,
		"clicks":      count,
		"recorded_at": time.Now().UTC().Format(time.RFC3339),
	})
}
