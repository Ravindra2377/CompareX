package models

// MerchantOffer represents a validated purchase destination for a specific product model.
// Under V10.6 (Level 1), PriceVerified is false and Price is omitted unless obtained from an authorised merchant API.
type MerchantOffer struct {
	MerchantID       string  `json:"merchant_id"`
	MerchantName     string  `json:"merchant_name"`
	MerchantType     string  `json:"merchant_type"` // "Manufacturer" | "Online marketplace" | "Electronics retailer" | "Grocery retailer"
	ProductQuery     string  `json:"product_query"`
	ExactVariant     string  `json:"exact_variant"`
	Domain           string  `json:"domain"`
	URL              string  `json:"url"`
	LinkType         string  `json:"link_type"`    // "official_store" | "retailer_search" | "verified_product"
	ActionLabel      string  `json:"action_label"` // "View product"
	Price            float64 `json:"price,omitempty"`
	PriceVerified    bool    `json:"price_verified"`
	InStock          *bool   `json:"in_stock,omitempty"`
	IsAffiliate      bool    `json:"is_affiliate"`
	AffiliateNetwork string  `json:"affiliate_network,omitempty"`
	VerifiedAt       string  `json:"verified_at"`
}

// WhereToBuyRequest defines inputs for resolving where to buy a specific product.
type WhereToBuyRequest struct {
	Query        string `json:"query" query:"query"`
	ProductID    string `json:"product_id,omitempty" query:"product_id"`
	Brand        string `json:"brand,omitempty" query:"brand"`
	Category     string `json:"category,omitempty" query:"category"`
	OfficialURL  string `json:"official_url,omitempty" query:"official_url"`
}

// WhereToBuyResponse encapsulates validated merchant purchase links and required disclosures.
type WhereToBuyResponse struct {
	Query               string          `json:"query"`
	NormalizedModel     string          `json:"normalized_model"`
	Brand               string          `json:"brand"`
	Category            string          `json:"category"`
	Offers              []MerchantOffer `json:"offers"`
	PriceDisclaimer     string          `json:"price_disclaimer"`
	AffiliateDisclosure string          `json:"affiliate_disclosure,omitempty"`
	GeneratedAt         string          `json:"generated_at"`
}
