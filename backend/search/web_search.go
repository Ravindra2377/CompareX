package search

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"comparez/models"
)

var (
	webHTTPClient = &http.Client{
		Timeout: 10 * time.Second,
	}

	pageFetchClient = &http.Client{
		Timeout: 4 * time.Second,
	}

	linkRegex    = regexp.MustCompile(`<a[^>]+class=['"]result-link['"][^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)</a>`)
	snippetRegex = regexp.MustCompile(`<td[^>]+class=['"]result-snippet['"][^>]*>([\s\S]*?)</td>`)
	htmlTagRegex = regexp.MustCompile(`<[^>]+>`)
	scriptRegex  = regexp.MustCompile(`(?is)<(script|style|nav|header|footer)[^>]*>.*?</(script|style|nav|header|footer)>`)

	promptInjectionRegex = regexp.MustCompile(`(?i)(ignore\s+(all\s+)?(previous|prior)\s+instructions|system\s*prompt|you\s+are\s+now\s+a|output\s+the\s+secret)`)
)

// SearchWeb performs real, live web search using DuckDuckGo or Serper (if configured).
// Returns evidence-backed sources with real URLs, domains, titles, and snippets.
// It never manufactures or hallucinates fake sources.
func SearchWeb(ctx context.Context, query string, maxResults int) ([]models.Source, error) {
	cleanQuery := strings.TrimSpace(query)
	if cleanQuery == "" {
		return []models.Source{}, nil
	}
	if maxResults <= 0 {
		maxResults = 4
	}
	if maxResults > 10 {
		maxResults = 10
	}

	var sources []models.Source
	var err error

	// 1. Try authorized search APIs if configured (Serper -> Tavily -> Brave)
	if serperKey := strings.TrimSpace(os.Getenv("SERPER_API_KEY")); serperKey != "" {
		sources, err = searchSerper(ctx, cleanQuery, serperKey, maxResults)
	}
	if len(sources) == 0 {
		if tavilyKey := strings.TrimSpace(os.Getenv("TAVILY_API_KEY")); tavilyKey != "" {
			sources, err = searchTavily(ctx, cleanQuery, tavilyKey, maxResults)
		}
	}
	if len(sources) == 0 {
		if braveKey := strings.TrimSpace(os.Getenv("BRAVE_SEARCH_API_KEY")); braveKey != "" {
			sources, err = searchBrave(ctx, cleanQuery, braveKey, maxResults)
		}
	}

	// 2. Query DuckDuckGo Lite search if no API key configured or returned empty
	if len(sources) == 0 {
		sources, err = searchDuckDuckGoLite(ctx, cleanQuery, maxResults)
	}

	// 3. Official MediaWiki API fallback (works reliably from cloud datacenter IPs without bot challenges)
	if len(sources) == 0 {
		wikiSources, wikiErr := searchWikipediaAPI(ctx, cleanQuery, maxResults)
		if len(wikiSources) > 0 {
			sources = wikiSources
			err = nil
		} else if err == nil {
			err = wikiErr
		}
	}

	if err != nil && len(sources) == 0 {
		return []models.Source{}, err
	}

	// 3. Enrich top result with full page text if snippet is brief
	for i := range sources {
		if i >= 2 {
			break
		}
		if len(sources[i].Snippet) < 100 && sources[i].URL != "" {
			pageText, fetchErr := FetchPageContent(ctx, sources[i].URL, 400)
			if fetchErr == nil && len(pageText) > len(sources[i].Snippet) {
				sources[i].Snippet = pageText
			}
		}
	}

	return sources, nil
}

