package handlers

import (
	"strings"
	"testing"
	"time"

	"comparez/models"
)

func TestParseFeedArticlesRSSAndAtom(t *testing.T) {
	now := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	src := liveFeedSource{Name: "Example", Domain: "example.com", Category: "tech"}

	rss := `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>
	<item><title>Phone &amp; launch</title><link>https://www.example.com/a</link>
	<description>&lt;p&gt;A &lt;b&gt;great&lt;/b&gt; phone.&lt;/p&gt;</description>
	<pubDate>Mon, 30 Nov 2026 08:00:00 +0000</pubDate>
	<media:content url="https://img.example.com/a.jpg" medium="image"/></item>
	<item><title>Too old</title><link>https://www.example.com/old</link><pubDate>Mon, 01 Jan 2024 08:00:00 +0000</pubDate></item>
	<item><title>Wrong host</title><link>https://evil.test/x</link><pubDate>Mon, 30 Nov 2026 08:00:00 +0000</pubDate></item>
	<item><title>Insecure</title><link>http://www.example.com/y</link><pubDate>Mon, 30 Nov 2026 08:00:00 +0000</pubDate></item>
	</channel></rss>`

	got := parseFeedArticles([]byte(rss), src, now)
	if len(got) != 1 {
		t.Fatalf("expected 1 RSS article, got %d", len(got))
	}
	a := got[0]
	if a.Title != "Phone & launch" || a.Subtitle != "A great phone." {
		t.Errorf("unexpected cleaned text: %q / %q", a.Title, a.Subtitle)
	}
	if !strings.HasPrefix(a.ID, "live-") || a.SourceURL != "https://www.example.com/a" || a.HeroImage != "https://img.example.com/a.jpg" {
		t.Errorf("unexpected article fields: %+v", a)
	}

	atom := `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
	<entry><title>Atom story</title><link rel="alternate" href="https://example.com/atom"/>
	<summary>Short summary</summary><published>2026-11-30T06:00:00Z</published></entry></feed>`
	got = parseFeedArticles([]byte(atom), src, now)
	if len(got) != 1 || got[0].Title != "Atom story" {
		t.Fatalf("expected 1 Atom article, got %+v", got)
	}
}

func resetLiveState() {
	liveMu.Lock()
	liveCache, liveExpiresAt = nil, time.Time{}
	liveIndex = make(map[string]models.DiscoverArticle)
	liveMu.Unlock()
}

func TestLiveDiscoverServesCacheWithoutFetching(t *testing.T) {
	t.Setenv("DISCOVER_LIVE_ENABLED", "true")
	origFetch := fetchLiveArticles
	defer func() { fetchLiveArticles = origFetch; resetLiveState() }()
	resetLiveState()

	calls := 0
	fetchLiveArticles = func() []models.DiscoverArticle {
		calls++
		return []models.DiscoverArticle{{ID: "live-test", Title: "Fresh", PublishedAt: "2026-11-30T00:00:00Z"}}
	}

	// Requests never trigger a network fetch.
	if got := getLiveDiscoverArticles(); len(got) != 0 || calls != 0 {
		t.Fatalf("expected empty cache and no fetch, got %d articles / %d calls", len(got), calls)
	}

	refreshLiveDiscoverArticles()
	if got := getLiveDiscoverArticles(); len(got) != 1 || calls != 1 {
		t.Fatalf("expected 1 cached article after refresh, got %d / %d calls", len(got), calls)
	}
	if _, ok := findLiveDiscoverArticle("live-test"); !ok {
		t.Error("expected live article to be resolvable by id")
	}

	// A failed refresh keeps serving the previous articles.
	fetchLiveArticles = func() []models.DiscoverArticle { return nil }
	refreshLiveDiscoverArticles()
	if got := getLiveDiscoverArticles(); len(got) != 1 {
		t.Errorf("expected stale cache to be kept, got %d", len(got))
	}
}

func TestLiveIndexEvictsOldestBeyondCapacity(t *testing.T) {
	t.Setenv("DISCOVER_LIVE_ENABLED", "true")
	origFetch, origCap := fetchLiveArticles, liveIndexCapacity
	defer func() { fetchLiveArticles = origFetch; liveIndexCapacity = origCap; resetLiveState() }()
	resetLiveState()
	liveIndexCapacity = 3

	batch := func(ids ...string) func() []models.DiscoverArticle {
		return func() []models.DiscoverArticle {
			var out []models.DiscoverArticle
			for _, id := range ids {
				out = append(out, models.DiscoverArticle{ID: id, PublishedAt: "2026-11-30T0" + id[len(id)-1:] + ":00:00Z"})
			}
			return out
		}
	}
	fetchLiveArticles = batch("live-1", "live-2", "live-3")
	refreshLiveDiscoverArticles()
	fetchLiveArticles = batch("live-4", "live-5")
	refreshLiveDiscoverArticles()

	liveMu.Lock()
	defer liveMu.Unlock()
	if len(liveIndex) != 3 {
		t.Fatalf("expected index capped at 3, got %d", len(liveIndex))
	}
	for _, id := range []string{"live-4", "live-5"} {
		if _, ok := liveIndex[id]; !ok {
			t.Errorf("current article %s must be kept", id)
		}
	}
	if _, ok := liveIndex["live-1"]; ok {
		t.Error("oldest article live-1 should have been evicted")
	}
}
