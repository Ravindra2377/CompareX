package intelligence

import (
	"fmt"
	"regexp"
	"strconv"
)

var citationRegex = regexp.MustCompile(`\[(\d+)\]`)

// ValidateAndSanitizeCitations ensures inline [N] citations strictly correspond to real sources.
func ValidateAndSanitizeCitations(text string, sourcesCount int) string {
	if sourcesCount <= 0 {
		return citationRegex.ReplaceAllString(text, "")
	}

	return citationRegex.ReplaceAllStringFunc(text, func(match string) string {
		sub := citationRegex.FindStringSubmatch(match)
		if len(sub) < 2 {
			return ""
		}
		num, err := strconv.Atoi(sub[1])
		if err != nil || num < 1 || num > sourcesCount {
			return ""
		}
		return fmt.Sprintf("[%d]", num)
	})
}
