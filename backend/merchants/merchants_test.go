package merchants

import (
	"context"
	"testing"

	"comparez/models"
	"github.com/stretchr/testify/assert"
)

func TestValidateMerchantURL_RejectsUntrustedAndInsecureLinks(t *testing.T) {
	assert.True(t, ValidateMerchantURL("https://www.apple.com/in/shop/buy-iphone/iphone-15"))
	assert.True(t, ValidateMerchantURL("https://www.amazon.in/s?k=Apple+iPhone+15"))
	assert.True(t, ValidateMerchantURL("https://www.flipkart.com/search?q=Apple+iPhone+15"))
	assert.True(t, ValidateMerchantURL("https://www.croma.com/searchB?q=Apple+iPhone+15"))
	assert.True(t, ValidateMerchantURL("https://www.reliancedigital.in/search?q=Apple+iPhone+15"))

	// Reject HTTP, malformed, or untrusted domains
	assert.False(t, ValidateMerchantURL("http://www.amazon.in/s?k=test"))
	assert.False(t, ValidateMerchantURL("https://hallucinated-shop-example.com/buy/iphone-18"))
	assert.False(t, ValidateMerchantURL("javascript:alert(1)"))
}

func TestValidateExactVariantMatch_PreventsVariantSubstitution(t *testing.T) {
	assert.True(t, ValidateExactVariantMatch("Apple iPhone 15", "Apple iPhone 15 (128GB)"))
	assert.True(t, ValidateExactVariantMatch("iPhone 18 Pro Max", "Apple iPhone 18 Pro Max 256GB"))

	// Never substitute different generations or variants
	assert.False(t, ValidateExactVariantMatch("iPhone 15", "Apple iPhone 16 (128GB)"))
	assert.False(t, ValidateExactVariantMatch("iPhone 18 Pro", "Apple iPhone 18 Pro Max"))
	assert.False(t, ValidateExactVariantMatch("Samsung Galaxy S25", "Samsung Galaxy S25 Ultra"))
}

func TestDiscoverMerchantOffers_TechAndGroceryCategories(t *testing.T) {
	resp := DiscoverMerchantOffers(context.Background(), models.WhereToBuyRequest{
		Query:    "iphone15",
		Brand:    "Apple",
		Category: "Smartphones",
	})

	assert.Equal(t, "Apple iPhone 15", resp.NormalizedModel)
	assert.Equal(t, "Apple", resp.Brand)
	assert.Equal(t, "Check the retailer for current price and availability.", resp.PriceDisclaimer)
	assert.GreaterOrEqual(t, len(resp.Offers), 5)

	// Official manufacturer first, followed by Amazon, Flipkart, Croma, Reliance Digital
	assert.Equal(t, "Apple", resp.Offers[0].MerchantName)
	assert.Equal(t, "Manufacturer", resp.Offers[0].MerchantType)
	assert.Equal(t, "Amazon", resp.Offers[1].MerchantName)
	assert.Equal(t, "Flipkart", resp.Offers[2].MerchantName)
	assert.Equal(t, "Croma", resp.Offers[3].MerchantName)
	assert.Equal(t, "Reliance Digital", resp.Offers[4].MerchantName)

	for _, o := range resp.Offers {
		assert.True(t, ValidateMerchantURL(o.URL))
		assert.False(t, o.PriceVerified, "Level 1 offers must never claim unverified live prices")
		assert.Equal(t, float64(0), o.Price)
		assert.Equal(t, "View product", o.ActionLabel)
	}

	// Grocery query includes grocery retailers instead of electronics-only stores
	grocResp := DiscoverMerchantOffers(context.Background(), models.WhereToBuyRequest{
		Query:    "Cold-Pressed Mustard Oil",
		Category: "Groceries & Nutrition",
	})
	var merchantNames []string
	for _, o := range grocResp.Offers {
		merchantNames = append(merchantNames, o.MerchantName)
	}
	assert.Contains(t, merchantNames, "Amazon")
	assert.Contains(t, merchantNames, "BigBasket")
	assert.Contains(t, merchantNames, "Blinkit")
	assert.NotContains(t, merchantNames, "Croma")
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
