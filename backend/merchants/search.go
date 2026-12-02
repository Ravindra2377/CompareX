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
			case strings.Contains(mLower, "iphone"):
				return "https://www.apple.com/in/iphone/"
			case strings.Contains(mLower, "macbook") || strings.Contains(mLower, "imac") || strings.Contains(mLower, "mac "):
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
			mLower := strings.ToLower(model)
			if strings.Contains(mLower, "bravia") || strings.Contains(mLower, "tv") {
				return "https://www.sony.co.in/bravia"
			}
			if strings.Contains(mLower, "wh-") || strings.Contains(mLower, "wf-") || strings.Contains(mLower, "headphone") || strings.Contains(mLower, "earbud") {
				return "https://www.sony.co.in/headphones"
			}
			return "https://www.sony.co.in/"
		},
	},
	"bose": {
		Brand:  "Bose",
		Domain: "boseindia.com",
		BuildStore: func(model string) string {
			return "https://www.boseindia.com/"
		},
	},
	"jbl": {
		Brand:  "JBL",
		Domain: "in.jbl.com",
		BuildStore: func(model string) string {
			return "https://in.jbl.com/"
		},
	},
	"boat": {
		Brand:  "boAt",
		Domain: "boat-lifestyle.com",
		BuildStore: func(model string) string {
			return "https://www.boat-lifestyle.com/"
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

// IsGroceryCategory checks whether a category or product query belongs to groceries/food/nutrition.
func IsGroceryCategory(category string) bool {
	c := strings.ToLower(strings.TrimSpace(category))
	return strings.Contains(c, "food") || strings.Contains(c, "grocer") ||
		strings.Contains(c, "nutrition") || strings.Contains(c, "pantry") ||
		strings.Contains(c, "beverage") || strings.Contains(c, "dairy")
}

// IsAutomotiveOrMobilityCategory checks whether a category is a full vehicle/automotive category
// that cannot be checked out on consumer electronics or grocery marketplaces.
func IsAutomotiveOrMobilityCategory(category string) bool {
	c := strings.ToLower(strings.TrimSpace(category))
	return strings.Contains(c, "automotive") || strings.Contains(c, "mobility") ||
		strings.Contains(c, "electric vehicle") || strings.Contains(c, "car") ||
		strings.Contains(c, "suv")
}

// IsElectronicsOrApplianceCategory checks whether a category belongs to consumer electronics,
// computing, audio, or home appliances where Croma and Reliance Digital are relevant.
func IsElectronicsOrApplianceCategory(category, query string) bool {
	if IsGroceryCategory(category) || IsAutomotiveOrMobilityCategory(category) {
		return false
	}
	c := strings.ToLower(strings.TrimSpace(category))
	if strings.Contains(c, "smart") || strings.Contains(c, "phone") ||
		strings.Contains(c, "mobile") || strings.Contains(c, "laptop") ||
		strings.Contains(c, "comput") || strings.Contains(c, "audio") ||
		strings.Contains(c, "headphone") || strings.Contains(c, "earbud") ||
		strings.Contains(c, "electro") || strings.Contains(c, "appliance") ||
		strings.Contains(c, "tv") || strings.Contains(c, "television") ||
		strings.Contains(c, "camera") || strings.Contains(c, "watch") ||
		strings.Contains(c, "wearable") || strings.Contains(c, "tablet") ||
		strings.Contains(c, "gaming") {
		return true
	}
	q := strings.ToLower(strings.TrimSpace(query))
	for _, kw := range []string{
		"iphone", "ipad", "macbook", "airpods", "galaxy", "pixel", "oneplus", "redmi", "xiaomi",
		"thinkpad", "zenbook", "xps", "headphone", "earbud", "wh-1000", "wf-1000", "quietcomfort",
		"momentum", "airfryer", "refrigerator", "washing machine", "air conditioner", "bravia",
		"laptop", "smartphone", "watch", "tv",
	} {
		if strings.Contains(q, kw) {
			return true
		}
	}
	return false
}

func inferCategoryFromModel(category, model string) string {
	trimmed := strings.TrimSpace(category)
	mLower := strings.ToLower(model)
	if strings.Contains(mLower, "punch ev") || strings.Contains(mLower, "nexon ev") || strings.Contains(mLower, "tiago ev") {
		return "Automotive & Mobility"
	}
	for _, gkw := range []string{"quinoa", "milk", "paneer", "atta", "ghee", "olive oil", "peanut butter", "oats", "protein"} {
		if strings.Contains(mLower, gkw) {
			return "Groceries & Nutrition"
		}
	}
	if trimmed != "" && !strings.EqualFold(trimmed, "general") {
		return trimmed
	}
	if IsElectronicsOrApplianceCategory(trimmed, model) {
		return "Consumer Electronics"
	}
	return "General Merchandise"
}

type genericRetailerProvider struct {
	id              string
	name            string
	merchantType    string
	domain          string
	groceryOnly     bool
	electronicsOnly bool
	urlBuilder      func(query string) string
}

func (g *genericRetailerProvider) ID() string   { return g.id }
func (g *genericRetailerProvider) Name() string { return g.name }
func (g *genericRetailerProvider) Type() string { return g.merchantType }

func (g *genericRetailerProvider) SupportsCategory(category string) bool {
	if IsAutomotiveOrMobilityCategory(category) {
		return false
	}
	isGrocery := IsGroceryCategory(category)
	if g.groceryOnly {
		return isGrocery
	}
	if g.electronicsOnly {
		return IsElectronicsOrApplianceCategory(category, "")
	}
	return true
}

func (g *genericRetailerProvider) BuildOffer(_ context.Context, target ResolvedMerchantTarget) (models.MerchantOffer, bool) {
	if g.electronicsOnly {
		if !IsElectronicsOrApplianceCategory(target.Category, target.NormalizedModel) {
			return models.MerchantOffer{}, false
		}
	} else if !g.SupportsCategory(target.Category) {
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
	nowISO := time.Now().UTC().Format(time.RFC3339)

	return models.MerchantOffer{
		MerchantID:       g.id,
		MerchantName:     g.name,
		MerchantType:     g.merchantType,
		ProductQuery:     q,
		ExactVariant:     q,
		StorageVariant:   target.StorageVariant,
		Domain:           g.domain,
		URL:              finalURL,
		LinkType:         "retailer_search",
		ActionLabel:      "Search product",
		ListingVerified:  false,
		PriceVerified:    false,
		IsAffiliate:      isAff,
		AffiliateNetwork: affNet,
		GeneratedAt:      nowISO,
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
		id:              "croma",
		name:            "Croma",
		merchantType:    "Electronics retailer",
		domain:          "croma.com",
		electronicsOnly: true,
		urlBuilder: func(q string) string {
			return fmt.Sprintf("https://www.croma.com/searchB?q=%s%%3Arelevance", url.QueryEscape(q))
		},
	},
	&genericRetailerProvider{
		id:              "reliance_digital",
		name:            "Reliance Digital",
		merchantType:    "Electronics retailer",
		domain:          "reliancedigital.in",
		electronicsOnly: true,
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
	if bLower := strings.ToLower(strings.TrimSpace(explicitBrand)); bLower != "" {
		if entry, ok := officialManufacturers[bLower]; ok {
			cp := entry
			return cp.Brand, &cp
		}
	}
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
		{"jbl", "jbl"},
		{"c150si", "jbl"},
		{"boat", "boat"},
		{"airdopes", "boat"},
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
// ordered neutrally: Official Manufacturer first, followed by category-appropriate marketplaces and retailers.
// It distinguishes official store pages ("Official store"), retailer search links ("Search product"),
// and independently validated exact listings ("View product").
func DiscoverMerchantOffers(ctx context.Context, req models.WhereToBuyRequest) models.WhereToBuyResponse {
	rawQuery := strings.TrimSpace(req.Query)
	normalized := intelligence.NormalizeConsumerQuery(rawQuery)
	if normalized == "" {
		normalized = rawQuery
	}

	uq := intelligence.AnalyzeQuery(normalized, "shopping")
	rawCategory := strings.TrimSpace(req.Category)
	if rawCategory == "" {
		rawCategory = uq.Category
	}
	category := inferCategoryFromModel(rawCategory, normalized)

	brand, mfg := inferBrandAndManufacturer(normalized, req.Brand)

	searchModel := normalized
	if brand != "" && !strings.Contains(strings.ToLower(searchModel), strings.ToLower(brand)) {
		searchModel = brand + " " + searchModel
	}

	storageTokens := ExtractStorageTokens(searchModel)
	storageVariant := ""
	if len(storageTokens) > 0 {
		storageVariant = strings.ToUpper(storageTokens[0])
	}

	target := ResolvedMerchantTarget{
		RawQuery:        rawQuery,
		NormalizedModel: searchModel,
		Brand:           brand,
		StorageVariant:  storageVariant,
		Category:        category,
		Market:          "IN",
		OfficialURL:     strings.TrimSpace(req.OfficialURL),
		OfficialTitle:   strings.TrimSpace(req.OfficialTitle),
	}

	nowISO := time.Now().UTC().Format(time.RFC3339)
	var offers []models.MerchantOffer
	seenMerchants := make(map[string]bool)

	// Index any candidate verified listings by merchant_id after strict variant + URL validation
	verifiedByMerchant := make(map[string]models.VerifiedListingInput)
	for _, vl := range req.VerifiedListings {
		mID := strings.ToLower(strings.TrimSpace(vl.MerchantID))
		if mID == "" {
			continue
		}
		if ValidateListingIdentity(searchModel, vl.Title, vl.URL) {
			verifiedByMerchant[mID] = vl
		}
	}

	// 1. Official Manufacturer Offer (if resolved and validated)
	if mfg != nil {
		mfgURL := mfg.BuildStore(searchModel)
		linkType := "official_store"
		actionLabel := "Official store"
		listingVerified := false
		verifiedAt := ""

		// Upgrade to "View product" ONLY if an official product URL and title pass strict variant & direct URL verification
		if vl, ok := verifiedByMerchant["manufacturer"]; ok &&
			strings.Contains(strings.ToLower(vl.URL), strings.ToLower(mfg.Domain)) {
			mfgURL = vl.URL
			linkType = "verified_product"
			actionLabel = "View product"
			listingVerified = true
			verifiedAt = nowISO
		} else if target.OfficialURL != "" &&
			ValidateListingIdentity(searchModel, firstNonEmpty(target.OfficialTitle, searchModel), target.OfficialURL, mfg.Domain) &&
			strings.Contains(strings.ToLower(target.OfficialURL), strings.ToLower(mfg.Domain)) &&
			target.OfficialTitle != "" {
			mfgURL = target.OfficialURL
			linkType = "verified_product"
			actionLabel = "View product"
			listingVerified = true
			verifiedAt = nowISO
		}

		if ValidateMerchantURL(mfgURL, mfg.Domain) {
			seenMerchants["manufacturer"] = true
			offers = append(offers, models.MerchantOffer{
				MerchantID:      "manufacturer",
				MerchantName:    mfg.Brand,
				MerchantType:    "Manufacturer",
				ProductQuery:    searchModel,
				ExactVariant:    searchModel,
				StorageVariant:  storageVariant,
				Domain:          mfg.Domain,
				URL:             mfgURL,
				LinkType:        linkType,
				ActionLabel:     actionLabel,
				ListingVerified: listingVerified,
				PriceVerified:   false,
				IsAffiliate:     false,
				GeneratedAt:     nowISO,
				VerifiedAt:      verifiedAt,
			})
		}
	}

	// 2. Neutral Retailer & Marketplace Providers (never ordered by commission)
	hasAffiliate := false
	for _, provider := range defaultRetailerProviders {
		offer, ok := provider.BuildOffer(ctx, target)
		if !ok || seenMerchants[offer.MerchantID] {
			continue
		}

		// Upgrade to verified product listing ONLY if an authorized candidate listing passed ValidateListingIdentity
		if vl, hasVL := verifiedByMerchant[strings.ToLower(offer.MerchantID)]; hasVL &&
			strings.Contains(strings.ToLower(vl.URL), strings.ToLower(offer.Domain)) {
			finalURL, isAff, affNet := WrapAffiliateURL(vl.URL, offer.MerchantID)
			offer.URL = finalURL
			offer.ExactVariant = strings.TrimSpace(vl.Title)
			offer.LinkType = "verified_product"
			offer.ActionLabel = "View product"
			offer.ListingVerified = true
			offer.VerifiedAt = nowISO
			offer.IsAffiliate = isAff
			offer.AffiliateNetwork = affNet
			if vl.PriceVerified && vl.Price > 0 {
				offer.Price = vl.Price
				offer.PriceVerified = true
			}
			if vl.InStock != nil {
				offer.InStock = vl.InStock
			}
		}

		seenMerchants[offer.MerchantID] = true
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
		StorageVariant:      storageVariant,
		Category:            category,
		Offers:              offers,
		PriceDisclaimer:     "Prices and availability must be confirmed on the retailer's website.",
		AffiliateDisclosure: affiliateDisclosure,
		GeneratedAt:         nowISO,
	}
}

func firstNonEmpty(a, b string) string {
	if strings.TrimSpace(a) != "" {
		return strings.TrimSpace(a)
	}
	return strings.TrimSpace(b)
}
