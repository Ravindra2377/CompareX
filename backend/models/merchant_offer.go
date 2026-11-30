package models

// MerchantOffer represents a purchase destination for a specific product model.
// Under V10.6.1, search links ("Search product"), official store pages ("Official store"),
// and independently verified exact product listings ("View product") are explicitly distinguished.
type MerchantOffer struct {
	MerchantID       string  `json:"merchant_id"`
	MerchantName     string  `json:"merchant_name"`
	MerchantType     string  `json:"merchant_type"` // "Manufacturer" | "Online marketplace" | "Electronics retailer" | "Grocery retailer"
	ProductQuery     string  `json:"product_query"`
	ExactVariant     string  `json:"exact_variant"`
	StorageVariant   string  `json:"storage_variant,omitempty"`
	Domain           string  `json:"domain"`
	URL              string  `json:"url"`
	LinkType         string  `json:"link_type"`    // "official_store" | "retailer_search" | "verified_product"
	ActionLabel      string  `json:"action_label"` // "Official store" | "Search product" | "View product"
	ListingVerified  bool    `json:"listing_verified"`
	Price            float64 `json:"price,omitempty"`
	PriceVerified    bool    `json:"price_verified"`
	InStock          *bool   `json:"in_stock,omitempty"`
	IsAffiliate      bool    `json:"is_affiliate"`
	AffiliateNetwork string  `json:"affiliate_network,omitempty"`
	GeneratedAt      string  `json:"generated_at"`
	VerifiedAt       string  `json:"verified_at,omitempty"`
}

// VerifiedListingInput allows authorized feeds or API integrations to supply an exact product listing
// that is validated for domain, exact model/variant/storage match, and direct product URL path.
type VerifiedListingInput struct {
	MerchantID    string  `json:"merchant_id"`
	MerchantName  string  `json:"merchant_name,omitempty"`
	MerchantType  string  `json:"merchant_type,omitempty"`
	Title         string  `json:"title"`
	URL           string  `json:"url"`
	Price         float64 `json:"price,omitempty"`
	PriceVerified bool    `json:"price_verified,omitempty"`
	InStock       *bool   `json:"in_stock,omitempty"`
}

// WhereToBuyRequest defines inputs for resolving where to buy a specific product.
type WhereToBuyRequest struct {
	Query            string                 `json:"query" query:"query"`
	ProductID        string                 `json:"product_id,omitempty" query:"product_id"`
	Brand            string                 `json:"brand,omitempty" query:"brand"`
	Category         string                 `json:"category,omitempty" query:"category"`
	OfficialURL      string                 `json:"official_url,omitempty" query:"official_url"`
	OfficialTitle    string                 `json:"official_title,omitempty" query:"official_title"`
	VerifiedListings []VerifiedListingInput `json:"verified_listings,omitempty"`
}

// WhereToBuyResponse encapsulates validated merchant purchase links and required disclosures.
type WhereToBuyResponse struct {
	Query               string          `json:"query"`
	NormalizedModel     string          `json:"normalized_model"`
	Brand               string          `json:"brand"`
	StorageVariant      string          `json:"storage_variant,omitempty"`
	Category            string          `json:"category"`
	Offers              []MerchantOffer `json:"offers"`
	PriceDisclaimer     string          `json:"price_disclaimer"`
	AffiliateDisclosure string          `json:"affiliate_disclosure,omitempty"`
	GeneratedAt         string          `json:"generated_at"`
}

// MerchantClickEvent records an outbound merchant redirect without storing private user prompts.
type MerchantClickEvent struct {
	MerchantID   string `json:"merchant_id"`
	MerchantName string `json:"merchant_name"`
	LinkType     string `json:"link_type"`
	Category     string `json:"category,omitempty"`
	Brand        string `json:"brand,omitempty"`
	Surface      string `json:"surface,omitempty"`
	IsAffiliate  bool   `json:"is_affiliate"`
}
