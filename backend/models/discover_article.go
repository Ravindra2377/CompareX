package models

import "time"

// ArticleSection represents a structured paragraph/subheading in a Discover article.
type ArticleSection struct {
	Heading     string `json:"heading"`
	Content     string `json:"content"`
	KeyTakeaway string `json:"key_takeaway,omitempty"`
}

// DiscoverArticle models an editorial intelligence guide, daily comparison, or consumer awareness piece.
type DiscoverArticle struct {
	ID                   string           `json:"id"`
	Category             string           `json:"category"` // tech | lifestyle | auto | trending | for_you
	Type                 string           `json:"type"`     // editorial | comparison_of_the_day | buying_guide | awareness
	Tag                  string           `json:"tag"`      // TODAY'S INTELLIGENCE | COMPARISON OF THE DAY | BUYING INTELLIGENCE
	Title                string           `json:"title"`
	Subtitle             string           `json:"subtitle"`
	HeroImage            string           `json:"hero_image"`
	SourceDomain         string           `json:"source_domain"`
	SourceURL            string           `json:"source_url"`
	EstimatedReadTime    string           `json:"estimated_read_time"`
	Highlights           []string         `json:"highlights,omitempty"`
	Sections             []ArticleSection `json:"sections,omitempty"`
	ComparisonProductIDs []string         `json:"comparison_product_ids,omitempty"`
	ComparisonLeftName   string           `json:"comparison_left_name,omitempty"`
	ComparisonLeftImage  string           `json:"comparison_left_image,omitempty"`
	ComparisonRightName  string           `json:"comparison_right_name,omitempty"`
	ComparisonRightImage string           `json:"comparison_right_image,omitempty"`
	AIResearchPrompt     string           `json:"ai_research_prompt"`
	PublishedAt          string           `json:"published_at"`
	BookmarksCount       int              `json:"bookmarks_count,omitempty"`
	IsBookmarked         bool             `json:"is_bookmarked"`
}

// DiscoverFeedResponse encapsulates the structured Discover experience for a given tab.
type DiscoverFeedResponse struct {
	Category           string            `json:"category"`
	TodayIntelligence  *DiscoverArticle  `json:"today_intelligence,omitempty"`
	ComparisonOfTheDay *DiscoverArticle  `json:"comparison_of_the_day,omitempty"`
	BuyingGuides       []DiscoverArticle `json:"buying_guides"`
	TrendingTopics     []DiscoverArticle `json:"trending_topics"`
	ConsumerAwareness  []DiscoverArticle `json:"consumer_awareness"`
	GeneratedAt        string            `json:"generated_at"`
	Cached             bool              `json:"cached"`
}

// DiscoverArticleSQL is the PostgreSQL schema for persisting Discover articles.
type DiscoverArticleSQL struct {
	ID                   string    `gorm:"primaryKey;size:128" json:"id"`
	Category             string    `gorm:"index;size:64" json:"category"`
	Type                 string    `gorm:"index;size:64" json:"type"`
	Tag                  string    `gorm:"size:64" json:"tag"`
	Title                string    `gorm:"size:255" json:"title"`
	Subtitle             string    `gorm:"type:text" json:"subtitle"`
	HeroImage            string    `gorm:"type:text" json:"hero_image"`
	SourceDomain         string    `gorm:"size:128" json:"source_domain"`
	SourceURL            string    `gorm:"type:text" json:"source_url"`
	EstimatedReadTime    string    `gorm:"size:32" json:"estimated_read_time"`
	DataJSON             string    `gorm:"type:text" json:"data_json"` // Serialized highlights, sections, comparison products
	AIResearchPrompt     string    `gorm:"type:text" json:"ai_research_prompt"`
	PublishedAt          string    `gorm:"size:64" json:"published_at"`
	CreatedAt            time.Time `json:"created_at"`
	UpdatedAt            time.Time `json:"updated_at"`
}

func (DiscoverArticleSQL) TableName() string {
	return "discover_articles"
}

// DiscoverBookmarkSQL persists article bookmarks per authenticated user or guest device ID.
type DiscoverBookmarkSQL struct {
	ID        uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	UserID    string    `gorm:"index;size:128;not null" json:"user_id"` // User ID or client device UUID
	ArticleID string    `gorm:"index;size:128;not null" json:"article_id"`
	CreatedAt time.Time `json:"created_at"`
}

func (DiscoverBookmarkSQL) TableName() string {
	return "discover_bookmarks"
}

// UserPreferencesSQL stores consumer interests, shopping profile, and AI memory settings.
type UserPreferencesSQL struct {
	UserID          string    `gorm:"primaryKey;size:128" json:"user_id"`
	Interests       string    `gorm:"type:text" json:"interests"` // Comma-separated or JSON list of categories
	SpendingHabit   string    `gorm:"size:64" json:"spending_habit"` // value_for_money | budget_conscious | premium
	PreferredBrands string    `gorm:"type:text" json:"preferred_brands"`
	AIMemoryEnabled bool      `gorm:"default:true" json:"ai_memory_enabled"`
	UpdatedAt       time.Time `json:"updated_at"`
}

func (UserPreferencesSQL) TableName() string {
	return "user_preferences"
}
