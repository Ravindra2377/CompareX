package merchants

import (
	"context"

	"comparez/models"
)

// ResolvedMerchantTarget represents a canonical product model resolved for retailer link lookup.
type ResolvedMerchantTarget struct {
	RawQuery        string
	NormalizedModel string
	Brand           string
	StorageVariant  string
	Category        string
	Market          string // "IN"
	OfficialURL     string
	OfficialTitle   string
}

// MerchantProvider is the common interface implemented by manufacturer, marketplace, and retailer link providers.
type MerchantProvider interface {
	ID() string
	Name() string
	Type() string
	SupportsCategory(category string) bool
	BuildOffer(ctx context.Context, target ResolvedMerchantTarget) (models.MerchantOffer, bool)
}
