package intelligence

import (
	"strings"
)

var circularTemplates = []string{
	"direct research synthesis for",
	"live web search returned no immediate external matches",
	"no external verified sources returned for this specific search",
	"live web search returned no results",
}

// IsResponseValid checks whether the synthesized summary is meaningful, relevant, and free of circular templates.
func IsResponseValid(summary string, query string) bool {
	trimmed := strings.TrimSpace(summary)
	if len(trimmed) < 60 {
		return false
	}

	lower := strings.ToLower(trimmed)
	for _, ct := range circularTemplates {
		if strings.Contains(lower, ct) {
			return false
		}
	}

	// Validate topical relevance to the user's prompt
	queryWords := strings.Fields(strings.ToLower(query))
	relevantWordsFound := 0
	for _, qw := range queryWords {
		clean := strings.Trim(qw, `?.,!":;()[]`)
		if len(clean) > 3 {
			if strings.Contains(lower, clean) {
				relevantWordsFound++
			}
		}
	}

	// If query had significant content words, require at least one topical match
	if len(queryWords) >= 2 && relevantWordsFound == 0 {
		return false
	}

	return true
}

// SanitizeFollowUpQuestions eliminates redundant questions like "Compare product specifications"
// and generates category-specific, contextual suggestions.
func SanitizeFollowUpQuestions(questions []string, isComparison bool, category string) []string {
	var cleaned []string
	redundantPatterns := []string{
		"compare product specifications",
		"compare specifications",
		"show me alternative products",
		"analyze pros and cons",
	}

	for _, q := range questions {
		qTrim := strings.TrimSpace(q)
		if qTrim == "" {
			continue
		}
		qLower := strings.ToLower(qTrim)
		isRedundant := false
		if isComparison {
			for _, red := range redundantPatterns {
				if strings.Contains(qLower, red) {
					isRedundant = true
					break
				}
			}
		}
		if !isRedundant {
			cleaned = append(cleaned, qTrim)
		}
	}

	if len(cleaned) < 2 {
		catLower := strings.ToLower(category)
		var defaults []string
		if strings.Contains(catLower, "headphone") || strings.Contains(catLower, "audio") {
			defaults = []string{
				"Which has stronger active noise cancellation for travel?",
				"How do the microphone clarity and call quality compare?",
				"Is the headband comfort suitable for prolonged listening sessions?",
			}
		} else if strings.Contains(catLower, "laptop") || strings.Contains(catLower, "computer") {
			defaults = []string{
				"Which delivers better performance for multitasking and development?",
				"How does the battery life compare under real-world usage?",
				"Are the RAM and internal storage upgradeable?",
			}
		} else if strings.Contains(catLower, "food") || strings.Contains(catLower, "grocery") {
			defaults = []string{
				"How do their protein and dietary fiber contents compare?",
				"Which is more suitable for low-glycemic or health-conscious diets?",
				"What are the best culinary uses for both?",
			}
		} else if isComparison {
			if strings.Contains(catLower, "phone") || catLower == "" {
				defaults = []string{
					"Which has a better camera for low-light and video recording?",
					"How do the display smoothness and battery endurance compare?",
					"Which offers longer software support and update guarantees?",
				}
			} else {
				defaults = []string{
					"What are the primary real-world trade-offs between both?",
					"What are the common criticisms and user complaints for each?",
					"Which offers better long-term reliability and value?",
				}
			}
		} else {
			defaults = []string{
				"What are the best alternatives in this price bracket?",
				"Check warranty, service coverage, and long-term durability",
				"Compare current merchant discounts and EMI options",
			}
		}

		for _, d := range defaults {
			if len(cleaned) >= 3 {
				break
			}
			alreadyPresent := false
			for _, c := range cleaned {
				if strings.EqualFold(c, d) {
					alreadyPresent = true
					break
				}
			}
			if !alreadyPresent {
				cleaned = append(cleaned, d)
			}
		}
	}

	return cleaned
}
