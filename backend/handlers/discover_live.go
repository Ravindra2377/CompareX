package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/xml"
	"html"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"comparez/database"
	"comparez/models"
)

// Live Discover: fresh headlines from a small allowlist of public RSS/Atom feeds.
// Only the headline, a short excerpt and a link back to the publisher are stored;
// full article text is never copied. Override the allowlist with DISCOVER_RSS_FEEDS
// ("name|domain|category|url" entries separated by ';') and disable with
// DISCOVER_LIVE_ENABLED=false.

type liveFeedSource struct {
	Name     string
	Domain   string
	Category string
	URL      string
}

var defaultLiveFeedSources = []liveFeedSource{
	{Name: "The Verge", Domain: "theverge.com", Category: "tech", URL: "https://www.theverge.com/rss/index.xml"},
	{Name: "Ars Technica", Domain: "arstechnica.com", Category: "tech", URL: "https://feeds.arstechnica.com/arstechnica/gadgets"},
	{Name: "Gadgets 360", Domain: "gadgets360.com", Category: "tech", URL: "https://www.gadgets360.com/rss/news"},
	{Name: "Autocar India", Domain: "autocarindia.com", Category: "auto", URL: "https://www.autocarindia.com/rss/news"},
	{Name: "Lifehacker", Domain: "lifehacker.com", Category: "lifestyle", URL: "https://lifehacker.com/feed/rss"},
}

const (
	liveFeedTTL         = 30 * time.Minute
	liveFeedFailureTTL  = 5 * time.Minute
	liveMaxPerSource    = 8
	liveMaxAge          = 7 * 24 * time.Hour
	liveMaxBodyBytes    = 2 << 20
	liveExcerptMaxRunes = 220
)

var (
	liveIndexCapacity = 500
	liveWorkerOnce    sync.Once
	liveRefreshMu     sync.Mutex

	liveMu        sync.Mutex
	liveCache     []models.DiscoverArticle
	liveExpiresAt time.Time
	liveIndex     = make(map[string]models.DiscoverArticle)

	// fetchLiveArticles is a variable so tests can stub network access.
	fetchLiveArticles = fetchLiveArticlesFromFeeds

	htmlTagRe    = regexp.MustCompile(`(?s)<[^>]*>`)
	whitespaceRe = regexp.MustCompile(`\s+`)
)

type feedMedia struct {
	URL    string `xml:"url,attr"`
	Medium string `xml:"medium,attr"`
}

type feedEnclosure struct {
	URL  string `xml:"url,attr"`
	Type string `xml:"type,attr"`
}

type rssItem struct {
	Title       string        `xml:"title"`
	Link        string        `xml:"link"`
	Description string        `xml:"description"`
	PubDate     string        `xml:"pubDate"`
	Enclosure   feedEnclosure `xml:"enclosure"`
	Media       []feedMedia   `xml:"http://search.yahoo.com/mrss/ content"`
}

type atomLink struct {
	Href string `xml:"href,attr"`
	Rel  string `xml:"rel,attr"`
}

type atomEntry struct {
	Title     string      `xml:"title"`
	Links     []atomLink  `xml:"link"`
	Summary   string      `xml:"summary"`
	Content   string      `xml:"content"`
	Published string      `xml:"published"`
	Updated   string      `xml:"updated"`
	Media     []feedMedia `xml:"http://search.yahoo.com/mrss/ content"`
}

type feedDocument struct {
	Items   []rssItem   `xml:"channel>item"`
	Entries []atomEntry `xml:"entry"`
}

func liveDiscoverEnabled() bool {
	return strings.ToLower(strings.TrimSpace(os.Getenv("DISCOVER_LIVE_ENABLED"))) != "false"
}

func liveFeedSources() []liveFeedSource {
	raw := strings.TrimSpace(os.Getenv("DISCOVER_RSS_FEEDS"))
	if raw == "" {
		return defaultLiveFeedSources
	}
	var out []liveFeedSource
	for _, entry := range strings.Split(raw, ";") {
		parts := strings.Split(strings.TrimSpace(entry), "|")
		if len(parts) != 4 {
			continue
		}
		src := liveFeedSource{
			Name:     strings.TrimSpace(parts[0]),
			Domain:   strings.TrimSpace(parts[1]),
			Category: normalizeTopic(parts[2]),
			URL:      strings.TrimSpace(parts[3]),
		}
		if src.Name != "" && src.Domain != "" && strings.HasPrefix(src.URL, "https://") {
			out = append(out, src)
		}
	}
	return out
}

