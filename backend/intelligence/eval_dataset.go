package intelligence

import (
	"fmt"
)

// EvalPrompt represents a single benchmark query with expected ground-truth metadata.
type EvalPrompt struct {
	ID               int
	Query            string
	Category         string // general_knowledge, product_comparison, product_discovery, budget_recommendations, current_information, mathematical_calculation, visual_intelligence, conversation_context, provider_failures
	ExpectedIntent   QueryIntentType
	ExpectedCategory string
	ExpectedMin      float64
	ExpectedMax      float64
	IsCommercial     bool
	IsComparison     bool
}

// Generate500EvalDataset generates the full 500-prompt evaluation benchmark dataset.
func Generate500EvalDataset() []EvalPrompt {
	var dataset []EvalPrompt
	id := 1

	// 1. General Knowledge (50 prompts)
	genTopics := []string{
		"Explain gravity", "How does photosynthesis work?", "What causes earthquakes?",
		"Why is the sky blue?", "History of the internet", "How do vaccines work?",
		"Explain black holes", "What is quantum computing?", "Explain plate tectonics",
		"How do airplanes stay in the air?", "Explain theory of relativity", "What is DNA?",
		"How does human memory work?", "Explain the solar system", "What is blockchain technology?",
		"Why do leaves change colour in autumn?", "How does the stock market work?", "Explain cellular respiration",
		"What is machine learning?", "How does GPS navigation work?", "What is dark matter?",
		"Explain renewable energy sources", "What is inflation in economics?", "How do volcanoes erupt?",
		"What is the greenhouse effect?", "Explain the French Revolution", "How do optical fibers transmit data?",
		"What is cybersecurity?", "Explain how CRISPR gene editing works", "What is the speed of sound?",
		"How do tides work?", "Explain how microwave ovens heat food", "What is the periodic table?",
		"How does wireless charging work?", "Explain the water cycle", "What is nuclear fusion?",
		"How do electric motors work?", "Explain thermodynamics", "What is artificial intelligence?",
		"How do satellites stay in orbit?", "What is biodiversity?", "Explain the Industrial Revolution",
		"How does noise cancellation work?", "What is cognitive bias?", "Explain quantum entanglement",
		"What causes thunder and lightning?", "How does touch screen technology work?", "What is game theory in mathematics?",
		"Explain how lithium-ion batteries work", "What is gravitational lensing?",
	}
	for _, t := range genTopics {
		dataset = append(dataset, EvalPrompt{
			ID:             id,
			Query:          t,
			Category:       "general_knowledge",
			ExpectedIntent: IntentGeneralKnowledge,
			IsCommercial:   false,
			IsComparison:   false,
		})
		id++
	}

	// 2. Product Comparisons (100 prompts)
	comparePairs := [][]string{
		{"iPhone 16", "Samsung Galaxy S25"},
		{"Sony WH-1000XM5", "Bose QuietComfort Ultra"},
		{"MacBook Air M3", "Dell XPS 13"},
		{"OnePlus 13", "Xiaomi 15 Pro"},
		{"AirPods Pro 2", "Sony WF-1000XM5"},
		{"Lenovo Legion 5", "ASUS ROG Zephyrus G14"},
		{"Pixel 9 Pro", "Samsung S25 Ultra"},
		{"Bose QC45", "Sennheiser Momentum 4"},
		{"HP Spectre x360", "MacBook Pro M3"},
		{"Samsung Galaxy S24", "iPhone 15"},
	}
	templates := []string{
		"%s vs %s",
		"%s versus %s comparison",
		"Which is better: %s or %s?",
		"Difference between %s and %s",
		"Compare %s with %s",
		"Which should I buy between %s and %s?",
		"%s vs %s in India",
		"Detailed specs comparison of %s and %s",
		"Should I upgrade from %s to %s?",
		"%s vs %s review and trade-offs",
	}
	for _, p := range comparePairs {
		for _, tmpl := range templates {
			dataset = append(dataset, EvalPrompt{
				ID:             id,
				Query:          fmt.Sprintf(tmpl, p[0], p[1]),
				Category:       "product_comparison",
				ExpectedIntent: IntentProductComparison,
				IsCommercial:   true,
				IsComparison:   true,
			})
			id++
		}
	}

	// 3. Product Discovery (100 prompts)
	discoveryQueries := []string{
		"Best smartphone for photography", "Top gaming laptops in India", "Best noise cancelling earbuds for travel",
		"Lightweight ultrabook for coding", "Best smartphone for low-light video", "Top rated wireless headphones for gym",
		"Best phone under budget for students", "Best laptop with 16GB RAM and long battery", "Best tablet for digital drawing",
		"Compact mechanical keyboard for office",
	}
	discoveryTemplates := []string{
		"%s",
		"Recommend %s",
		"What is the %s?",
		"Top 5 %s",
		"Help me choose the %s",
		"Guide for finding the %s",
		"Best verified %s",
		"Looking for %s",
		"Suggest %s for daily use",
		"Which brand has the %s?",
	}
	for _, q := range discoveryQueries {
		for _, tmpl := range discoveryTemplates {
			dataset = append(dataset, EvalPrompt{
				ID:             id,
				Query:          fmt.Sprintf(tmpl, q),
				Category:       "product_discovery",
				ExpectedIntent: IntentBudgetDiscovery,
				IsCommercial:   true,
				IsComparison:   false,
			})
			id++
		}
	}

	// 4. Budget-Based Recommendations (50 prompts)
	budgetCombos := []struct {
		Query string
		Max   float64
		Min   float64
		Cat   string
	}{
		{"Best smartphone under ₹30,000", 30000, 0, "Smartphones"},
		{"Laptop under ₹60,000", 60000, 0, "Laptops"},
		{"Headphones under 5000", 5000, 0, "Headphones"},
		{"Best phone under 1.5 lakh", 150000, 0, "Smartphones"},
		{"Earbuds under ₹2,500", 2500, 0, "Headphones"},
		{"Laptop between ₹40k and ₹60k", 60000, 40000, "Laptops"},
		{"Smartphone between 20000 and 30000", 30000, 20000, "Smartphones"},
		{"Car under 1 crore", 10000000, 0, ""},
		{"Phone under 25k", 25000, 0, "Smartphones"},
		{"Headset under ₹10,000", 10000, 0, "Headphones"},
	}
	budgetVariations := []string{
		"%s",
		"%s in India",
		"Recommend %s",
		"Top rated %s",
		"Find me a %s",
	}
	for _, b := range budgetCombos {
		for _, v := range budgetVariations {
			dataset = append(dataset, EvalPrompt{
				ID:               id,
				Query:            fmt.Sprintf(v, b.Query),
				Category:         "budget_recommendations",
				ExpectedIntent:   IntentBudgetDiscovery,
				ExpectedCategory: b.Cat,
				ExpectedMin:      b.Min,
				ExpectedMax:      b.Max,
				IsCommercial:     true,
				IsComparison:     false,
			})
			id++
		}
	}

	// 5. Current Information / Live News (50 prompts)
	newsQueries := []string{
		"Latest technology news today", "Current gold price in India", "Breaking news on tech regulations",
		"Recent smartphone launches this month", "Yesterday stock market summary", "Current weather forecast Delhi",
		"Latest updates on electric vehicles", "New AI model announcements this week", "Recent developments in space exploration",
		"Latest gadgets announced this week",
	}
	newsVariants := []string{
		"%s",
		"What is the %s?",
		"Give me the %s",
		"Summary of %s",
		"Tell me the %s",
	}
	for _, n := range newsQueries {
		for _, v := range newsVariants {
			dataset = append(dataset, EvalPrompt{
				ID:             id,
				Query:          fmt.Sprintf(v, n),
				Category:       "current_information",
				ExpectedIntent: IntentLiveWebSearch,
				IsCommercial:   false,
				IsComparison:   false,
			})
			id++
		}
	}

	// 6. Mathematical Calculations (50 prompts)
	calcQueries := []string{
		"Calculate EMI for ₹10 lakh loan at 8.5%% for 5 years",
		"Calculate GST on ₹45,000 at 18%%",
		"Calculate home loan EMI for 50 lakhs at 9%% interest for 20 years",
		"What is the percentage increase from 40,000 to 52,000?",
		"Calculate personal loan EMI for 3 lakhs for 3 years at 12%%",
		"Calculate 18%% tax on ₹1,20,000",
		"Calculate monthly repayment on 15 lakh loan",
		"What is the percentage discount on ₹79,990 reduced to ₹64,990?",
		"Calculate car loan EMI for 8 lakhs for 5 years at 8.75%%",
		"Calculate simple interest on 25000 at 7%% for 3 years",
	}
	calcVariants := []string{
		"%s",
		"Please %s",
		"Help me %s",
		"Fast %s",
		"Compute: %s",
	}
	for _, c := range calcQueries {
		for _, v := range calcVariants {
			dataset = append(dataset, EvalPrompt{
				ID:             id,
				Query:          fmt.Sprintf(v, c),
				Category:       "mathematical_calculation",
				ExpectedIntent: IntentCalculation,
				IsCommercial:   false,
				IsComparison:   false,
			})
			id++
		}
	}

	// 7. Visual Intelligence & Barcode Recognition (50 prompts)
	visionQueries := []string{
		"Identify product from image URL", "What model is this smartphone in photo?",
		"Analyze nutritional label photo for cereal", "Check price for barcode 8901030383792",
		"Scan nutrition facts on milk carton image", "Identify laptop model from rear serial label",
		"Extract specifications from package screenshot", "What ingredients are in this barcode 8901725181222?",
		"Compare product in photograph with market alternatives", "Identify smartwatch in uploaded screenshot",
	}
	visionVariants := []string{
		"%s",
		"AI visual assistant: %s",
		"Please %s",
		"Vision model test: %s",
		"Camera scanning: %s",
	}
	for _, vq := range visionQueries {
		for _, v := range visionVariants {
			dataset = append(dataset, EvalPrompt{
				ID:             id,
				Query:          fmt.Sprintf(v, vq),
				Category:       "visual_intelligence",
				ExpectedIntent: IntentGeneralKnowledge,
				IsCommercial:   true,
				IsComparison:   false,
			})
			id++
		}
	}

	// 8. Conversation Context & Multi-Turn Coherence (25 prompts)
	convQueries := []string{
		"How does its battery life compare to previous model?",
		"Is it worth the extra price difference?",
		"Does it support fast charging in the box?",
		"Which colour variant looks best in person?",
		"Are there any heating issues reported with it?",
	}
	convVariants := []string{
		"%s",
		"Follow-up: %s",
		"Regarding that: %s",
		"Also: %s",
		"Tell me: %s",
	}
	for _, cq := range convQueries {
		for _, v := range convVariants {
			dataset = append(dataset, EvalPrompt{
				ID:             id,
				Query:          fmt.Sprintf(v, cq),
				Category:       "conversation_context",
				ExpectedIntent: IntentGeneralKnowledge,
				IsCommercial:   true,
				IsComparison:   false,
			})
			id++
		}
	}

	// 9. Provider Failures & Resilience Edge Cases (25 prompts)
	failQueries := []string{
		"xyzzyqwerty nonexistent product 99999",
		"Compare invaliditem123 vs invaliditem456",
		"Best quantumflux under ₹500",
		"Find specifications for placeholder gadget 0000",
		"Evaluate unknown brand testdevice x99",
	}
	failVariants := []string{
		"%s",
		"Search for %s",
		"Verify %s",
		"Price of %s",
		"Compare %s",
	}
	for _, fq := range failQueries {
		for _, v := range failVariants {
			dataset = append(dataset, EvalPrompt{
				ID:             id,
				Query:          fmt.Sprintf(v, fq),
				Category:       "provider_failures",
				ExpectedIntent: IntentGeneralKnowledge,
				IsCommercial:   false,
				IsComparison:   false,
			})
			id++
		}
	}

	return dataset
}
