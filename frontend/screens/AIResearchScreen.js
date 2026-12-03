import React, { useState, useRef, useEffect, useContext } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Share,
  Alert,
  Modal,
  FlatList,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "../components/Icon";
import { useTheme } from "../context/ThemeContext";
import { WishlistContext } from "../context/WishlistContext";
import { FONTS, SPACING, RADIUS, SHADOWS } from "../config/theme";
import GroqService from "../services/GroqService";
import LocationService from "../services/LocationService";
import ConversationService from "../services/ConversationService";
import BrandHeader from "../components/BrandHeader";
import MarkdownRenderer from "../components/MarkdownRenderer";
import VisualShoppingModal from "../components/VisualShoppingModal";
import WhereToBuy from "../components/WhereToBuy";
import TrueCostCard from "../components/TrueCostCard";
import {
  COST_CATEGORIES,
  calculateTrueCostLocal,
} from "../services/DecisionService";
import VisualIntelligenceService from "../services/VisualIntelligenceService";
import ProductIntelligenceService from "../services/ProductIntelligenceService";
import { parseBudgetIntelligence } from "../services/BudgetIntelligenceService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";

const SOURCE_BADGE_COLORS = {
  "Official Source": "#10B981",
  "Verified Manufacturer": "#6366F1",
  "Benchmark Index": "#F59E0B",
};

const RESEARCH_STEPS = [
  { id: 1, label: "Analyzing query intent & context...", icon: "search-outline" },
  { id: 2, label: "Scanning web intelligence & databases...", icon: "globe-outline" },
  { id: 3, label: "Verifying specifications & evidence...", icon: "shield-checkmark-outline" },
  { id: 4, label: "Synthesizing evidence and recommendations...", icon: "sparkles" },
];

function extractBudgetAndCategory(text) {
  const parsed = parseBudgetIntelligence(text);
  return {
    budgetMin: parsed.budgetMin,
    budgetMax: parsed.budgetMax,
    category: parsed.detectedCategory,
    cleanQuery: parsed.cleanQuery,
  };
}