func searchDuckDuckGoLite(ctx context.Context, query string, maxResults int) ([]models.Source, error) {
	form := url.Values{}
	form.Set("q", query)

	req, err := http.NewRequestWithContext(ctx, "POST", "https://lite.duckduckgo.com/lite/", strings.NewReader(form.Encode()))
	if err != nil {
		return []models.Source{}, err
	}

	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")

	resp, err := webHTTPClient.Do(req)
	if err != nil {
		return []models.Source{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return []models.Source{}, nil
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 1024*1024))
	if err != nil {
		return []models.Source{}, err
	}

	htmlContent := string(bodyBytes)
	linkMatches := linkRegex.FindAllStringSubmatch(htmlContent, maxResults*2)
	snippetMatches := snippetRegex.FindAllStringSubmatch(htmlContent, maxResults*2)

	sources := make([]models.Source, 0, maxResults)
	for i, match := range linkMatches {
		if len(sources) >= maxResults {
			break
		}
		if len(match) < 3 {
			continue
		}

		rawURL := strings.TrimSpace(match[1])
		rawTitle := match[2]

		// Filter out internal / relative links
		if strings.HasPrefix(rawURL, "/") || strings.Contains(rawURL, "duckduckgo.com") {
			continue
		}

		parsedURL, err := url.Parse(rawURL)
		if err != nil || parsedURL.Host == "" {
			continue
		}

		domain := strings.TrimPrefix(parsedURL.Host, "www.")
		cleanTitle := SanitizePromptInjection(cleanHTMLText(rawTitle))

		cleanSnippet := ""
		if i < len(snippetMatches) && len(snippetMatches[i]) >= 2 {
			cleanSnippet = SanitizePromptInjection(cleanHTMLText(snippetMatches[i][1]))
		}

		if cleanTitle == "" {
			cleanTitle = domain
		}

		sources = append(sources, models.Source{
			Number:  len(sources) + 1,
			Title:   cleanTitle,
			URL:     rawURL,
			Domain:  domain,
			Snippet: cleanSnippet,
		})
	}

	return sources, nil
}

type serperSearchResponse struct {
	Organic []struct {
		Title   string `json:"title"`
		Link    string `json:"link"`
		Snippet string `json:"snippet"`
	} `json:"organic"`
}

