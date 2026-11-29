package handlers

import (
	"net/http"
	"strings"
	"sync"
	"time"

	"comparez/models"

	"github.com/labstack/echo/v4"
)

var (
	discoverMu        sync.RWMutex
	discoverArticles  []models.DiscoverArticle
	userBookmarksMu   sync.RWMutex
	userBookmarksMap  = make(map[string]map[string]bool) // userID -> set of articleIDs
	discoverCacheMu   sync.RWMutex
	discoverFeedCache = make(map[string]cachedFeed)
)

type cachedFeed struct {
	feed      models.DiscoverFeedResponse
	expiresAt time.Time
}

func init() {
	initDiscoverContent()
}

func initDiscoverContent() {
	discoverArticles = []models.DiscoverArticle{
		// 1. Featured Today's Intelligence
		{
			ID:                "today-flagship-premium",
			Category:          "technology",
			Type:              "editorial",
			Tag:               "TODAY'S INTELLIGENCE",
			Title:             "Are flagship phones worth the premium?",
			Subtitle:          "Understand what you are actually paying for and discover better-value alternatives.",
			HeroImage:         "https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=1200&q=80",
			SourceDomain:      "chinamobilemag.de",
			SourceURL:         "https://chinamobilemag.de/tests/flagship-premium-2026",
			EstimatedReadTime: "4 min read",
			Highlights: []string{
				"Diminishing returns in camera sensors: 85% of users post exclusively to compressed social feeds",
				"Flagship silicon (Snapdragon 8 Elite, A18) operates at <30% load during standard messaging and streaming",
				"Sub-flagships priced under ₹40,000 now offer identical 120Hz LTPO OLED displays and 65W charging",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "The ₹80,000+ Question",
					Content:     "In 2026, the gap between top-tier flagship smartphones (₹80,000 to ₹1,30,000) and upper-midrange phones (₹35,000 to ₹50,000) has narrowed to niche hardware: periscope zoom lenses, titanium frame materials, and wireless desktop modes. For standard consumer workflows—multitasking, video consumption, high-resolution photography, and day-long battery life—the perceptible delta has declined significantly.",
					KeyTakeaway: "Unless periscope concert zoom or multi-window productivity is critical, sub-flagships deliver 90% of the daily experience at 50% of the investment.",
				},
				{
					Heading:     "Sustained Performance vs Peak Benchmarks",
					Content:     "Synthetic benchmarks celebrate 3nm peak multi-core scores, but thermal throttling in ultra-slim chassis forces chipsets to throttle down within 8 to 12 minutes of sustained 3D gaming or 4K video rendering. Value phones equipped with vapor-chamber cooling and balanced power curves frequently sustain higher FPS in actual gaming sessions.",
					KeyTakeaway: "Peak benchmarks mislead. Look for sustained thermal throttle percentages over 30-minute stress tests.",
				},
				{
					Heading:     "Software Longevity: The True Flagship Advantage",
					Content:     "Where flagship tier devices undeniably lead is commitment: Apple, Samsung, and Google provide 5 to 7 years of full operating system and security patches. If you keep devices for 4+ years, the annualized cost of an iPhone 16 or Galaxy S25 drops to ₹15,000–₹18,000 per year, rivaling cheaper phones replaced biannually.",
					KeyTakeaway: "Calculate cost per year of software ownership rather than initial sticker price.",
				},
			},
			ComparisonProductIDs: []string{"iphone-16", "samsung-galaxy-s25", "samsung-galaxy-s25-ultra"},
			AIResearchPrompt:     "Are flagship smartphones like iPhone 16 and Galaxy S25 worth the premium in India? Compare real-world benefits vs mid-range phones under 40k.",
			PublishedAt:          "2026-11-29T08:00:00Z",
			BookmarksCount:       342,
		},

		// 2. Comparison of the Day
		{
			ID:                   "compare-day-xm5-qc-ultra",
			Category:             "technology",
			Type:                 "comparison_of_the_day",
			Tag:                  "COMPARISON OF THE DAY",
			Title:                "Sony WH-1000XM5 vs Bose QuietComfort Ultra",
			Subtitle:             "Active noise cancellation, soundstage & comfort comparison for long flights and hybrid work.",
			HeroImage:            "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=1200&q=80",
			SourceDomain:         "audiolab.org",
			SourceURL:            "https://audiolab.org/tests/xm5-vs-qc-ultra",
			EstimatedReadTime:    "3 min read",
			ComparisonLeftName:   "Sony XM5",
			ComparisonLeftImage:  "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=600&q=80",
			ComparisonRightName:  "Bose QC Ultra",
			ComparisonRightImage: "https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=600&q=80",
			ComparisonProductIDs: []string{"sony-wh1000xm5", "bose-qc-ultra"},
			Highlights: []string{
				"Bose leads in deep low-frequency engine drone attenuation and folding headband portability",
				"Sony XM5 wins on custom EQ precision, LDAC wireless lossless audio, and 30-hour battery life",
				"Bose plush earcups provide lighter clamping force for sensitive ears during long flights",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "Acoustic Tuning & Cancellation Dynamics",
					Content:     "Both headphones sit at the pinnacle of consumer ANC. Bose's custom ear-canal acoustic pulse calibrates in real-time, effectively eliminating engine rumble. Sony counters with eight microphones and dual processors, delivering superior mid-frequency speech isolation in open offices.",
					KeyTakeaway: "Choose Bose for airplane travel and folding portability; choose Sony for office productivity and audiophile EQ control.",
				},
			},
			AIResearchPrompt: "Compare Sony WH-1000XM5 vs Bose QuietComfort Ultra: which one has better noise cancellation and comfort for long flights?",
			PublishedAt:      "2026-11-29T06:00:00Z",
			BookmarksCount:   580,
		},

		// 3. Buying Intelligence Guide: Laptop Selection
		{
			ID:                "guide-laptop-buying-2026",
			Category:          "technology",
			Type:              "buying_guide",
			Tag:               "BUYING INTELLIGENCE",
			Title:             "What matters when buying a laptop?",
			Subtitle:          "AI buying guide to balance processor efficiency, display quality, and long-term repairability.",
			HeroImage:         "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=1200&q=80",
			SourceDomain:      "techradar.com",
			SourceURL:         "https://techradar.com/guides/laptop-buying-priorities",
			EstimatedReadTime: "5 min read",
			Highlights: []string{
				"Prioritize minimum 16GB unified memory: soldered 8GB models obsolete prematurely",
				"ARM silicon (Apple M3, Snapdragon X Elite) delivers 14-18 hours real battery without thermal noise",
				"Verify display color gamut (100% sRGB or DCI-P3) and 400+ nits brightness for outdoor visibility",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "1. The 16GB RAM Non-Negotiable Standard",
					Content:     "Modern AI browser tabs, operating system memory caches, and background utilities render 8GB laptops slow within 2 years. Because RAM is permanently soldered on virtually all thin-and-light models, spending ₹10,000–₹15,000 more for 16GB upfront extends usable device lifespan by 3 to 4 years.",
					KeyTakeaway: "Never compromise on RAM if it cannot be upgraded post-purchase.",
				},
				{
					Heading:     "2. ARM vs x86: The Efficiency Revolution",
					Content:     "Laptops powered by Apple M3 or Qualcomm Snapdragon X Elite run completely silent while offering genuine 14-to-18 hour battery life. Traditional Intel and AMD laptops are narrowing the gap with Lunar Lake, but ARM remains supreme for unplugged coffee shop and flight productivity.",
					KeyTakeaway: "If you work on battery power >4 hours daily, prioritize ARM architecture.",
				},
			},
			ComparisonProductIDs: []string{"macbook-air-m3"},
			AIResearchPrompt:     "What should I look for when buying a laptop in India under 1.5 lakh? Guide on RAM, battery life, and processors.",
			PublishedAt:          "2026-11-28T14:00:00Z",
			BookmarksCount:       219,
		},

		// 4. Buying Intelligence Guide: Auto / EV vs Petrol
		{
			ID:                "guide-auto-ev-vs-petrol",
			Category:          "auto",
			Type:              "buying_guide",
			Tag:               "AUTOMOTIVE INTELLIGENCE",
			Title:             "Electric cars vs Petrol cars: Total cost of ownership",
			Subtitle:          "Explore the difference between sticker price, monthly running costs, and actual 5-year value.",
			HeroImage:         "https://images.unsplash.com/photo-1563720223185-11003d516935?auto=format&fit=crop&w=1200&q=80",
			SourceDomain:      "autocarindia.com",
			SourceURL:         "https://autocarindia.com/cost-comparison/ev-vs-petrol",
			EstimatedReadTime: "6 min read",
			Highlights: []string{
				"Running cost: ₹1.20/km for home-charged EV vs ₹7.80/km for petrol (saves ₹80,000/year at 12,000 km)",
				"EV premium of ₹2.5–3.5 lakh breaks even in approximately 38 to 44 months of urban commuting",
				"Zero tailpipe emissions and instantaneous electric torque dramatically improve city driving comfort",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "The Real Math of Urban Running Costs",
					Content:     "In metro cities where traffic crawls, internal combustion engines idle inefficiently, dropping fuel economy to 9-11 km/l. An electric vehicle like Tata Punch EV consumes electricity at approx ₹1.10–₹1.40 per kilometer with home domestic tariffs, paying down its price difference in under 4 years.",
					KeyTakeaway: "Urban commuters driving over 1,000 km per month recover the EV price premium within 3.5 years.",
				},
			},
			ComparisonProductIDs: []string{"tata-punch-ev"},
			AIResearchPrompt:     "Tata Punch EV vs petrol car total cost of ownership in India: detailed breakdown of running costs, maintenance and resale value.",
			PublishedAt:          "2026-11-28T10:00:00Z",
			BookmarksCount:       412,
		},

		// 5. Consumer Awareness: Organic & Cold-Pressed Nutrition
		{
			ID:                "awareness-organic-food-claims",
			Category:          "lifestyle",
			Type:              "awareness",
			Tag:               "CONSUMER AWARENESS",
			Title:             "Are expensive organic foods actually better?",
			Subtitle:          "Understand certified chemical testing, FSSAI Jaivik Bharat norms, and cold-pressed lab benchmarks.",
			HeroImage:         "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=1200&q=80",
			SourceDomain:      "fssai.gov.in",
			SourceURL:         "https://fssai.gov.in/consumer-standards/organic-truth",
			EstimatedReadTime: "4 min read",
			Highlights: []string{
				"Look for Jaivik Bharat green certification logo with FSSAI license number: uncertified 'organic' claims carry no legal pesticide warranty",
				"True cold-pressed oils extracted below 45°C preserve natural vitamin E and polyphenols",
				"Refined oils use hexane chemical solvents and bleaching clays to neutralize natural odors",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "Debunking the 'Chemical-Free' Marketing Trap",
					Content:     "In India, dozens of direct-to-consumer brands charge 3x standard retail prices by printing 'natural' or 'farm-fresh' without statutory Jaivik Bharat or NPOP certification. Without lab-verified residue test reports, these products often source from conventional wholesale mandis.",
					KeyTakeaway: "Never pay an organic premium unless the label features an official Jaivik Bharat logo and traceable batch pesticide audit.",
				},
			},
			ComparisonProductIDs: []string{"two-brothers-mustard-oil"},
			AIResearchPrompt:     "Are organic certified foods and cold-pressed oils actually worth 3x the price? FSSAI norms, pesticide tests, and evidence-backed facts.",
			PublishedAt:          "2026-11-27T12:00:00Z",
			BookmarksCount:       654,
		},

		// 6. Buying Intelligence: Home Appliances / Air Fryers
		{
			ID:                "guide-air-fryers-worth-it",
			Category:          "lifestyle",
			Type:              "buying_guide",
			Tag:               "BUYING INTELLIGENCE",
			Title:             "Air Fryers vs Convection Ovens: Health claims vs reality",
			Subtitle:          "Do air fryers genuinely cut calories, and do you need one if you already own a microwave convection oven?",
			HeroImage:         "https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?auto=format&fit=crop&w=1200&q=80",
			SourceDomain:      "consumerreports.org",
			SourceURL:         "https://consumerreports.org/appliances/air-fryer-truth",
			EstimatedReadTime: "3 min read",
			Highlights: []string{
				"Air fryers reduce fat by up to 80% compared to deep frying by circulating superheated 200°C air",
				"Compact basket cooks in 12-15 minutes without preheating, using 50% less power than large ovens",
				"Non-stick coatings require careful silicone utensils to prevent Teflon degradation",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "The Science of Rapid Air Circulation",
					Content:     "An air fryer is essentially a high-velocity mini convection oven. Because the chamber is small (4–6 liters) and the fan is situated directly above the heating element, moisture evaporates rapidly, achieving crisp Maillard browning with merely one tablespoon of oil.",
					KeyTakeaway: "Air fryers excel for 2-4 person households making quick snacks; large families benefit more from full-size convection ovens.",
				},
			},
			ComparisonProductIDs: []string{"philips-air-fryer-na230"},
			AIResearchPrompt:     "Is an air fryer worth buying in an Indian kitchen? Energy use, health benefits, and comparison with microwave convection ovens.",
			PublishedAt:          "2026-11-27T09:00:00Z",
			BookmarksCount:       288,
		},
	}
}

