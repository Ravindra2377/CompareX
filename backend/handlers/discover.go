package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"sort"
	"strings"
	"sync"
	"time"

	"comparez/database"
	"comparez/models"

	"github.com/labstack/echo/v4"
)

var (
	discoverMu        sync.RWMutex
	discoverArticles  []models.DiscoverArticle
	userBookmarksMu   sync.RWMutex
	userBookmarksMap  = make(map[string]map[string]bool) // clientKey -> set of articleIDs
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

// ClientKey resolves user isolation: Authenticated User ID > X-Device-ID > Client Fingerprint.
func getClientKey(c echo.Context) string {
	if u, ok := c.Get("user_id").(string); ok && u != "" {
		return "user:" + u
	}
	if devID := strings.TrimSpace(c.Request().Header.Get("X-Device-ID")); devID != "" {
		return "device:" + devID
	}
	// Per-client fallback hash (IP + User-Agent) to avoid single global guest pool
	ip := c.RealIP()
	ua := c.Request().UserAgent()
	h := sha256.Sum256([]byte(ip + ":" + ua))
	return "guest:" + hex.EncodeToString(h[:8])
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
				"High-tier cameras excel in challenging low light and 5x optical periscope zoom",
				"Flagship silicon (Snapdragon 8 Elite, Apple A18) provides long-term performance headroom and guaranteed driver updates",
				"Sub-flagships priced under ₹40,000 provide equivalent 120Hz LTPO AMOLED displays and rapid fast charging for everyday tasks",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "The Flagship Hardware Delta",
					Content:     "In 2026, the gap between top-tier flagship smartphones (₹80,000 to ₹1,30,000) and upper-midrange phones (₹35,000 to ₹50,000) centers on specialized hardware: periscope optical zoom, titanium materials, ultrasonic fingerprint biometric security, and dedicated desktop video out modes. For standard consumer workflows—messaging, streaming, daylight photography, and day-long battery life—the perceptible delta has narrowed.",
					KeyTakeaway: "Unless dedicated telephoto concert zoom or multi-window productivity is critical, sub-flagships deliver strong daily performance at significant savings.",
				},
				{
					Heading:     "Sustained Performance vs Peak Benchmarks",
					Content:     "Synthetic benchmarks measure short peak multi-core scores, but thermal dynamics in slim chassis govern real-world performance. Value-oriented devices with dedicated vapor-chamber cooling and balanced power curves frequently sustain steady frame rates during prolonged multitasking sessions.",
					KeyTakeaway: "Look for sustained thermal stability over extended use rather than short synthetic peak benchmarks.",
				},
				{
					Heading:     "Software Longevity: Guaranteed Update Windows",
					Content:     "A measurable advantage of top-tier flagships is extended manufacturer support: Apple, Samsung, and Google provide 5 to 7 years of full operating system and security patches. For users holding devices for 4 or more years, the annualized cost of an iPhone 16 or Galaxy S25 drops noticeably.",
					KeyTakeaway: "Evaluate the cost per year of software support rather than only the initial acquisition price.",
				},
			},
			ComparisonProductIDs: []string{"iphone-16", "samsung-galaxy-s25", "samsung-galaxy-s25-ultra"},
			AIResearchPrompt:     "Are flagship smartphones like iPhone 16 and Galaxy S25 worth the premium in India? Compare real-world benefits vs mid-range phones under 40k.",
			PublishedAt:          "2026-11-29T08:00:00Z",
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
				"Bose QuietComfort Ultra features a collapsible folding headband design and CustomTune ear-canal acoustic calibration",
				"Sony WH-1000XM5 delivers LDAC high-resolution wireless streaming, 30-hour battery life, and comprehensive custom EQ control",
				"Bose plush cushions provide lower lateral clamping force for extended travel comfort",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "Acoustic Noise Reduction Standards",
					Content:     "Both headphones lead consumer active noise cancellation. Bose's custom ear-canal pulse provides deep low-frequency attenuation ideal for airplane engine hum. Sony uses eight microphones with dual processors (V1 + QN1), offering sharp attenuation across mid-frequency office speech and transit noise.",
					KeyTakeaway: "Bose excels in folding travel portability; Sony leads in codec fidelity and battery duration.",
				},
			},
			AIResearchPrompt: "Compare Sony WH-1000XM5 vs Bose QuietComfort Ultra: which one has better noise cancellation and comfort for long flights?",
			PublishedAt:      "2026-11-29T06:00:00Z",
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
				"Opt for 16GB unified memory minimum: non-upgradable soldered RAM makes 8GB configurations obsolete sooner",
				"ARM architectures (Apple M3, Snapdragon X Elite) deliver long battery life without fan acoustics",
				"Check display specifications: look for 100% sRGB or DCI-P3 color coverage and 400+ nits brightness for outdoor readability",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "Memory & Longevity Considerations",
					Content:     "Modern multitasking, local productivity tools, and modern browser environments utilize memory heavily. Because RAM is soldered on most contemporary thin-and-light laptops, choosing 16GB at purchase provides headroom for multi-year usage.",
					KeyTakeaway: "Prioritize adequate RAM capacity at purchase whenever internal memory cannot be upgraded post-sale.",
				},
				{
					Heading:     "Silicon Efficiency: ARM and Modern X86",
					Content:     "Laptops with efficient 3nm or modern low-power architecture offer quiet operation and extended battery longevity, suitable for mobile work and flights without constant charger dependency.",
					KeyTakeaway: "Select modern energy-efficient architectures if battery endurance is a primary daily requirement.",
				},
			},
			ComparisonProductIDs: []string{"macbook-air-m3"},
			AIResearchPrompt:     "What should I look for when buying a laptop in India under 1.5 lakh? Guide on RAM, battery life, and processors.",
			PublishedAt:          "2026-11-28T14:00:00Z",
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
				"Home domestic charging cost averages ₹1.20–₹1.80/km compared to ₹7.50–₹8.50/km for petrol vehicles",
				"Higher upfront acquisition cost amortizes over high annual city mileage",
				"Fewer moving drivetrain components reduce scheduled engine oil and filter service costs",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "Urban Commuting Cost Dynamics",
					Content:     "In congested city driving where internal combustion engines consume fuel while idling, electric vehicles demonstrate superior thermal efficiency. Routine home overnight charging provides significant operational savings over 50,000+ km intervals.",
					KeyTakeaway: "Commuters with consistent daily urban mileage recover initial price premiums through lower operating and maintenance costs.",
				},
			},
			ComparisonProductIDs: []string{"tata-punch-ev"},
			AIResearchPrompt:     "Tata Punch EV vs petrol car total cost of ownership in India: detailed breakdown of running costs, maintenance and resale value.",
			PublishedAt:          "2026-11-28T10:00:00Z",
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
				"FSSAI regulations require certified organic foods to carry the official Jaivik Bharat green certification logo and license number",
				"Cold-pressed (Kachi Ghani) extraction operates mechanically without synthetic solvent extraction or chemical bleaching",
				"Genuine organic certification requires third-party pesticide residue laboratory testing and traceability",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "Verifying Statutory Organic Certifications",
					Content:     "Under Food Safety and Standards (Organic Foods) Regulations, products marketed as organic must be certified under the National Programme for Organic Production (NPOP) or Participatory Guarantee System for India (PGS-India). Without an official Jaivik Bharat mark, claims remain uncertified.",
					KeyTakeaway: "Confirm the statutory Jaivik Bharat logo and valid FSSAI registration on product packaging before paying an organic premium.",
				},
			},
			ComparisonProductIDs: []string{"two-brothers-mustard-oil"},
			AIResearchPrompt:     "Are organic certified foods and cold-pressed oils actually worth 3x the price? FSSAI norms, pesticide tests, and evidence-backed facts.",
			PublishedAt:          "2026-11-27T12:00:00Z",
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
				"High-velocity hot air circulation achieves crisp food textures with minimal added cooking oil",
				"Small internal cooking volume reaches cooking temperature faster than full-sized ovens",
				"Basket capacity (4–6 liters) is optimal for small batches; larger meals require batch cooking",
			},
			Sections: []models.ArticleSection{
				{
					Heading:     "Hot Air Circulation & Kitchen Convenience",
					Content:     "An air fryer utilizes a top-mounted heating element paired with a high-speed convection fan in a compact chamber. The focused airflow promotes rapid surface moisture evaporation and crisping with substantially less oil than immersion deep frying.",
					KeyTakeaway: "Air fryers provide rapid cooking and lower fat intake for 2–4 portion batches, complementing conventional kitchen ovens.",
				},
			},
			ComparisonProductIDs: []string{"philips-air-fryer-na230"},
			AIResearchPrompt:     "Is an air fryer worth buying in an Indian kitchen? Energy use, health benefits, and comparison with microwave convection ovens.",
			PublishedAt:          "2026-11-27T09:00:00Z",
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

	clientKey := getClientKey(c)
	cacheKey := clientKey + ":" + cat

	discoverCacheMu.RLock()
	cached, found := discoverFeedCache[cacheKey]
	if found && time.Now().Before(cached.expiresAt) {
		discoverCacheMu.RUnlock()
		return c.JSON(http.StatusOK, cached.feed)
	}
	discoverCacheMu.RUnlock()

	discoverMu.RLock()
	defer discoverMu.RUnlock()

	// 1. Fetch user interest preferences if available for personalization
	var preferredTopics []string
	if database.GormDB != nil {
		var userPref models.UserPreferencesSQL
		if err := database.GormDB.Where("user_id = ?", clientKey).First(&userPref).Error; err == nil {
			if userPref.Interests != "" {
				for _, p := range strings.Split(userPref.Interests, ",") {
					if clean := strings.TrimSpace(strings.ToLower(p)); clean != "" {
						preferredTopics = append(preferredTopics, clean)
					}
				}
			}
		}
	}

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
		return false
	}

	// Topic relevance score for Personalization
	scoreArticle := func(a models.DiscoverArticle) int {
		score := 0
		for _, pref := range preferredTopics {
			if strings.EqualFold(a.Category, pref) {
				score += 50
			}
		}
		return score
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

	// Personalize sorting if user has declared preferences
	if len(preferredTopics) > 0 && cat == "for_you" {
		sort.Slice(guides, func(i, j int) bool {
			return scoreArticle(guides[i]) > scoreArticle(guides[j])
		})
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

	// Cache per client & category for 15 minutes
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

// ToggleArticleBookmark toggles bookmark status for a Discover article with user/device isolation.
// POST /ai/discover/article/:id/bookmark
func ToggleArticleBookmark(c echo.Context) error {
	id := strings.TrimSpace(c.Param("id"))
	if id == "" {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "Article ID required"})
	}

	clientKey := getClientKey(c)

	userBookmarksMu.Lock()
	if userBookmarksMap[clientKey] == nil {
		userBookmarksMap[clientKey] = make(map[string]bool)
	}
	isBookmarked := !userBookmarksMap[clientKey][id]
	userBookmarksMap[clientKey][id] = isBookmarked
	userBookmarksMu.Unlock()

	// Persist in PostgreSQL if available
	if database.GormDB != nil {
		if isBookmarked {
			_ = database.GormDB.Create(&models.DiscoverBookmarkSQL{
				UserID:    clientKey,
				ArticleID: id,
				CreatedAt: time.Now().UTC(),
			}).Error
		} else {
			_ = database.GormDB.Where("user_id = ? AND article_id = ?", clientKey, id).
				Delete(&models.DiscoverBookmarkSQL{}).Error
		}
	}

	return c.JSON(http.StatusOK, map[string]interface{}{
		"success":       true,
		"article_id":    id,
		"is_bookmarked": isBookmarked,
	})
}

