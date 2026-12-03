package intelligence

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"comparez/models"
)

var (
	groqChatURL  = "https://api.groq.com/openai/v1/chat/completions"
	aiHTTPClient = &http.Client{Timeout: 90 * time.Second}
)

// OrchestrationRequest encapsulates all inputs for research orchestration.
type OrchestrationRequest struct {
	Query               string
	Mode                string
	Location            string
	Pincode             string
	ConversationHistory []map[string]string
	UserPreferences     *models.UserPreferencesSQL
	OnToken             func(string)
	OnSources           func([]models.Source)
	OnReset             func()
}

type groqSynthesisPayload struct {
	Summary           string   `json:"summary"`
	KeyTakeaways      []string `json:"key_takeaways"`
	DetailedEvidence  string   `json:"detailed_evidence"`
	FollowUpQuestions []string `json:"follow_up_questions"`
}

// ExecuteOrchestration is the resilient, multi-tiered AI Research execution engine.
func ExecuteOrchestration(ctx context.Context, apiKey string, req OrchestrationRequest) (models.ResearchResponse, error) {
	start := time.Now()

	// Immediate cancellation check
	select {
	case <-ctx.Done():
		return models.ResearchResponse{}, ctx.Err()
	default:
	}

	// 1. Query Understanding
	uq := AnalyzeQuery(req.Query, req.Mode)

	// 2. Exact Product Identity Resolution
	res := ResolveProducts(uq)

	// 3. Search Evidence Retrieval with Reformulation & Retry
	searchRes := FetchSearchEvidence(ctx, uq)
	if req.OnSources != nil && len(searchRes.Sources) > 0 {
		req.OnSources(searchRes.Sources)
	}

	// 3.5 Dynamic Evidence-Backed Product Synthesis & Caching for uncatalogued models
	res = EnrichProductsFromSearchEvidence(uq, res, searchRes)

	// Privacy-conscious routine logging (avoid logging full query text in routine logs)
	log.Printf("[AI Orchestrator] query_len=%d intent=%s products_resolved=%d search_status=%s",
		len(uq.OriginalQuery), uq.Intent, len(res.Products), searchRes.Status)

	// If no API key configured, use authentic database fallback immediately
	if apiKey == "" {
		fb := BuildAuthenticFallback(uq, res, searchRes.Sources)
		fb.Metadata.AIStatus = "no_api_key_deterministic"
		fb.Metadata.DurationMs = time.Since(start).Milliseconds()
		fb.Metadata.EstimatedTokens = (len(fb.Summary) + len(fb.DetailedEvidence)) / 4
		fb.Metadata.ModelTier = "tier_4_fallback"
		return fb, nil
	}

	// Guard against speculative comparisons when live web search fails and one or more target models
	// are absent from the verified catalog.
	if uq.IsComparison && uq.IsCommercial && len(uq.ComparisonTargets) >= 2 && searchRes.Status != "success" && len(res.Products) < len(uq.ComparisonTargets) {
		fb := BuildAuthenticFallback(uq, res, searchRes.Sources)
		fb.Metadata.AIStatus = "unverified_entity_guard"
		fb.Metadata.DurationMs = time.Since(start).Milliseconds()
		fb.Metadata.EstimatedTokens = (len(fb.Summary) + len(fb.DetailedEvidence)) / 4
		fb.Metadata.ModelTier = "tier_4_fallback"
		if req.OnToken != nil && fb.Summary != "" {
			req.OnToken(fb.Summary)
		}
		return fb, nil
	}

	// 4. Build Context-Injected Prompts
	messages := buildPromptMessages(uq, res, searchRes, req)

	var finalResp models.ResearchResponse
	var aiStatus = "primary_stream"
	var modelTier = "tier_1_primary"
	var synthesisSucceeded = false
	var tokensEmittedInPreviousAttempt = false

	// Helper to attempt streaming from a chosen model while safely tracking emitted tokens
	tryStream := func(modelName string) (groqSynthesisPayload, error) {
		select {
		case <-ctx.Done():
			return groqSynthesisPayload{}, ctx.Err()
		default:
		}

		tokensEmittedThisAttempt := 0
		safeOnToken := func(t string) {
			tokensEmittedThisAttempt++
			tokensEmittedInPreviousAttempt = true
			if req.OnToken != nil {
				req.OnToken(t)
			}
		}

		payload, err := callGroqStreaming(ctx, apiKey, modelName, messages, safeOnToken)
		if ctx.Err() != nil {
			return groqSynthesisPayload{}, ctx.Err()
		}
		if err != nil || !IsResponseValid(payload.Summary, uq.OriginalQuery) {
			// If we emitted visible tokens before failing, trigger an explicit reset
			// so the client clears its token buffer before the next attempt runs!
			if tokensEmittedThisAttempt > 0 && req.OnReset != nil {
				req.OnReset()
			}
			if err == nil {
				err = fmt.Errorf("response validation failed (off-topic or circular)")
			}
			return payload, err
		}
		return payload, nil
	}

	// Helper to attempt non-streaming JSON completion
	tryJSON := func(modelName string) (groqSynthesisPayload, error) {
		select {
		case <-ctx.Done():
			return groqSynthesisPayload{}, ctx.Err()
		default:
		}
		return callGroqNonStreaming(ctx, apiKey, modelName, messages)
	}

	// Tier 1: Stream from Primary model (qwen/qwen3.8-27b)
	primaryModel := GetPrimaryModel()
	parsed, err := tryStream(primaryModel)
	if ctx.Err() != nil {
		return models.ResearchResponse{}, ctx.Err()
	}
	if err == nil && IsResponseValid(parsed.Summary, uq.OriginalQuery) {
		synthesisSucceeded = true
		aiStatus = "primary_stream"
		modelTier = "tier_1_primary"
	} else {
		log.Printf("[AI Orchestrator] Tier 1 failed (model=%s): %v. Attempting Tier 2...", primaryModel, err)

		// Tier 2: Stream from Secondary model (openai/gpt-oss-20b)
		secondaryModel := GetSecondaryModel()
		parsed, err = tryStream(secondaryModel)
		if ctx.Err() != nil {
			return models.ResearchResponse{}, ctx.Err()
		}
		if err == nil && IsResponseValid(parsed.Summary, uq.OriginalQuery) {
			synthesisSucceeded = true
			aiStatus = "secondary_stream"
			modelTier = "tier_2_secondary"
		} else {
			log.Printf("[AI Orchestrator] Tier 2 failed (model=%s): %v. Attempting Tier 3 non-streaming...", secondaryModel, err)

			// If previous stream attempts emitted partial tokens, clear client accumulator before Tier 3 output
			if tokensEmittedInPreviousAttempt && req.OnReset != nil {
				req.OnReset()
			}

			// Tier 3: Non-streaming JSON completion
			parsed, err = tryJSON(primaryModel)
			if ctx.Err() != nil {
				return models.ResearchResponse{}, ctx.Err()
			}
			if err == nil && IsResponseValid(parsed.Summary, uq.OriginalQuery) {
				synthesisSucceeded = true
				aiStatus = "non_streaming_json"
				modelTier = "tier_3_json"
				// Emit the full summary token at once if client is listening
				if req.OnToken != nil && parsed.Summary != "" {
					req.OnToken(parsed.Summary)
				}
			} else {
				log.Printf("[AI Orchestrator] Tier 3 non-streaming failed: %v. Activating Tier 4 Fallback Engine...", err)
			}
		}
	}

	// Tier 4: Fallback Engine if all upstream LLM synthesis failed
	if !synthesisSucceeded {
		if ctx.Err() != nil {
			return models.ResearchResponse{}, ctx.Err()
		}
		if tokensEmittedInPreviousAttempt && req.OnReset != nil {
			req.OnReset()
		}
		finalResp = BuildAuthenticFallback(uq, res, searchRes.Sources)
		finalResp.Metadata.AIStatus = "fallback_engine"
		finalResp.Metadata.DurationMs = time.Since(start).Milliseconds()
		finalResp.Metadata.EstimatedTokens = (len(finalResp.Summary) + len(finalResp.DetailedEvidence)) / 4
		finalResp.Metadata.ModelTier = "tier_4_fallback"
		return finalResp, nil
	}

	// 5. Post-Synthesis Validation & Sanitization
	cleanSummary := ValidateAndSanitizeCitations(parsed.Summary, searchRes.Sources)
	cleanFollowUps := SanitizeFollowUpQuestions(parsed.FollowUpQuestions, uq.IsComparison, uq.Category)

	var limitations []string
	if searchRes.Status != "success" {
		limitations = append(limitations, "Live price verification is temporarily unavailable. Current offers have not been checked.")
	}

	takeaways := parsed.KeyTakeaways
	if len(takeaways) == 0 && len(res.Products) > 0 {
		for _, p := range res.Products {
			takeaways = append(takeaways, fmt.Sprintf("%s: Official MSRP ₹%0.0f (%s)", p.Name, p.BenchmarkPrice, p.VerificationStatus))
		}
	}

	detailedEvidence := parsed.DetailedEvidence
	if detailedEvidence == "" && res.SpecsComparison != "" {
		detailedEvidence = res.SpecsComparison
	}

	finalResp = models.ResearchResponse{
		Query:             uq.OriginalQuery,
		Summary:           cleanSummary,
		KeyTakeaways:      takeaways,
		DetailedEvidence:  detailedEvidence,
		Sources:           searchRes.Sources,
		VerifiedProducts:  res.Products,
		FollowUpQuestions: cleanFollowUps,
		Mode:              req.Mode,
		Intent:            string(uq.Intent),
		Metadata: &models.ExecutionMetadata{
			Status:            "success",
			Intent:            string(uq.Intent),
			WebSearchStatus:   searchRes.Status,
			AIStatus:          aiStatus,
			ProductDataStatus: res.ProductDataStatus,
			SourcesCount:      len(searchRes.Sources),
			Limitations:       limitations,
			DurationMs:        time.Since(start).Milliseconds(),
			EstimatedTokens:   (len(cleanSummary) + len(detailedEvidence)) / 4,
			ModelTier:         modelTier,
		},
	}

	log.Printf("[AI Orchestrator] Completed in %v status=%s ai_status=%s verified_products=%d",
		time.Since(start), finalResp.Metadata.Status, finalResp.Metadata.AIStatus, len(finalResp.VerifiedProducts))

	return finalResp, nil
}