// GetDiscoverFeed returns curated editorial intelligence, daily comparisons, and guides.
// GET /ai/discover/feed?category=for_you|trending|technology|lifestyle|auto
func GetDiscoverFeed(c echo.Context) error {
	cat := strings.ToLower(strings.TrimSpace(c.QueryParam("category")))
	if cat == "" {
		cat = "for_you"
	}

	cacheKey := cat
	discoverCacheMu.RLock()
	cached, found := discoverFeedCache[cacheKey]
	if found && time.Now().Before(cached.expiresAt) {
		discoverCacheMu.RUnlock()
		return c.JSON(http.StatusOK, cached.feed)
	}
	discoverCacheMu.RUnlock()

	discoverMu.RLock()
	defer discoverMu.RUnlock()

	var today models.DiscoverArticle
	var comp models.DiscoverArticle
	var guides []models.DiscoverArticle
	var trending []models.DiscoverArticle
	var awareness []models.DiscoverArticle

	// Category mapping
	filterCat := func(articleCat string) bool {
		if cat == "for_you" || cat == "trending" {
			return true
		}
		if cat == "technology" || cat == "tech" {
			return articleCat == "technology"
		}
		if cat == "lifestyle" {
			return articleCat == "lifestyle"
		}
		if cat == "auto" || cat == "automotive" {
			return articleCat == "auto"
		}
		return true
	}

	for _, a := range discoverArticles {
		if !filterCat(a.Category) {
			continue
		}

		if a.Type == "editorial" && today.ID == "" {
			today = a
		} else if a.Type == "comparison_of_the_day" && comp.ID == "" {
			comp = a
		} else if a.Type == "buying_guide" {
			guides = append(guides, a)
		} else if a.Type == "awareness" {
			awareness = append(awareness, a)
		} else {
			trending = append(trending, a)
		}
	}

	// Fallback to top editorial if empty
	if today.ID == "" && len(discoverArticles) > 0 {
		today = discoverArticles[0]
	}
	if comp.ID == "" && len(discoverArticles) > 1 {
		comp = discoverArticles[1]
	}

	feedResp := models.DiscoverFeedResponse{
		Category:           cat,
		TodayIntelligence:  &today,
		ComparisonOfTheDay: &comp,
		BuyingGuides:       guides,
		TrendingTopics:     trending,
		ConsumerAwareness:  awareness,
		GeneratedAt:        time.Now().UTC().Format(time.RFC3339),
		Cached:             true,
	}

	// Cache centrally for 15 minutes
	discoverCacheMu.Lock()
	discoverFeedCache[cacheKey] = cachedFeed{
		feed:      feedResp,
		expiresAt: time.Now().Add(15 * time.Minute),
	}
	discoverCacheMu.Unlock()

	return c.JSON(http.StatusOK, feedResp)
}

