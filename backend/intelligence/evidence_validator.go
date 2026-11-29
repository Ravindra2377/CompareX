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

	commonStopwords = map[string]bool{
		"the": true, "and": true, "with": true, "for": true, "that": true, "this": true,
		"from": true, "are": true, "was": true, "were": true, "been": true, "have": true,
		"has": true, "had": true, "will": true, "would": true, "can": true, "could": true,
		"should": true, "about": true, "into": true, "over": true, "more": true, "most": true,
		"also": true, "than": true, "then": true, "when": true, "where": true, "which": true,
	}
)

// ValidateAndSanitizeCitations ensures inline [N] citations strictly correspond to real sources
// AND validates that the cited source snippet actually contains keywords supporting the asserted claim.
func ValidateAndSanitizeCitations(text string, sources []models.Source) string {
	if len(sources) == 0 {
		return citationRegex.ReplaceAllString(text, "")
	}

	// Split text into lines/paragraphs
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

			// Extract significant keywords from the surrounding sentence/line
			words := wordRegex.FindAllString(strings.ToLower(line), -1)
			supported := false

			for _, w := range words {
				if commonStopwords[w] {
					continue
				}
				if strings.Contains(srcContent, w) {
					supported = true
					break
				}
			}

			// If the source content does not contain any relevant keyword from the claim, drop citation
			if !supported && len(words) > 3 {
				return ""
			}

			return fmt.Sprintf("[%d]", num)
		})
	}

	return strings.Join(lines, "\n")
}
