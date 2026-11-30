package merchants

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"strings"
	"time"

	"comparez/models"
)

// AmazonIndiaProvider builds validated Amazon India (amazon.in) product destination links.
// When Amazon Creators API credentials (AMAZON_CREATORS_ACCESS_KEY / SECRET_KEY / PARTNER_TAG) are
// approved and configured, Level 2 product lookup can be activated without changing caller code.
type AmazonIndiaProvider struct{}

func NewAmazonIndiaProvider() *AmazonIndiaProvider {
	return &AmazonIndiaProvider{}
}

func (a *AmazonIndiaProvider) ID() string   { return "amazon_in" }
func (a *AmazonIndiaProvider) Name() string { return "Amazon" }
func (a *AmazonIndiaProvider) Type() string { return "Online marketplace" }

func (a *AmazonIndiaProvider) SupportsCategory(category string) bool {
	return !IsAutomotiveOrMobilityCategory(category)
}

func IsAmazonCreatorsAPIConfigured() bool {
	return strings.TrimSpace(os.Getenv("AMAZON_CREATORS_ACCESS_KEY")) != "" &&
		strings.TrimSpace(os.Getenv("AMAZON_CREATORS_SECRET_KEY")) != "" &&
		strings.TrimSpace(os.Getenv("AMAZON_IN_PARTNER_TAG")) != ""
}

func (a *AmazonIndiaProvider) BuildOffer(_ context.Context, target ResolvedMerchantTarget) (models.MerchantOffer, bool) {
	if !a.SupportsCategory(target.Category) {
		return models.MerchantOffer{}, false
	}
	q := strings.TrimSpace(target.NormalizedModel)
	if q == "" {
		return models.MerchantOffer{}, false
	}

	rawURL := fmt.Sprintf("https://www.amazon.in/s?k=%s", url.QueryEscape(q))
	if !ValidateMerchantURL(rawURL) {
		return models.MerchantOffer{}, false
	}

	finalURL, isAff, affNet := WrapAffiliateURL(rawURL, a.ID())
	nowISO := time.Now().UTC().Format(time.RFC3339)

	return models.MerchantOffer{
		MerchantID:       a.ID(),
		MerchantName:     a.Name(),
		MerchantType:     a.Type(),
		ProductQuery:     q,
		ExactVariant:     q,
		StorageVariant:   target.StorageVariant,
		Domain:           "amazon.in",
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