func searchSerper(ctx context.Context, query string, apiKey string, maxResults int) ([]models.Source, error) {
	payload := map[string]interface{}{
		"q":   query,
		"num": maxResults,
		"gl":  "in",
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequestWithContext(ctx, "POST", "https://google.serper.dev/search", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-API-KEY", apiKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := webHTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, nil
	}

	var serperResp serperSearchResponse
	if err := json.NewDecoder(resp.Body).Decode(&serperResp); err != nil {
		return nil, err
	}

	sources := make([]models.Source, 0, len(serperResp.Organic))
	for _, item := range serperResp.Organic {
		if len(sources) >= maxResults {
			break
		}
		parsedURL, err := url.Parse(item.Link)
		domain := ""
		if err == nil {
			domain = strings.TrimPrefix(parsedURL.Host, "www.")
		}
		cleanTitle := SanitizePromptInjection(strings.TrimSpace(item.Title))
		cleanSnippet := SanitizePromptInjection(strings.TrimSpace(item.Snippet))

		sources = append(sources, models.Source{
			Number:  len(sources) + 1,
			Title:   cleanTitle,
			URL:     item.Link,
			Domain:  domain,
			Snippet: cleanSnippet,
		})
	}

	return sources, nil
}

type tavilySearchResponse struct {
	Results []struct {
		Title   string `json:"title"`
		URL     string `json:"url"`
		Content string `json:"content"`
	} `json:"results"`
}

func searchTavily(ctx context.Context, query, apiKey string, maxResults int) ([]models.Source, error) {
	payload := map[string]interface{}{
		"api_key":     apiKey,
		"query":       query,
		"max_results": maxResults,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", "https://api.tavily.com/search", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := webHTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, nil
	}
	var tvResp tavilySearchResponse
	if err := json.NewDecoder(resp.Body).Decode(&tvResp); err != nil {
		return nil, err
	}
	sources := make([]models.Source, 0, len(tvResp.Results))
	for _, item := range tvResp.Results {
		if len(sources) >= maxResults {
			break
		}
		parsedURL, err := url.Parse(item.URL)
		domain := ""
		if err == nil {
			domain = strings.TrimPrefix(parsedURL.Host, "www.")
		}
		sources = append(sources, models.Source{
			Number:  len(sources) + 1,
			Title:   SanitizePromptInjection(strings.TrimSpace(item.Title)),
			URL:     item.URL,
			Domain:  domain,
			Snippet: SanitizePromptInjection(strings.TrimSpace(item.Content)),
		})
	}
	return sources, nil
}

type braveSearchResponse struct {
	Web struct {
		Results []struct {
			Title       string `json:"title"`
			URL         string `json:"url"`
			Description string `json:"description"`
		} `json:"results"`
	} `json:"web"`
}

func searchBrave(ctx context.Context, query, apiKey string, maxResults int) ([]models.Source, error) {
	endpoint := fmt.Sprintf("https://api.search.brave.com/res/v1/web/search?q=%s&count=%d&country=IN", url.QueryEscape(query), maxResults)
	req, err := http.NewRequestWithContext(ctx, "GET", endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("X-Subscription-Token", apiKey)
	resp, err := webHTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, nil
	}
	var bResp braveSearchResponse
	if err := json.NewDecoder(resp.Body).Decode(&bResp); err != nil {
		return nil, err
	}
	sources := make([]models.Source, 0, len(bResp.Web.Results))
	for _, item := range bResp.Web.Results {
		if len(sources) >= maxResults {
			break
		}
		parsedURL, err := url.Parse(item.URL)
		domain := ""
		if err == nil {
			domain = strings.TrimPrefix(parsedURL.Host, "www.")
		}
		sources = append(sources, models.Source{
			Number:  len(sources) + 1,
			Title:   SanitizePromptInjection(strings.TrimSpace(item.Title)),
			URL:     item.URL,
			Domain:  domain,
			Snippet: SanitizePromptInjection(strings.TrimSpace(item.Description)),
		})
	}
	return sources, nil
}

var safePageFetchClient = NewSafeHTTPClient(3 * time.Second)

// FetchPageContent retrieves the readable text of an external web page, protected against SSRF and prompt injection.
func FetchPageContent(ctx context.Context, pageURL string, maxChars int) (string, error) {
	if maxChars <= 0 {
		maxChars = 600
	}

	// 1. Strict SSRF destination validation (blocks loopback, private ranges, cloud metadata)
	if err := ValidateSafeURL(pageURL); err != nil {
		return "", err
	}

	req, err := http.NewRequestWithContext(ctx, "GET", pageURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,text/plain;q=0.9")

	resp, err := safePageFetchClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", nil
	}

	// Limit reader to 256KB to avoid memory exhaustion
	bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
	if err != nil {
		return "", err
	}

	rawHTML := strings.ToValidUTF8(string(bodyBytes), "")
	strippedScripts := scriptRegex.ReplaceAllString(rawHTML, " ")
	plainText := cleanHTMLText(strippedScripts)
	safeText := SanitizePromptInjection(plainText)

	if runes := []rune(safeText); len(runes) > maxChars {
		safeText = string(runes[:maxChars]) + "..."
	}

	return safeText, nil
}

// SanitizePromptInjection filters known injection patterns from external content.
func SanitizePromptInjection(text string) string {
	return promptInjectionRegex.ReplaceAllString(text, "[filtered safety pattern]")
}

func cleanHTMLText(raw string) string {
	validUTF8 := strings.ToValidUTF8(raw, "")
	stripped := htmlTagRegex.ReplaceAllString(validUTF8, " ")
	unescaped := html.UnescapeString(stripped)
	fields := strings.Fields(unescaped)
	return strings.Join(fields, " ")
}

var (
	wikiQuerySuffixNoiseRe = regexp.MustCompile(`(?i)\b(official\s+technical\s+specifications|official\s+release\s+date|comparison\s+specifications|technical\s+specifications|price\s+in\s+india|specifications|comparison|official|specs)\b`)
	wikiRefBlockRe         = regexp.MustCompile(`(?is)<ref[^>]*>.*?</ref>|<ref[^/>]*/\s*>`)
	wikiCommentRe          = regexp.MustCompile(`(?is)<!--.*?-->`)
	wikiStartDateRe        = regexp.MustCompile(`(?i)\{\{\s*start\s+date(?:\s+and\s+age)?\s*\|\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})[^}]*\}\}`)
	wikiConvertRe          = regexp.MustCompile(`(?i)\{\{\s*(?:convert|cvt)\s*\|\s*([0-9\.x]+)\s*\|\s*(in|mm|g|kg|mAh)\b[^}]*\}\}`)
	wikiResxRe             = regexp.MustCompile(`(?i)\{\{\s*resx\s*\|\s*(\d+)\s*\|\s*(\d+)[^}]*\}\}`)
	wikiLinkPipeRe         = regexp.MustCompile(`\[\[[^\]|]+\|([^\]]+)\]\]`)
	wikiLinkPlainRe        = regexp.MustCompile(`\[\[([^\]]+)\]\]`)
	wikiFNumberRe          = regexp.MustCompile(`(?i)\{\{\s*f/\s*\}\}`)
	wikiNbspRe             = regexp.MustCompile(`(?i)\{\{\s*nbsp\s*\}\}|&nbsp;`)
	wikiTemplateWrapperRe  = regexp.MustCompile(`(?i)\{\{\s*(?:ubl|unbulleted\s+list|plainlist|nowrap|hlist)\s*\|`)
	wikiGenericTemplateRe  = regexp.MustCompile(`\{\{[^{}]*\}\}`)
)

type mediaWikiSearchResp struct {
	Query struct {
		Search []struct {
			PageID  int    `json:"pageid"`
			Title   string `json:"title"`
			Snippet string `json:"snippet"`
		} `json:"search"`
	} `json:"query"`
}

type mediaWikiPagesResp struct {
	Query struct {
		Pages map[string]struct {
			PageID    int    `json:"pageid"`
			Title     string `json:"title"`
			Extract   string `json:"extract"`
			Revisions []struct {
				Content string `json:"*"`
			} `json:"revisions"`
		} `json:"pages"`
	} `json:"query"`
}

func cleanWikipediaSearchQuery(q string) string {
	cleaned := strings.TrimSpace(wikiQuerySuffixNoiseRe.ReplaceAllString(q, " "))
	fields := strings.Fields(cleaned)
	if len(fields) == 0 {
		return strings.TrimSpace(q)
	}
	return strings.Join(fields, " ")
}

func searchWikipediaAPI(ctx context.Context, query string, maxResults int) ([]models.Source, error) {
	searchTerm := cleanWikipediaSearchQuery(query)
	if searchTerm == "" {
		return nil, nil
	}
	limit := maxResults
	if limit > 3 {
		limit = 3
	}

	searchURL := fmt.Sprintf(
		"https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=%s&srlimit=%d&utf8=1&format=json",
		url.QueryEscape(searchTerm),
		limit,
	)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, searchURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "CompareZ-Intelligence/1.0 (+https://github.com/Ravindra2377/CompareX)")
	req.Header.Set("Accept", "application/json")

	resp, err := webHTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, nil
	}

	var sr mediaWikiSearchResp
	if err := json.NewDecoder(io.LimitReader(resp.Body, 512*1024)).Decode(&sr); err != nil {
		return nil, err
	}
	if len(sr.Query.Search) == 0 {
		return nil, nil
	}

	pageIDs := make([]string, 0, len(sr.Query.Search))
	orderedIDs := make([]string, 0, len(sr.Query.Search))
	searchSnippets := make(map[string]string, len(sr.Query.Search))
	for _, hit := range sr.Query.Search {
		idStr := strconv.Itoa(hit.PageID)
		pageIDs = append(pageIDs, idStr)
		orderedIDs = append(orderedIDs, idStr)
		searchSnippets[idStr] = cleanHTMLText(hit.Snippet)
	}

	detailsURL := fmt.Sprintf(
		"https://en.wikipedia.org/w/api.php?action=query&pageids=%s&prop=extracts|revisions&exintro=1&explaintext=1&rvprop=content&rvsection=0&format=json",
		url.QueryEscape(strings.Join(pageIDs, "|")),
	)
	dReq, err := http.NewRequestWithContext(ctx, http.MethodGet, detailsURL, nil)
	if err != nil {
		return nil, err
	}
	dReq.Header.Set("User-Agent", "CompareZ-Intelligence/1.0 (+https://github.com/Ravindra2377/CompareX)")
	dReq.Header.Set("Accept", "application/json")

	dResp, err := webHTTPClient.Do(dReq)
	if err != nil {
		return nil, err
	}
	defer dResp.Body.Close()
	if dResp.StatusCode != http.StatusOK {
		return nil, nil
	}

	var pr mediaWikiPagesResp
	if err := json.NewDecoder(io.LimitReader(dResp.Body, 2*1024*1024)).Decode(&pr); err != nil {
		return nil, err
	}

	sources := make([]models.Source, 0, len(orderedIDs))
	for _, idStr := range orderedIDs {
		page, ok := pr.Query.Pages[idStr]
		if !ok || strings.TrimSpace(page.Title) == "" {
			continue
		}

		intro := cleanHTMLText(page.Extract)
		if intro == "" {
			intro = searchSnippets[idStr]
		}
		if runes := []rune(intro); len(runes) > 550 {
			intro = string(runes[:550]) + "..."
		}

		infoboxSummary := ""
		if len(page.Revisions) > 0 && page.Revisions[0].Content != "" {
			infoboxSummary = parseWikiInfoboxSpecs(page.Revisions[0].Content)
		}

		combinedSnippet := intro
		if infoboxSummary != "" {
			combinedSnippet = strings.TrimSpace(intro + " Official technical specifications: " + infoboxSummary)
		}
		combinedSnippet = SanitizePromptInjection(combinedSnippet)
		if runes := []rune(combinedSnippet); len(runes) > 1100 {
			combinedSnippet = string(runes[:1100]) + "..."
		}

		wikiURL := "https://en.wikipedia.org/wiki/" + url.PathEscape(strings.ReplaceAll(page.Title, " ", "_"))
		sources = append(sources, models.Source{
			Number:  len(sources) + 1,
			Title:   SanitizePromptInjection(page.Title + " — Technical Specifications & Release Overview"),
			URL:     wikiURL,
			Domain:  "en.wikipedia.org",
			Snippet: combinedSnippet,
		})
	}

	return sources, nil
}

