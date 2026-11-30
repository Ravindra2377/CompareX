package intelligence

import (
	"context"
	"sort"
	"strings"
	"sync"

	"comparez/models"
	"comparez/search"
)

// SearchResult holds retrieved external citations and operational status.
type SearchResult struct {
	Sources []models.Source
	Status  string // "success", "empty", "unavailable", "none_required"
	Error   error
}

var authoritativeDomains = []string{
	"apple.com",
	"samsung.com",
	"store.google.com",
	"blog.google",
	"android.com",
	"sony.co.in",
	"sony.com",
	"bose.com",
	"sennheiser-hearing.com",
	"oneplus.in",
	"oneplus.com",
	"mi.com",
	"dell.com",
	"lenovo.com",
	"asus.com",
	"gsmarena.com",
	"rtings.com",
	"notebookcheck.net",
	"wikipedia.org",
}

func isAuthoritativeDomain(domain string) bool {
	d := strings.ToLower(strings.TrimSpace(domain))
	for _, auth := range authoritativeDomains {
		if d == auth || strings.HasSuffix(d, "."+auth) {
			return true
		}
	}
	return false
}

func expandShorthandTarget(primary, secondary string) string {
	sec := strings.TrimSpace(secondary)
	primFields := strings.Fields(strings.TrimSpace(primary))
	secFields := strings.Fields(sec)
	if len(primFields) == 0 || len(secFields) == 0 {
		return sec
	}
	// If primary starts with a product/brand word (e.g. "MacBook M3", "iPhone 15") and secondary
	// starts with a bare number or chip/model code (e.g. "M4", "18 Pro"), prepend primary's lead token.
	firstPrim := primFields[0]
	firstSecLower := strings.ToLower(secFields[0])
	if !strings.EqualFold(firstPrim, secFields[0]) && (firstSecLower[0] >= '0' && firstSecLower[0] <= '9' || len(firstSecLower) <= 3) {
		return firstPrim + " " + sec
	}
	return sec
}

// BuildTargetedSearchQueries constructs independent per-entity specification and release-date
// search queries for product comparisons, or targeted queries for single-entity research.
func BuildTargetedSearchQueries(uq UnderstoodQuery) []string {
	if uq.IsComparison && uq.IsCommercial && len(uq.ComparisonTargets) >= 2 {
		t1 := strings.TrimSpace(uq.ComparisonTargets[0])
		t2 := expandShorthandTarget(t1, uq.ComparisonTargets[1])
		return []string{
			t1 + " official technical specifications",
			t2 + " official technical specifications",
			t2 + " official release date",
			t1 + " vs " + t2 + " comparison specifications",
		}
	}

	searchQuery := strings.TrimSpace(uq.SearchQuery)
	if searchQuery == "" {
		searchQuery = strings.TrimSpace(uq.OriginalQuery)
	}
	queries := []string{searchQuery}
	if uq.AlternativeQuery != "" && uq.AlternativeQuery != searchQuery {
		queries = append(queries, uq.AlternativeQuery)
	}
	return queries
}

// FetchSearchEvidence retrieves external reference citations with independent per-product
// specification lookups for comparisons and automatic query reformulation.
func FetchSearchEvidence(ctx context.Context, uq UnderstoodQuery) SearchResult {
	if uq.Intent == IntentCalculation || (uq.Intent == IntentGeneralKnowledge && !uq.IsCommercial) {
		return SearchResult{
			Sources: []models.Source{},
			Status:  "none_required",
		}
	}

	// Multi-entity commercial comparison: retrieve evidence independently for each product
	if uq.IsComparison && uq.IsCommercial && len(uq.ComparisonTargets) >= 2 {
		queries := BuildTargetedSearchQueries(uq)
		type queryOut struct {
			sources []models.Source
			err     error
		}
		results := make([]queryOut, len(queries))
		var wg sync.WaitGroup
		for i, q := range queries {
			wg.Add(1)
			go func(idx int, queryStr string) {
				defer wg.Done()
				srcs, err := search.SearchWeb(ctx, queryStr, 3)
				results[idx] = queryOut{sources: srcs, err: err}
			}(i, q)
		}
		wg.Wait()

		seenURLs := make(map[string]bool)
		var merged []models.Source
		var firstErr error
		for _, r := range results {
			if r.err != nil && firstErr == nil {
				firstErr = r.err
			}
			for _, s := range r.sources {
				key := strings.ToLower(strings.TrimSpace(s.URL))
				if key == "" || seenURLs[key] {
					continue
				}
				seenURLs[key] = true
				merged = append(merged, s)
			}
		}

		if len(merged) > 0 {
			// Rank official manufacturer & authoritative specification domains first
			sort.SliceStable(merged, func(i, j int) bool {
				aAuth := isAuthoritativeDomain(merged[i].Domain)
				bAuth := isAuthoritativeDomain(merged[j].Domain)
				if aAuth != bAuth {
					return aAuth
				}
				return false
			})
			if len(merged) > 8 {
				merged = merged[:8]
			}
			for i := range merged {
				merged[i].Number = i + 1
			}
			return SearchResult{
				Sources: merged,
				Status:  "success",
			}
		}

		status := "empty"
		if firstErr != nil {
			status = "unavailable"
		}
		return SearchResult{
			Sources: []models.Source{},
			Status:  status,
			Error:   firstErr,
		}
	}

	searchQuery := strings.TrimSpace(uq.SearchQuery)
	if searchQuery == "" {
		searchQuery = uq.OriginalQuery
	}

	// Attempt 1: Targeted query
	sources, err := search.SearchWeb(ctx, searchQuery, 4)
	if err == nil && len(sources) > 0 {
		return SearchResult{
			Sources: sources,
			Status:  "success",
		}
	}

	// Attempt 2: Reformulated minimal query retry
	if uq.AlternativeQuery != "" && uq.AlternativeQuery != searchQuery {
		sourcesRetry, retryErr := search.SearchWeb(ctx, uq.AlternativeQuery, 4)
		if retryErr == nil && len(sourcesRetry) > 0 {
			return SearchResult{
				Sources: sourcesRetry,
				Status:  "success",
			}
		}
	}

	status := "empty"
	if err != nil {
		status = "unavailable"
	}

	return SearchResult{
		Sources: []models.Source{},
		Status:  status,
		Error:   err,
	}
}
