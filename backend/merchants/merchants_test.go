package merchants

import (
	"context"
	"testing"

	"comparez/models"
	"github.com/stretchr/testify/assert"
)

func TestValidateMerchantURL_RejectsUntrustedAndInsecureLinks(t *testing.T) {
	assert.True(t, ValidateMerchantURL("https://www.apple.com/in/iphone/"))
	assert.True(t, ValidateMerchantURL("https://www.amazon.in/s?k=Apple+iPhone+15"))
	assert.True(t, ValidateMerchantURL("https://www.flipkart.com/search?q=Apple+iPhone+15"))
	assert.True(t, ValidateMerchantURL("https://www.croma.com/searchB?q=Apple+iPhone+15"))
	assert.True(t, ValidateMerchantURL("https://www.reliancedigital.in/search?q=Apple+iPhone+15"))

	// Reject HTTP, malformed, or untrusted domains
	assert.False(t, ValidateMerchantURL("http://www.amazon.in/s?k=test"))
	assert.False(t, ValidateMerchantURL("https://hallucinated-shop-example.com/buy/iphone-18"))
	assert.False(t, ValidateMerchantURL("javascript:alert(1)"))
}

func TestValidateExactVariantMatch_PreventsVariantAndStorageSubstitution(t *testing.T) {
	assert.True(t, ValidateExactVariantMatch("Apple iPhone 15", "Apple iPhone 15 (128GB)"))
	assert.True(t, ValidateExactVariantMatch("iPhone 18 Pro Max", "Apple iPhone 18 Pro Max 256GB"))
	assert.True(t, ValidateExactVariantMatch("Apple iPhone 15 128GB", "Apple iPhone 15 (128GB) Blue"))

	// Never substitute different generations, variants, or conflicting/missing storage capacities
	assert.False(t, ValidateExactVariantMatch("iPhone 15", "Apple iPhone 16 (128GB)"))
	assert.False(t, ValidateExactVariantMatch("iPhone 18 Pro", "Apple iPhone 18 Pro Max"))
	assert.False(t, ValidateExactVariantMatch("Samsung Galaxy S25", "Samsung Galaxy S25 Ultra"))
	assert.False(t, ValidateExactVariantMatch("Apple iPhone 15 256GB", "Apple iPhone 15 128GB"))
	assert.False(t, ValidateExactVariantMatch("Apple iPhone 15 256GB", "Apple iPhone 15 - Black"))
}

func TestValidateListingIdentity_SeparatesDomainValidationFromListingVerification(t *testing.T) {
	// Search URL has a valid domain, but is NOT a direct verified product listing
	assert.False(t, ValidateListingIdentity(
		"Apple iPhone 15",
		"Apple iPhone 15 (128GB)",
		"https://www.amazon.in/s?k=Apple+iPhone+15",
	))

	// Direct product URL with wrong model generation is rejected
	assert.False(t, ValidateListingIdentity(
		"Apple iPhone 15",
		"Apple iPhone 16 (128GB)",
		"https://www.amazon.in/Apple-iPhone-16-128GB/dp/B0EXAMPLE1",
	))

	// Direct product URL with exact model + variant match passes listing verification
	assert.True(t, ValidateListingIdentity(
		"Apple iPhone 15 128GB",
		"Apple iPhone 15 (128GB) - Black",
		"https://www.amazon.in/Apple-iPhone-15-128GB-Black/dp/B0CHX1W1XY",
		"amazon.in",
	))

	// Security: query-string domain spoofing must NEVER pass URLMatchesDomain or ValidateListingIdentity
	assert.False(t, URLMatchesDomain("https://www.amazon.in/dp/B0CHX1W1XY?ref=flipkart.com", "flipkart.com"))
	assert.False(t, ValidateListingIdentity(
		"Apple iPhone 15 128GB",
		"Apple iPhone 15 (128GB) - Black",
		"https://www.amazon.in/Apple-iPhone-15-128GB-Black/dp/B0CHX1W1XY?ref=flipkart.com",
		"flipkart.com",
	))
}

