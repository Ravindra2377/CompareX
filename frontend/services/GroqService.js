// ─────────────────────────────────────────────────────────────────────────────
// GroqService.js — CompareZ AI Layer v2 (Secured)
// All requests proxy through the CompareZ backend. No API key in the app.
// Models:
//   • qwen/qwen3.8-27b        → Fast tasks (search, chat, copilot)
//   • openai/gpt-oss-20b      → Reasoning (meal plan, basket optimizer, deals)
//   • whisper-large-v3-turbo  → Voice transcription
// ─────────────────────────────────────────────────────────────────────────────

import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_URL } from "../config/api";
import { secureStorage } from "./secureStorage";
import { getDeviceId, getPreferencesStorageKey } from "./DiscoverService";

const PROXY_CHAT_URL = `${API_URL}/ai/chat`;
const PROXY_AUDIO_URL = `${API_URL}/ai/transcribe`;

export const MODELS = {
  fast: "qwen/qwen3.8-27b",
  smart: "openai/gpt-oss-20b",
  whisper: "whisper-large-v3-turbo",
};

/**
 * Retrieves user preferences to personalize AI reasoning and advice according to user memory settings.
 */
async function getUserPreferencesContext() {
  try {
    const key = await getPreferencesStorageKey();
    const raw = await AsyncStorage.getItem(key);
    if (raw) {
      const prefs = JSON.parse(raw);
      if (prefs && prefs.ai_memory_enabled !== false) {
        return prefs;
      }
    }
  } catch {}
  return null;
}

// ─── Core fetch helper ────────────────────────────────────────────────────────
// All requests are routed through CompareZ backend proxy.
// No API credentials ever live in the mobile client.
async function groqFetch(model, messages, maxTokens = 300, jsonMode = false) {
  const token = await secureStorage.getItem("userToken");
  const body = {
    model,
    messages,
    max_tokens: maxTokens,
    temperature: 0.7,
  };
  if (jsonMode) body.response_format = { type: "json_object" };

  try {
    const response = await fetch(PROXY_CHAT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });

    if (response.ok) {
      const data = await response.json();
      return data.choices?.[0]?.message?.content || "";
    }
    const errBody = await response.text();
    throw new Error(`AI request failed: ${response.status} ${errBody}`);
  } catch (proxyErr) {
    throw new Error("CompareZ AI is temporarily unavailable. Please try again.");
  }
}

// ─── Format helper for research responses ──────────────────────────────────
function formatResearchData(data, query, context, isCommercial) {
  let comparisonData = [];
  if (data.comparison) {
    let platforms = [];
    if (data.comparison.comparison_json) {
      try {
        const compParsed =
          typeof data.comparison.comparison_json === "string"
            ? JSON.parse(data.comparison.comparison_json)
            : data.comparison.comparison_json;
        platforms = (compParsed.platforms || []).map((p) => ({
          platform: p.name || p.platform,
          price: p.price || 0,
          mrp: p.originalPrice || p.mrp || p.price || 0,
          delivery: p.deliveryTime || p.delivery || "In stock",
          inStock: p.inStock !== false,
          url:
            p.url ||
            `https://www.google.com/search?q=${encodeURIComponent(query)}`,
        }));
      } catch (parseErr) {}
    }
    if (platforms.length > 0) {
      comparisonData.push({
        name: data.comparison.query || query,
        category: "Consumer Goods",
        bestPrice: data.comparison.best_price || 0,
        mrp: 0,
        bestPlatform:
          data.comparison.best_platform || (platforms[0] ? platforms[0].platform : "Store"),
        savings: "Verified",
        platforms,
      });
    }
  }
  return {
    conversationId: data.conversation_id || context?.conversationId || null,
    messageId: data.message_id || null,
    intent: data.intent || "all",
    summary: data.summary,
    keyTakeaways: data.key_takeaways || [],
    detailedEvidence: data.detailed_evidence || data.detailedEvidence || "",
    verifiedProducts: data.verified_products || data.verifiedProducts || [],
    metadata: data.metadata || null,
    sources: (data.sources || []).map((s, idx) => ({
      id: s.number || idx + 1,
      title: s.title,
      domain: s.domain,
      url: s.url,
      snippet: s.snippet,
    })),
    isProductQuery: Boolean(data.comparison && comparisonData.length > 0),
    suggestedSearch: query,
    comparisonData,
    followUps: data.follow_up_questions || [
      "Which platform has the fastest delivery in my area?",
      "Show me price trends over the last 30 days",
      "Compare bulk discount packs for this item",
    ],
  };
}