const AIResearchScreen = ({ navigation, route }) => {
  const {
    initialQuery = "",
    mode = "all",
    conversationId: routeConvId,
    visualContext: routeVisualContext,
  } = route.params || {};
  const { themeColors, isDark } = useTheme();
  const { toggleWishlist, isInWishlist } = useContext(WishlistContext);

  const [query, setQuery] = useState("");
  // Unified AI: no manual mode selection; the backend classifies intent per question.
  const activeMode = "all";
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeStep, setActiveStep] = useState(1);
  const [savedAnswerIds, setSavedAnswerIds] = useState(new Set());
  const [locationInfo, setLocationInfo] = useState({ city: "", pincode: "" });
  const [conversationId, setConversationId] = useState(routeConvId || null);

  // Live streaming text accumulator — updated token-by-token during active SSE stream
  const [streamingText, setStreamingText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [currentSources, setCurrentSources] = useState([]);

  // Conversation history modal state
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyConversations, setHistoryConversations] = useState([]);

  // Visual shopping modal state
  const [visualModalVisible, setVisualModalVisible] = useState(false);

  // Feedback and interaction state
  const [feedbackMap, setFeedbackMap] = useState({}); // { [msgId]: 'up' | 'down' }
  const [copiedMsgId, setCopiedMsgId] = useState(null);

  const streamingMsgIdRef = useRef(null);
  const abortControllerRef = useRef(null);
  const scrollRef = useRef(null);
  const historyRef = useRef([]);
  const localSessionRef = useRef(null);

  // Load user region for Local Intelligence (electricity tariffs, climate & regional context)
  useEffect(() => {
    LocationService.init().then((loc) => {
      if (loc && (loc.city || loc.pincode)) {
        setLocationInfo({
          city: loc.city || "",
          pincode: loc.pincode || "",
          latitude: loc.latitude,
          longitude: loc.longitude,
        });
      }
    });

    const unsub = LocationService.subscribe?.((loc) => {
      setLocationInfo({
        city: loc?.city || "",
        pincode: loc?.pincode || "",
        latitude: loc?.latitude,
        longitude: loc?.longitude,
      });
    });

    AsyncStorage.getItem("comparez_response_feedback").then((raw) => {
      if (raw) {
        try {
          setFeedbackMap(JSON.parse(raw));
        } catch { }
      }
    });

    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, []);

  // Resume existing conversation or trigger initial query/visual context
  useEffect(() => {
    if (routeConvId) {
      resumeConversation(routeConvId);
    } else if (routeVisualContext) {
      handleSend(routeVisualContext.query || initialQuery.trim() || "", { visualContext: routeVisualContext });
    } else if (initialQuery.trim()) {
      handleSend(initialQuery.trim());
    }
  }, [routeConvId, initialQuery, routeVisualContext]);

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
  };

  const handleNewChat = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (loading && abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setConversationId(null);
    localSessionRef.current = null;
    setMessages([]);
    historyRef.current = [];
    setStreamingText("");
    setIsStreaming(false);
    setCurrentSources([]);
    setQuery("");
  };

  const openHistoryModal = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowHistoryModal(true);
    const list = await ConversationService.listConversations();
    if (Array.isArray(list)) {
      setHistoryConversations(list);
    }
  };

  const resumeConversation = async (targetConvId) => {
    try {
      setLoading(true);
      const conv = await ConversationService.getConversation(targetConvId);
      if (conv) {
        setConversationId(conv.id);
        const restoredMessages = (conv.messages || []).map((m) => {
          if (m.role === "user") {
            return {
              id: `user-${m.id || Math.random()}`,
              role: "user",
              text: m.content,
              imageUri: m.imageUri || null,
              timestamp: new Date(m.created_at || Date.now()).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              }),
            };
          }
          let comparisonData = [];
          if (m.comparison && m.comparison.comparison_json) {
            try {
              comparisonData = JSON.parse(m.comparison.comparison_json);
            } catch { }
          }
          let keyTakeaways = [];
          let followUps = [];
          if (m.metadata_json) {
            try {
              const meta = JSON.parse(m.metadata_json);
              if (Array.isArray(meta.key_takeaways)) keyTakeaways = meta.key_takeaways;
              if (Array.isArray(meta.follow_up_questions)) followUps = meta.follow_up_questions;
            } catch { }
          }
          return {
            id: `ai-${m.id || Math.random()}`,
            role: "assistant",
            data: {
              summary: m.content,
              sources: m.sources || [],
              comparisonData,
              visualAnalysis: m.visualAnalysis || null,
              verifiedProducts: m.verifiedProducts || null,
              keyTakeaways: m.keyTakeaways || keyTakeaways,
              followUps: m.followUps || followUps,
            },
            timestamp: new Date(m.created_at || Date.now()).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            }),
          };
        });

        setMessages(restoredMessages);
        historyRef.current = (conv.messages || []).map((m) => ({
          role: m.role,
          content: m.content,
        }));
        setShowHistoryModal(false);
      }
    } catch (e) {
      Alert.alert("Error", "Could not load conversation.");
    } finally {
      setLoading(false);
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 200);
    }
  };

  const handleEditMessage = async (msg, index) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setQuery(msg.text);
    // Truncate messages to this turn
    setMessages((prev) => prev.slice(0, index));
    historyRef.current = historyRef.current.slice(0, index);
    if (conversationId) {
      await ConversationService.truncateConversation(conversationId, index);
    }
  };

  const handleRegenerate = async (msgIndex) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    let precedingPrompt = "";
    let precedingImageUri = null;
    let userMsgIndex = -1;
    for (let i = msgIndex - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        precedingPrompt = messages[i].text;
        precedingImageUri = messages[i].imageUri || null;
        userMsgIndex = i;
        break;
      }
    }
    if (!precedingPrompt || userMsgIndex < 0) return;

    setMessages((prev) => prev.slice(0, userMsgIndex));
    historyRef.current = historyRef.current.slice(0, userMsgIndex);
    if (conversationId) {
      await ConversationService.truncateConversation(conversationId, userMsgIndex);
    }
    handleSend(precedingPrompt, { imageUri: precedingImageUri });
  };

  const handleFeedback = (msgId, type) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFeedbackMap((prev) => {
      const updated = {
        ...prev,
        [msgId]: prev[msgId] === type ? null : type,
      };
      AsyncStorage.setItem("comparez_response_feedback", JSON.stringify(updated)).catch(() => { });
      return updated;
    });
  };

  const handleCopy = async (msgId, text) => {
    try {
      await Clipboard.setStringAsync(text || "");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId(null), 2000);
    } catch { }
  };

  const handleSend = async (textToSend, options = {}) => {
    const visualContext = options?.visualContext || null;
    const promptText = (typeof textToSend === "string" ? textToSend : query).trim();
    if (!promptText && !visualContext) return;
    if (loading) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setQuery("");

    const imageUri = visualContext?.imageUri || options?.imageUri || (visualContext?.imageUrl?.startsWith("http") ? visualContext.imageUrl : null);
    const userMsgId = `user-${Date.now()}`;
    const userMessage = {
      id: userMsgId,
      role: "user",
      text: promptText || (visualContext?.title ? `[Visual Search: ${visualContext.title}]` : "Visual Intelligence Query"),
      imageUri: imageUri || null,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMessage]);
    setLoading(true);
    setActiveStep(1);
    setStreamingText("");
    setCurrentSources([]);
    streamingMsgIdRef.current = `streaming-${Date.now()}`;

    // Create a new AbortController for this request
    const controller = new AbortController();
    abortControllerRef.current = controller;
    let isCancelled = false;

    // Save query into recent searches when user settings permit
    if (promptText) {
      try {
        const canSave = await ConversationService.isAutoSaveEnabled();
        if (canSave) {
          const historyKey = await ConversationService.getSearchHistoryKey();
          const stored = await AsyncStorage.getItem(historyKey);
          const list = stored ? JSON.parse(stored) : [];
          const updated = [promptText, ...list.filter((q) => q.toLowerCase() !== promptText.toLowerCase())].slice(0, 15);
          await AsyncStorage.setItem(historyKey, JSON.stringify(updated));
        }
      } catch { }
    }

    const conversationHistory = [
      ...historyRef.current,
      { role: "user", content: promptText || userMessage.text },
    ].slice(-8);

    const tokenAccumulatorRef = { current: "" };
    let firstTokenReceived = false;

    try {
      let result = null;

      if (visualContext && (visualContext.imageBase64 || visualContext.imageUrl || visualContext.barcode)) {
        setActiveStep(2);
        let visualResult = null;
        if (visualContext.barcode) {
          visualResult = await VisualIntelligenceService.lookupBarcode(visualContext.barcode, controller.signal);
        } else {
          visualResult = await VisualIntelligenceService.analyzeImage({
            imageBase64: visualContext.imageBase64,
            imageUrl: visualContext.imageUrl,
            mode: visualContext.mode || "product_search",
            userQuery: promptText || visualContext.title,
            zeroRetention: visualContext.zeroRetention,
            signal: controller.signal,
          });
        }

        if (controller.signal.aborted || isCancelled || visualResult?.aborted) {
          setLoading(false);
          setActiveStep(0);
          return;
        }

        // Honest Error Handling: No fabricated fallbacks when image recognition fails
        if (!visualResult || visualResult.success === false) {
          setActiveStep(4);
          const failureMsg = visualResult?.error || "Visual recognition could not identify the product in this image.";
          const retryNotice = visualResult?.retryable !== false
            ? "Please ensure clear lighting, avoid glare or blur, and frame the item or label clearly."
            : "Please try searching by product name.";
          result = {
            summary: `### Visual Analysis Failed\n\n${failureMsg}\n\n**Actionable Advice:**\n• ${retryNotice}\n• Keep the camera steady and centered\n• Ensure text or barcodes are sharp and legible`,
            visualAnalysis: visualResult,
            verifiedProducts: [],
            sources: [],
            keyTakeaways: [
              "Visual recognition failed",
              "No verified product match could be confirmed",
              visualResult?.retryable !== false ? "Actionable retry available" : "Service unavailable",
            ],
            followUps: [
              "Search for this product by name",
              "Retake photo with higher clarity",
              "Scan barcode directly",
            ],
          };
        } else {
          setActiveStep(3);
          const rawIdentified = visualResult.identified_product;
          const identified = typeof rawIdentified === "object" && rawIdentified !== null
            ? rawIdentified
            : { name: typeof rawIdentified === "string" ? rawIdentified : "" };
          const identifiedName = (identified.name || visualResult.product_name || "").trim();

          // Link with verified catalog to fetch products and alternatives (no hardcoded fallback to Headphones)
          let catalogProducts = [];
          if (Array.isArray(visualResult.verified_products) && visualResult.verified_products.length > 0) {
            catalogProducts = visualResult.verified_products;
          } else if (identifiedName) {
            try {
              catalogProducts = await ProductIntelligenceService.discoverProducts({
                query: identifiedName,
                category: visualResult.category || identified.category,
              });
            } catch { }
          }

          let summary = visualResult.recommendation || visualResult.summary || "";
          if (!summary) {
            if (visualResult.mode === "label" || visualResult.mode === "label_scan") {
              const ingStr = Array.isArray(visualResult.ingredients) ? visualResult.ingredients.join(", ") : "";
              summary = `### Label & Ingredient Intelligence\n\n**Verdict:** ${visualResult.buyer_verdict || "Analysis Complete"}\n\n**Identified Item:** ${identifiedName || "Nutrition / Grocery Label"}\n\n**Key Ingredients:** ${ingStr || "Extracted from packaging"}`;
            } else if (visualResult.mode === "screenshot" || visualResult.mode === "screenshot_check") {
              summary = `### Shopping Screenshot Intelligence\n\n**Product:** ${identifiedName || "Screen Item"}\n\n**Price Assessment:** ${visualResult.verdict_explanation || "Market benchmark evaluation"}\n\n**Buyer Recommendation:** ${visualResult.buyer_verdict || "Analyzed against verified benchmarks"}`;
            } else {
              const priceText = identified.best_price && identified.best_price > 0
                ? `\n\n**Official Benchmark Price:** ₹${identified.best_price.toLocaleString("en-IN")}`
                : (visualResult.observed_price && visualResult.observed_price > 0
                  ? `\n\n**Observed Price:** ₹${visualResult.observed_price.toLocaleString("en-IN")}`
                  : "");
              summary = `### Visual Identification: ${identifiedName || "Product Identified"}\n\n${identified.overview || visualResult.summary || "Identified using CompareZ Visual Shopping Intelligence."}${priceText}`;
            }
          }

          // Build authentic sources from verified products or visual result (NO fake citations)
          const sources = [];
          if (Array.isArray(visualResult.sources) && visualResult.sources.length > 0) {
            sources.push(...visualResult.sources);
          } else if (catalogProducts.length > 0 && Array.isArray(catalogProducts[0].source_links)) {
            catalogProducts[0].source_links.forEach((s, idx) => {
              if (s && (s.url || s.domain)) {
                sources.push({
                  number: idx + 1,
                  title: s.title || s.domain || "Verified Catalog",
                  domain: s.domain || "comparez.ai",
                  url: s.url || "https://comparez.ai",
                });
              }
            });
          }

          setActiveStep(4);

          result = {
            summary,
            visualAnalysis: visualResult,
            verifiedProducts: catalogProducts.slice(0, 3),
            sources,
            keyTakeaways: [
              `Identified: ${identifiedName || "Visual Match"}`,
              visualResult.confidence ? `Match Confidence: ${Math.round(visualResult.confidence * 100)}%` : "Verified Analysis",
              visualResult.uncertainty_notice || "Verified with CompareZ Product Intelligence",
            ],
            followUps: [
              identifiedName ? `Compare ${identifiedName} with top alternatives` : "Compare with top alternatives",
              "Find lowest online prices across Indian merchants",
              "View detailed specifications & benchmarks",
            ],
          };
        }
      } else {
        // Conversational memory enrichment: Check if prompt refers to previous product or visual identification
        let queryToSend = promptText;
        const lowerPrompt = promptText.toLowerCase();
        const isFollowUp = /\b(it|this|that|its|these|the product|the item|compare with|compare to|vs|versus|better than|alternative|battery|anc|warranty|price|specs)\b/i.test(lowerPrompt);

        if (isFollowUp && historyRef.current.length > 0) {
          for (let i = historyRef.current.length - 1; i >= 0; i--) {
            const prevMsg = historyRef.current[i];
            if (prevMsg.role === "assistant" && prevMsg.content) {
              const match = prevMsg.content.match(/(?:Visual Identification:\s*([^\n]+)|###\s*([^\n]+)|\*\*([^*]+)\*\*)/i);
              const foundSubject = match ? (match[1] || match[2] || match[3] || "").trim() : "";
              if (foundSubject && !lowerPrompt.includes(foundSubject.toLowerCase())) {
                queryToSend = `${promptText} (Context: referring to ${foundSubject})`;
                break;
              }
            }
          }
        }

        result = await GroqService.researchStream(
          queryToSend,
          activeMode,
          conversationHistory,
          { ...locationInfo, conversationId },
          {
            onIntent: () => setActiveStep(2),
            onSources: (srcs) => {
              setCurrentSources(srcs || []);
              setActiveStep(3);
            },
            onReset: () => {
              if (isCancelled) return;
              tokenAccumulatorRef.current = "";
              setStreamingText("");
              firstTokenReceived = false;
            },
            onToken: (tokenChunk) => {
              if (isCancelled) return;
              if (!firstTokenReceived) {
                firstTokenReceived = true;
                setIsStreaming(true);
                setActiveStep(4);
              }
              tokenAccumulatorRef.current += tokenChunk;
              setStreamingText(tokenAccumulatorRef.current);
              scrollRef.current?.scrollToEnd({ animated: false });
            },
            onDone: () => setActiveStep(4),
            onError: (err) => console.log("[AIResearchScreen] Stream error:", err?.message),
          },
          controller.signal
        );

        // Targeted product discovery fallback strictly for commercial shopping/product queries
        const isConceptual =
          result.intent === "conceptual_comparison" ||
          result.metadata?.ai_status === "no_verified_consumer_data" ||
          /\b(capitalism|socialism|communism|democracy|philosophy|gravity|quantum|relativity|science|biology|physics)\b/i.test(
            promptText
          );

        const { budgetMin, budgetMax, category, cleanQuery } = extractBudgetAndCategory(promptText);

        if (
          !isConceptual &&
          (!result.verifiedProducts || result.verifiedProducts.length === 0) &&
          (result.isProductQuery || activeMode === "shopping" || (category && (budgetMax || budgetMin)))
        ) {
          try {
            const discovered = await ProductIntelligenceService.discoverProducts({
              query: cleanQuery || promptText,
              category,
              budget_min: budgetMin,
              budget_max: budgetMax,
            });
            if (discovered && discovered.length > 0) {
              const compliant = discovered.filter((p) => {
                const price = p.benchmark_price || p.price || 0;
                if (budgetMax && price > budgetMax) return false;
                if (budgetMin && price < budgetMin) return false;
                return true;
              });
              if (compliant.length > 0) {
                result.verifiedProducts = compliant.slice(0, 3);
              }
            }
          } catch { }
        }
      }

      if (isCancelled) return;

      // Stable session id: backend id when saved, otherwise one local id reused for the whole chat (guests)
      if (!localSessionRef.current) {
        localSessionRef.current = `local-${Date.now()}`;
      }
      const sessionId = result.conversationId || conversationId || localSessionRef.current;
      if (sessionId !== conversationId) {
        setConversationId(sessionId);
      }

      // Persist local conversation cache with visual analysis and verified products
      ConversationService.saveLocalConversation({
        id: sessionId,
        title: promptText || userMessage.text,
        mode: activeMode,
        messages: [
          ...conversationHistory.map((h, i) => (i === conversationHistory.length - 1 && userMessage.imageUri ? { ...h, imageUri: userMessage.imageUri } : h)),
          {
            role: "assistant",
            content: result.summary || "",
            sources: result.sources || [],
            visualAnalysis: result.visualAnalysis || null,
            verifiedProducts: result.verifiedProducts || null,
            keyTakeaways: result.keyTakeaways || [],
            followUps: result.followUps || [],
          },
        ],
      });

      const aiMsgId = `ai-${Date.now()}`;
      const aiMessage = {
        id: aiMsgId,
        role: "assistant",
        data: result,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      historyRef.current = [
        ...conversationHistory,
        { role: "assistant", content: result.summary || "" },
      ];

      setIsStreaming(false);
      streamingMsgIdRef.current = null;
      setStreamingText("");
      setMessages((prev) => [...prev, aiMessage]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      if (err?.name === "AbortError" || controller.signal.aborted) {
        isCancelled = true;
        const partialText = tokenAccumulatorRef.current;
        setIsStreaming(false);
        streamingMsgIdRef.current = null;
        setStreamingText("");
        if (partialText.trim()) {
          setMessages((prev) => [
            ...prev,
            {
              id: `ai-partial-${Date.now()}`,
              role: "assistant",
              data: {
                summary: partialText + "\n\n*[Generation stopped by user]*",
                keyTakeaways: [],
                sources: currentSources,
                followUps: [],
              },
              timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            },
          ]);
        }
        return;
      }
      const isRateLimited = /429|rate limit/i.test(String(err?.message || err?.status || ""));
      const errorMsg = {
        id: `ai-error-${Date.now()}`,
        role: "assistant",
        isError: true,
        data: {
          summary: isRateLimited
            ? "You're asking quickly. Please wait a few seconds and tap **Retry**."
            : "I couldn't complete that request. Please check your connection and tap **Retry**. Your question is saved.",
          keyTakeaways: [],
          sources: [],
          followUps: [],
        },
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setIsStreaming(false);
      streamingMsgIdRef.current = null;
      setStreamingText("");
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 200);
    }
  };

  const handleSaveAnswer = async (message) => {
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const researchKey = await ConversationService.getSavedResearchKey();
      const existingRaw = await AsyncStorage.getItem(researchKey);
      const existing = existingRaw ? JSON.parse(existingRaw) : [];

      const queryMsg = messages.find((m) => m.role === "user");
      const userPrompt = queryMsg ? queryMsg.text : "AI Research";

      const itemToSave = {
        id: message.id,
        savedAt: new Date().toISOString(),
        query: userPrompt,
        summary: message.data?.summary || "",
        keyTakeaways: message.data?.keyTakeaways || [],
        sources: message.data?.sources || [],
      };

      const updated = [itemToSave, ...existing.filter((item) => item.id !== message.id)];
      await AsyncStorage.setItem(researchKey, JSON.stringify(updated));

      setSavedAnswerIds((prev) => new Set([...prev, message.id]));
      Alert.alert("Saved to Library", "This research answer and citations are saved to your Library.");
    } catch {
      Alert.alert("Error", "Could not save answer to Library.");
    }
  };

  const handleShare = async (summaryText) => {
    try {
      await Share.share({
        message: `${summaryText}\n\n— Researched via CompareZ AI (India)`,
      });
    } catch { }
  };

  const openSourceUrl = (url) => {
    if (!url) return;
    navigation.navigate("InAppBrowser", { url, title: "Web Intelligence Source" });
  };

  const openLiveProductComparison = (productKeyword) => {
    navigation.navigate("Search", { query: productKeyword });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: themeColors.paper }]}>
      {/* ── CompareZ Brand Header ── */}
      <BrandHeader
        city={locationInfo.city}
        pincode={locationInfo.pincode}
        editorial
        showBack={Boolean(navigation.canGoBack && navigation.canGoBack())}
        onBackPress={() => navigation.goBack()}
        rightComponent={
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <TouchableOpacity
              style={[styles.headerButton, { borderColor: themeColors.line, backgroundColor: themeColors.card, marginRight: 8 }]}
              onPress={handleNewChat}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="add-circle-outline" size={18} color={themeColors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.headerButton, { borderColor: themeColors.line, backgroundColor: themeColors.card, marginRight: 8 }]}
              onPress={openHistoryModal}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="time-outline" size={18} color={themeColors.ink} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.headerButton, { borderColor: themeColors.line, backgroundColor: themeColors.card }]}
              onPress={() => navigation.navigate("Library")}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="bookmark-outline" size={18} color={themeColors.ink} />
            </TouchableOpacity>
          </View>
        }
      />

      {/* ── Messages Stream ── */}
      <ScrollView
        ref={scrollRef}
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {messages.length === 0 && !loading && (
          <View style={styles.emptyWelcome}>
            <View style={[styles.emptyIconCircle, { backgroundColor: `${themeColors.primary}15` }]}>
              <Ionicons name="sparkles" size={32} color={themeColors.primary} />
            </View>
            <Text style={[FONTS.editorialBold, { fontSize: 22, color: themeColors.ink, textAlign: "center", marginTop: 14 }]}>
              Ask CompareZ Anything
            </Text>
            <Text style={[FONTS.uiBody, { fontSize: 14, color: themeColors.inkSoft, textAlign: "center", marginTop: 6, lineHeight: 21, paddingHorizontal: 20 }]}>
              Research internet topics with cited evidence, compare real grocery and tech prices, or discover the best deals in India.
            </Text>

            {/* Quick Starter Prompts */}
            <View style={styles.starterGrid}>
              {[
                { title: "Amul vs Nandini Full Cream Milk", tag: "Compare" },
                { title: "Best cold-pressed cooking oils in India", tag: "Research" },
                { title: "Is Blinkit or Zepto cheaper for daily essentials?", tag: "Deals" },
                { title: "Calculate EMI for 10L loan at 8.5% for 10 yrs", tag: "Calc" },
              ].map((starter, i) => (
                <TouchableOpacity
                  key={i}
                  style={[styles.starterCard, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}
                  onPress={() => handleSend(starter.title)}
                  activeOpacity={0.8}
                >
                  <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.primary, textTransform: "uppercase" }]}>
                    {starter.tag}
                  </Text>
                  <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.ink, marginTop: 4 }]}>
                    {starter.title}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {messages.map((msg, index) => {
          if (msg.role === "user") {
            return (
              <View key={msg.id} style={styles.userMessageRow}>
                <View style={[styles.userBubble, { backgroundColor: themeColors.aubergineDeep || "#0D4F3C" }]}>
                  {msg.imageUri ? (
                    <View style={styles.userImageThumbWrap}>
                      <Image source={{ uri: msg.imageUri }} style={styles.userImageThumb} resizeMode="cover" />
                      <View style={styles.userImageBadge}>
                        <Ionicons name="camera" size={10} color="#FFFFFF" />
                        <Text style={[FONTS.monoBold, { fontSize: 9, color: "#FFFFFF", marginLeft: 4 }]}>
                          PHOTO INPUT
                        </Text>
                      </View>
                    </View>
                  ) : null}
                  <Text style={[FONTS.uiBodyBold, { fontSize: 15, color: "#FFFFFF", lineHeight: 22 }]}>
                    {msg.text}
                  </Text>
                  <View style={styles.userFooterRow}>
                    <Text style={[FONTS.uiBody, { fontSize: 10, color: "rgba(255,255,255,0.6)" }]}>
                      {msg.timestamp}
                    </Text>
                    <TouchableOpacity
                      style={styles.editBtn}
                      onPress={() => handleEditMessage(msg, index)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="pencil-outline" size={12} color="rgba(255,255,255,0.85)" />
                      <Text style={[FONTS.uiBodyBold, { fontSize: 10, color: "rgba(255,255,255,0.85)", marginLeft: 3 }]}>
                        Edit
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          }

          const aiData = msg.data || {};
          const isSaved = savedAnswerIds.has(msg.id);

          return (
            <View key={msg.id} style={styles.aiMessageContainer}>
              {/* AI Avatar & Header */}
              <View style={styles.aiHeaderRow}>
                <View style={[styles.aiBadge, { backgroundColor: themeColors.primary }]}>
                  <Ionicons name="sparkles" size={14} color="#FFFFFF" />
                </View>
                <Text style={[FONTS.uiBodyBold, { fontSize: 14, color: themeColors.ink, marginLeft: 8 }]}>
                  CompareZ Intelligence
                </Text>
                <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkFaint, marginLeft: 8 }]}>
                  {msg.timestamp}
                </Text>

                <View style={styles.aiActionsRight}>
                  {/* Regenerate Response */}
                  <TouchableOpacity
                    style={styles.iconAction}
                    onPress={() => handleRegenerate(index)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="reload-outline" size={16} color={themeColors.inkSoft} />
                  </TouchableOpacity>

                  {/* Copy Response */}
                  <TouchableOpacity
                    style={[styles.iconAction, { marginLeft: 6 }]}
                    onPress={() => handleCopy(msg.id, aiData.summary || "")}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons
                      name={copiedMsgId === msg.id ? "checkmark" : "copy-outline"}
                      size={16}
                      color={copiedMsgId === msg.id ? themeColors.primary : themeColors.inkSoft}
                    />
                  </TouchableOpacity>

                  {/* Feedback Thumbs Up */}
                  <TouchableOpacity
                    style={[styles.iconAction, { marginLeft: 6 }]}
                    onPress={() => handleFeedback(msg.id, "up")}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons
                      name={feedbackMap[msg.id] === "up" ? "thumbs-up" : "thumbs-up-outline"}
                      size={16}
                      color={feedbackMap[msg.id] === "up" ? themeColors.primary : themeColors.inkSoft}
                    />
                  </TouchableOpacity>

                  {/* Feedback Thumbs Down */}
                  <TouchableOpacity
                    style={[styles.iconAction, { marginLeft: 6 }]}
                    onPress={() => handleFeedback(msg.id, "down")}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons
                      name={feedbackMap[msg.id] === "down" ? "thumbs-down" : "thumbs-down-outline"}
                      size={16}
                      color={feedbackMap[msg.id] === "down" ? themeColors.tomato || "#EF4444" : themeColors.inkSoft}
                    />
                  </TouchableOpacity>

                  {/* Bookmark Save */}
                  <TouchableOpacity
                    style={[styles.iconAction, { marginLeft: 6 }]}
                    onPress={() => handleSaveAnswer(msg)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons
                      name={isSaved ? "bookmark" : "bookmark-outline"}
                      size={16}
                      color={isSaved ? themeColors.primary : themeColors.inkSoft}
                    />
                  </TouchableOpacity>

                  {/* Native Share */}
                  <TouchableOpacity
                    style={[styles.iconAction, { marginLeft: 6 }]}
                    onPress={() => handleShare(aiData.summary || "")}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="share-outline" size={16} color={themeColors.inkSoft} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Main Summary Rendered with Markdown, Tables, and Clickable Citations */}
              <View style={[styles.aiCard, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
                <MarkdownRenderer
                  content={aiData.summary || "No answer generated."}
                  sources={aiData.sources || []}
                  onCitationPress={(citeNum) => {
                    const src = (aiData.sources || []).find((s, sIdx) => (s.number || s.id || sIdx + 1) === citeNum);
                    if (src && src.url) openSourceUrl(src.url);
                  }}
                />

                {msg.isError && (
                  <TouchableOpacity
                    style={[styles.retryBtn, { backgroundColor: themeColors.primary }]}
                    onPress={() => handleRegenerate(index)}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="reload-outline" size={14} color="#FFFFFF" />
                    <Text style={[FONTS.uiBodyBold, { color: "#FFFFFF", fontSize: 13, marginLeft: 6 }]}>Retry</Text>
                  </TouchableOpacity>
                )}

                {/* Reliability & Verification Limitations Notice */}
                {aiData.metadata?.limitations && aiData.metadata.limitations.length > 0 && (
                  <View style={[styles.limitationNotice, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}>
                    <Ionicons name="information-circle-outline" size={14} color={themeColors.inkSoft} style={{ marginTop: 1 }} />
                    <Text style={[FONTS.uiBody, { fontSize: 12, color: themeColors.inkSoft, marginLeft: 6, flex: 1, lineHeight: 18 }]}>
                      {aiData.metadata.limitations.join(" ")}
                    </Text>
                  </View>
                )}

                {/* Key Takeaways */}
                {aiData.keyTakeaways && aiData.keyTakeaways.length > 0 && (
                  <View style={[styles.takeawaysBox, { backgroundColor: `${themeColors.primary}0D`, borderColor: `${themeColors.primary}30` }]}>
                    <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.primary, letterSpacing: 0.5, marginBottom: 8 }]}>
                      KEY TAKEAWAYS
                    </Text>
                    {aiData.keyTakeaways.map((point, idx) => (
                      <View key={idx} style={styles.takeawayRow}>
                        <Ionicons name="checkmark-circle" size={15} color={themeColors.primary} style={{ marginTop: 2 }} />
                        <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.ink, marginLeft: 8, flex: 1, lineHeight: 19 }]}>
                          {point}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Web Intelligence Sources */}
                {aiData.sources && aiData.sources.length > 0 && (
                  <View style={styles.sourcesSection}>
                    <View style={styles.sectionTitleRow}>
                      <Ionicons name="globe-outline" size={14} color={themeColors.inkSoft} />
                      <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.inkSoft, marginLeft: 6, letterSpacing: 0.5 }]}>
                        VERIFIED SOURCES ({aiData.sources.length})
                      </Text>
                    </View>

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sourcesScroll}>
                      {aiData.sources.map((src, sIdx) => (
                        <TouchableOpacity
                          key={sIdx}
                          style={[styles.sourceCard, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}
                          onPress={() => openSourceUrl(src.url)}
                          activeOpacity={0.7}
                        >
                          <View style={styles.sourceCardTop}>
                            <View style={[styles.citationNumberBadge, { backgroundColor: `${themeColors.primary}20` }]}>
                              <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.primary }]}>
                                [{src.number || src.id || sIdx + 1}]
                              </Text>
                            </View>
                            <Text style={[FONTS.mono, { fontSize: 11, color: themeColors.inkFaint, flex: 1, marginLeft: 6 }]} numberOfLines={1}>
                              {src.domain || "web"}
                            </Text>
                            <Ionicons name="open-outline" size={12} color={themeColors.inkFaint} />
                          </View>
                          <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.ink, marginTop: 4 }]} numberOfLines={2}>
                            {src.title || src.domain}
                          </Text>
                          {src.snippet ? (
                            <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkSoft, marginTop: 3 }]} numberOfLines={2}>
                              {src.snippet}
                            </Text>
                          ) : null}
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}

                {/* Embedded Product Comparison Card (Shopping Intelligence) */}
                {aiData.comparisonData && aiData.comparisonData.length > 0 && (
                  <View style={styles.comparisonSection}>
                    <View style={styles.sectionTitleRow}>
                      <Ionicons name="pricetags-outline" size={14} color={themeColors.coriander || "#059669"} />
                      <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.coriander || "#059669", marginLeft: 6, letterSpacing: 0.5 }]}>
                        INDIAN MERCHANT PRICE COMPARISON
                      </Text>
                    </View>

                    {aiData.comparisonData.map((prod, pIdx) => (
                      <View key={pIdx} style={[styles.comparisonCard, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}>
                        <View style={styles.productHeader}>
                          <View style={{ flex: 1 }}>
                            <Text style={[FONTS.uiBodyBold, { fontSize: 15, color: themeColors.ink }]}>
                              {prod.name}
                            </Text>
                            <Text style={[FONTS.uiBody, { fontSize: 12, color: themeColors.inkSoft, marginTop: 2 }]}>
                              {prod.category || "Grocery & Essentials"}
                            </Text>
                          </View>
                          {prod.bestPrice > 0 && (
                            <View style={[styles.bestPriceTag, { backgroundColor: `${themeColors.coriander || "#059669"}18` }]}>
                              <Text style={[FONTS.monoBold, { fontSize: 13, color: themeColors.coriander || "#059669" }]}>
                                ₹{prod.bestPrice} Best
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Platform Breakdown Grid */}
                        <View style={styles.platformGrid}>
                          {(prod.platforms || []).map((plat, platIdx) => (
                            <View
                              key={platIdx}
                              style={[
                                styles.platformItem,
                                {
                                  backgroundColor: themeColors.card,
                                  borderColor: plat.price === prod.bestPrice && prod.bestPrice > 0 ? themeColors.coriander || "#059669" : themeColors.line,
                                },
                              ]}
                            >
                              <View style={styles.platformBadgeRow}>
                                <View
                                  style={[
                                    styles.platformColorDot,
                                    { backgroundColor: SOURCE_BADGE_COLORS[plat.platform] || themeColors.primary },
                                  ]}
                                />
                                <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.ink, marginLeft: 5 }]}>
                                  {plat.platform}
                                </Text>
                              </View>

                              <Text style={[FONTS.monoBold, { fontSize: 15, color: themeColors.ink, marginTop: 4 }]}>
                                {plat.price > 0 ? `₹${plat.price}` : "Available"}
                              </Text>

                              <Text style={[FONTS.uiBody, { fontSize: 10, color: themeColors.inkFaint, marginTop: 2 }]}>
                                {plat.delivery || "In stock"}
                              </Text>

                              <TouchableOpacity
                                style={[styles.buyBtn, { backgroundColor: themeColors.ink }]}
                                onPress={() => openSourceUrl(plat.url)}
                              >
                                <Text style={[FONTS.uiBodyBold, { fontSize: 10, color: "#FFFFFF" }]}>
                                  Open
                                </Text>
                              </TouchableOpacity>
                            </View>
                          ))}
                        </View>

                        {/* Button to explore product intelligence */}
                        <TouchableOpacity
                          style={[styles.fullScanBtn, { borderColor: themeColors.primary }]}
                          onPress={() => openLiveProductComparison(aiData.suggestedSearch || prod.name)}
                        >
                          <Ionicons name="layers-outline" size={14} color={themeColors.primary} />
                          <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.primary, marginLeft: 6 }]}>
                            Explore Product Intelligence & Specifications
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}

                {/* ── Visual Shopping Intelligence Card ── */}
                {aiData.visualAnalysis && aiData.visualAnalysis.success !== false && (
                  <View style={[styles.visualCard, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}>
                    <View style={styles.visualHeader}>
                      <View style={{ flex: 1 }}>
                        <View style={styles.visualBadgeRow}>
                          <View style={[styles.visualTag, { backgroundColor: `${themeColors.primary}18` }]}>
                            <Ionicons name="eye-outline" size={12} color={themeColors.primary} />
                            <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.primary, marginLeft: 4 }]}>
                              {aiData.visualAnalysis.mode === "label" || aiData.visualAnalysis.mode === "label_scan"
                                ? "SMART LABEL SCANNER"
                                : aiData.visualAnalysis.mode === "screenshot" || aiData.visualAnalysis.mode === "screenshot_check"
                                  ? "SCREENSHOT INTELLIGENCE"
                                  : "VISUAL PRODUCT RECOGNITION"}
                            </Text>
                          </View>

                          {aiData.visualAnalysis.confidence !== undefined && (
                            <View
                              style={[
                                styles.confidencePill,
                                {
                                  backgroundColor:
                                    aiData.visualAnalysis.confidence >= 0.85
                                      ? "rgba(16, 185, 129, 0.15)"
                                      : "rgba(245, 158, 11, 0.15)",
                                },
                              ]}
                            >
                              <Ionicons
                                name={aiData.visualAnalysis.confidence >= 0.85 ? "shield-checkmark" : "alert-circle"}
                                size={12}
                                color={aiData.visualAnalysis.confidence >= 0.85 ? "#10B981" : "#F59E0B"}
                              />
                              <Text
                                style={[
                                  FONTS.monoBold,
                                  {
                                    fontSize: 11,
                                    color: aiData.visualAnalysis.confidence >= 0.85 ? "#10B981" : "#F59E0B",
                                    marginLeft: 4,
                                  },
                                ]}
                              >
                                {Math.round(aiData.visualAnalysis.confidence * 100)}% Match
                              </Text>
                            </View>
                          )}
                        </View>

                        <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink, marginTop: 8 }]}>
                          {aiData.visualAnalysis.identified_product?.name ||
                            (typeof aiData.visualAnalysis.identified_product === "string" ? aiData.visualAnalysis.identified_product : "") ||
                            aiData.visualAnalysis.label_analysis?.product_name ||
                            "Recognized Item"}
                        </Text>

                        <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, marginTop: 2 }]}>
                          {aiData.visualAnalysis.identified_product?.brand
                            ? `${aiData.visualAnalysis.identified_product.brand} · ${aiData.visualAnalysis.identified_product.category || aiData.visualAnalysis.category || "Consumer Product"}`
                            : aiData.visualAnalysis.label_analysis?.brand || "Verified Visual Match"}
                        </Text>
                      </View>

                      {(aiData.visualAnalysis.identified_product?.best_price > 0 || aiData.visualAnalysis.observed_price > 0) && (
                        <View style={[styles.benchmarkPriceTag, { backgroundColor: `${themeColors.primary}12` }]}>
                          <Text style={[FONTS.mono, { fontSize: 9, color: themeColors.inkFaint, textTransform: "uppercase" }]}>
                            {aiData.visualAnalysis.identified_product?.best_price > 0 ? "Benchmark" : "Observed Price"}
                          </Text>
                          <Text style={[FONTS.monoBold, { fontSize: 15, color: themeColors.primary, marginTop: 1 }]}>
                            ₹{(aiData.visualAnalysis.identified_product?.best_price || aiData.visualAnalysis.observed_price).toLocaleString("en-IN")}
                          </Text>
                        </View>
                      )}
                    </View>

                    {/* Uncertainty Notice Alert (if confidence < 0.85 or caution advised) */}
                    {aiData.visualAnalysis.uncertainty_notice ? (
                      <View style={styles.uncertaintyAlert}>
                        <Ionicons name="information-circle" size={16} color="#D97706" style={{ marginTop: 1 }} />
                        <Text style={[FONTS.uiBody, styles.uncertaintyText]}>
                          {aiData.visualAnalysis.uncertainty_notice}
                        </Text>
                      </View>
                    ) : null}

                    {/* Visual Specifications Breakdown */}
                    {aiData.visualAnalysis.identified_product?.specs && Object.keys(aiData.visualAnalysis.identified_product.specs).length > 0 && (
                      <View style={[styles.specsTable, { borderColor: themeColors.line, backgroundColor: themeColors.card }]}>
                        <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.inkSoft, marginBottom: 8, letterSpacing: 0.5 }]}>
                          VERIFIED ATTRIBUTES
                        </Text>
                        {Object.entries(aiData.visualAnalysis.identified_product.specs).map(([specKey, specVal]) => (
                          <View key={specKey} style={[styles.specRow, { borderBottomColor: themeColors.line }]}>
                            <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.inkSoft, flex: 1 }]}>
                              {specKey}
                            </Text>
                            <Text style={[FONTS.uiBody, { fontSize: 12, color: themeColors.ink, flex: 1.5, textAlign: "right" }]}>
                              {String(specVal)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {/* Label Scanner Details (Nutrition & Ingredients) */}
                    {(aiData.visualAnalysis.label_analysis || (aiData.visualAnalysis.ingredients && aiData.visualAnalysis.ingredients.length > 0) || aiData.visualAnalysis.nutrition_facts) && (
                      <View style={[styles.labelSection, { borderColor: themeColors.line, backgroundColor: themeColors.card }]}>
                        <View style={styles.sectionTitleRow}>
                          <Ionicons name="nutrition-outline" size={14} color="#10B981" />
                          <Text style={[FONTS.monoBold, { fontSize: 11, color: "#10B981", marginLeft: 6 }]}>
                            INGREDIENT & NUTRITION DOSSIER
                          </Text>
                        </View>

                        {((aiData.visualAnalysis.allergens && aiData.visualAnalysis.allergens.length > 0) || (aiData.visualAnalysis.label_analysis?.allergens?.length > 0)) && (
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginVertical: 8 }}>
                            {(aiData.visualAnalysis.allergens || aiData.visualAnalysis.label_analysis?.allergens || []).map((alg, aIdx) => (
                              <View key={aIdx} style={styles.allergenChip}>
                                <Ionicons name="warning-outline" size={11} color="#EF4444" />
                                <Text style={[FONTS.uiBodyBold, { fontSize: 11, color: "#B91C1C", marginLeft: 3 }]}>
                                  {alg}
                                </Text>
                              </View>
                            ))}
                          </View>
                        )}

                        {(aiData.visualAnalysis.nutrition_facts || aiData.visualAnalysis.label_analysis?.nutrition) && (
                          <View style={styles.nutritionGrid}>
                            {Object.entries(aiData.visualAnalysis.nutrition_facts || aiData.visualAnalysis.label_analysis?.nutrition || {}).map(([nutKey, nutVal]) => (
                              <View key={nutKey} style={[styles.nutItem, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}>
                                <Text style={[FONTS.mono, { fontSize: 10, color: themeColors.inkFaint, textTransform: "capitalize" }]}>
                                  {nutKey}
                                </Text>
                                <Text style={[FONTS.monoBold, { fontSize: 13, color: themeColors.ink, marginTop: 2 }]}>
                                  {nutVal}
                                </Text>
                              </View>
                            ))}
                          </View>
                        )}
                      </View>
                    )}

                    {/* Screenshot Intelligence Verdict */}
                    {(aiData.visualAnalysis.screenshot_intelligence || (aiData.visualAnalysis.buyer_verdict && (aiData.visualAnalysis.mode === "screenshot" || aiData.visualAnalysis.mode === "screenshot_check"))) && (
                      <View style={[styles.screenshotBox, { borderColor: themeColors.line, backgroundColor: themeColors.card }]}>
                        <View style={styles.sectionTitleRow}>
                          <Ionicons name="phone-portrait-outline" size={14} color={themeColors.primary} />
                          <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.primary, marginLeft: 6 }]}>
                            SCREENSHOT ASSESSMENT
                          </Text>
                        </View>
                        <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.ink, marginTop: 4 }]}>
                          Verdict: {aiData.visualAnalysis.buyer_verdict || aiData.visualAnalysis.screenshot_intelligence?.buyer_verdict || "Evaluated"}
                        </Text>
                        <Text style={[FONTS.uiBody, { fontSize: 12, color: themeColors.inkSoft, marginTop: 2 }]}>
                          Evaluation: {aiData.visualAnalysis.verdict_explanation || aiData.visualAnalysis.screenshot_intelligence?.price_evaluation || "Fair market value"}
                        </Text>
                      </View>
                    )}

                    {/* Potential Alternatives Comparison Section */}
                    {((aiData.visualAnalysis.alternative_products && aiData.visualAnalysis.alternative_products.length > 0) || (aiData.visualAnalysis.alternatives && aiData.visualAnalysis.alternatives.length > 0)) && (
                      <View style={styles.alternativesWrap}>
                        <View style={styles.sectionTitleRow}>
                          <Ionicons name="git-compare-outline" size={14} color={themeColors.primary} />
                          <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.primary, marginLeft: 6, letterSpacing: 0.5 }]}>
                            POTENTIAL ALTERNATIVES
                          </Text>
                        </View>

                        <View style={styles.altCardsRow}>
                          {(aiData.visualAnalysis.alternative_products || aiData.visualAnalysis.alternatives).map((alt, altIdx) => (
                            <TouchableOpacity
                              key={altIdx}
                              style={[styles.altCard, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}
                              onPress={() => openLiveProductComparison(alt.name)}
                              activeOpacity={0.8}
                            >
                              <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.ink }]} numberOfLines={1}>
                                {alt.name}
                              </Text>
                              {(alt.benchmark_price > 0 || alt.price > 0) && (
                                <Text style={[FONTS.monoBold, { fontSize: 12, color: themeColors.coriander || "#059669", marginTop: 2 }]}>
                                  ₹{(alt.benchmark_price || alt.price).toLocaleString("en-IN")}
                                </Text>
                              )}
                              <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkSoft, marginTop: 4 }]} numberOfLines={2}>
                                {alt.differentiator || alt.brand || "Alternative option"}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>

                        <TouchableOpacity
                          style={[styles.compareAllBtn, { backgroundColor: themeColors.primary }]}
                          onPress={() => {
                            const altList = aiData.visualAnalysis.alternative_products || aiData.visualAnalysis.alternatives || [];
                            const allNames = [
                              aiData.visualAnalysis.identified_product?.name,
                              ...altList.map((a) => a.name),
                            ].filter(Boolean);
                            openLiveProductComparison(allNames.join(" vs "));
                          }}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="swap-horizontal" size={15} color="#FFFFFF" />
                          <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: "#FFFFFF", marginLeft: 6 }]}>
                            Compare Identified Model vs Alternatives
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}

                {/* ── Verified Product Intelligence Carousel ── */}
                {aiData.verifiedProducts && aiData.verifiedProducts.length > 0 && (
                  <View style={styles.verifiedSection}>
                    <View style={styles.sectionTitleRow}>
                      <Ionicons name="shield-checkmark" size={14} color="#10B981" />
                      <Text style={[FONTS.monoBold, { fontSize: 11, color: "#10B981", marginLeft: 6, letterSpacing: 0.5 }]}>
                        VERIFIED SPECIFICATION CARDS ({aiData.verifiedProducts.length})
                      </Text>
                    </View>

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.verifiedScroll}>
                      {aiData.verifiedProducts.map((p, pIdx) => (
                        <View
                          key={p.id || pIdx}
                          style={[styles.verifiedCard, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}
                        >
                          <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.primary, textTransform: "uppercase" }]}>
                            {p.brand} · {p.category}
                          </Text>
                          <Text style={[FONTS.uiBodyBold, { fontSize: 14, color: themeColors.ink, marginTop: 4 }]} numberOfLines={2}>
                            {p.name}
                          </Text>
                          {p.benchmark_price > 0 && (
                            <Text style={[FONTS.monoBold, { fontSize: 14, color: themeColors.coriander || "#059669", marginTop: 4 }]}>
                              ₹{p.benchmark_price.toLocaleString("en-IN")} Benchmark
                            </Text>
                          )}
                          {p.overview ? (
                            <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkSoft, marginTop: 4 }]} numberOfLines={2}>
                              {p.overview}
                            </Text>
                          ) : null}

                          <TouchableOpacity
                            style={[styles.viewDossierBtn, { borderColor: themeColors.line, backgroundColor: themeColors.card }]}
                            onPress={() => openLiveProductComparison(p.name)}
                          >
                            <Ionicons name="document-text-outline" size={12} color={themeColors.primary} />
                            <Text style={[FONTS.uiBodyBold, { fontSize: 11, color: themeColors.primary, marginLeft: 4 }]}>
                              Inspect Specs
                            </Text>
                          </TouchableOpacity>

                          <WhereToBuy
                            product={p}
                            compact
                            maxItems={3}
                            onOpenUrl={(url, title) => navigation.navigate("InAppBrowser", { url, title })}
                          />
                        </View>
                      ))}
                    </ScrollView>

                    {(() => {
                      const classifyCostCategory = (prod) => {
                        const catStr = `${prod.category || ""} ${prod.name || ""}`.toLowerCase();
                        if (/\bac\b|air conditioner|split ac|inverter ac/i.test(catStr)) {
                          return COST_CATEGORIES.AIR_CONDITIONER;
                        }
                        if (/smartphone|iphone|galaxy|pixel|oneplus|phone/i.test(catStr)) {
                          return COST_CATEGORIES.SMARTPHONE;
                        }
                        return null;
                      };

                      const allTyped = (aiData.verifiedProducts || [])
                        .map((prod) => ({ prod, cat: classifyCostCategory(prod) }))
                        .filter((item) => item.cat && Number(item.prod.benchmark_price) > 0);
                      if (allTyped.length === 0) return null;

                      // Strictly prevent cross-category mixing (never combine ACs and smartphones in one TrueCostCard)
                      const costCat = allTyped[0].cat;
                      const costEligible = allTyped
                        .filter((item) => item.cat === costCat)
                        .map((item) => item.prod);

                      const extractVerifiedAnnualKwh = (prod) => {
                        if (Number(prod.annual_kwh) > 0) {
                          return Number(prod.annual_kwh);
                        }
                        const hasProdSource = Array.isArray(prod.source_links) && prod.source_links.length > 0;
                        const specs = Array.isArray(prod.specifications) ? prod.specifications : [];
                        for (const s of specs) {
                          const hasSpecSource = Boolean(s.evidence_url || hasProdSource);
                          if (!hasSpecSource) continue;
                          const feat = String(s.feature || "").toLowerCase();
                          const val = String(s.value || "");
                          // Require explicit annual unit (kWh/yr, kWh per year, etc.) or explicit annual energy feature
                          const explicitAnnual = val.match(/(\d{3,4}(?:\.\d+)?)\s*(?:kwh|units)\s*(?:\/|\s*per\s*)\s*(?:yr|year|annum)\b/i);
                          if (explicitAnnual && Number(explicitAnnual[1]) > 0) {
                            return Number(explicitAnnual[1]);
                          }
                          if (/annual\s*(?:energy|electricity|power|consumption)|yearly\s*(?:energy|consumption)/i.test(feat)) {
                            const m = val.match(/(\d{3,4}(?:\.\d+)?)\s*(?:kwh|units)\b/i);
                            if (m && Number(m[1]) > 0) {
                              return Number(m[1]);
                            }
                          }
                        }
                        return 0; // Never fabricate kWh from star rating or unverified non-annual numbers
                      };

                      const regionalTariff = LocationService.getRegionalTariff?.()?.rate || 8;
                      const mappedInputs = costEligible.slice(0, 4).map((prod) => ({
                        id: prod.id,
                        name: prod.name,
                        brand: prod.brand,
                        purchase_price: Number(prod.benchmark_price) || 0,
                        ...(costCat === COST_CATEGORIES.AIR_CONDITIONER
                          ? { annual_kwh: extractVerifiedAnnualKwh(prod) }
                          : {}),
                      }));
                      const calc = calculateTrueCostLocal({
                        category: costCat,
                        ownership_years: costCat === COST_CATEGORIES.AIR_CONDITIONER ? 5 : 4,
                        electricity_rate_per_kwh: regionalTariff,
                        products: mappedInputs,
                      });
                      return (
                        <View style={{ marginTop: 12 }}>
                          <TrueCostCard calculation={calc} />
                          <TouchableOpacity
                            style={[
                              styles.viewDossierBtn,
                              {
                                marginTop: 8,
                                borderColor: themeColors.line,
                                backgroundColor: themeColors.card,
                                alignSelf: "flex-start",
                                paddingHorizontal: 12,
                              },
                            ]}
                            onPress={() =>
                              navigation.navigate("TrueCost", {
                                category: costCat,
                                products: mappedInputs,
                              })
                            }
                          >
                            <Ionicons name="options-outline" size={13} color={themeColors.primary} />
                            <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.primary, marginLeft: 6 }]}>
                              Adjust usage, tariff & resale assumptions →
                            </Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })()}
                  </View>
                )}

                {/* Follow-up Questions */}
                {aiData.followUps && aiData.followUps.length > 0 && (
                  <View style={styles.followUpsWrap}>
                    <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.inkSoft, letterSpacing: 0.5, marginBottom: 8 }]}>
                      EXPLORE NEXT
                    </Text>
                    <View style={styles.followUpButtonsRow}>
                      {aiData.followUps.map((question, qIdx) => (
                        <TouchableOpacity
                          key={qIdx}
                          style={[styles.followUpChip, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}
                          onPress={() => handleSend(question)}
                        >
                          <Ionicons name="arrow-forward" size={12} color={themeColors.primary} />
                          <Text style={[FONTS.uiBody, { fontSize: 12, color: themeColors.ink, marginLeft: 6 }]}>
                            {question}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            </View>
          );
        })}

        {/* ── Live Streaming Bubble (token-by-token output) ── */}
        {isStreaming && (
          <View style={styles.aiMessageContainer}>
            <View style={styles.aiHeaderRow}>
              <View style={[styles.aiBadge, { backgroundColor: themeColors.primary }]}>
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>
              <Text style={[FONTS.uiBodyBold, { fontSize: 14, color: themeColors.ink, marginLeft: 8 }]}>
                CompareZ Intelligence
              </Text>
              <View style={[styles.streamingPill, { backgroundColor: `${themeColors.primary}18`, borderColor: `${themeColors.primary}30` }]}>
                <View style={[styles.streamingDot, { backgroundColor: themeColors.primary }]} />
                <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.primary, marginLeft: 5 }]}>
                  WRITING
                </Text>
              </View>
            </View>
            <View style={[styles.aiCard, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
              {streamingText ? (
                <MarkdownRenderer
                  content={streamingText}
                  sources={currentSources}
                  isStreaming={true}
                  onCitationPress={(citeNum) => {
                    const src = currentSources.find((s, sIdx) => (s.number || s.id || sIdx + 1) === citeNum);
                    if (src && src.url) openSourceUrl(src.url);
                  }}
                />
              ) : (
                <View style={styles.streamingPlaceholder}>
                  <View style={[styles.shimmerLine, { width: "90%", backgroundColor: themeColors.line }]} />
                  <View style={[styles.shimmerLine, { width: "75%", backgroundColor: themeColors.line, marginTop: 10 }]} />
                  <View style={[styles.shimmerLine, { width: "60%", backgroundColor: themeColors.line, marginTop: 10 }]} />
                </View>
              )}
            </View>
          </View>
        )}

        {/* ── Active Research Stepper (shows only while awaiting first tokens) ── */}
        {loading && !isStreaming && (
          <View style={[styles.loadingContainer, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
            <View style={styles.loadingHeader}>
              <ActivityIndicator size="small" color={themeColors.primary} />
              <Text style={[FONTS.uiBodyBold, { fontSize: 14, color: themeColors.ink, marginLeft: 10 }]}>
                Researching with Real-Time Intelligence...
              </Text>
            </View>

            {/* Stepper indicator */}
            <View style={styles.stepsList}>
              {RESEARCH_STEPS.map((step) => {
                const isDone = activeStep > step.id;
                const isCurrent = activeStep === step.id;

                return (
                  <View key={step.id} style={styles.stepItemRow}>
                    <View
                      style={[
                        styles.stepCircle,
                        {
                          backgroundColor: isDone
                            ? themeColors.primary
                            : isCurrent
                              ? `${themeColors.primary}20`
                              : themeColors.paper,
                          borderColor: isCurrent ? themeColors.primary : themeColors.line,
                          borderWidth: isCurrent ? 2 : 1,
                        },
                      ]}
                    >
                      {isDone ? (
                        <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                      ) : (
                        <Ionicons
                          name={step.icon}
                          size={11}
                          color={isCurrent ? themeColors.primary : themeColors.inkFaint}
                        />
                      )}
                    </View>

                    <Text
                      style={[
                        FONTS.uiBody,
                        {
                          fontSize: 12,
                          color: isCurrent ? themeColors.ink : themeColors.inkFaint,
                          fontWeight: isCurrent ? "600" : "400",
                          marginLeft: 10,
                          flex: 1,
                        },
                      ]}
                    >
                      {step.label}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>

      {/* ── Bottom Input Bar ── */}
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
        <View style={[styles.inputBar, { backgroundColor: themeColors.card, borderTopColor: themeColors.line }]}>
          <View style={[styles.inputBox, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}>
            <Ionicons name="search" size={18} color={themeColors.inkFaint} style={{ marginLeft: 12 }} />
            <TextInput
              style={[styles.textInput, { color: themeColors.ink }]}
              placeholder="Ask, research or compare anything..."
              placeholderTextColor={themeColors.inkFaint}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => handleSend(query)}
              returnKeyType="send"
              editable={!loading}
            />
            <TouchableOpacity
              style={{ paddingHorizontal: 6 }}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setVisualModalVisible(true);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="camera-outline" size={20} color={themeColors.primary} />
            </TouchableOpacity>
            {query.trim().length > 0 && (
              <TouchableOpacity
                style={styles.clearBtn}
                onPress={() => setQuery("")}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={16} color={themeColors.inkFaint} />
              </TouchableOpacity>
            )}
          </View>

          {/* Send or Stop Generation Button */}
          {loading ? (
            <TouchableOpacity
              style={[styles.sendButton, { backgroundColor: themeColors.tomato || "#EF4444" }]}
              onPress={handleStop}
              activeOpacity={0.8}
            >
              <Ionicons name="stop" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[
                styles.sendButton,
                {
                  backgroundColor: query.trim() ? themeColors.primary : `${themeColors.primary}40`,
                },
              ]}
              onPress={() => handleSend(query)}
              disabled={!query.trim()}
              activeOpacity={0.8}
            >
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* ── Conversation History Modal ── */}
      <Modal
        visible={showHistoryModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowHistoryModal(false)}
      >
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: themeColors.paper }]}>
          <View style={[styles.modalHeader, { borderBottomColor: themeColors.line }]}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Ionicons name="chatbubbles-outline" size={20} color={themeColors.primary} />
              <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink, marginLeft: 8 }]}>
                Chat History
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <TouchableOpacity
                style={[styles.modalNewBtn, { backgroundColor: themeColors.primary }]}
                onPress={() => {
                  handleNewChat();
                  setShowHistoryModal(false);
                }}
              >
                <Ionicons name="add" size={16} color="#FFFFFF" />
                <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: "#FFFFFF", marginLeft: 4 }]}>
                  New Chat
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { marginLeft: 12 }]}
                onPress={() => setShowHistoryModal(false)}
              >
                <Ionicons name="close" size={20} color={themeColors.ink} />
              </TouchableOpacity>
            </View>
          </View>

          <FlatList
            data={historyConversations}
            keyExtractor={(item, index) => String(item.id || index)}
            contentContainerStyle={{ padding: 16 }}
            ListEmptyComponent={
              <View style={styles.modalEmpty}>
                <Ionicons name="chatbubbles-outline" size={36} color={themeColors.inkFaint} />
                <Text style={[FONTS.uiBodyBold, { fontSize: 15, color: themeColors.ink, marginTop: 10 }]}>
                  No past conversations
                </Text>
                <Text style={[FONTS.uiBody, { fontSize: 12, color: themeColors.inkSoft, marginTop: 4, textAlign: "center" }]}>
                  Past AI conversations and research turns will be listed here.
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.historyModalItem, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}
                onPress={() => resumeConversation(item.id)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[FONTS.uiBodyBold, { fontSize: 14, color: themeColors.ink }]} numberOfLines={1}>
                    {item.title || "Research Conversation"}
                  </Text>
                  <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkFaint, marginTop: 4 }]}>
                    {new Date(item.updated_at || item.created_at || Date.now()).toLocaleDateString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.historyDeleteBtn}
                  onPress={async () => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    await ConversationService.deleteConversation(item.id);
                    setHistoryConversations((prev) => prev.filter((c) => String(c.id) !== String(item.id)));
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="trash-outline" size={16} color={themeColors.inkFaint} />
                </TouchableOpacity>
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>

      {/* ── Visual Shopping Intelligence Modal ── */}
      <VisualShoppingModal
        visible={visualModalVisible}
        onClose={() => setVisualModalVisible(false)}
        onSelectVisualTask={(task) => handleSend(task.query, { visualContext: task })}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    marginTop: 10,
  },
  container: {
    flex: 1,
  },
  headerButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modesBar: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  modePill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 24,
  },
  emptyWelcome: {
    alignItems: "center",
    paddingTop: 30,
    paddingBottom: 20,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  starterGrid: {
    width: "100%",
    marginTop: 24,
    gap: 10,
  },
  starterCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  userMessageRow: {
    alignItems: "flex-end",
    marginBottom: 16,
  },
  userBubble: {
    maxWidth: "85%",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderBottomRightRadius: 4,
  },
  userFooterRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.15)",
    marginLeft: 12,
  },
  aiMessageContainer: {
    marginBottom: 20,
  },
  aiHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  aiBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  aiActionsRight: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: "auto",
  },
  iconAction: {
    padding: 4,
  },
  aiCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  takeawaysBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  takeawayRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 6,
  },
  sourcesSection: {
    marginTop: 16,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  sourcesScroll: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
  },
  sourceCard: {
    width: 170,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginRight: 10,
  },
  sourceCardTop: {
    flexDirection: "row",
    alignItems: "center",
  },
  citationNumberBadge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  comparisonSection: {
    marginTop: 18,
  },
  comparisonCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
  },
  productHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  bestPriceTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginLeft: 8,
  },
  platformGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  platformItem: {
    flex: 1,
    minWidth: "45%",
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  platformBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  platformColorDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  buyBtn: {
    marginTop: 8,
    paddingVertical: 4,
    borderRadius: 6,
    alignItems: "center",
  },
  fullScanBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  followUpsWrap: {
    marginTop: 16,
  },
  followUpButtonsRow: {
    gap: 8,
  },
  followUpChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  loadingContainer: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 8,
  },
  loadingHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  stepsList: {
    marginTop: 14,
    gap: 10,
  },
  stepItemRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  stepCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  inputBox: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  textInput: {
    flex: 1,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  clearBtn: {
    padding: 8,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  // ── Streaming bubble styles ──────────────────────────────────────────────
  streamingPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    marginLeft: 8,
  },
  streamingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  streamingPlaceholder: {
    paddingVertical: 4,
  },
  shimmerLine: {
    height: 14,
    borderRadius: 7,
    opacity: 0.4,
  },
  // ── Conversation History Modal styles ────────────────────────────────────
  modalContainer: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  modalNewBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalEmpty: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 50,
    paddingHorizontal: 20,
  },
  historyModalItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  historyDeleteBtn: {
    padding: 8,
    marginLeft: 8,
  },
  // ── User image thumbnail styles ──────────────────────────────────────────
  userImageThumbWrap: {
    marginBottom: 8,
    borderRadius: 10,
    overflow: "hidden",
    position: "relative",
  },
  userImageThumb: {
    width: 180,
    height: 120,
    borderRadius: 10,
  },
  userImageBadge: {
    position: "absolute",
    bottom: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  // ── Visual Shopping Intelligence Card styles ─────────────────────────────
  visualCard: {
    marginTop: 16,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  visualHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  visualBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  visualTag: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  confidencePill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  benchmarkPriceTag: {
    alignItems: "flex-end",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    marginLeft: 8,
  },
  uncertaintyAlert: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderColor: "rgba(245, 158, 11, 0.35)",
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
  },
  uncertaintyText: {
    fontSize: 12,
    color: "#B45309",
    marginLeft: 8,
    flex: 1,
    lineHeight: 18,
  },
  specsTable: {
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  specRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  labelSection: {
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  allergenChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEE2E2",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  nutritionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 6,
  },
  nutItem: {
    flex: 1,
    minWidth: "22%",
    padding: 6,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
  },
  screenshotBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  alternativesWrap: {
    marginTop: 14,
  },
  altCardsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  altCard: {
    flex: 1,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  compareAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
    paddingVertical: 9,
    borderRadius: 10,
  },
  // ── Verified Product Intelligence styles ──────────────────────────────────
  verifiedSection: {
    marginTop: 16,
  },
  verifiedScroll: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  verifiedCard: {
    width: 200,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginRight: 10,
  },
  viewDossierBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  limitationNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 10,
    marginBottom: 6,
  },
});

export default AIResearchScreen;