func buildPromptMessages(uq UnderstoodQuery, res ResolutionResult, sr SearchResult, req OrchestrationRequest) []map[string]string {
	var sb strings.Builder

	sb.WriteString("You are CompareZ, a focused purchase decision and product ownership intelligence assistant for Indian consumers.\n")
	sb.WriteString("Answer directly, objectively, and authoritatively on product comparisons, specifications, true ownership costs, budgets, and buying decisions.\n")
	sb.WriteString("If a prompt is completely unrelated to purchasing, products, or consumer decisions (such as coding tutorials, creative writing, politics, or recipes), politely explain that CompareZ specializes in product comparisons and purchase decisions and offer to help compare products instead.\n")
	sb.WriteString(BuildTemporalSystemPrompt(time.Now().UTC()))
	sb.WriteString("\n")

	if entityCtx := BuildEntityReleaseStateContext(AssessEntityEvidence(uq, res, sr)); entityCtx != "" {
		sb.WriteString(entityCtx)
	}

	if uq.IsComparison {
		sb.WriteString("TASK: Comprehensive Side-by-Side Product Comparison.\n")
		sb.WriteString("1. Outline key architectural differences across the most relevant category attributes.\n")
		sb.WriteString("2. Provide clear, honest buying guidance: specify who should choose Product A, and who should choose Product B.\n")
		sb.WriteString("3. Highlight real-world trade-offs without generic filler.\n\n")
	}

	if res.SpecsComparison != "" {
		sb.WriteString("OFFICIAL PRODUCT SPECIFICATIONS DATABASE:\n")
		sb.WriteString(res.SpecsComparison)
		sb.WriteString("\n\nUse this official product matrix as ground truth for all specifications.\n\n")
	}

	if len(sr.Sources) > 0 {
		sb.WriteString("RETRIEVED EXTERNAL WEB EVIDENCE:\n")
		for _, s := range sr.Sources {
			sb.WriteString(fmt.Sprintf("[%d] %s (%s)\n%s\n\n", s.Number, s.Title, s.Domain, s.Snippet))
		}
		sb.WriteString("Use [N] citations strictly referencing the source numbers above when asserting facts found in the snippets.\n\n")
	}

	if req.UserPreferences != nil && req.UserPreferences.AIMemoryEnabled {
		sb.WriteString(fmt.Sprintf("CONSUMER PREFERENCES: Priority=%s. Preferred Brands=%s.\n\n",
			req.UserPreferences.SpendingHabit, req.UserPreferences.PreferredBrands))
	}

	sb.WriteString("FORMAT REQUIREMENTS:\n")
	sb.WriteString("Output a single valid JSON object strictly adhering to this structure:\n")
	sb.WriteString("{\n")
	sb.WriteString(`  "summary": "Detailed markdown explanation with headings, bullet points, and buying guidance",` + "\n")
	sb.WriteString(`  "key_takeaways": ["2-3 concise factual bullet points"],` + "\n")
	sb.WriteString(`  "detailed_evidence": "Markdown specs table or feature comparison",` + "\n")
	sb.WriteString(`  "follow_up_questions": ["3 insightful, non-redundant follow-up questions"]` + "\n")
	sb.WriteString("}\n")
	sb.WriteString("Do not include backticks, markdown code blocks, or any text outside the JSON object.")

	messages := []map[string]string{
		{"role": "system", "content": sb.String()},
	}

	for _, h := range req.ConversationHistory {
		if content := strings.TrimSpace(h["content"]); content != "" {
			messages = append(messages, map[string]string{
				"role":    h["role"],
				"content": content,
			})
		}
	}

	messages = append(messages, map[string]string{
		"role":    "user",
		"content": uq.OriginalQuery,
	})

	return messages
}

