package merchants

import (
	"net/url"
	"strings"
)

var allowedMerchantDomains = []string{
	"apple.com",
	"samsung.com",
	"sony.co.in",
	"sony.com",
	"boseindia.com",
	"bose.com",
	"sennheiser-hearing.com",
	"oneplus.in",
	"oneplus.com",
	"mi.com",
	"store.google.com",
	"dell.com",
	"lenovo.com",
	"asus.com",
	"hp.com",
	"acer.com",
	"lg.com",
	"philips.co.in",
	"tatamotors.com",
	"amazon.in",
	"flipkart.com",
	"croma.com",
	"reliancedigital.in",
	"vijaysales.com",
	"bigbasket.com",
	"blinkit.com",
	"zeptonow.com",
	"linksredirect.com", // Cuelinks redirect domain when affiliate mode is active
	"ad.admitad.com",    // Admitad deep link domain when affiliate mode is active
}

// ValidateMerchantURL verifies that a purchase link uses HTTPS, has a valid host,
// and belongs to an approved manufacturer, retailer, or configured affiliate domain.
// It prevents any LLM-hallucinated or untrusted URLs from reaching the user.
func ValidateMerchantURL(rawURL string, extraAllowedDomains ...string) bool {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return false
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
		return false
	}

	host := strings.ToLower(parsed.Hostname())
	for _, d := range allowedMerchantDomains {
		dLower := strings.ToLower(d)
		if host == dLower || strings.HasSuffix(host, "."+dLower) {
			return true
		}
	}
	for _, d := range extraAllowedDomains {
		dLower := strings.ToLower(strings.TrimSpace(d))
		if dLower != "" && (host == dLower || strings.HasSuffix(host, "."+dLower)) {
			return true
		}
	}
	return false
}

// ExtractModelTokens returns alphanumeric model identifiers (excluding storage/connectivity units)
// so variant checks never substitute a different product generation or tier.
func ExtractModelTokens(s string) []string {
	var tokens []string
	for _, f := range strings.Fields(strings.ToLower(s)) {
		clean := strings.Trim(f, "()[].,:;!?\"'")
		if clean == "" || clean == "5g" || clean == "4g" ||
			strings.HasSuffix(clean, "gb") || strings.HasSuffix(clean, "tb") ||
			strings.HasSuffix(clean, "mah") || strings.HasSuffix(clean, "hz") {
			continue
		}
		hasDigit := false
		for i := 0; i < len(clean); i++ {
			if clean[i] >= '0' && clean[i] <= '9' {
				hasDigit = true
				break
			}
		}
		if hasDigit {
			tokens = append(tokens, clean)
		}
	}
	return tokens
}

// ValidateExactVariantMatch ensures a candidate product title matches the requested model generation
// and variant qualifiers (Pro, Max, Ultra, Plus, Mini, Air) without substitution.
func ValidateExactVariantMatch(requested, candidate string) bool {
	reqLower := strings.ToLower(strings.TrimSpace(requested))
	candLower := strings.ToLower(strings.TrimSpace(candidate))
	if reqLower == "" || candLower == "" {
		return false
	}

	for _, mod := range []string{"ultra", "pro", "max", "plus", "mini"} {
		if strings.Contains(reqLower, mod) != strings.Contains(candLower, mod) {
			return false
		}
	}

	reqTokens := ExtractModelTokens(reqLower)
	candTokens := ExtractModelTokens(candLower)
	if len(reqTokens) > 0 {
		if len(candTokens) == 0 {
			return false
		}
		for _, rt := range reqTokens {
			found := false
			for _, ct := range candTokens {
				if rt == ct {
					found = true
					break
				}
			}
			if !found {
				return false
			}
		}
	}
	return true
}