func TestDiscoverMerchantOffers_LabelsAndCategoryFiltering(t *testing.T) {
	resp := DiscoverMerchantOffers(context.Background(), models.WhereToBuyRequest{
		Query:    "iphone15",
		Brand:    "Apple",
		Category: "Smartphones",
	})

	assert.Equal(t, "Apple iPhone 15", resp.NormalizedModel)
	assert.Equal(t, "Apple", resp.Brand)
	assert.Equal(t, "Prices and availability must be confirmed on the retailer's website.", resp.PriceDisclaimer)
	assert.GreaterOrEqual(t, len(resp.Offers), 5)

	// Official manufacturer first ("Official store"), followed by Amazon, Flipkart, Croma, Reliance Digital ("Search product")
	assert.Equal(t, "Apple", resp.Offers[0].MerchantName)
	assert.Equal(t, "Manufacturer", resp.Offers[0].MerchantType)
	assert.Equal(t, "official_store", resp.Offers[0].LinkType)
	assert.Equal(t, "Official store", resp.Offers[0].ActionLabel)
	assert.False(t, resp.Offers[0].ListingVerified)
	assert.NotEmpty(t, resp.Offers[0].GeneratedAt)
	assert.Empty(t, resp.Offers[0].VerifiedAt)

	assert.Equal(t, "Amazon", resp.Offers[1].MerchantName)
	assert.Equal(t, "Flipkart", resp.Offers[2].MerchantName)
	assert.Equal(t, "Croma", resp.Offers[3].MerchantName)
	assert.Equal(t, "Reliance Digital", resp.Offers[4].MerchantName)

	for i, o := range resp.Offers {
		assert.True(t, ValidateMerchantURL(o.URL))
		assert.False(t, o.PriceVerified, "Level 1 offers must never claim unverified live prices")
		assert.Equal(t, float64(0), o.Price)
		if i > 0 {
			assert.Equal(t, "retailer_search", o.LinkType)
			assert.Equal(t, "Search product", o.ActionLabel)
			assert.False(t, o.ListingVerified)
		}
	}

	// Grocery query includes grocery retailers instead of electronics-only stores
	grocResp := DiscoverMerchantOffers(context.Background(), models.WhereToBuyRequest{
		Query:    "Cold-Pressed Mustard Oil",
		Category: "Groceries & Nutrition",
	})
	var grocMerchants []string
	for _, o := range grocResp.Offers {
		grocMerchants = append(grocMerchants, o.MerchantName)
	}
	assert.Contains(t, grocMerchants, "Amazon")
	assert.Contains(t, grocMerchants, "BigBasket")
	assert.Contains(t, grocMerchants, "Blinkit")
	assert.NotContains(t, grocMerchants, "Croma")
	assert.NotContains(t, grocMerchants, "Reliance Digital")

	// Non-electronics general product (e.g. running shoes / books) excludes Croma and Reliance Digital
	generalResp := DiscoverMerchantOffers(context.Background(), models.WhereToBuyRequest{
		Query:    "Nike Pegasus 41 Running Shoes",
		Category: "Footwear & Apparel",
	})
	var generalMerchants []string
	for _, o := range generalResp.Offers {
		generalMerchants = append(generalMerchants, o.MerchantName)
	}
	assert.Contains(t, generalMerchants, "Amazon")
	assert.Contains(t, generalMerchants, "Flipkart")
	assert.NotContains(t, generalMerchants, "Croma")
	assert.NotContains(t, generalMerchants, "Reliance Digital")
	assert.NotContains(t, generalMerchants, "BigBasket")

	// Automotive vehicle (Tata Punch EV) shows official manufacturer store, not Croma/Amazon
	autoResp := DiscoverMerchantOffers(context.Background(), models.WhereToBuyRequest{
		Query:    "Tata Punch EV",
		Brand:    "Tata",
		Category: "Automotive & Mobility",
	})
	assert.Len(t, autoResp.Offers, 1)
	assert.Equal(t, "Tata Motors", autoResp.Offers[0].MerchantName)
	assert.Equal(t, "Official store", autoResp.Offers[0].ActionLabel)
}

func TestDiscoverMerchantOffers_UpgradesToViewProductOnlyWhenListingVerified(t *testing.T) {
	resp := DiscoverMerchantOffers(context.Background(), models.WhereToBuyRequest{
		Query:    "Apple iPhone 15 128GB",
		Brand:    "Apple",
		Category: "Smartphones",
		VerifiedListings: []models.VerifiedListingInput{
			{
				MerchantID: "amazon_in",
				Title:      "Apple iPhone 15 (128GB) - Blue",
				URL:        "https://www.amazon.in/Apple-iPhone-15-128GB-Blue/dp/B0CHX2F5QT",
			},
			{
				// Mismatched variant (Pro Max instead of base 15) must be rejected and remain a search link
				MerchantID: "flipkart",
				Title:      "Apple iPhone 15 Pro Max (256GB)",
				URL:        "https://www.flipkart.com/apple-iphone-15-pro-max/p/itm123456",
			},
		},
	})

	var amazonOffer, flipkartOffer models.MerchantOffer
	for _, o := range resp.Offers {
		if o.MerchantID == "amazon_in" {
			amazonOffer = o
		}
		if o.MerchantID == "flipkart" {
			flipkartOffer = o
		}
	}

	assert.Equal(t, "verified_product", amazonOffer.LinkType)
	assert.Equal(t, "View product", amazonOffer.ActionLabel)
	assert.True(t, amazonOffer.ListingVerified)
	assert.NotEmpty(t, amazonOffer.VerifiedAt)

	assert.Equal(t, "retailer_search", flipkartOffer.LinkType)
	assert.Equal(t, "Search product", flipkartOffer.ActionLabel)
	assert.False(t, flipkartOffer.ListingVerified)
	assert.Empty(t, flipkartOffer.VerifiedAt)
}

func TestWrapAffiliateURL_OptInAndTransparentDisclosure(t *testing.T) {
	t.Setenv("AMAZON_IN_PARTNER_TAG", "comparez-21")
	resp := DiscoverMerchantOffers(context.Background(), models.WhereToBuyRequest{
		Query: "Sony WH-1000XM5",
	})

	assert.NotEmpty(t, resp.AffiliateDisclosure)
	var amazonOffer models.MerchantOffer
	for _, o := range resp.Offers {
		if o.MerchantID == "amazon_in" {
			amazonOffer = o
		}
	}
	assert.True(t, amazonOffer.IsAffiliate)
	assert.Contains(t, amazonOffer.URL, "tag=comparez-21")
	// Manufacturer remains first even when Amazon has affiliate tag
	assert.Equal(t, "Sony", resp.Offers[0].MerchantName)
	assert.False(t, resp.Offers[0].IsAffiliate)
}