// getLiveDiscoverArticles returns the cached live articles immediately. It never
// performs network I/O, so a slow publisher can't block user requests; the
// background worker (StartLiveDiscoverWorker) keeps the cache fresh.
func getLiveDiscoverArticles() []models.DiscoverArticle {
	if !liveDiscoverEnabled() {
		return nil
	}
	liveMu.Lock()
	defer liveMu.Unlock()
	return append([]models.DiscoverArticle(nil), liveCache...)
}

// StartLiveDiscoverWorker refreshes live feeds now and then every liveFeedTTL.
func StartLiveDiscoverWorker() {
	if !liveDiscoverEnabled() {
		return
	}
	liveWorkerOnce.Do(func() {
		go func() {
			refreshLiveDiscoverArticles()
			ticker := time.NewTicker(liveFeedTTL)
			defer ticker.Stop()
			for range ticker.C {
				refreshLiveDiscoverArticles()
			}
		}()
	})
}

// refreshLiveDiscoverArticles fetches feeds and swaps the cache. On total failure
// the previous articles keep being served.
func refreshLiveDiscoverArticles() {
	liveRefreshMu.Lock()
	defer liveRefreshMu.Unlock()

	fresh := fetchLiveArticles()
	if len(fresh) == 0 {
		return
	}

	liveMu.Lock()
	liveCache = fresh
	liveExpiresAt = time.Now().Add(liveFeedTTL)
	freshIDs := make(map[string]bool, len(fresh))
	for _, a := range fresh {
		freshIDs[a.ID] = true
		liveIndex[a.ID] = a
	}
	evictLiveIndexLocked(freshIDs)
	liveMu.Unlock()

	persistLiveArticles(fresh)
}

// evictLiveIndexLocked drops the oldest non-current entries once the index exceeds its capacity.
// Caller must hold liveMu.
func evictLiveIndexLocked(keep map[string]bool) {
	for len(liveIndex) > liveIndexCapacity {
		oldestID := ""
		oldest := ""
		for id, a := range liveIndex {
			if keep[id] {
				continue
			}
			if oldestID == "" || a.PublishedAt < oldest {
				oldestID, oldest = id, a.PublishedAt
			}
		}
		if oldestID == "" {
			return
		}
		delete(liveIndex, oldestID)
	}
}

// persistLiveArticles stores live articles so bookmarks survive restarts, and prunes
// month-old rows that nobody bookmarked.
func persistLiveArticles(articles []models.DiscoverArticle) {
	if database.GormDB == nil {
		return
	}
	syncArticlesToDB(articles)
	cutoff := time.Now().UTC().Add(-30 * 24 * time.Hour)
	_ = database.GormDB.
		Where("id LIKE ? AND updated_at < ? AND id NOT IN (?)", "live-%", cutoff,
			database.GormDB.Model(&models.DiscoverBookmarkSQL{}).Select("article_id")).
		Delete(&models.DiscoverArticleSQL{}).Error
}

// findLiveDiscoverArticle resolves a live article id, including recently rotated-out ones.
func findLiveDiscoverArticle(id string) (models.DiscoverArticle, bool) {
	if !strings.HasPrefix(id, "live-") {
		return models.DiscoverArticle{}, false
	}
	liveMu.Lock()
	defer liveMu.Unlock()
	a, ok := liveIndex[id]
	return a, ok
}

func fetchLiveArticlesFromFeeds() []models.DiscoverArticle {
	sources := liveFeedSources()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	results := make([][]models.DiscoverArticle, len(sources))
	var wg sync.WaitGroup
	for i, src := range sources {
		wg.Add(1)
		go func(i int, src liveFeedSource) {
			defer wg.Done()
			results[i] = fetchSingleFeed(ctx, src)
		}(i, src)
	}
	wg.Wait()

	seen := make(map[string]bool)
	var all []models.DiscoverArticle
	for _, list := range results {
		for _, a := range list {
			if !seen[a.ID] {
				seen[a.ID] = true
				all = append(all, a)
			}
		}
	}
	sort.SliceStable(all, func(i, j int) bool { return all[i].PublishedAt > all[j].PublishedAt })
	return all
}

func fetchSingleFeed(ctx context.Context, src liveFeedSource) []models.DiscoverArticle {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, src.URL, nil)
	if err != nil {
		return nil
	}
	req.Header.Set("User-Agent", "CompareZ-Discover/1.0 (+headline aggregation; links back to publisher)")
	req.Header.Set("Accept", "application/rss+xml, application/atom+xml, application/xml, text/xml")

	resp, err := (&http.Client{Timeout: 8 * time.Second}).Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, liveMaxBodyBytes))
	if err != nil {
		return nil
	}
	return parseFeedArticles(body, src, time.Now())
}

