package intelligence

import (
	"fmt"
	"strings"

	"comparez/models"
)

// getSpecVal looks up a feature in product specifications, returning "Not specified in official benchmark" if missing.
func getSpecVal(p models.ProductIntelligenceRecord, featureKeywords ...string) string {
	for _, kw := range featureKeywords {
		kwLower := strings.ToLower(kw)
		for _, s := range p.Specifications {
			featLower := strings.ToLower(s.Feature)
			if strings.Contains(featLower, kwLower) {
				return s.Value
			}
		}
	}
	return "Not specified in official benchmark"
}

// BuildAuthenticFallback generates a rich, category-aware, evidence-based response when external AI inference is unavailable.
func BuildAuthenticFallback(uq UnderstoodQuery, res ResolutionResult, sources []models.Source) models.ResearchResponse {
	var summarySb strings.Builder
	var takeaways []string
	var limitations []string

	if len(sources) == 0 {
		limitations = append(limitations, "Live price verification is temporarily unavailable. Current offers have not been checked.")
	}

	if uq.IsComparison && len(res.Products) >= 2 {
		p1 := res.Products[0]
		p2 := res.Products[1]

		cat := strings.ToLower(p1.Category)
		summarySb.WriteString(fmt.Sprintf("Both the **%s** and **%s** are notable options. Key architectural differences and trade-offs:\n\n", p1.Name, p2.Name))
		summarySb.WriteString("### Key Specifications Comparison\n\n")

		if strings.Contains(cat, "headphone") || strings.Contains(cat, "audio") || strings.Contains(cat, "earbuds") {
			p1ANC := getSpecVal(p1, "anc", "noise")
			p2ANC := getSpecVal(p2, "anc", "noise")
			p1Driver := getSpecVal(p1, "driver", "sound")
			p2Driver := getSpecVal(p2, "driver", "sound")
			p1Bat := getSpecVal(p1, "battery", "endurance")
			p2Bat := getSpecVal(p2, "battery", "endurance")
			p1Codec := getSpecVal(p1, "bluetooth", "codec")
			p2Codec := getSpecVal(p2, "bluetooth", "codec")
			p1Design := getSpecVal(p1, "weight", "design", "comfort")
			p2Design := getSpecVal(p2, "weight", "design", "comfort")

			summarySb.WriteString(fmt.Sprintf("- **Noise Cancellation & ANC**: %s provides %s. %s features %s.\n", p1.Name, p1ANC, p2.Name, p2ANC))
			summarySb.WriteString(fmt.Sprintf("- **Sound Quality & Acoustic Architecture**: %s uses %s, while %s features %s.\n", p1.Name, p1Driver, p2.Name, p2Driver))
			summarySb.WriteString(fmt.Sprintf("- **Battery Life & Playback**: %s delivers %s. %s offers %s.\n", p1.Name, p1Bat, p2.Name, p2Bat))
			summarySb.WriteString(fmt.Sprintf("- **Bluetooth & Codec Support**: %s supports %s. %s supports %s.\n", p1.Name, p1Codec, p2.Name, p2Codec))
			summarySb.WriteString(fmt.Sprintf("- **Comfort & Build**: %s weighs %s. %s provides %s.\n\n", p1.Name, p1Design, p2.Name, p2Design))
		} else if strings.Contains(cat, "phone") || strings.Contains(cat, "smartphone") || strings.Contains(cat, "mobile") {
			p1Disp := getSpecVal(p1, "display")
			p2Disp := getSpecVal(p2, "display")
			p1Proc := getSpecVal(p1, "processor", "chip")
			p2Proc := getSpecVal(p2, "processor", "chip")
			p1Cam := getSpecVal(p1, "camera")
			p2Cam := getSpecVal(p2, "camera")
			p1Bat := getSpecVal(p1, "battery")
			p2Bat := getSpecVal(p2, "battery")
			p1OS := getSpecVal(p1, "os", "software")
			p2OS := getSpecVal(p2, "os", "software")

			summarySb.WriteString(fmt.Sprintf("- **Display & Screen**: %s features %s, while %s offers %s.\n", p1.Name, p1Disp, p2.Name, p2Disp))
			summarySb.WriteString(fmt.Sprintf("- **Processing & Performance**: %s is driven by the %s. %s is powered by the %s.\n", p1.Name, p1Proc, p2.Name, p2Proc))
			summarySb.WriteString(fmt.Sprintf("- **Camera Capabilities**: %s provides %s. %s delivers %s.\n", p1.Name, p1Cam, p2.Name, p2Cam))
			summarySb.WriteString(fmt.Sprintf("- **Battery Endurance**: %s provides %s. %s delivers %s.\n", p1.Name, p1Bat, p2.Name, p2Bat))
			summarySb.WriteString(fmt.Sprintf("- **Software & Ecosystem**: %s runs %s. %s operates on %s.\n\n", p1.Name, p1OS, p2.Name, p2OS))
		} else if strings.Contains(cat, "laptop") || strings.Contains(cat, "computer") {
			p1CPU := getSpecVal(p1, "processor", "cpu")
			p2CPU := getSpecVal(p2, "processor", "cpu")
			p1RAM := getSpecVal(p1, "ram", "memory", "storage")
			p2RAM := getSpecVal(p2, "ram", "memory", "storage")
			p1Disp := getSpecVal(p1, "display", "screen")
			p2Disp := getSpecVal(p2, "display", "screen")
			p1Bat := getSpecVal(p1, "battery")
			p2Bat := getSpecVal(p2, "battery")

			summarySb.WriteString(fmt.Sprintf("- **CPU & Processing**: %s is equipped with %s. %s has %s.\n", p1.Name, p1CPU, p2.Name, p2CPU))
			summarySb.WriteString(fmt.Sprintf("- **Memory & Storage**: %s offers %s. %s provides %s.\n", p1.Name, p1RAM, p2.Name, p2RAM))
			summarySb.WriteString(fmt.Sprintf("- **Display & Visuals**: %s features %s, while %s offers %s.\n", p1.Name, p1Disp, p2.Name, p2Disp))
			summarySb.WriteString(fmt.Sprintf("- **Battery Endurance**: %s provides %s. %s offers %s.\n\n", p1.Name, p1Bat, p2.Name, p2Bat))
		} else {
			// Universal category fallback based on actual product specifications
			commonFeatures := make([]string, 0)
			for _, s := range p1.Specifications {
				commonFeatures = append(commonFeatures, s.Feature)
			}
			if len(commonFeatures) > 5 {
				commonFeatures = commonFeatures[:5]
			}
			for _, f := range commonFeatures {
				v1 := getSpecVal(p1, f)
				v2 := getSpecVal(p2, f)
				summarySb.WriteString(fmt.Sprintf("- **%s**: %s: %s | %s: %s.\n", f, p1.Name, v1, p2.Name, v2))
			}
			summarySb.WriteString("\n")
		}

		// Dynamic recommendation based on actual strengths
		summarySb.WriteString("### Which Should You Buy?\n\n")
		p1Reason := "its balanced feature set"
		if len(p1.Pros) > 0 {
			p1Reason = strings.ToLower(p1.Pros[0])
		} else if len(p1.SuitableUseCases) > 0 {
			p1Reason = strings.ToLower(p1.SuitableUseCases[0])
		}

		p2Reason := "its distinct capabilities"
		if len(p2.Pros) > 0 {
			p2Reason = strings.ToLower(p2.Pros[0])
		} else if len(p2.SuitableUseCases) > 0 {
			p2Reason = strings.ToLower(p2.SuitableUseCases[0])
		}

		summarySb.WriteString(fmt.Sprintf("- **Choose %s** if you prioritise %s.\n", p1.Name, p1Reason))
		summarySb.WriteString(fmt.Sprintf("- **Choose %s** if you prioritise %s.\n", p2.Name, p2Reason))

		takeaways = []string{
			fmt.Sprintf("%s: Official MSRP ₹%0.0f", p1.Name, p1.BenchmarkPrice),
			fmt.Sprintf("%s: Official MSRP ₹%0.0f", p2.Name, p2.BenchmarkPrice),
			"Detailed specification comparison generated from verified benchmarks.",
		}
	} else if len(res.Products) == 1 {
		p := res.Products[0]
		if uq.IsComparison && uq.IsCommercial && len(uq.ComparisonTargets) >= 2 && len(sources) == 0 {
			unverifiedTarget := uq.ComparisonTargets[1]
			if strings.Contains(strings.ToLower(p.Name), strings.ToLower(uq.ComparisonTargets[1])) {
				unverifiedTarget = uq.ComparisonTargets[0]
			}
			summarySb.WriteString(fmt.Sprintf(
				"I couldn't retrieve current specifications for the **%s**. I can provide confirmed information about the **%s**, but I cannot reliably complete the comparison without updated sources.\n\n",
				unverifiedTarget,
				p.Name,
			))
			summarySb.WriteString(fmt.Sprintf("- **%s Release Status**: Unknown — could not be verified without live sources.\n", unverifiedTarget))
			summarySb.WriteString(fmt.Sprintf("- **%s Release Status**: Released (Verified in official catalog).\n\n", p.Name))
			limitations = append(limitations, fmt.Sprintf("No verified benchmark specifications or live external sources found for %s.", unverifiedTarget))
		}
		summarySb.WriteString(fmt.Sprintf("### %s Overview\n\n%s\n\n", p.Name, p.Overview))
		summarySb.WriteString("### Strengths & Trade-offs\n\n")
		for _, pro := range p.Pros {
			summarySb.WriteString(fmt.Sprintf("- **Advantage**: %s\n", pro))
		}
		for _, con := range p.Cons {
			summarySb.WriteString(fmt.Sprintf("- **Consideration**: %s\n", con))
		}

		takeaways = []string{
			fmt.Sprintf("Official Benchmark MSRP: ₹%0.0f", p.BenchmarkPrice),
			p.VerificationStatus,
		}
	} else {
		// Zero products matched
		if uq.IsComparison && len(uq.ComparisonTargets) == 2 {
			t1 := uq.ComparisonTargets[0]
			t2 := uq.ComparisonTargets[1]
			if !uq.IsCommercial {
				summarySb.WriteString(fmt.Sprintf("### %s vs %s Conceptual Comparison\n\n", t1, t2))
				summarySb.WriteString(fmt.Sprintf("Comparative analysis of core principles between **%s** and **%s**:\n\n", t1, t2))
				summarySb.WriteString(fmt.Sprintf("- **Core Definition**: %s and %s represent distinct analytical paradigms and frameworks.\n", t1, t2))
				summarySb.WriteString("- **Key Principles & Focus**: Distinct theoretical priorities and systemic structures.\n")
				summarySb.WriteString("- **Trade-offs**: Balancing collective goals with operational individual flexibility.\n\n")
				summarySb.WriteString("### Summary\n\nBoth concepts present fundamentally different approaches with unique societal and historical trade-offs.\n")
				takeaways = []string{
					fmt.Sprintf("Conceptual analysis of %s vs %s", t1, t2),
					"Non-commercial conceptual topic without product specification requirements",
				}
			} else if uq.Category == "Food" || strings.Contains(strings.ToLower(uq.Category), "food") {
				summarySb.WriteString(fmt.Sprintf("### %s vs %s Nutritional Comparison\n\n", t1, t2))
				summarySb.WriteString(fmt.Sprintf("Comparative nutritional and dietary overview of **%s** versus **%s**:\n\n", t1, t2))
				summarySb.WriteString(fmt.Sprintf("- **Nutritional Profile**: Official nutritional benchmark data for %s and %s is unavailable in offline catalog.\n", t1, t2))
				summarySb.WriteString(fmt.Sprintf("- **Ingredients & Composition**: %s and %s features are not specified in official benchmark.\n", t1, t2))
				summarySb.WriteString("- **Dietary Considerations**: Unavailable without live search verification.\n\n")
				summarySb.WriteString("### Recommendation\n\nConsult verified nutritional labels on physical packaging for exact caloric and macronutrient values.\n")
				takeaways = []string{
					fmt.Sprintf("Nutritional comparison framework for %s vs %s", t1, t2),
					"Official packaging verification recommended",
				}
			} else if len(sources) > 0 {
				summarySb.WriteString(fmt.Sprintf("Synthesis for **%s** based on retrieved external web evidence:\n\n", uq.OriginalQuery))
				for i, s := range sources {
					if s.Snippet != "" {
						summarySb.WriteString(fmt.Sprintf("- [%d] **%s**: %s\n", i+1, s.Domain, s.Snippet))
					}
				}
				takeaways = []string{
					fmt.Sprintf("Retrieved %d external sources", len(sources)),
					"Live external merchant pricing has not been verified",
				}
			} else {
				summarySb.WriteString(fmt.Sprintf(
					"I couldn't retrieve current specifications for **%s** or **%s**. CompareZ Intelligence could not find verified specification records or live search results for **%s**, so I cannot reliably complete the comparison without updated sources.\n\nNo verified benchmark specifications or live external merchant records found for this query. Please retry with specific product model names or check official merchant sites.",
					t1, t2, uq.OriginalQuery,
				))
				takeaways = []string{
					"No verified specifications or live search results returned for this query",
					"Please retry with specific product model names or check official merchant sites",
				}
				limitations = append(limitations, "Live search returned no immediate external matches.", "No verified catalog records found for this query.")
			}
		} else if len(sources) > 0 {
			summarySb.WriteString(fmt.Sprintf("Synthesis for **%s** based on retrieved external web evidence:\n\n", uq.OriginalQuery))
			for i, s := range sources {
				if s.Snippet != "" {
					summarySb.WriteString(fmt.Sprintf("- [%d] **%s**: %s\n", i+1, s.Domain, s.Snippet))
				}
			}
			takeaways = []string{
				fmt.Sprintf("Retrieved %d external sources", len(sources)),
				"Live external merchant pricing has not been verified",
			}
		} else {
			summarySb.WriteString(fmt.Sprintf("CompareZ Intelligence could not find verified specification records or live search results for **%s**.\n\nNo verified benchmark specifications or live external merchant records found for this query. Please retry with specific product model names or check official merchant sites.", uq.OriginalQuery))
			takeaways = []string{
				"No verified specifications or live search results returned for this query",
				"Please retry with specific product model names or check official merchant sites",
			}
			limitations = append(limitations, "Live search returned no immediate external matches.", "No verified catalog records found for this query.")
		}
	}

	followUps := SanitizeFollowUpQuestions(nil, uq.IsComparison, uq.Category)

	status := "partial_success"
	if len(res.Products) == 0 && len(sources) == 0 {
		status = "fallback"
	}

	aiStatus := "cached_knowledge"
	prodDataStatus := res.ProductDataStatus
	if len(res.Products) == 0 && len(sources) == 0 {
		aiStatus = "no_verified_consumer_data"
		prodDataStatus = "none"
	}

	return models.ResearchResponse{
		Query:             uq.OriginalQuery,
		Summary:           summarySb.String(),
		KeyTakeaways:      takeaways,
		DetailedEvidence:  res.SpecsComparison,
		Sources:           sources,
		VerifiedProducts:  res.Products,
		FollowUpQuestions: followUps,
		Mode:              "compare",
		Intent:            string(uq.Intent),
		Metadata: &models.ExecutionMetadata{
			Status:            status,
			Intent:            string(uq.Intent),
			WebSearchStatus:   "unavailable",
			AIStatus:          aiStatus,
			ProductDataStatus: prodDataStatus,
			SourcesCount:      len(sources),
			Limitations:       limitations,
		},
	}
}
