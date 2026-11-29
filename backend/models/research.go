package models

// ExecutionMetadata captures operational reliability telemetry for an AI response.
type ExecutionMetadata struct {
	Status            string   `json:"status"`              // success, partial_success, fallback
	Intent            string   `json:"intent"`              // product_comparison, shopping, web_search, direct_answer, calculation
	WebSearchStatus   string   `json:"web_search_status"`    // success, empty, unavailable
	AIStatus          string   `json:"ai_status"`           // primary_stream, secondary_stream, non_streaming, cached_knowledge, deterministic
	ProductDataStatus string   `json:"product_data_status"`  // verified, cached, none
	SourcesCount      int      `json:"sources_count"`
	Limitations       []string `json:"limitations"`
	DurationMs        int64    `json:"duration_ms"`
	EstimatedTokens   int      `json:"estimated_tokens"`
	ModelTier         string   `json:"model_tier"` // tier_1_primary, tier_2_secondary, tier_3_json, tier_4_fallback
}

// ResearchRequest defines parameters for synchronous and streaming research requests.
type ResearchRequest struct {
	Query          string              `json:"query"`
	Mode           string              `json:"mode"`
	ConversationID uint                `json:"conversation_id,omitempty"`
	Location       string              `json:"location,omitempty"`
	Pincode        string              `json:"pincode,omitempty"`
	Latitude       float64             `json:"latitude,omitempty"`
	Longitude      float64             `json:"longitude,omitempty"`
	History        []map[string]string `json:"history,omitempty"`
}

// ResearchResponse is the authoritative payload delivered to the client.
type ResearchResponse struct {
	ConversationID    uint                        `json:"conversation_id"`
	MessageID         uint                        `json:"message_id"`
	Query             string                      `json:"query"`
	Summary           string                      `json:"summary"`
	KeyTakeaways      []string                    `json:"key_takeaways"`
	DetailedEvidence  string                      `json:"detailed_evidence"`
	Sources           []Source                    `json:"sources"`
	Comparison        *ProductComparisonRecord    `json:"comparison,omitempty"`
	VerifiedProducts  []ProductIntelligenceRecord `json:"verified_products,omitempty"`
	FollowUpQuestions []string                    `json:"follow_up_questions"`
	Mode              string                      `json:"mode"`
	Intent            string                      `json:"intent"`
	Metadata          *ExecutionMetadata          `json:"metadata,omitempty"`
}

// CachedResearchSynthesis caches reusable synthesis data.
type CachedResearchSynthesis struct {
	Summary           string                      `json:"summary"`
	KeyTakeaways      []string                    `json:"key_takeaways"`
	DetailedEvidence  string                      `json:"detailed_evidence"`
	Sources           []Source                    `json:"sources"`
	Comparison        *ProductComparisonRecord    `json:"comparison,omitempty"`
	VerifiedProducts  []ProductIntelligenceRecord `json:"verified_products,omitempty"`
	FollowUpQuestions []string                    `json:"follow_up_questions"`
	Intent            string                      `json:"intent"`
	Metadata          *ExecutionMetadata          `json:"metadata,omitempty"`
}
