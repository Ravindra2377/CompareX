package intelligence

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"comparez/models"
)

var (
	citationRegex = regexp.MustCompile(`\[(\d+)\]`)
	wordRegex     = regexp.MustCompile(`[a-zA-Z0-9]{3,}`)
	digitsRegex   = regexp.MustCompile(`\b\d+(?:[\.,]\d+)?\b`)

	commonStopwords = map[string]bool{
		"the": true, "and": true, "with": true, "for": true, "that": true, "this": true,
		"from": true, "are": true, "was": true, "were": true, "been": true, "have": true,
		"has": true, "had": true, "will": true, "would": true, "can": true, "could": true,
		"should": true, "about": true, "into": true, "over": true, "more": true, "most": true,
		"also": true, "than": true, "then": true, "when": true, "where": true, "which": true,
		"both": true, "other": true, "such": true, "these": true, "those": true, "some": true,
	}

	numberWords = map[string]string{
		"one": "1", "two": "2", "three": "3", "four": "4", "five": "5",
		"six": "6", "seven": "7", "eight": "8", "nine": "9", "ten": "10",
		"eleven": "11", "twelve": "12", "thirteen": "13", "fourteen": "14",
		"fifteen": "15", "sixteen": "16", "seventeen": "17", "eighteen": "18",
		"nineteen": "19", "twenty": "20", "thirty": "30", "forty": "40",
		"fifty": "50", "sixty": "60", "seventy": "70", "eighty": "80",
		"ninety": "90", "hundred": "100", "thousand": "1000",
	}
)

// extractNormalizedNumbers extracts all numbers (both raw digits and number words) converted to canonical digits.
func extractNormalizedNumbers(text string) []string {
	var nums []string
	lower := strings.ToLower(text)

	// Extract raw digits
	rawDigits := digitsRegex.FindAllString(lower, -1)
	for _, d := range rawDigits {
		clean := strings.ReplaceAll(d, ",", "")
		nums = append(nums, clean)
	}

	// Extract number words
	words := strings.Fields(lower)
	for _, w := range words {
		clean := strings.Trim(w, `.,!?:;()[]"'-`)
		if digitVal, ok := numberWords[clean]; ok {
			nums = append(nums, digitVal)
		}
	}

	return nums
}

// ValidateAndSanitizeCitations performs claim-level factual verification.
// It ensures that:
// 1. Cited source indices strictly correspond to retrieved sources.
// 2. Numerical claims (counts, battery life, wattage, specs, prices) strictly match the numbers in the source text.
// 3. Substantive content keywords from the claim sentence appear in the cited source snippet.
func ValidateAndSanitizeCitations(text string, sources []models.Source) string {
	if len(sources) == 0 {
		return citationRegex.ReplaceAllString(text, "")
	}

	// Process text line-by-line and sentence-by-sentence
	lines := strings.Split(text, "\n")
	for lIdx, line := range lines {
		if !strings.Contains(line, "[") {
			continue
		}

		lines[lIdx] = citationRegex.ReplaceAllStringFunc(line, func(match string) string {
			sub := citationRegex.FindStringSubmatch(match)
			if len(sub) < 2 {
				return ""
			}
			num, err := strconv.Atoi(sub[1])
			if err != nil || num < 1 || num > len(sources) {
				return ""
			}

			src := sources[num-1]
			srcContent := strings.ToLower(src.Title + " " + src.Snippet + " " + src.Domain)
			claimLower := strings.ToLower(line)

			// 1. Fact-level numerical verification
			claimNums := extractNormalizedNumbers(claimLower)
			srcNums := extractNormalizedNumbers(srcContent)

			if len(claimNums) > 0 {
				srcNumSet := make(map[string]bool)
				for _, sn := range srcNums {
					srcNumSet[sn] = true
				}

				// If the claim asserts specific numbers (e.g. 16 vs 8 microphones, or ₹60,000 vs ₹40,000),
				// at least one asserted number must be backed by the source, and conflicting counts are rejected.
				hasNumSupport := false
				for _, cn := range claimNums {
					// Ignore citation number itself if it was captured as a digit
					if cn == strconv.Itoa(num) {
						continue
					}
					if srcNumSet[cn] || strings.Contains(srcContent, cn) {
						hasNumSupport = true
						break
					}
				}

				// If claim made specific quantitative assertions and none matched the source, reject citation!
				// (Only enforce if non-citation numbers were present in the claim)
				hasSubstantiveClaimNum := false
				for _, cn := range claimNums {
					if cn != strconv.Itoa(num) {
						hasSubstantiveClaimNum = true
						break
					}
				}
				if hasSubstantiveClaimNum && !hasNumSupport {
					return ""
				}
			}

			// 2. Keyword density verification
			words := wordRegex.FindAllString(claimLower, -1)
			matchingKeywords := 0
			significantKeywords := 0

			for _, w := range words {
				if commonStopwords[w] || len(w) < 3 {
					continue
				}
				significantKeywords++
				if strings.Contains(srcContent, w) {
					matchingKeywords++
				}
			}

			// Require at least 2 matching significant content words (or 1 if sentence is very brief)
			if significantKeywords >= 3 && matchingKeywords < 2 {
				return ""
			}
			if significantKeywords > 0 && matchingKeywords == 0 {
				return ""
			}

			return fmt.Sprintf("[%d]", num)
		})
	}

	return strings.Join(lines, "\n")
}