// ─── GroqService Public API ───────────────────────────────────────────────────
const GroqService = {
  // ── 1. Support & General AI Chat ──────────────────────────────────────────
  async chat(history) {
    const messages = [
      {
        role: "system",
        content: `You are CompareZ AI, an authoritative, helpful consumer research, product comparison, and decision assistant.
CompareZ helps consumers research questions, compare product specifications (smartphones, electronics, appliances, groceries, nutrition), understand tradeoffs, and make informed choices.
Be concise (2-3 sentences max), objective, and insightful.
Always answer in English. Provide grounded, factual information.`,
      },
      ...history.slice(-20),
    ];
    return groqFetch(MODELS.fast, messages, 250);
  },

  // ── 2. Search Query Expansion ──────────────────────────────────────────────
  async expandSearchQuery(query) {
    try {
      const messages = [
        {
          role: "system",
          content: `You convert natural language research and shopping queries into the single best search keyword for product discovery and web research.
Return ONLY a JSON object: {"keyword": "...", "isNaturalLanguage": true/false}
keyword must be 1-3 words max. Examples:
"which smartphone has best battery under 30k" -> {"keyword": "smartphone 30000", "isNaturalLanguage": true}
"is cold pressed oil healthy" -> {"keyword": "cold pressed oil", "isNaturalLanguage": true}
"iphone 16" -> {"keyword": "iphone 16", "isNaturalLanguage": false}`,
        },
        { role: "user", content: query },
      ];
      const raw = await groqFetch(MODELS.fast, messages, 60, true);
      const parsed = JSON.parse(raw);
      if (parsed.keyword) return parsed;
      return { keyword: query, isNaturalLanguage: false };
    } catch {
      return { keyword: query, isNaturalLanguage: false };
    }
  },

  // ── 3. Product Intelligence & Value Analysis ───────────────────────────────
  async getDealAnalysis(product) {
    const priceList = (product.prices || [])
      .filter((p) => p.price > 0)
      .sort((a, b) => a.price - b.price)
      .map((p) => `${p.platform || "Source"}: Rs.${p.price}`)
      .join(", ");
    const messages = [
      {
        role: "system",
        content: `You are a consumer product and value analyst. Given a product, write a 2-sentence objective verdict on value, specifications, and buying advice. Be direct.`,
      },
      {
        role: "user",
        content: `Product: "${product.name || product.title}"\nDetails: ${priceList || "Standard market listing"}`,
      },
    ];
    return groqFetch(MODELS.smart, messages, 120);
  },

  // ── 4. Meal Planner ────────────────────────────────────────────────────────
  // Parse a meal description into a grocery ingredient list.
  // Returns: { dish, servings, ingredients: [{name, quantity}] }
  async parseMealIngredients(meal) {
    const messages = [
      {
        role: "system",
        content: `You are an Indian grocery shopping assistant. Given a meal description, return a JSON with grocery ingredients.
Format: { "dish": "...", "servings": number, "ingredients": [{"name": "grocery search keyword", "quantity": "e.g. 500g"}] }
Rules:
- "name" must be a short searchable grocery keyword (e.g. "chicken", "basmati rice", "amul butter")
- Include 6-10 ingredients max. Skip water and salt.
- Return ONLY valid JSON, no extra text.`,
      },
      { role: "user", content: meal },
    ];
    const raw = await groqFetch(MODELS.smart, messages, 500, true);
    return JSON.parse(raw);
  },

  // ── 5. Basket Optimizer (Wishlist) ────────────────────────────────────────
  // Calculate cheapest split of wishlist across platforms.
  // items: [{name, listings: [{platform, price}]}]
  // Returns: { splits, totalOptimized, totalSingleBest, savings, recommendation }
  async optimizeBasket(items) {
    const DELIVERY_FEE = 40;
    const payload = items.map((item) => ({
      name: item.name,
      prices: (item.listings || [])
        .filter((l) => Number(l.price) > 0)
        .map((l) => ({ platform: l.platform, price: Number(l.price) })),
    }));

    const messages = [
      {
        role: "system",
        content: `You are a grocery basket optimizer for India. Given a list of products with prices on different platforms, find the cheapest combination of platforms to buy all items. Each platform adds Rs.${DELIVERY_FEE} delivery fee once.
Return JSON only:
{
  "splits": [{"platform": "...", "items": ["item1"], "subtotal": 0, "deliveryFee": ${DELIVERY_FEE}}],
  "totalOptimized": 0,
  "totalSingleBest": 0,
  "savings": 0,
  "recommendation": "one sentence"
}`,
      },
      { role: "user", content: JSON.stringify(payload) },
    ];
    const raw = await groqFetch(MODELS.smart, messages, 600, true);
    return JSON.parse(raw);
  },

  // ── 6. Voice Transcription (Whisper) ──────────────────────────────────────
  // Transcribe audio file using Groq Whisper via backend proxy.
  // audioUri: local file URI from expo-audio (formerly expo-av)
  async transcribeAudio(audioUri) {
    const token = await secureStorage.getItem("userToken");
    const formData = new FormData();
    formData.append("file", {
      uri: audioUri,
      name: "recording.m4a",
      type: "audio/m4a",
    });
    formData.append("model", MODELS.whisper);
    formData.append("language", "en");

    const response = await fetch(PROXY_AUDIO_URL, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });

    if (!response.ok) {
      throw new Error("Voice search is temporarily unavailable.");
    }
    const data = await response.json();
    return data.text || "";
  },

  // ── 7. AI Copilot (Global, context-aware) ─────────────────────────────────
  // screenContext: { screen, productName, prices, wishlistCount, wishlistItems, query }
  async copilotChat(history, screenContext = {}) {
    let contextBlock = "";
    if (screenContext.screen === "ProductDetail") {
      const prices = (screenContext.prices || [])
        .map((p) => `${p.platform}: Rs.${p.price}`)
        .join(", ");
      contextBlock = `The user is currently viewing: "${screenContext.productName}". Prices: ${prices}.`;
    } else if (screenContext.screen === "Wishlist") {
      const items = (screenContext.wishlistItems || []).slice(0, 6).join(", ");
      contextBlock = `The user has ${screenContext.wishlistCount} saved items: ${items}.`;
    } else if (screenContext.screen === "Search") {
      contextBlock = `The user is browsing search results for "${screenContext.query || "groceries"}".`;
    } else if (screenContext.screen === "Home") {
      const requestedPlatforms = (
        screenContext.requestedPlatforms || []
      ).join(", ");
      contextBlock = `The user is on the Home screen.${
        requestedPlatforms
          ? ` They explicitly requested results only from: ${requestedPlatforms}.`
          : ""
      }`;
    }

    const userPrefs = await getUserPreferencesContext();
    let prefNote = "";
    if (userPrefs) {
      prefNote = ` User preferences: ${userPrefs.spending_habit || "value for money"}. Brands: ${(userPrefs.preferred_brands || []).join(", ") || "None specified"}.`;
    }

    const messages = [
      {
        role: "system",
        content: `You are CompareZ's AI Copilot, a context-aware consumer decision and product research assistant. ${contextBlock}${prefNote}
You help consumers compare products across specifications, evaluate pros and cons, and research questions. Be very concise (max 3 sentences).
CRITICAL RULES:
1. For every product search or comparison request, append [SUGGEST_SEARCH: <product name>] using only the clean product keyword.
2. When comparing products, highlight key technical differences (e.g. processor, display, durability, battery life, nutritional profile).
3. Never invent unverified pricing, discounts, or unauthorized merchant claims. If price is unknown, remind the user to check verified sources.`,
      },
      ...history.slice(-10),
    ];
    return groqFetch(MODELS.fast, messages, 200);
  },

  // ── 8. AI Research & Discovery Engine (CompareZ V2) ────────────────────────
  // Provides multi-capability answers: general knowledge, web research with citations,
  // shopping intelligence, product comparisons, and proactive follow-ups.
  async research(query, mode = "all", history = [], context = {}) {
    const isCommercial =
      mode === "compare" ||
      mode === "shopping" ||
      /\b(price|buy|cost|cheap|deal|discount|compare|vs|which is better|milk|phone|laptop|eggs|rice|oil|atta|butter|bread)\b/i.test(
        query,
      );

    const userPrefs = await getUserPreferencesContext();

    // 1. First attempt: Dedicated CompareZ Backend AI Research Orchestrator
    try {
      const [token, deviceId] = await Promise.all([
        secureStorage.getItem("userToken"),
        getDeviceId(),
      ]);
      const resp = await fetch(`${API_URL}/ai/research`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-ID": deviceId,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          query,
          mode,
          user_preferences: userPrefs || undefined,
          conversation_id:
            Number.isInteger(Number(context.conversationId)) && Number(context.conversationId) > 0
              ? Number(context.conversationId)
              : undefined,
          location: context.city || undefined,
          pincode: context.pincode || undefined,
          latitude: context.latitude || undefined,
          longitude: context.longitude || undefined,
          history: (history || []).slice(-6).map((h) => ({
            role: h.role,
            content: h.content || h.text || h.summary || "",
          })),
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        return formatResearchData(data, query, context, isCommercial);
      }
    } catch (backendErr) {
      // Backend orchestrator unreachable; fallback to grounded chat synthesis
    }

    // 2. Fallback: Concise, grounded chat completion without hallucinated sources or prices
    try {
      let prefContext = "";
      if (userPrefs) {
        prefContext = `\nCONSUMER PREFERENCES:
The user prioritizes ${userPrefs.spending_habit || "value for money"}. Preferred brands: ${(userPrefs.preferred_brands || []).join(", ") || "None specified"}.
Tailor product comparisons, trade-offs, and buying guidance to align with these consumer preferences.`;
      }

      const currentDateStr = new Date().toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });

      const fallbackPrompt = `You are CompareZ AI, an assistant for Indian consumers.
Current date (UTC): ${currentDateStr}.
Your training knowledge may be outdated.
Verify time-sensitive information using retrieved evidence.
Never assume that a product is unreleased based solely on your training knowledge.
Do not invent launch dates, specifications or prices.
Distinguish verified facts from speculation.
The user is asking: "${query}".${prefContext}
Answer accurately and directly in clean markdown. Provide 2-3 key takeaways.
RULES:
- If the user asks to compare or verify specifications/release dates of newer or time-sensitive products and live search sources are unavailable, explicitly state which product specifications could not be verified without live search rather than guessing or projecting specs.
- Do NOT fabricate specific merchant prices, fake discounts, or delivery times.
- Never invent URLs or fake sources.`;

      const textFallback = await groqFetch(
        MODELS.fast,
        [
          { role: "system", content: fallbackPrompt },
          ...history.slice(-6),
          { role: "user", content: query },
        ],
        600,
      );

      return {
        summary: textFallback,
        keyTakeaways: [
          "Information synthesized by CompareZ AI",
          "Check the Compare tab for real-time local merchant pricing",
        ],
        sources: [],
        isProductQuery: isCommercial,
        suggestedSearch: isCommercial ? query : "",
        comparisonData: [],
        followUps: [
          "Search live pricing on Compare tab",
          "What are the best alternatives?",
          "Can you explain more details?",
        ],
      };
    } catch (fallbackErr) {
      throw new Error("Unable to complete research. Please check your connection.");
    }
  },

  // ── 9. Real-Time Research Streaming (SSE) ──────────────────────────────────
  async researchStream(
    query,
    mode = "all",
    history = [],
    context = {},
    callbacks = {},
    signal = null
  ) {
    const { onIntent, onSources, onDone, onToken, onError, onReset } = callbacks;
    const isCommercial =
      mode === "compare" ||
      mode === "shopping" ||
      /\b(price|buy|cost|cheap|deal|discount|compare|vs|which is better|milk|phone|laptop|eggs|rice|oil|atta|butter|bread)\b/i.test(
        query,
      );

    let receivedTokens = false;
    let streamedSummary = "";

    try {
      const [token, deviceId] = await Promise.all([
        secureStorage.getItem("userToken"),
        getDeviceId(),
      ]);
      const resp = await fetch(`${API_URL}/ai/research/stream`, {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          "X-Device-ID": deviceId,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          query,
          mode,
          conversation_id:
            Number.isInteger(Number(context.conversationId)) && Number(context.conversationId) > 0
              ? Number(context.conversationId)
              : undefined,
          location: context.city || undefined,
          pincode: context.pincode || undefined,
          latitude: context.latitude || undefined,
          longitude: context.longitude || undefined,
          history: (history || []).slice(-6).map((h) => ({
            role: h.role,
            content: h.content || h.text || h.summary || "",
          })),
        }),
      });

      if (!resp.ok) {
        throw new Error(`Streaming failed with status: ${resp.status}`);
      }

      let parsedDoneResult = null;

      const handleEvent = (event, data) => {
        if (event === "reset") {
          receivedTokens = false;
          streamedSummary = "";
          if (onReset) onReset();
          return;
        }
        if (!data) return;
        try {
          const parsed = JSON.parse(data);
          if (event === "intent" && onIntent) {
            onIntent(parsed.intent || parsed);
          } else if (event === "sources" && onSources) {
            onSources(parsed);
          } else if (event === "token" && onToken) {
            receivedTokens = true;
            const tokenText = parsed.t != null ? parsed.t : (typeof parsed === "string" ? parsed : "");
            if (tokenText) {
              streamedSummary += tokenText;
              onToken(tokenText);
            }
          } else if (event === "done") {
            parsedDoneResult = formatResearchData(parsed, query, context, isCommercial);
            if (onDone) onDone(parsedDoneResult);
          }
        } catch {}
      };

      const processRawEventBlock = (rawEvent) => {
        if (!rawEvent || !rawEvent.trim()) return;
        const lines = rawEvent.split("\n");
        let event = "";
        let data = "";
        for (const line of lines) {
          if (line.startsWith("event: ")) event = line.slice(7).trim();
          else if (line.startsWith("data: ")) data = line.slice(6).trim();
        }
        handleEvent(event, data);
      };

      if (resp.body && typeof resp.body.getReader === "function") {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";

        while (true) {
          if (signal?.aborted) {
            reader.cancel();
            const abortErr = new Error("Generation stopped by user");
            abortErr.name = "AbortError";
            throw abortErr;
          }
          const { done, value } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) {
              for (const rem of buffer.split("\n\n")) {
                processRawEventBlock(rem);
              }
            }
            break;
          }
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split("\n\n");
          buffer = events.pop() || "";

          for (const rawEvent of events) {
            processRawEventBlock(rawEvent);
          }
        }
      } else {
        const text = await resp.text();
        const events = text.split("\n\n");
        for (const rawEvent of events) {
          processRawEventBlock(rawEvent);
        }
      }

      if (parsedDoneResult) {
        return parsedDoneResult;
      }
      if (!receivedTokens) {
        return this.research(query, mode, history, context);
      }
      return {
        summary: streamedSummary,
        keyTakeaways: [],
        sources: [],
        isProductQuery: isCommercial,
        suggestedSearch: "",
        comparisonData: [],
        followUps: [],
      };
    } catch (err) {
      if (err?.name === "AbortError" || signal?.aborted) {
        const abortErr = new Error("Generation stopped by user");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      if (onError) onError(err);
      // Prevent duplicate AI requests if tokens were already streamed
      if (receivedTokens) {
        return {
          summary: streamedSummary,
          keyTakeaways: [],
          sources: [],
          isProductQuery: isCommercial,
          suggestedSearch: "",
          comparisonData: [],
          followUps: [],
        };
      }
      return this.research(query, mode, history, context);
    }
  },
};

export default GroqService;
