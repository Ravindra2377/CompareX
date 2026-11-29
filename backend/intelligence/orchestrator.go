package intelligence

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"comparez/models"
)

const groqChatURL = "https://api.groq.com/openai/v1/chat/completions"

var aiHTTPClient = &http.Client{Timeout: 90 * time.Second}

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

	// 1. Query Understanding
	uq := AnalyzeQuery(req.Query, req.Mode)

	// 2. Exact Product Identity Resolution
	res := ResolveProducts(uq)

	// 3. Search Evidence Retrieval with Reformulation & Retry
	searchRes := FetchSearchEvidence(ctx, uq)
	if req.OnSources != nil && len(searchRes.Sources) > 0 {
		req.OnSources(searchRes.Sources)
	}

	log.Printf("[AI Orchestrator] query=%q intent=%s products_resolved=%d search_status=%s",
		uq.OriginalQuery, uq.Intent, len(res.Products), searchRes.Status)

	// If no API key configured, use authentic database fallback immediately
	if apiKey == "" {
		fb := BuildAuthenticFallback(uq, res, searchRes.Sources)
		fb.Metadata.AIStatus = "no_api_key_deterministic"
		return fb, nil
	}

	// 4. Build Context-Injected Prompts
	messages := buildPromptMessages(uq, res, searchRes, req)

	var finalResp models.ResearchResponse
	var aiStatus = "primary_stream"
	var synthesisSucceeded = false

	// Helper to attempt streaming from a chosen model
	tryStream := func(modelName string) (groqSynthesisPayload, error) {
		return callGroqStreaming(ctx, apiKey, modelName, messages, req.OnToken)
	}

	// Helper to attempt non-streaming JSON completion
	tryJSON := func(modelName string) (groqSynthesisPayload, error) {
		return callGroqNonStreaming(ctx, apiKey, modelName, messages)
	}

	// Tier 1: Stream from Primary model (qwen/qwen3.8-27b)
	primaryModel := GetPrimaryModel()
	parsed, err := tryStream(primaryModel)
	if err == nil && IsResponseValid(parsed.Summary) {
		synthesisSucceeded = true
		aiStatus = "primary_stream"
	} else {
		log.Printf("[AI Orchestrator] Tier 1 failed (model=%s): %v. Attempting Tier 2...", primaryModel, err)

		// Tier 2: Stream from Secondary model (openai/gpt-oss-20b)
		secondaryModel := GetSecondaryModel()
		parsed, err = tryStream(secondaryModel)
		if err == nil && IsResponseValid(parsed.Summary) {
			synthesisSucceeded = true
			aiStatus = "secondary_stream"
		} else {
			log.Printf("[AI Orchestrator] Tier 2 failed (model=%s): %v. Attempting Tier 3 non-streaming...", secondaryModel, err)

			// Tier 3: Non-streaming JSON completion
			parsed, err = tryJSON(primaryModel)
			if err == nil && IsResponseValid(parsed.Summary) {
				synthesisSucceeded = true
				aiStatus = "non_streaming_json"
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
		finalResp = BuildAuthenticFallback(uq, res, searchRes.Sources)
		finalResp.Metadata.AIStatus = "fallback_engine"
		return finalResp, nil
	}

	// 5. Post-Synthesis Validation & Sanitization
	cleanSummary := ValidateAndSanitizeCitations(parsed.Summary, len(searchRes.Sources))
	cleanFollowUps := SanitizeFollowUpQuestions(parsed.FollowUpQuestions, uq.IsComparison)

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
		},
	}

	log.Printf("[AI Orchestrator] Completed in %v status=%s ai_status=%s verified_products=%d",
		time.Since(start), finalResp.Metadata.Status, finalResp.Metadata.AIStatus, len(finalResp.VerifiedProducts))

	return finalResp, nil
}

func buildPromptMessages(uq UnderstoodQuery, res ResolutionResult, sr SearchResult, req OrchestrationRequest) []map[string]string {
	var sb strings.Builder

	sb.WriteString("You are CompareZ AI, an advanced consumer intelligence and product research assistant for Indian consumers.\n")
	sb.WriteString("Answer directly, objectively, and authoritatively.\n\n")

	if uq.IsComparison {
		sb.WriteString("TASK: Comprehensive Side-by-Side Product Comparison.\n")
		sb.WriteString("1. Outline key architectural differences across Display, Refresh Rate, Processor, Cameras, Battery, and Operating System.\n")
		sb.WriteString("2. Provide clear, honest buying guidance: specify exactly who should choose Product A, and who should choose Product B.\n")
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
		sb.WriteString("Use [N] citations strictly referencing the source numbers above.\n\n")
	}

	if req.UserPreferences != nil {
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
		// If JSON parsing of streaming output fails, check if summary was extracted directly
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
		return groqSynthesisPayload{}, fmt.Errorf("non-streaming upstream error %d: %s", resp.StatusCode, string(respBytes))
	}

	var chatResp struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&chatResp); err != nil {
		return groqSynthesisPayload{}, err
	}
	if len(chatResp.Choices) == 0 {
		return groqSynthesisPayload{}, fmt.Errorf("empty choices from non-streaming API")
	}

	var parsed groqSynthesisPayload
	if err := json.Unmarshal([]byte(chatResp.Choices[0].Message.Content), &parsed); err != nil {
		return groqSynthesisPayload{}, err
	}

	return parsed, nil
}

type summaryExtractor struct {
	onToken          func(string)
	inSummaryValue   bool
	escaped          bool
	summaryKeyBuf    string
	afterColon       bool
	extractedSummary strings.Builder
}

func newSummaryExtractor(onToken func(string)) *summaryExtractor {
	return &summaryExtractor{onToken: onToken}
}

func (e *summaryExtractor) feed(delta string) {
	for _, ch := range delta {
		c := string(ch)
		if e.inSummaryValue {
			if e.escaped {
				var unescaped string
				switch c {
				case "n":
					unescaped = "\n"
				case "t":
					unescaped = "\t"
				case "r":
					unescaped = "\r"
				case `"`:
					unescaped = `"`
				case `\`:
					unescaped = `\`
				default:
					unescaped = `\` + c
				}
				e.extractedSummary.WriteString(unescaped)
				if e.onToken != nil {
					e.onToken(unescaped)
				}
				e.escaped = false
			} else if c == `\` {
				e.escaped = true
			} else if c == `"` {
				e.inSummaryValue = false
			} else {
				e.extractedSummary.WriteString(c)
				if e.onToken != nil {
					e.onToken(c)
				}
			}
		} else if !e.afterColon {
			e.summaryKeyBuf += c
			if len(e.summaryKeyBuf) > 12 {
				e.summaryKeyBuf = e.summaryKeyBuf[len(e.summaryKeyBuf)-12:]
			}
			if strings.Contains(e.summaryKeyBuf, `"summary"`) {
				e.afterColon = true
			}
		} else {
			if c == `"` {
				e.inSummaryValue = true
			}
		}
	}
}
