package search

import (
	"context"
	"testing"
	"time"
)

func TestCleanHTMLText(t *testing.T) {
	input := "<b>Amul</b> &amp; <i>Nandini</i> Milk &#x27;Prices&#x27;"
	expected := "Amul & Nandini Milk 'Prices'"
	got := cleanHTMLText(input)
	if got != expected {
		t.Errorf("cleanHTMLText() = %q, want %q", got, expected)
	}
}

func TestSearchWebEmptyQuery(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	results, err := SearchWeb(ctx, "", 5)
	if err != nil {
		t.Fatalf("expected no error for empty query, got: %v", err)
	}
	if len(results) != 0 {
		t.Errorf("expected 0 results for empty query, got %d", len(results))
	}
}

func TestSearchWebLive(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	results, err := SearchWeb(ctx, "Amul milk Bangalore price", 3)
	if err != nil {
		t.Logf("SearchWeb live network note (skipped if offline): %v", err)
		return
	}

	if len(results) > 0 {
		for _, s := range results {
			if s.URL == "" {
				t.Errorf("source URL should not be empty: %+v", s)
			}
			if s.Domain == "" {
				t.Errorf("source Domain should not be empty: %+v", s)
			}
			if s.Title == "" {
				t.Errorf("source Title should not be empty: %+v", s)
			}
		}
	}
}

func TestParseWikiInfoboxSpecs(t *testing.T) {
	sample := `{{Infobox mobile phone
| name = iPhone 18 Pro
| released = {{Start date and age|2026|09|18}}
| soc = [[Apple A20 Pro]]
| memory = 12 GB [[LPDDR5X]]
| display = {{convert|6.3|in|mm}} {{resx|2622|1206}} 120 Hz ProMotion
| connectivity = [[Wi-Fi 7]], [[Bluetooth 6.0]], [[USB-C]]
}}`
	got := parseWikiInfoboxSpecs(sample)
	for _, want := range []string{"Released: 2026-09-18", "Processor: Apple A20 Pro", "RAM: 12 GB LPDDR5X", "Wi-Fi 7"} {
		if !containsSubstring(got, want) {
			t.Errorf("parseWikiInfoboxSpecs() = %q, missing %q", got, want)
		}
	}
}

func containsSubstring(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || len(sub) == 0 || indexOf(s, sub) >= 0)
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
