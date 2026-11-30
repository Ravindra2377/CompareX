package merchants

import (
	"context"
	"fmt"
	"net/url"
	"strings"
	"time"

	"comparez/intelligence"
	"comparez/models"
)

type manufacturerEntry struct {
	Brand      string
	Domain     string
	BuildStore func(model string) string
}

var officialManufacturers = map[string]manufacturerEntry{
	"apple": {
		Brand:  "Apple",
		Domain: "apple.com",
		BuildStore: func(model string) string {
			mLower := strings.ToLower(model)
			switch {
			case strings.Contains(mLower, "iphone 18 pro"):
				return "https://www.apple.com/in/iphone/"
			case strings.Contains(mLower, "iphone 16"):
				return "https://www.apple.com/in/shop/buy-iphone/iphone-16"
			case strings.Contains(mLower, "iphone 15"):
				return "https://www.apple.com/in/shop/buy-iphone/iphone-15"
			case strings.Contains(mLower, "iphone"):
				return "https://www.apple.com/in/iphone/"
			case strings.Contains(mLower, "macbook"):
				return "https://www.apple.com/in/mac/"
			case strings.Contains(mLower, "ipad"):
				return "https://www.apple.com/in/ipad/"
			case strings.Contains(mLower, "watch"):
				return "https://www.apple.com/in/watch/"
			case strings.Contains(mLower, "airpods"):
				return "https://www.apple.com/in/airpods/"
			default:
				return "https://www.apple.com/in/"
			}
		},
	},
	"samsung": {
		Brand:  "Samsung",
		Domain: "samsung.com",
		BuildStore: func(model string) string {
			return fmt.Sprintf("https://www.samsung.com/in/aisearch/?searchvalue=%s", url.QueryEscape(model))
		},
	},
	"sony": {
		Brand:  "Sony",
		Domain: "sony.co.in",
		BuildStore: func(model string) string {
			return "https://www.sony.co.in/headphones"
		},
	},
	"bose": {
		Brand:  "Bose",
		Domain: "boseindia.com",
		BuildStore: func(model string) string {
			return "https://www.boseindia.com/"
		},
	},
	"sennheiser": {
		Brand:  "Sennheiser",
		Domain: "sennheiser-hearing.com",
		BuildStore: func(model string) string {
			return "https://www.sennheiser-hearing.com/en-IN/"
		},
	},
	"oneplus": {
		Brand:  "OnePlus",
		Domain: "oneplus.in",
		BuildStore: func(model string) string {
			return "https://www.oneplus.in/"
		},
	},
	"xiaomi": {
		Brand:  "Xiaomi",
		Domain: "mi.com",
		BuildStore: func(model string) string {
			return "https://www.mi.com/in/"
		},
	},
	"redmi": {
		Brand:  "Xiaomi",
		Domain: "mi.com",
		BuildStore: func(model string) string {
			return "https://www.mi.com/in/"
		},
	},
	"google": {
		Brand:  "Google",
		Domain: "store.google.com",
		BuildStore: func(model string) string {
			return "https://store.google.com/in/"
		},
	},
	"pixel": {
		Brand:  "Google",
		Domain: "store.google.com",
		BuildStore: func(model string) string {
			return "https://store.google.com/in/"
		},
	},
	"dell": {
		Brand:  "Dell",
		Domain: "dell.com",
		BuildStore: func(model string) string {
			return "https://www.dell.com/en-in"
		},
	},
	"lenovo": {
		Brand:  "Lenovo",
		Domain: "lenovo.com",
		BuildStore: func(model string) string {
			return "https://www.lenovo.com/in/en/"
		},
	},
	"asus": {
		Brand:  "ASUS",
		Domain: "asus.com",
		BuildStore: func(model string) string {
			return "https://www.asus.com/in/"
		},
	},
	"hp": {
		Brand:  "HP",
		Domain: "hp.com",
		BuildStore: func(model string) string {
			return "https://www.hp.com/in-en/home.html"
		},
	},
	"philips": {
		Brand:  "Philips",
		Domain: "philips.co.in",
		BuildStore: func(model string) string {
			return "https://www.philips.co.in/"
		},
	},
	"tata": {
		Brand:  "Tata Motors",
		Domain: "tatamotors.com",
		BuildStore: func(model string) string {
			return "https://ev.tatamotors.com/"
		},
	},
}

type genericRetailerProvider struct {
	id           string
	name         string
	merchantType string
	domain       string
	groceryOnly  bool
	techOnly     bool
	urlBuilder   func(query string) string
}