func callGroqStreaming(ctx context.Context, apiKey, model string, messages []map[string]string, onToken func(string)) (groqSynthesisPayload, error) {
	payload := map[string]interface{}{
		"model":       model,
		"messages":    messages,
		"stream":      true,
		"temperature": 0.2,
		"max_tokens":  1500, // Sufficient tokens to prevent truncated JSON
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return groqSynthesisPayload{}, err
	}

	httpReq, err := http.NewRequestWithContext(ctx, "POST", groqChatURL, bytes.NewReader(bodyBytes))
	if err != nil {
		return groqSynthesisPayload{}, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Authorization", "Bearer "+apiKey)
	httpReq.Header.Set("Accept", "text/event-stream")

	resp, err := aiHTTPClient.Do(httpReq)
	if err != nil {
		return groqSynthesisPayload{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		respBytes, _ := io.ReadAll(resp.Body)
		return groqSynthesisPayload{}, fmt.Errorf("upstream error %d: %s", resp.StatusCode, string(respBytes))
	}

	extractor := newSummaryExtractor(onToken)
	var fullContent strings.Builder
	lineBuf := make([]byte, 0, 4096)
	tmpBuf := make([]byte, 512)

	for {
		select {
		case <-ctx.Done():
			return groqSynthesisPayload{}, ctx.Err()
		default:
		}

		n, readErr := resp.Body.Read(tmpBuf)
		if n > 0 {
			lineBuf = append(lineBuf, tmpBuf[:n]...)
			for {
				select {
				case <-ctx.Done():
					return groqSynthesisPayload{}, ctx.Err()
				default:
				}

				nlIdx := bytes.IndexByte(lineBuf, '\n')
				if nlIdx < 0 {
					break
				}
				line := strings.TrimRight(string(lineBuf[:nlIdx]), "\r")
				lineBuf = lineBuf[nlIdx+1:]

				if !strings.HasPrefix(line, "data: ") {
					continue
				}
				data := line[6:]
				if data == "[DONE]" {
					break
				}

				var chunk struct {
					Choices []struct {
						Delta struct {
							Content string `json:"content"`
						} `json:"delta"`
					} `json:"choices"`
				}
				if jsonErr := json.Unmarshal([]byte(data), &chunk); jsonErr != nil {
					continue
				}
				if len(chunk.Choices) > 0 {
					delta := chunk.Choices[0].Delta.Content
					if delta != "" {
						fullContent.WriteString(delta)
						if extractor != nil {
							extractor.feed(delta)
						}
					}
				}
			}
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			if ctx.Err() != nil {
				return groqSynthesisPayload{}, ctx.Err()
			}
			if fullContent.Len() > 0 {
				break
			}
			return groqSynthesisPayload{}, fmt.Errorf("stream read error: %w", readErr)
		}
	}

	raw := strings.TrimSpace(fullContent.String())
	if idx := strings.Index(raw, "{"); idx >= 0 {
		raw = raw[idx:]
	}
	if idx := strings.LastIndex(raw, "}"); idx >= 0 && idx < len(raw) {
		raw = raw[:idx+1]
	}

	var parsed groqSynthesisPayload
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		if extractor != nil && extractor.extractedSummary.Len() > 80 {
			return groqSynthesisPayload{
				Summary: extractor.extractedSummary.String(),
			}, nil
		}
		return groqSynthesisPayload{}, fmt.Errorf("JSON parse error: %w", err)
	}

	return parsed, nil
}

func callGroqNonStreaming(ctx context.Context, apiKey, model string, messages []map[string]string) (groqSynthesisPayload, error) {
	payload := map[string]interface{}{
		"model":           model,
		"messages":        messages,
		"response_format": map[string]string{"type": "json_object"},
		"temperature":     0.2,
		"max_tokens":      1500,
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return groqSynthesisPayload{}, err
	}

	httpReq, err := http.NewRequestWithContext(ctx, "POST", groqChatURL, bytes.NewReader(bodyBytes))
	if err != nil {
		return groqSynthesisPayload{}, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Authorization", "Bearer "+apiKey)

	resp, err := aiHTTPClient.Do(httpReq)
	if err != nil {
		return groqSynthesisPayload{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		respBytes, _ := io.ReadAll(resp.Body)
		return groqSynthesisPayload{}, fmt.Errorf("upstream error %d: %s", resp.StatusCode, string(respBytes))
	}

	var res struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&res); err != nil {
		return groqSynthesisPayload{}, err
	}

	if len(res.Choices) == 0 {
		return groqSynthesisPayload{}, fmt.Errorf("no choices returned by model")
	}

	raw := strings.TrimSpace(res.Choices[0].Message.Content)
	if idx := strings.Index(raw, "{"); idx >= 0 {
		raw = raw[idx:]
	}
	if idx := strings.LastIndex(raw, "}"); idx >= 0 && idx < len(raw) {
		raw = raw[:idx+1]
	}

	var parsed groqSynthesisPayload
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return groqSynthesisPayload{}, err
	}

	return parsed, nil
}

type summaryExtractor struct {
	onToken          func(string)
	state            int // 0: looking for "summary", 1: looking for ':', 2: looking for opening quote, 3: streaming string content, 4: done
	inEscape         bool
	inUnicode        bool
	unicodeHex       [4]byte
	unicodeLen       int
	utf8Pending      []byte
	keyBuf           strings.Builder
	extractedSummary strings.Builder
}

func newSummaryExtractor(onToken func(string)) *summaryExtractor {
	return &summaryExtractor{onToken: onToken}
}

func (s *summaryExtractor) feed(chunk string) {
	if len(s.utf8Pending) > 0 {
		chunk = string(s.utf8Pending) + chunk
		s.utf8Pending = nil
	}

	// Hold back any incomplete trailing multi-byte UTF-8 sequence for the next chunk
	for len(chunk) > 0 && !utf8.FullRuneInString(chunk) {
		// Wait: utf8.FullRuneInString checks the first rune; check trailing bytes instead
		break
	}
	if trailing := trailingIncompleteUTF8(chunk); trailing > 0 {
		s.utf8Pending = append(s.utf8Pending[:0], chunk[len(chunk)-trailing:]...)
		chunk = chunk[:len(chunk)-trailing]
	}

	for _, r := range chunk {
		switch s.state {
		case 0:
			s.keyBuf.WriteRune(r)
			if strings.Contains(s.keyBuf.String(), `"summary"`) {
				s.keyBuf.Reset()
				s.state = 1
			}
		case 1:
			if r == ':' {
				s.state = 2
			}
		case 2:
			if r == '"' {
				s.state = 3
			}
		case 3:
			if s.inUnicode {
				s.unicodeHex[s.unicodeLen] = byte(r)
				s.unicodeLen++
				if s.unicodeLen == 4 {
					s.inUnicode = false
					s.unicodeLen = 0
					if code, err := strconv.ParseUint(string(s.unicodeHex[:]), 16, 32); err == nil {
						s.emit(string(rune(code)))
					}
				}
				continue
			}

			if s.inEscape {
				s.inEscape = false
				switch r {
				case 'n':
					s.emit("\n")
				case 't':
					s.emit("\t")
				case 'r':
					// ignore
				case '"':
					s.emit(`"`)
				case '\\':
					s.emit(`\`)
				case '/':
					s.emit("/")
				case 'u':
					s.inUnicode = true
					s.unicodeLen = 0
				default:
					s.emit(string(r))
				}
				continue
			}

			if r == '\\' {
				s.inEscape = true
				continue
			}

			if r == '"' {
				s.state = 4
				continue
			}

			s.emit(string(r))
		case 4:
			// Summary closed
		}
	}
}

// trailingIncompleteUTF8 returns the number of trailing bytes (1..3) that start a multi-byte
// UTF-8 rune at the end of s without completing it.
func trailingIncompleteUTF8(s string) int {
	n := len(s)
	for i := 1; i <= 3 && i <= n; i++ {
		b := s[n-i]
		if b < 0x80 {
			return 0
		}
		if (b & 0xC0) == 0xC0 {
			// Leading byte of a multi-byte sequence
			if !utf8.FullRuneInString(s[n-i:]) {
				return i
			}
			return 0
		}
	}
	return 0
}

func (s *summaryExtractor) emit(str string) {
	s.extractedSummary.WriteString(str)
	if s.onToken != nil {
		s.onToken(str)
	}
}
