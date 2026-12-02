package intelligence

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"comparez/models"
)

// ProductReleaseState represents the verified lifecycle state of a product entity.
type ProductReleaseState string

const (
	ReleaseStateReleased  ProductReleaseState = "Released"
	ReleaseStateAnnounced ProductReleaseState = "Announced"
	ReleaseStateRumoured  ProductReleaseState = "Rumoured"
	ReleaseStateUnknown   ProductReleaseState = "Unknown"
)

// EntityEvidence summarises what verified catalog or web evidence exists for a target entity.
type EntityEvidence struct {
	Target         string
	InCatalog      bool
	CatalogProduct *models.ProductIntelligenceRecord
	WebMentions    int
	ReleaseState   ProductReleaseState
}

var (
	rumourKeywords    = regexp.MustCompile(`(?i)\b(rumou?r|rumou?red|leak|leaked|unconfirmed|speculat|concept|render|alleged)\b`)
	announcedKeywords = regexp.MustCompile(`(?i)\b(announced|unveiled|upcoming|pre-order|preorder|launching\s+soon|coming\s+soon)\b`)
	releasedKeywords  = regexp.MustCompile(`(?i)\b(released|available\s+now|on\s+sale|in\s+stock|official\s+technical\s+specifications|tech\s+specs|buy\s+now|review|price\s+in\s+india|msrp)\b`)
)

// BuildTemporalSystemPrompt constructs the server-generated temporal context and release-state rules
// injected into every AI system prompt.
func BuildTemporalSystemPrompt(now time.Time) string {
	utcNow := now.UTC()
	return fmt.Sprintf(
		"\nCurrent date (UTC): %s.\n"+
			"Your training knowledge may be outdated.\n"+
			"Verify time-sensitive information using retrieved evidence.\n"+
			"Never assume that a product is unreleased based solely on your training knowledge.\n"+
			"Do not invent launch dates, specifications or prices.\n"+
			"Distinguish verified facts from speculation.\n\n"+
			"PRODUCT RELEASE STATE RULES:\n"+
			"- Released: Compare verified specifications from retrieved sources and official catalog data.\n"+
			"- Announced: Use officially announced specifications and clearly state the announcement or release timeline.\n"+
			"- Rumoured: Clearly label any unconfirmed information as rumoured.\n"+
			"- Unknown: Explicitly state that the product release status or specifications could not be verified from current sources.\n"+
			"- Never contradict yourself across sections (e.g. do not state a feature is absent in one line and present in another).\n",
		utcNow.Format("January 2, 2006"),
	)
}

// AssessEntityEvidence inspects each comparison target (or primary commercial query target) against
// the verified catalog and retrieved web sources to determine its release state and evidence coverage.
func AssessEntityEvidence(uq UnderstoodQuery, res ResolutionResult, sr SearchResult) []EntityEvidence {
	targets := uq.ComparisonTargets
	if len(targets) == 0 && uq.IsCommercial && strings.TrimSpace(uq.OriginalQuery) != "" {
		targets = []string{strings.TrimSpace(uq.OriginalQuery)}
	}
	if len(targets) == 0 {
		return nil
	}

	out := make([]EntityEvidence, 0, len(targets))
	for _, target := range targets {
		ev := EntityEvidence{
			Target:       target,
			ReleaseState: ReleaseStateUnknown,
		}

		// 1. Check if resolved in verified product catalog
		if match := findBestCatalogMatch(target, res.Products, 0); match != nil {
			ev.InCatalog = true
			cp := *match
			ev.CatalogProduct = &cp
			ev.ReleaseState = ReleaseStateReleased
		}

		// 2. Check retrieved web sources for mentions of this entity's distinct tokens
		ev.WebMentions, ev.ReleaseState = classifyEntityFromSources(target, sr.Sources, ev.InCatalog)
		out = append(out, ev)
	}
	return out
}