func parseFeedArticles(body []byte, src liveFeedSource, now time.Time) []models.DiscoverArticle {
	var doc feedDocument
	if err := xml.Unmarshal(body, &doc); err != nil {
		return nil
	}

	type candidate struct {
		title, link, summary, image, published string
	}
	var candidates []candidate

	for _, it := range doc.Items {
		img := firstImage(it.Media)
		if img == "" && strings.HasPrefix(strings.ToLower(it.Enclosure.Type), "image/") {
			img = it.Enclosure.URL
		}
		candidates = append(candidates, candidate{
			title: it.Title, link: strings.TrimSpace(it.Link), summary: it.Description,
			image: img, published: it.PubDate,
		})
	}
	for _, e := range doc.Entries {
		link := ""
		for _, l := range e.Links {
			if l.Rel == "" || l.Rel == "alternate" {
				link = l.Href
				break
			}
		}
		summary := e.Summary
		if summary == "" {
			summary = e.Content
		}
		published := e.Published
		if published == "" {
			published = e.Updated
		}
		candidates = append(candidates, candidate{
			title: e.Title, link: strings.TrimSpace(link), summary: summary,
			image: firstImage(e.Media), published: published,
		})
	}

	var out []models.DiscoverArticle
	for _, c := range candidates {
		if len(out) >= liveMaxPerSource {
			break
		}
		title := cleanFeedText(c.title)
		if title == "" || !isSafeHTTPSLink(c.link, src.Domain) {
			continue
		}
		published, ok := parseFeedTime(c.published)
		if !ok || now.Sub(published) > liveMaxAge || published.After(now.Add(24*time.Hour)) {
			continue
		}

		excerpt := truncateAtWord(cleanFeedText(c.summary), liveExcerptMaxRunes)
		image := ""
		if isSafeHTTPSLink(c.image, "") {
			image = c.image
		}

		sum := sha256.Sum256([]byte(c.link))
		out = append(out, models.DiscoverArticle{
			ID:                "live-" + hex.EncodeToString(sum[:6]),
			Category:          src.Category,
			Type:              "trending",
			Tag:               "LIVE · " + strings.ToUpper(src.Name),
			Title:             truncateAtWord(title, 140),
			Subtitle:          excerpt,
			HeroImage:         image,
			SourceDomain:      src.Domain,
			SourceURL:         c.link,
			EstimatedReadTime: "Source article",
			Sections: []models.ArticleSection{{
				Heading: "From " + src.Name,
				Content: excerpt,
			}},
			AIResearchPrompt: "Explain this news for a smart buyer in India and say what it means for purchase decisions: " + title,
			PublishedAt:      published.UTC().Format(time.RFC3339),
		})
	}
	return out
}

func firstImage(media []feedMedia) string {
	for _, m := range media {
		if m.URL != "" && (m.Medium == "" || m.Medium == "image") {
			return m.URL
		}
	}
	return ""
}

// isSafeHTTPSLink accepts only https URLs; when domain is set the host must match it or a subdomain.
func isSafeHTTPSLink(raw, domain string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return false
	}
	if domain == "" {
		return true
	}
	host := strings.ToLower(u.Hostname())
	d := strings.ToLower(domain)
	return host == d || strings.HasSuffix(host, "."+d)
}

func cleanFeedText(s string) string {
	s = html.UnescapeString(s)
	s = htmlTagRe.ReplaceAllString(s, " ")
	s = html.UnescapeString(s)
	return strings.TrimSpace(whitespaceRe.ReplaceAllString(s, " "))
}

func truncateAtWord(s string, maxRunes int) string {
	r := []rune(s)
	if len(r) <= maxRunes {
		return s
	}
	cut := string(r[:maxRunes])
	if i := strings.LastIndex(cut, " "); i > maxRunes/2 {
		cut = cut[:i]
	}
	return strings.TrimRight(cut, " ,;:.-") + "…"
}

func parseFeedTime(s string) (time.Time, bool) {
	s = strings.TrimSpace(s)
	if s == "" {
		return time.Time{}, false
	}
	layouts := []string{time.RFC1123Z, time.RFC1123, time.RFC3339, time.RFC822Z, time.RFC822,
		"Mon, 2 Jan 2006 15:04:05 -0700", "Mon, 2 Jan 2006 15:04:05 MST", "2006-01-02T15:04:05Z0700"}
	for _, l := range layouts {
		if t, err := time.Parse(l, s); err == nil {
			return t, true
		}
	}
	return time.Time{}, false
}
