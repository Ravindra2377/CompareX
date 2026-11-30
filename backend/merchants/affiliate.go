package merchants

import (
	"fmt"
	"net/url"
	"os"
	"strings"
)

// WrapAffiliateURL converts a validated retailer URL into an affiliate URL ONLY when the corresponding
// affiliate credentials are explicitly configured in the environment.
// Under V10.6 (no credentials configured), it returns the unmodified retailer URL with isAffiliate=false.
func WrapAffiliateURL(rawURL, merchantID string) (string, bool, string) {
	if !ValidateMerchantURL(rawURL) {
		return rawURL, false, ""
	}

	// 1. Direct Amazon India Associates tag (when AMAZON_IN_PARTNER_TAG is configured)
	if merchantID == "amazon_in" {
		if tag := strings.TrimSpace(os.Getenv("AMAZON_IN_PARTNER_TAG")); tag != "" {
			if u, err := url.Parse(rawURL); err == nil {
				q := u.Query()
				q.Set("tag", tag)
				u.RawQuery = q.Encode()
				return u.String(), true, "Amazon India Associates"
			}
		}
	}

	// 2. Direct Flipkart Affiliate ID (when FLIPKART_AFFILIATE_ID is configured)
	if merchantID == "flipkart" {
		if affID := strings.TrimSpace(os.Getenv("FLIPKART_AFFILIATE_ID")); affID != "" {
			if u, err := url.Parse(rawURL); err == nil {
				q := u.Query()
				q.Set("affid", affID)
				u.RawQuery = q.Encode()
				return u.String(), true, "Flipkart Affiliate"
			}
		}
	}

	// 3. Cuelinks Monetisation Wrapper (when CUELINKS_PUB_ID is configured and merchant is not an OEM)
	if merchantID != "manufacturer" {
		if pubID := strings.TrimSpace(os.Getenv("CUELINKS_PUB_ID")); pubID != "" {
			wrapped := fmt.Sprintf("https://linksredirect.com/?pub_id=%s&url=%s",
				url.QueryEscape(pubID),
				url.QueryEscape(rawURL),
			)
			if ValidateMerchantURL(wrapped) {
				return wrapped, true, "Cuelinks"
			}
		}
	}

	return rawURL, false, ""
}