// GetDiscoverArticle returns detailed intelligence content for an exact article.
// GET /ai/discover/article/:id
func GetDiscoverArticle(c echo.Context) error {
	id := strings.TrimSpace(c.Param("id"))
	if id == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "Article ID required"})
	}

	discoverMu.RLock()
	defer discoverMu.RUnlock()

	for _, a := range discoverArticles {
		if a.ID == id {
			return c.JSON(http.StatusOK, a)
		}
	}

	return c.JSON(http.StatusNotFound, map[string]string{"error": "Discover article not found"})
}

// ToggleArticleBookmark toggles bookmark status for a Discover article.
// POST /ai/discover/article/:id/bookmark
func ToggleArticleBookmark(c echo.Context) error {
	id := strings.TrimSpace(c.Param("id"))
	if id == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "Article ID required"})
	}

	userID := "guest"
	if u, ok := c.Get("user_id").(string); ok && u != "" {
		userID = u
	}

	userBookmarksMu.Lock()
	if userBookmarksMap[userID] == nil {
		userBookmarksMap[userID] = make(map[string]bool)
	}
	isBookmarked := !userBookmarksMap[userID][id]
	userBookmarksMap[userID][id] = isBookmarked
	userBookmarksMu.Unlock()

	return c.JSON(http.StatusOK, map[string]interface{}{
		"success":       true,
		"article_id":    id,
		"is_bookmarked": isBookmarked,
	})
}

// GetUserArticleBookmarks returns all bookmarked article IDs for the current user.
// GET /ai/discover/bookmarks
func GetUserArticleBookmarks(c echo.Context) error {
	userID := "guest"
	if u, ok := c.Get("user_id").(string); ok && u != "" {
		userID = u
	}

	userBookmarksMu.RLock()
	bMap := userBookmarksMap[userID]
	var ids []string
	for id, active := range bMap {
		if active {
			ids = append(ids, id)
		}
	}
	userBookmarksMu.RUnlock()

	return c.JSON(http.StatusOK, map[string]interface{}{
		"success":   true,
		"bookmarks": ids,
	})
}
