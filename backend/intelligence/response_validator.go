package intelligence

import (
	"strings"
)

var circularTemplates = []string{
	"direct research synthesis for",
	"live web search returned no immediate external matches",
	"no external verified sources returned for this specific search",
}

// IsResponseValid checks whether the synthesized summary is meaningful and free of template circularity.
func IsResponseValid(summary string) bool {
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

	return true
}

// SanitizeFollowUpQuestions eliminates redundant questions like "Compare product specifications" if user already asked to compare.
func SanitizeFollowUpQuestions(questions []string, isComparison bool) []string {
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
		if isComparison {
			cleaned = []string{
				"Which phone has better camera and video quality?",
				"Which device offers better battery life and long-term durability?",
				"Compare exchange offers and current discount deals",
			}
		} else {
			cleaned = []string{
				"What are the best alternatives in this price bracket?",
				"Check warranty, service centers, and long-term durability",
				"Compare current merchant discounts and EMI options",
			}
		}
	}

	return cleaned
}
