package intelligence

import (
	"regexp"
	"strconv"
	"strings"
	"time"
)

var circularTemplates = []string{
	"direct research synthesis for",
	"live web search returned no immediate external matches",
	"no external verified sources returned for this specific search",
	"live web search returned no results",
}

var (
	// Present-anchor claims: e.g. "As of 2024", "Currently in May 2026", "Right now in September 2025"
	presentAnchorDateRe = regexp.MustCompile(`(?i)\b(?:as\s+of|currently\s+in|right\s+now\s+in|at\s+present\s+in|here\s+in|in\s+this\s+year(?:\s+of)?)\s+(?:(?:early|mid|late)\s+)?(?:([a-z]+)\s+(?:(\d{1,2}),?\s+)?)?(\d{4})\b`)

	// Future/speculative projection verbs followed by a target date:
	// e.g. "is expected to launch in September 2026", "projected to release in 2025", "will launch on October 15, 2026", "expected in September 2026"
	futureProjectionDateRe = regexp.MustCompile(`(?i)\b(?:is\s+expected|are\s+expected|expected\s+to|projected\s+to|rumou?red\s+to|scheduled\s+to|slated\s+to|set\s+to|will\s+(?:likely\s+|reportedly\s+)?(?:launch|release|be\s+released|be\s+announced|debut|arrive)|(?:expected|projected|slated|scheduled)\s+(?:for|in|by|around)|not\s+yet\s+released[^.\n]{0,60}?(?:until|in|expected))\s*(?:(?:launch|release|be\s+released|be\s+announced|debut|arrive)\s+)?(?:in|on|by|around|for)?\s*(?:(?:early|mid|late)\s+)?(?:([a-z]+)\s+(?:(\d{1,2}),?\s+)?)?(\d{4})\b`)

	monthLookup = map[string]time.Month{
		"january": time.January, "jan": time.January,
		"february": time.February, "feb": time.February,
		"march": time.March, "mar": time.March,
		"april": time.April, "apr": time.April,
		"may":  time.May,
		"june": time.June, "jun": time.June,
		"july": time.July, "jul": time.July,
		"august": time.August, "aug": time.August,
		"september": time.September, "sep": time.September, "sept": time.September,
		"october": time.October, "oct": time.October,
		"november": time.November, "nov": time.November,
		"december": time.December, "dec": time.December,
		"q1": time.March,
		"q2": time.June,
		"q3": time.September,
		"q4": time.December,
	}
)

// endOfReferencedPeriod computes the final moment (UTC) of a parsed (monthToken, dayToken, yearToken) date.
// If only a year is given, it returns Dec 31 23:59:59 of that year.
// If month + year are given, it returns the last second of that month.
// If month + day + year are given, it returns 23:59:59 of that day.
func endOfReferencedPeriod(monthTok, dayTok, yearTok string) (time.Time, bool) {
	yr, err := strconv.Atoi(strings.TrimSpace(yearTok))
	if err != nil || yr < 1990 || yr > 2100 {
		return time.Time{}, false
	}

	mKey := strings.ToLower(strings.Trim(strings.TrimSpace(monthTok), ".,"))
	if mKey == "" {
		return time.Date(yr, time.December, 31, 23, 59, 59, 0, time.UTC), true
	}

	month, ok := monthLookup[mKey]
	if !ok {
		// Unknown word before the year (e.g. "in year 2024"); treat as year-only
		return time.Date(yr, time.December, 31, 23, 59, 59, 0, time.UTC), true
	}

	if dStr := strings.TrimSpace(dayTok); dStr != "" {
		if day, dErr := strconv.Atoi(dStr); dErr == nil && day >= 1 && day <= 31 {
			return time.Date(yr, month, day, 23, 59, 59, 0, time.UTC), true
		}
	}

	// End of that month: first day of next month minus 1 second
	return time.Date(yr, month+1, 1, 0, 0, 0, 0, time.UTC).Add(-time.Second), true
}

// HasOutdatedTemporalAssumptions compares full dates against the server clock (now) rather than
// hardcoded year ranges, and distinguishes historical statements ("launched in September 2026")
// from present-anchor or future-projection claims about dates already in the past
// (e.g. "expected to launch in September 2026" when now is November 30, 2026).
func HasOutdatedTemporalAssumptions(summary string, now time.Time) bool {
	utcNow := now.UTC()

	// 1. Check present-anchor claims ("As of 2024", "Currently in May 2026")
	for _, m := range presentAnchorDateRe.FindAllStringSubmatch(summary, -1) {
		if len(m) >= 4 {
			if periodEnd, ok := endOfReferencedPeriod(m[1], m[2], m[3]); ok {
				if utcNow.After(periodEnd) {
					return true
				}
			}
		}
	}

	// 2. Check future-projection claims whose target date has already passed
	for _, m := range futureProjectionDateRe.FindAllStringSubmatch(summary, -1) {
		if len(m) >= 4 {
			if periodEnd, ok := endOfReferencedPeriod(m[1], m[2], m[3]); ok {
				if utcNow.After(periodEnd) {
					return true
				}
			}
		}
	}

	return false
}

// IsResponseValid checks whether the synthesized summary is meaningful, relevant, temporally consistent, and free of circular templates.
func IsResponseValid(summary string, query string) bool {
	trimmed := strings.TrimSpace(summary)
	if len(trimmed) < 60 {
		return false
	}

	if HasOutdatedTemporalAssumptions(trimmed, time.Now().UTC()) {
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
