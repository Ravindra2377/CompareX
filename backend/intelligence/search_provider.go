package intelligence

import (
	"context"
	"strings"

	"comparez/models"
	"comparez/search"
)

// SearchResult holds retrieved external citations and operational status.
type SearchResult struct {
	Sources []models.Source
	Status  string // "success", "empty", "unavailable"
	Error   error
}

// FetchSearchEvidence retrieves external reference citations with automatic query reformulation and retry.
func FetchSearchEvidence(ctx context.Context, uq UnderstoodQuery) SearchResult {
	if uq.Intent == IntentCalculation || (uq.Intent == IntentGeneralKnowledge && !uq.IsCommercial) {
		return SearchResult{
			Sources: []models.Source{},
			Status:  "none_required",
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