func (g *genericRetailerProvider) ID() string   { return g.id }
func (g *genericRetailerProvider) Name() string { return g.name }
func (g *genericRetailerProvider) Type() string { return g.merchantType }

func (g *genericRetailerProvider) SupportsCategory(category string) bool {
	catLower := strings.ToLower(strings.TrimSpace(category))
	isGrocery := strings.Contains(catLower, "food") || strings.Contains(catLower, "grocer") || strings.Contains(catLower, "nutrition")
	if g.groceryOnly {
		return isGrocery
	}
	if g.techOnly {
		return !isGrocery
	}
	return true
}

func (g *genericRetailerProvider) BuildOffer(_ context.Context, target ResolvedMerchantTarget) (models.MerchantOffer, bool) {
	if !g.SupportsCategory(target.Category) {
		return models.MerchantOffer{}, false
	}
	q := strings.TrimSpace(target.NormalizedModel)
	if q == "" {
		return models.MerchantOffer{}, false
	}
	rawURL := g.urlBuilder(q)
	if !ValidateMerchantURL(rawURL) {
		return models.MerchantOffer{}, false
	}
	finalURL, isAff, affNet := WrapAffiliateURL(rawURL, g.id)

	return models.MerchantOffer{
		MerchantID:       g.id,
		MerchantName:     g.name,
		MerchantType:     g.merchantType,
		ProductQuery:     q,
		ExactVariant:     q,
		Domain:           g.domain,
		URL:              finalURL,
		LinkType:         "retailer_search",
		ActionLabel:      "View product",
		PriceVerified:    false,
		IsAffiliate:      isAff,
		AffiliateNetwork: affNet,
		VerifiedAt:       time.Now().UTC().Format(time.RFC3339),
	}, true
}

var defaultRetailerProviders = []MerchantProvider{
	NewAmazonIndiaProvider(),
	&genericRetailerProvider{
		id:           "flipkart",
		name:         "Flipkart",
		merchantType: "Online marketplace",
		domain:       "flipkart.com",
		urlBuilder: func(q string) string {
			return fmt.Sprintf("https://www.flipkart.com/search?q=%s", url.QueryEscape(q))
		},
	},
	&genericRetailerProvider{
		id:           "croma",
		name:         "Croma",
		merchantType: "Electronics retailer",
		domain:       "croma.com",
		techOnly:     true,
		urlBuilder: func(q string) string {
			return fmt.Sprintf("https://www.croma.com/searchB?q=%s%%3Arelevance", url.QueryEscape(q))
		},
	},
	&genericRetailerProvider{
		id:           "reliance_digital",
		name:         "Reliance Digital",
		merchantType: "Electronics retailer",
		domain:       "reliancedigital.in",
		techOnly:     true,
		urlBuilder: func(q string) string {
			return fmt.Sprintf("https://www.reliancedigital.in/search?q=%s", url.QueryEscape(q))
		},
	},
	&genericRetailerProvider{
		id:           "bigbasket",
		name:         "BigBasket",
		merchantType: "Grocery retailer",
		domain:       "bigbasket.com",
		groceryOnly:  true,
		urlBuilder: func(q string) string {
			return fmt.Sprintf("https://www.bigbasket.com/ps/?q=%s", url.QueryEscape(q))
		},
	},
	&genericRetailerProvider{
		id:           "blinkit",
		name:         "Blinkit",
		merchantType: "Grocery retailer",
		domain:       "blinkit.com",
		groceryOnly:  true,
		urlBuilder: func(q string) string {
			return fmt.Sprintf("https://blinkit.com/s/?q=%s", url.QueryEscape(q))
		},
	},
}

func inferBrandAndManufacturer(model, explicitBrand string) (string, *manufacturerEntry) {
	checkStr := strings.ToLower(strings.TrimSpace(explicitBrand + " " + model))
	// Check explicit brand first
	if bLower := strings.ToLower(strings.TrimSpace(explicitBrand)); bLower != "" {
		if entry, ok := officialManufacturers[bLower]; ok {
			cp := entry
			return cp.Brand, &cp
		}
	}
	// Check product family keywords
	keywordToBrand := []struct {
		kw  string
		key string
	}{
		{"iphone", "apple"},
		{"ipad", "apple"},
		{"macbook", "apple"},
		{"airpods", "apple"},
		{"apple watch", "apple"},
		{"apple", "apple"},
		{"galaxy", "samsung"},
		{"samsung", "samsung"},
		{"wh-1000", "sony"},
		{"wf-1000", "sony"},
		{"bravia", "sony"},
		{"sony", "sony"},
		{"quietcomfort", "bose"},
		{"qc ultra", "bose"},
		{"bose", "bose"},
		{"momentum", "sennheiser"},
		{"sennheiser", "sennheiser"},
		{"oneplus", "oneplus"},
		{"redmi", "redmi"},
		{"xiaomi", "xiaomi"},
		{"pixel", "pixel"},
		{"thinkpad", "lenovo"},
		{"lenovo", "lenovo"},
		{"zenbook", "asus"},
		{"rog", "asus"},
		{"asus", "asus"},
		{"xps", "dell"},
		{"dell", "dell"},
		{"hp", "hp"},
		{"philips", "philips"},
		{"punch ev", "tata"},
		{"nexon ev", "tata"},
		{"tata", "tata"},
	}
	for _, kb := range keywordToBrand {
		if strings.Contains(checkStr, kb.kw) {
			if entry, ok := officialManufacturers[kb.key]; ok {
				cp := entry
				return cp.Brand, &cp
			}
		}
	}
	return strings.TrimSpace(explicitBrand), nil
}