// GetUserArticleBookmarks returns all bookmarked article IDs for the current user or device.
// GET /ai/discover/bookmarks
func GetUserArticleBookmarks(c echo.Context) error {
	clientKey := getClientKey(c)

	var ids []string

	// Check DB first
	if database.GormDB != nil {
		var sqlBookmarks []models.DiscoverBookmarkSQL
		if err := database.GormDB.Where("user_id = ?", clientKey).Find(&sqlBookmarks).Error; err == nil && len(sqlBookmarks) > 0 {
			for _, b := range sqlBookmarks {
				ids = append(ids, b.ArticleID)
			}
			return c.JSON(http.StatusOK, map[string]interface{}{
				"success":   true,
				"bookmarks": ids,
			})
		}
	}

	userBookmarksMu.RLock()
	bMap := userBookmarksMap[clientKey]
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

// UserPreferencesRequest encapsulates consumer interests, spending habit, and brand priorities.
type UserPreferencesRequest struct {
	Interests       []string `json:"interests"`
	SpendingHabit   string   `json:"spending_habit"` // value_for_money | budget_conscious | premium
	PreferredBrands []string `json:"preferred_brands"`
	AIMemoryEnabled bool     `json:"ai_memory_enabled"`
}

// SaveUserPreferences saves consumer interests, spending habit, and AI memory settings.
// POST /ai/discover/preferences
func SaveUserPreferences(c echo.Context) error {
	var req UserPreferencesRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, map[string]string{"error": "Invalid preferences format"})
	}

	clientKey := getClientKey(c)
	interestsStr := strings.Join(req.Interests, ",")
	brandsStr := strings.Join(req.PreferredBrands, ",")

	if database.GormDB != nil {
		pref := models.UserPreferencesSQL{
			UserID:          clientKey,
			Interests:       interestsStr,
			SpendingHabit:   req.SpendingHabit,
			PreferredBrands: brandsStr,
			AIMemoryEnabled: req.AIMemoryEnabled,
			UpdatedAt:       time.Now().UTC(),
		}
		_ = database.GormDB.Save(&pref).Error
	}

	// Invalidate feed cache for this client to trigger re-ranking
	discoverCacheMu.Lock()
	for k := range discoverFeedCache {
		if strings.HasPrefix(k, clientKey+":") {
			delete(discoverFeedCache, k)
		}
	}
	discoverCacheMu.Unlock()

	return c.JSON(http.StatusOK, map[string]interface{}{
		"success": true,
		"message": "Preferences saved successfully",
	})
}

// GetUserPreferences retrieves consumer interests and spending habit profile.
// GET /ai/discover/preferences
func GetUserPreferences(c echo.Context) error {
	clientKey := getClientKey(c)

	if database.GormDB != nil {
		var pref models.UserPreferencesSQL
		if err := database.GormDB.Where("user_id = ?", clientKey).First(&pref).Error; err == nil {
			var interests []string
			if pref.Interests != "" {
				interests = strings.Split(pref.Interests, ",")
			}
			var brands []string
			if pref.PreferredBrands != "" {
				brands = strings.Split(pref.PreferredBrands, ",")
			}
			return c.JSON(http.StatusOK, map[string]interface{}{
				"success":           true,
				"interests":         interests,
				"spending_habit":    pref.SpendingHabit,
				"preferred_brands":  brands,
				"ai_memory_enabled": pref.AIMemoryEnabled,
			})
		}
	}

	return c.JSON(http.StatusOK, map[string]interface{}{
		"success":           true,
		"interests":         []string{"tech", "auto", "lifestyle"},
		"spending_habit":    "value_for_money",
		"preferred_brands":  []string{},
		"ai_memory_enabled": true,
	})
}