func classifyEntityFromSources(target string, sources []models.Source, inCatalog bool) (int, ProductReleaseState) {
	if inCatalog {
		return len(sources), ReleaseStateReleased
	}
	if len(sources) == 0 {
		return 0, ReleaseStateUnknown
	}

	targetLower := strings.ToLower(strings.TrimSpace(target))
	modelTokens := extractModelTokens(targetLower)
	wordTokens := strings.Fields(targetLower)

	mentions := 0
	releasedHits := 0
	announcedHits := 0
	rumourHits := 0

	for _, src := range sources {
		combined := strings.ToLower(src.Title + " " + src.Snippet + " " + src.URL)
		if !sourceMentionsEntity(combined, targetLower, modelTokens, wordTokens) {
			continue
		}
		mentions++
		if rumourKeywords.MatchString(combined) {
			rumourHits++
		}
		if announcedKeywords.MatchString(combined) {
			announcedHits++
		}
		if releasedKeywords.MatchString(combined) {
			releasedHits++
		}
	}

	if mentions == 0 {
		return 0, ReleaseStateUnknown
	}
	if releasedHits > 0 && releasedHits >= rumourHits {
		return mentions, ReleaseStateReleased
	}
	if announcedHits > 0 && releasedHits == 0 {
		return mentions, ReleaseStateAnnounced
	}
	if rumourHits > 0 {
		return mentions, ReleaseStateRumoured
	}
	// A bare mention without explicit release, announcement, or rumour evidence is NOT proof of release.
	return mentions, ReleaseStateUnknown
}

func sourceMentionsEntity(textLower, targetLower string, modelTokens, wordTokens []string) bool {
	if strings.Contains(textLower, targetLower) {
		return true
	}
	// If the entity has model numbers/tokens (e.g. "15", "18", "s25", "xm5", "25"), EVERY model token must appear
	if len(modelTokens) > 0 {
		for _, mt := range modelTokens {
			if !strings.Contains(textLower, mt) {
				return false
			}
		}
		// Plus at least one non-trivial word token (e.g. "iphone", "galaxy", "watch")
		for _, wt := range wordTokens {
			if len(wt) >= 3 && strings.Contains(textLower, wt) {
				return true
			}
		}
		return false
	}

	matchedWords := 0
	requiredWords := 0
	for _, wt := range wordTokens {
		if len(wt) >= 3 {
			requiredWords++
			if strings.Contains(textLower, wt) {
				matchedWords++
			}
		}
	}
	return requiredWords > 0 && matchedWords == requiredWords
}

// BuildEntityReleaseStateContext formats the verified release state of each entity for the LLM prompt.
func BuildEntityReleaseStateContext(entities []EntityEvidence) string {
	if len(entities) == 0 {
		return ""
	}
	var sb strings.Builder
	sb.WriteString("ENTITY RELEASE STATUS & EVIDENCE VERIFICATION:\n")
	for _, e := range entities {
		switch e.ReleaseState {
		case ReleaseStateReleased:
			if e.InCatalog && e.CatalogProduct != nil {
				sb.WriteString(fmt.Sprintf("- %s: Release State = Released (Verified in official catalog: %s).\n", e.Target, e.CatalogProduct.Name))
			} else {
				sb.WriteString(fmt.Sprintf("- %s: Release State = Released / Active (%d retrieved web source(s) mention this model). Compare specifications strictly from the retrieved web evidence.\n", e.Target, e.WebMentions))
			}
		case ReleaseStateAnnounced:
			sb.WriteString(fmt.Sprintf("- %s: Release State = Announced (%d retrieved web source(s)). Use only officially announced specifications from the retrieved evidence.\n", e.Target, e.WebMentions))
		case ReleaseStateRumoured:
			sb.WriteString(fmt.Sprintf("- %s: Release State = Rumoured (%d retrieved web source(s)). Clearly label all details for this model as unconfirmed rumours.\n", e.Target, e.WebMentions))
		default:
			sb.WriteString(fmt.Sprintf("- %s: Live web search returned 0 sources (search coverage may be incomplete for this model). If %s is a well-established, widely released product you know reliably, provide its accurate core specifications and helpful comparison guidance while noting that live pricing/availability were not fetched. Only state that specifications cannot be confirmed if %s is a newly released/upcoming generation or genuinely unknown to you. Never claim an established real product does not exist.\n", e.Target, e.Target, e.Target))
		}
	}
	sb.WriteString("\n")
	return sb.String()
}