// DiscoverMerchantOffers resolves the exact product model and builds validated purchase links
// ordered neutrally: Official Manufacturer first, followed by major national marketplaces and retailers.
// It never allows LLM-invented URLs, unverified live prices, or variant substitution.
func DiscoverMerchantOffers(ctx context.Context, req models.WhereToBuyRequest) models.WhereToBuyResponse {
	rawQuery := strings.TrimSpace(req.Query)
	normalized := intelligence.NormalizeConsumerQuery(rawQuery)
	if normalized == "" {
		normalized = rawQuery
	}

	uq := intelligence.AnalyzeQuery(normalized, "shopping")
	category := strings.TrimSpace(req.Category)
	if category == "" {
		category = uq.Category
	}

	brand, mfg := inferBrandAndManufacturer(normalized, req.Brand)

	// Prefix brand onto model if model doesn't already include it (e.g. "iPhone 15" -> "Apple iPhone 15")
	searchModel := normalized
	if brand != "" && !strings.Contains(strings.ToLower(searchModel), strings.ToLower(brand)) {
		searchModel = brand + " " + searchModel
	}

	target := ResolvedMerchantTarget{
		RawQuery:        rawQuery,
		NormalizedModel: searchModel,
		Brand:           brand,
		Category:        category,
		Market:          "IN",
		OfficialURL:     strings.TrimSpace(req.OfficialURL),
	}

	var offers []models.MerchantOffer
	seenDomains := make(map[string]bool)

	// 1. Official Manufacturer Offer (if resolved and validated)
	if mfg != nil {
		mfgURL := mfg.BuildStore(searchModel)
		if target.OfficialURL != "" && ValidateMerchantURL(target.OfficialURL, mfg.Domain) &&
			strings.Contains(strings.ToLower(target.OfficialURL), strings.ToLower(mfg.Domain)) {
			mfgURL = target.OfficialURL
		}
		if ValidateMerchantURL(mfgURL, mfg.Domain) {
			seenDomains[mfg.Domain] = true
			offers = append(offers, models.MerchantOffer{
				MerchantID:    "manufacturer",
				MerchantName:  mfg.Brand,
				MerchantType:  "Manufacturer",
				ProductQuery:  searchModel,
				ExactVariant:  searchModel,
				Domain:        mfg.Domain,
				URL:           mfgURL,
				LinkType:      "official_store",
				ActionLabel:   "View product",
				PriceVerified: false,
				IsAffiliate:   false,
				VerifiedAt:    time.Now().UTC().Format(time.RFC3339),
			})
		}
	}

	// 2. Neutral Retailer & Marketplace Providers (never ordered by commission)
	hasAffiliate := false
	for _, provider := range defaultRetailerProviders {
		offer, ok := provider.BuildOffer(ctx, target)
		if !ok || seenDomains[offer.Domain] {
			continue
		}
		seenDomains[offer.Domain] = true
		if offer.IsAffiliate {
			hasAffiliate = true
		}
		offers = append(offers, offer)
	}

	affiliateDisclosure := ""
	if hasAffiliate {
		affiliateDisclosure = "CompareZ may earn a commission from qualifying purchases via partner links at no extra cost to you. Merchant order is never influenced by commission rates."
	}

	return models.WhereToBuyResponse{
		Query:               rawQuery,
		NormalizedModel:     searchModel,
		Brand:               brand,
		Category:            category,
		Offers:              offers,
		PriceDisclaimer:     "Check the retailer for current price and availability.",
		AffiliateDisclosure: affiliateDisclosure,
		GeneratedAt:         time.Now().UTC().Format(time.RFC3339),
	}
}
