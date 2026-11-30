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

func TestGetLiveDiscoverArticlesUsesCacheAndStub(t *testing.T) {
	t.Setenv("DISCOVER_LIVE_ENABLED", "true")
	origFetch := fetchLiveArticles
	defer func() {
		fetchLiveArticles = origFetch
		liveMu.Lock()
		liveCache, liveExpiresAt = nil, time.Time{}
		liveMu.Unlock()
	}()

	calls := 0
	fetchLiveArticles = func() []models.DiscoverArticle {
		calls++
		return []models.DiscoverArticle{{ID: "live-test", Title: "Fresh"}}
	}
	liveMu.Lock()
	liveCache, liveExpiresAt = nil, time.Time{}
	liveMu.Unlock()

	if got := getLiveDiscoverArticles(); len(got) != 1 {
		t.Fatalf("expected 1 article, got %d", len(got))
	}
	getLiveDiscoverArticles()
	if calls != 1 {
		t.Errorf("expected cached second call, fetch called %d times", calls)
	}
	if _, ok := findLiveDiscoverArticle("live-test"); !ok {
		t.Error("expected live article to be resolvable by id")
	}
}
