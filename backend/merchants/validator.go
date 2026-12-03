package merchants

import (
	"net/url"
	"regexp"
	"strings"
)

var allowedMerchantDomains = []string{
	"apple.com",
	"samsung.com",
	"sony.co.in",
	"sony.com",
	"boseindia.com",
	"bose.com",
	"jbl.com",
	"in.jbl.com",
	"boat-lifestyle.com",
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

var storageTokenRe = regexp.MustCompile(`(?i)\b(\d+)\s*(gb|tb)\b`)

// AllowedMerchantDomains returns a copy of the authoritative approved merchant domains list.
func AllowedMerchantDomains() []string {
	out := make([]string, len(allowedMerchantDomains))
	copy(out, allowedMerchantDomains)
	return out
}

// ValidateMerchantURL verifies that a purchase link uses HTTPS, has a valid host,
// and belongs to an approved manufacturer, retailer, or configured affiliate domain.
// Note: Domain validation alone does NOT make a link a verified product listing.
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

// IsDirectProductURL checks whether a validated URL points to an actual product detail page
// rather than a search results page or generic homepage.
func IsDirectProductURL(rawURL string) bool {
	if !ValidateMerchantURL(rawURL) {
		return false
	}
	parsed, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return false
	}
	pathLower := strings.ToLower(strings.TrimSpace(parsed.Path))
	if pathLower == "" || pathLower == "/" || pathLower == "/in" || pathLower == "/in/" ||
		pathLower == "/en-in" || pathLower == "/en-in/" {
		return false
	}
	// Reject search URLs
	if strings.Contains(pathLower, "/search") || strings.HasPrefix(pathLower, "/s") ||
		strings.Contains(pathLower, "/ps/") || strings.Contains(pathLower, "/aisearch") {
		return false
	}
	q := parsed.Query()
	if q.Get("k") != "" || q.Get("q") != "" || q.Get("searchvalue") != "" {
		return false
	}
	// Require meaningful path depth or known product detail path patterns
	segments := strings.Split(strings.Trim(pathLower, "/"), "/")
	return len(segments) >= 2
}

// ExtractStorageTokens returns normalized storage capacity tokens (e.g. "128gb", "256gb", "1tb").
func ExtractStorageTokens(s string) []string {
	matches := storageTokenRe.FindAllStringSubmatch(strings.ToLower(s), -1)
	var out []string
	seen := make(map[string]bool)
	for _, m := range matches {
		if len(m) >= 3 {
			tok := m[1] + m[2]
			if !seen[tok] {
				seen[tok] = true
				out = append(out, tok)
			}
		}
	}
	return out
}

// ExtractModelTokens returns alphanumeric model identifiers (excluding storage/connectivity units)
// so variant checks never substitute a different product generation or tier.
func ExtractModelTokens(s string) []string {
	cleaned := storageTokenRe.ReplaceAllString(strings.ToLower(s), " ")
	var tokens []string
	for _, f := range strings.Fields(cleaned) {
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

// ValidateExactVariantMatch ensures a candidate product title matches the requested brand, model generation,
// storage capacity (when requested), and variant qualifiers (Pro, Max, Ultra, Plus, Mini, Air, FE, Lite) without substitution.
func ValidateExactVariantMatch(requested, candidate string) bool {
	reqLower := strings.ToLower(strings.TrimSpace(requested))
	candLower := strings.ToLower(strings.TrimSpace(candidate))
	if reqLower == "" || candLower == "" {
		return false
	}

	// 1. Variant tier qualifier parity
	for _, mod := range []string{"ultra", "pro", "max", "plus", "mini", "fe", "lite"} {
		if containsWordToken(reqLower, mod) != containsWordToken(candLower, mod) {
			return false
		}
	}

	// 2. Storage variant parity when the requested query specifies a storage size (e.g. 128GB vs 256GB).
	// If the user explicitly requested a storage size, a listing that omits storage MUST NOT pass as an exact match.
	reqStorage := ExtractStorageTokens(reqLower)
	candStorage := ExtractStorageTokens(candLower)
	if len(reqStorage) > 0 {
		if len(candStorage) == 0 {
			return false
		}
		for _, rs := range reqStorage {
			found := false
			for _, cs := range candStorage {
				if rs == cs {
					found = true
					break
				}
			}
			if !found {
				return false
			}
		}
	}

	// 3. Model number / generation parity (e.g. 15 vs 16 vs 18, s24 vs s25, xm4 vs xm5)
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

func containsWordToken(s, word string) bool {
	for _, f := range strings.FieldsFunc(s, func(r rune) bool {
		return (r < 'a' || r > 'z') && (r < '0' || r > '9')
	}) {
		if f == word {
			return true
		}
	}
	return false
}

// URLMatchesDomain strictly verifies that a URL's parsed hostname matches the target domain
// (exact match or subdomain) so query strings or paths cannot spoof another merchant's domain.
func URLMatchesDomain(rawURL, domain string) bool {
	dLower := strings.ToLower(strings.TrimSpace(domain))
	if dLower == "" {
		return false
	}
	parsed, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
		return false
	}
	host := strings.ToLower(parsed.Hostname())
	return host == dLower || strings.HasSuffix(host, "."+dLower)
}

// ValidateListingIdentity verifies both the destination URL and the exact product variant identity
// before an offer can be upgraded from a search link ("Search product") to a verified listing ("View product").
func ValidateListingIdentity(requestedModel, listingTitle, listingURL string, allowedDomain ...string) bool {
	if !ValidateMerchantURL(listingURL, allowedDomain...) {
		return false
	}
	if len(allowedDomain) > 0 {
		matched := false
		for _, d := range allowedDomain {
			if URLMatchesDomain(listingURL, d) {
				matched = true
				break
			}
		}
		if !matched {
			return false
		}
	}
	if !IsDirectProductURL(listingURL) {
		return false
	}
	if strings.TrimSpace(listingTitle) == "" {
		return false
	}
	return ValidateExactVariantMatch(requestedModel, listingTitle)
}