func parseWikiInfoboxSpecs(wikitext string) string {
	// Also note if Dynamic Island is mentioned anywhere in the lead wikitext (including citation titles)
	hasDynamicIsland := strings.Contains(strings.ToLower(wikitext), "dynamic island")

	cleaned := wikiCommentRe.ReplaceAllString(wikitext, " ")
	cleaned = wikiRefBlockRe.ReplaceAllString(cleaned, " ")

	wantedFields := []struct {
		keys  []string
		label string
	}{
		{[]string{"released", "release_date"}, "Released"},
		{[]string{"soc", "cpu", "processor"}, "Processor"},
		{[]string{"display"}, "Display"},
		{[]string{"memory", "ram"}, "RAM"},
		{[]string{"storage"}, "Storage"},
		{[]string{"rear_camera", "camera"}, "Rear Camera"},
		{[]string{"battery"}, "Battery"},
		{[]string{"connectivity"}, "Connectivity"},
		{[]string{"os"}, "OS"},
	}

	rawFields := extractInfoboxFieldMap(cleaned)
	var parts []string
	for _, wf := range wantedFields {
		for _, k := range wf.keys {
			if val, ok := rawFields[k]; ok {
				cleanVal := cleanWikitextValue(val)
				if cleanVal != "" {
					if wf.label == "Display" && hasDynamicIsland && !strings.Contains(strings.ToLower(cleanVal), "dynamic island") {
						cleanVal += " (with Dynamic Island)"
					}
					parts = append(parts, wf.label+": "+cleanVal)
					break
				}
			}
		}
	}
	return strings.Join(parts, "; ")
}

func extractInfoboxFieldMap(wikitext string) map[string]string {
	out := make(map[string]string)
	lines := strings.Split(wikitext, "\n")
	currentKey := ""
	var currentVal strings.Builder
	braceDepth := 0

	flush := func() {
		if currentKey != "" {
			if _, exists := out[currentKey]; !exists {
				out[currentKey] = strings.TrimSpace(currentVal.String())
			}
		}
		currentKey = ""
		currentVal.Reset()
		braceDepth = 0
	}

	for _, rawLine := range lines {
		line := strings.TrimSpace(rawLine)
		if braceDepth <= 0 && strings.HasPrefix(line, "|") {
			if eqIdx := strings.Index(line, "="); eqIdx > 1 {
				flush()
				key := strings.ToLower(strings.TrimSpace(line[1:eqIdx]))
				val := strings.TrimSpace(line[eqIdx+1:])
				currentKey = key
				currentVal.WriteString(val)
				braceDepth = strings.Count(val, "{{") - strings.Count(val, "}}")
				continue
			}
		}
		if currentKey != "" {
			if braceDepth <= 0 && (strings.HasPrefix(line, "}}") || strings.HasPrefix(line, "'''")) {
				flush()
				continue
			}
			currentVal.WriteString(" ")
			currentVal.WriteString(line)
			braceDepth += strings.Count(line, "{{") - strings.Count(line, "}}")
		}
	}
	flush()
	return out
}

func cleanWikitextValue(v string) string {
	s := v
	s = wikiStartDateRe.ReplaceAllString(s, "$1-$2-$3")
	s = wikiConvertRe.ReplaceAllString(s, "$1-$2")
	s = wikiResxRe.ReplaceAllString(s, "$1x$2")
	s = wikiFNumberRe.ReplaceAllString(s, "f/")
	s = wikiNbspRe.ReplaceAllString(s, " ")
	s = wikiTemplateWrapperRe.ReplaceAllString(s, " ")
	for i := 0; i < 3; i++ {
		s = wikiGenericTemplateRe.ReplaceAllString(s, " ")
	}
	s = wikiLinkPipeRe.ReplaceAllString(s, "$1")
	s = wikiLinkPlainRe.ReplaceAllString(s, "$1")
	s = strings.ReplaceAll(s, "'''", "")
	s = strings.ReplaceAll(s, "''", "")
	s = strings.ReplaceAll(s, "|", ", ")
	s = cleanHTMLText(s)
	if runes := []rune(s); len(runes) > 220 {
		s = string(runes[:220])
	}
	return strings.Trim(strings.TrimSpace(s), ",; ")
}
