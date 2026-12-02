import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useContext,
  useMemo,
} from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Animated,
  ActivityIndicator,
  ScrollView,
  Platform,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "../components/Icon";
import SearchBar from "../components/SearchBar";
import WhereToBuy from "../components/WhereToBuy";
import { COLORS, SPACING, RADIUS, FONTS, SHADOWS } from "../config/theme";
import { useTheme } from "../context/ThemeContext";
import * as Haptics from "expo-haptics";
import api from "../config/api";
import GroqService from "../services/GroqService";
import ProductIntelligenceService from "../services/ProductIntelligenceService";
import { parseBudgetIntelligence } from "../services/BudgetIntelligenceService";
import { useAudioRecorder, AudioModule, RecordingPresets } from "expo-audio";

// Categories for universal product discovery

const CATEGORIES = [
  "All",
  "Smartphones",
  "Audio",
  "Groceries & Nutrition",
  "Laptops & Computing",
  "Home Appliances",
];

const SUGGESTIONS = [
  { name: "Best headphones for travelling", emoji: "🎧", bg: "rgba(128, 185, 24, 0.15)" },
  { name: "iPhone 16 vs Galaxy S25", emoji: "📱", bg: "rgba(78, 168, 222, 0.15)" },
  { name: "Sony WH-1000XM5 vs Bose QC Ultra", emoji: "✈️", bg: "rgba(99, 102, 241, 0.15)" },
  { name: "MacBook Air M3", emoji: "💻", bg: "rgba(99, 102, 241, 0.15)" },
  { name: "Cold-Pressed Oil vs Refined Oil", emoji: "🫒", bg: "rgba(255, 176, 32, 0.15)" },
  { name: "Tata Punch EV vs Nexon EV", emoji: "⚡", bg: "rgba(224, 122, 95, 0.15)" },
  { name: "Philips Air Fryer XL", emoji: "🍳", bg: "rgba(244, 162, 97, 0.15)" },
];

const SearchScreen = ({ navigation, route }) => {
  const { themeColors, isDark } = useTheme();
  const incomingParamQuery = (route?.params?.query || route?.params?.initialQuery || "").trim();
  const [query, setQuery] = useState(incomingParamQuery);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState([]);
  const [activeComparison, setActiveComparison] = useState(null);
  const [hasSearched, setHasSearched] = useState(Boolean(incomingParamQuery));
  const [selectedForCompare, setSelectedForCompare] = useState([]);

  // Audio recording & voice search state
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("");

  const searchAnimation = useRef(new Animated.Value(0)).current;

  const toggleSelectCompare = (productId) => {
    Haptics.selectionAsync();
    setSelectedForCompare((prev) => {
      if (prev.includes(productId)) {
        return prev.filter((id) => id !== productId);
      }
      if (prev.length >= 4) {
        alert("You can compare up to 4 products at once.");
        return prev;
      }
      return [...prev, productId];
    });
  };

  // Parse comparison intent from user query (e.g. "iPhone 16 vs Galaxy S25" or fused "iphone 15vs iphone 18pro")
  const parseComparisonQuery = useCallback((q) => {
    const clean = (q || "")
      .trim()
      .replace(/\b(\d+[a-z]*|[a-z]+\d+[a-z]*|pro|max|ultra|plus|air|mini)vs\.?(?=\s+|\b|[a-z0-9])/gi, "$1 vs ")
      .replace(/(?<=\s+|\b)vs\.?(\d+[a-z]*|(?:iphone|ipad|macbook|galaxy|pixel|oneplus|redmi|realme|xiaomi|sony|bose|s\d+|m\d+|xm\d+)[a-z0-9]*)\b/gi, " vs $1")
      .replace(/\s+/g, " ")
      .trim();
    const lower = clean.toLowerCase();
    let termA = "";
    let termB = "";

    if (/\s+vs\.?\s+/i.test(clean)) {
      const parts = clean.split(/\s+vs\.?\s+/i);
      termA = parts[0]?.trim();
      termB = parts[1]?.trim();
    } else if (lower.includes(" versus ")) {
      const parts = clean.split(/ versus /i);
      termA = parts[0]?.trim();
      termB = parts[1]?.trim();
    } else if (lower.startsWith("compare ")) {
      const rest = clean.slice(8).trim();
      if (rest.toLowerCase().includes(" and ")) {
        const parts = rest.split(/ and /i);
        termA = parts[0]?.trim();
        termB = parts[1]?.trim();
      } else if (rest.toLowerCase().includes(" with ")) {
        const parts = rest.split(/ with /i);
        termA = parts[0]?.trim();
        termB = parts[1]?.trim();
      }
    }
    return { isComparison: Boolean(termA && termB), termA, termB };
  }, []);

  const handleSearch = useCallback(
    async (searchTerm) => {
      const q = (searchTerm || query).trim();
      setLoading(true);
      setHasSearched(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      const compIntent = parseComparisonQuery(q);
      const { cleanQuery, budgetMin, budgetMax, detectedCategory } = parseBudgetIntelligence(q);
      const targetCategory = selectedCategory !== "All" ? selectedCategory : (detectedCategory || undefined);

      try {
        if (compIntent.isComparison) {
          // Discover products for both terms in parallel with budget constraint
          const [prodsA, prodsB] = await Promise.all([
            ProductIntelligenceService.discoverProducts({ query: compIntent.termA, budget_min: budgetMin, budget_max: budgetMax }),
            ProductIntelligenceService.discoverProducts({ query: compIntent.termB, budget_min: budgetMin, budget_max: budgetMax }),
          ]);
          const combined = [];
          if (prodsA && prodsA[0]) combined.push(prodsA[0]);
          if (prodsB && prodsB[0] && (!combined[0] || combined[0].id !== prodsB[0].id)) {
            combined.push(prodsB[0]);
          }

          if (combined.length >= 2) {
            const matrix = await ProductIntelligenceService.compareProducts(
              combined.map((p) => p.id),
              combined
            );
            setActiveComparison(matrix);
            setResults(combined);
          } else {
            setActiveComparison(null);
            const prods = await ProductIntelligenceService.discoverProducts({
              query: cleanQuery || q,
              category: targetCategory,
              budget_min: budgetMin,
              budget_max: budgetMax,
            });
            setResults(prods || []);
          }
        } else {
          setActiveComparison(null);
          const prods = await ProductIntelligenceService.discoverProducts({
            query: cleanQuery || q,
            category: targetCategory,
            budget_min: budgetMin,
            budget_max: budgetMax,
          });
          setResults(prods || []);
        }
      } catch (err) {
        console.log("[SearchScreen] Discovery error:", err?.message);
        setResults([]);
        setActiveComparison(null);
      } finally {
        setLoading(false);
      }

      Animated.timing(searchAnimation, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start();
    },
    [query, parseComparisonQuery, selectedCategory, searchAnimation],
  );

  // Run search immediately when navigated to with { query } or { initialQuery },
  // or load category catalog when browsing without a search query.
  useEffect(() => {
    if (incomingParamQuery) {
      setQuery(incomingParamQuery);
      handleSearch(incomingParamQuery);
      return;
    }

    let isMounted = true;
    (async () => {
      setLoading(true);
      try {
        const prods = await ProductIntelligenceService.discoverProducts({
          query: query || undefined,
          category: selectedCategory === "All" ? undefined : selectedCategory,
        });
        if (isMounted) {
          setResults(prods || []);
        }
      } catch {} finally {
        if (isMounted) setLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [incomingParamQuery, selectedCategory]);

  const startRecording = async () => {
    try {
      const status = await AudioModule.requestRecordingPermissionsAsync();
      if (!status.granted) {
        alert("Microphone permission is required for voice research.");
        return;
      }
      setIsRecording(true);
      setVoiceStatus("recording");
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      await audioRecorder.prepareToRecordAsync();
      await audioRecorder.record();
    } catch (e) {
      console.log("[Voice] Start error:", e.message);
      setIsRecording(false);
      setVoiceStatus("");
    }
  };

  const stopRecording = async () => {
    try {
      if (!audioRecorder.isRecording) return;
      setIsRecording(false);
      setVoiceStatus("transcribing");
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      await audioRecorder.stop();
      const uri = audioRecorder.uri;
      const transcript = await GroqService.transcribeAudio(uri);
      const cleaned = transcript?.trim();
      if (cleaned) {
        setQuery(cleaned);
        setVoiceStatus("");
        handleSearch(cleaned);
      } else {
        setVoiceStatus("");
      }
    } catch (e) {
      console.log("[Voice] Transcribe error:", e.message);
      setVoiceStatus("");
    }
  };

  const handleMicPress = () => {
    if (isRecording) stopRecording();
    else startRecording();
  };

  // Render Product Spec Comparison Card dynamically from compareProducts matrix
  const renderComparisonCard = () => {
    if (!activeComparison) return null;

    const compTitle =
      activeComparison.title ||
      (activeComparison.products?.map((p) => p.name).join(" vs ") || "Product Comparison");
    const prods = activeComparison.products || (
      activeComparison.productA && activeComparison.productB
        ? [activeComparison.productA, activeComparison.productB]
        : []
    );

    return (
      <View
        style={[
          styles.comparisonCard,
          {
            backgroundColor: themeColors.card,
            borderColor: themeColors.border,
          },
        ]}
      >
        <View style={styles.comparisonHeader}>
          <View style={styles.compBadge}>
            <Ionicons name="git-compare-outline" size={14} color="#6366F1" />
            <Text style={styles.compBadgeText}>AI Product Comparison</Text>
          </View>
          <Text style={[styles.compTitle, { color: themeColors.textPrimary }]}>
            {compTitle}
          </Text>
        </View>

        {/* Head-to-Head Table */}
        <View style={[styles.tableContainer, { borderColor: themeColors.border }]}>
          <View
            style={[
              styles.tableRow,
              styles.tableHeaderRow,
              { backgroundColor: isDark ? "rgba(255,255,255,0.04)" : "#F8FAFC" },
            ]}
          >
            <Text style={[styles.tableCellHeader, styles.featureCol, { color: themeColors.textSecondary }]}>
              Feature
            </Text>
            {prods.map((p, idx) => (
              <Text
                key={p.id || idx}
                numberOfLines={1}
                style={[styles.tableCellHeader, styles.prodCol, { color: themeColors.textPrimary }]}
              >
                {p.name}
              </Text>
            ))}
          </View>

          {/* Dynamic Attributes from Matrix */}
          {Array.isArray(activeComparison.attributes) && activeComparison.attributes.length > 0 ? (
            activeComparison.attributes.map((attr, idx) => (
              <View
                key={idx}
                style={[
                  styles.tableRow,
                  {
                    borderBottomColor: themeColors.border,
                    backgroundColor:
                      idx % 2 === 0
                        ? "transparent"
                        : isDark
                          ? "rgba(255,255,255,0.02)"
                          : "rgba(0,0,0,0.015)",
                  },
                ]}
              >
                <Text style={[styles.tableCellFeature, styles.featureCol, { color: themeColors.textSecondary }]}>
                  {attr.feature}
                </Text>
                {prods.map((p, pIdx) => (
                  <Text
                    key={p.id || pIdx}
                    style={[
                      styles.tableCellVal,
                      styles.prodCol,
                      {
                        color:
                          attr.feature?.toLowerCase().includes("price")
                            ? "#F59E0B"
                            : themeColors.textPrimary,
                      },
                    ]}
                  >
                    {attr.values?.[p.id] || "—"}
                  </Text>
                ))}
              </View>
            ))
          ) : Array.isArray(activeComparison.specs) ? (
            activeComparison.specs.map((row, idx) => (
              <View
                key={idx}
                style={[
                  styles.tableRow,
                  {
                    borderBottomColor: themeColors.border,
                    backgroundColor:
                      idx % 2 === 0
                        ? "transparent"
                        : isDark
                          ? "rgba(255,255,255,0.02)"
                          : "rgba(0,0,0,0.015)",
                  },
                ]}
              >
                <Text style={[styles.tableCellFeature, styles.featureCol, { color: themeColors.textSecondary }]}>
                  {row.feature}
                </Text>
                <Text style={[styles.tableCellVal, styles.prodCol, { color: themeColors.textPrimary }]}>
                  {row.a}
                </Text>
                <Text style={[styles.tableCellVal, styles.prodCol, { color: themeColors.textPrimary }]}>
                  {row.b}
                </Text>
              </View>
            ))
          ) : null}
        </View>

        {/* AI Recommendation / Verdict */}
        <View
          style={[
            styles.recommendationBox,
            {
              backgroundColor: isDark ? "rgba(99, 102, 241, 0.12)" : "#EEF2FF",
              borderColor: "rgba(99, 102, 241, 0.3)",
            },
          ]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
            <Ionicons name="sparkles" size={16} color="#6366F1" />
            <Text style={styles.recommendationTitle}>AI Evaluation Verdict</Text>
          </View>
          <Text style={[styles.recommendationText, { color: themeColors.textPrimary }]}>
            {activeComparison.verdict || activeComparison.recommendation}
          </Text>
        </View>

        {/* Deep Dive Action */}
        <TouchableOpacity
          style={styles.deepDiveButton}
          activeOpacity={0.85}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            navigation.navigate("AIResearch", {
              initialQuery: `Compare specifications and trade-offs for ${compTitle}`,
            });
          }}
        >
          <Text style={styles.deepDiveText}>Ask AI Copilot for Full Specs Deep-Dive</Text>
          <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    );
  };

  // Render individual product discovery item
  const renderProductItem = ({ item }) => {
    const isSelected = selectedForCompare.includes(item.id);
    const price = item.benchmark_price || item.benchmarkPrice || item.price || 0;
    const specsDisplay = Array.isArray(item.specifications)
      ? item.specifications.slice(0, 3).map((s) => `${s.feature}: ${s.value}`).join(" · ")
      : item.specs || item.overview;

    return (
      <TouchableOpacity
        style={[
          styles.productCard,
          {
            backgroundColor: themeColors.card,
            borderColor: isSelected ? themeColors.primary : themeColors.border,
            borderWidth: isSelected ? 1.5 : 1,
          },
        ]}
        activeOpacity={0.9}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          navigation.navigate("ProductIntelligence", {
            product: item,
            productId: item.id,
          });
        }}
      >
        <Image
          source={{ uri: item.image_url }}
          style={styles.productImage}
          contentFit="cover"
          transition={200}
        />
        <View style={styles.productInfo}>
          <View style={styles.brandRow}>
            <Text style={[styles.brandText, { color: themeColors.textSecondary }]}>
              {item.brand}
            </Text>
            <TouchableOpacity
              onPress={() => toggleSelectCompare(item.id)}
              style={[
                styles.selectCompareBtn,
                {
                  backgroundColor: isSelected ? `${themeColors.primary}20` : "transparent",
                  borderColor: isSelected ? themeColors.primary : themeColors.border,
                },
              ]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons
                name={isSelected ? "checkbox" : "square-outline"}
                size={14}
                color={isSelected ? themeColors.primary : themeColors.textTertiary}
              />
              <Text
                style={[
                  styles.selectCompareText,
                  { color: isSelected ? themeColors.primary : themeColors.textTertiary },
                ]}
              >
                {isSelected ? "Comparing" : "Compare"}
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.productName, { color: themeColors.textPrimary }]} numberOfLines={2}>
            {item.name}
          </Text>

          <Text style={[styles.productSpecs, { color: themeColors.textSecondary }]} numberOfLines={2}>
            {specsDisplay}
          </Text>

          <View style={styles.pricingRow}>
            <View>
              <Text style={[styles.priceText, { color: themeColors.textPrimary }]}>
                {price > 0 ? `₹${price.toLocaleString("en-IN")}` : "Unverified"}
              </Text>
              <Text style={[styles.mrpText, { color: themeColors.textTertiary }]}>
                {item.price_label || item.priceLabel || "Benchmark Reference"}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.compareBtn, { backgroundColor: `${themeColors.primary}15` }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                navigation.navigate("ProductIntelligence", {
                  product: item,
                  productId: item.id,
                });
              }}
            >
              <Ionicons name="sparkles-outline" size={14} color={themeColors.primary} />
              <Text style={[styles.compareBtnText, { color: themeColors.primary }]}>Details</Text>
            </TouchableOpacity>
          </View>

          {(() => {
            const hasSources = (Array.isArray(item.source_links) && item.source_links.length > 0) ||
              (Array.isArray(item.sourceLinks) && item.sourceLinks.length > 0);
            const isVerified = (item.verification_status || item.verificationStatus || "").toLowerCase().includes("verified") && hasSources;
            const statusText = isVerified
              ? (item.verification_status || item.verificationStatus || "Verified Specifications")
              : (item.verification_status || item.verificationStatus || "Synthesized Market Estimate");
            return (
              <View style={styles.sourceDisclaimer}>
                <Ionicons name={isVerified ? "shield-checkmark-outline" : "information-circle-outline"} size={12} color={isVerified ? "#10B981" : "#D97706"} />
                <Text style={[styles.sourceText, { color: isVerified ? themeColors.textTertiary : "#D97706" }]}>
                  {statusText}
                </Text>
              </View>
            );
          })()}

          <WhereToBuy product={item} compact />
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => {
    if (loading) return null;

    if (!hasSearched) {
      return (
        <View style={styles.emptyContainer}>
          <View style={[styles.emptyIconCircle, { backgroundColor: isDark ? "#1E293B" : "#EEF2FF" }]}>
            <Ionicons name="compass-outline" size={36} color="#6366F1" />
          </View>

          <Text style={[styles.emptyHeading, { color: themeColors.textPrimary }]}>
            Product Discovery & Intelligence
          </Text>
          <Text style={[styles.emptySubtitle, { color: themeColors.textSecondary }]}>
            Search specifications, head-to-head comparisons, and unbiased AI shopping analysis across any product.
          </Text>

          <View style={styles.trendingSection}>
            <Text style={[styles.trendingHeader, { color: themeColors.textSecondary }]}>
              Popular Comparisons & Research
            </Text>
            <View style={styles.chipsContainer}>
              {SUGGESTIONS.map((item, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: themeColors.card,
                      borderColor: themeColors.border,
                    },
                  ]}
                  onPress={() => {
                    setQuery(item.name);
                    handleSearch(item.name);
                  }}
                >
                  <Text style={styles.chipEmoji}>{item.emoji}</Text>
                  <Text style={[styles.chipText, { color: themeColors.textPrimary }]}>
                    {item.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      );
    }

    return (
      <View style={styles.emptyContainer}>
        <Ionicons name="bag-handle-outline" size={40} color={themeColors.primary || "#1F6F54"} />
        <Text style={[styles.emptyHeading, { color: themeColors.textPrimary, marginTop: 10 }]}>
          Shop or research "{query}"
        </Text>
        <Text style={[styles.emptySubtitle, { color: themeColors.textSecondary }]}>
          This model isn't in the local catalog yet. Search verified retailers below or run full AI specification research.
        </Text>
        <TouchableOpacity
          style={styles.deepDiveButton}
          onPress={() => {
            navigation.navigate("AIResearch", {
              initialQuery: query,
            });
          }}
        >
          <Text style={styles.deepDiveText}>Research "{query}" with AI</Text>
          <Ionicons name="sparkles" size={16} color="#FFFFFF" />
        </TouchableOpacity>

        <View style={{ width: "100%", maxWidth: 560, marginTop: 16 }}>
          <WhereToBuy
            query={query}
            category={selectedCategory !== "All" ? selectedCategory : ""}
            surface="shopping_search_empty"
          />
        </View>
      </View>
    );
  };

  const showBackButton = Boolean(
    (navigation?.canGoBack && navigation.canGoBack()) || route?.name === "Search" || incomingParamQuery
  );

  const handleBackPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (navigation?.canGoBack && navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate("MainTabs");
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: themeColors.background }]} edges={["top"]}>
      {/* Search Header */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={styles.titleLeftGroup}>
            {showBackButton && (
              <TouchableOpacity
                onPress={handleBackPress}
                style={[
                  styles.backBtn,
                  { backgroundColor: themeColors.card, borderColor: themeColors.border },
                ]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                testID="searchBackButton"
              >
                <Ionicons name="arrow-back" size={18} color={themeColors.textPrimary} />
              </TouchableOpacity>
            )}
            <Text style={[styles.title, { color: themeColors.textPrimary }]}>Shopping</Text>
          </View>
          <View style={styles.intelBadge}>
            <Ionicons name="shield-checkmark-outline" size={13} color="#10B981" />
            <Text style={styles.intelBadgeText}>Independent Intelligence</Text>
          </View>
        </View>

        <SearchBar
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => handleSearch(query)}
          onClear={() => {
            setQuery("");
            setActiveComparison(null);
            setHasSearched(false);
            ProductIntelligenceService.discoverProducts({
              category: selectedCategory === "All" ? undefined : selectedCategory,
            })
              .then((prods) => setResults(prods || []))
              .catch(() => setResults([]));
          }}
          onMicPress={handleMicPress}
          isRecording={isRecording}
          placeholder="Compare products or ask anything..."
          testID="searchInput"
        />

        {voiceStatus === "recording" && (
          <View style={[styles.voiceBanner, { backgroundColor: "#FEF2F2" }]}>
            <View style={styles.voiceDot} />
            <Text style={styles.voiceBannerText}>Listening to your request...</Text>
          </View>
        )}
      </View>

      {/* Category Pills */}
      <View style={styles.categoryBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
          {CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[
                styles.categoryPill,
                selectedCategory === cat && styles.categoryPillActive,
                {
                  backgroundColor:
                    selectedCategory === cat
                      ? "#6366F1"
                      : isDark
                        ? "rgba(255,255,255,0.06)"
                        : "#F1F5F9",
                },
              ]}
              onPress={() => {
                setSelectedCategory(cat);
                if (query) handleSearch(query);
              }}
            >
              <Text
                style={[
                  styles.categoryText,
                  {
                    color:
                      selectedCategory === cat
                        ? "#FFFFFF"
                        : themeColors.textSecondary,
                  },
                ]}
              >
                {cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Main Results List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#6366F1" />
          <Text style={[styles.loadingText, { color: themeColors.textSecondary }]}>
            Gathering product intelligence & specifications...
          </Text>
        </View>
      ) : (
        <FlatList
          data={results}
          renderItem={renderProductItem}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={renderComparisonCard}
          ListEmptyComponent={renderEmpty}
          testID="resultsList"
        />
      )}

      {/* Floating Multi-Product Compare Action Bar */}
      {selectedForCompare.length >= 2 && (
        <View
          style={[
            styles.floatingCompareBar,
            { backgroundColor: themeColors.card, borderColor: themeColors.primary },
            SHADOWS.md,
          ]}
        >
          <View style={styles.floatingCompareLeft}>
            <Ionicons name="git-compare" size={18} color={themeColors.primary} />
            <Text style={[styles.floatingCompareCount, { color: themeColors.textPrimary }]}>
              {selectedForCompare.length} products selected
            </Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              navigation.navigate("ProductComparison", {
                productIds: selectedForCompare,
                category: selectedCategory === "All" ? undefined : selectedCategory,
              });
            }}
            style={[styles.floatingCompareSubmit, { backgroundColor: themeColors.primary }]}
          >
            <Text style={styles.floatingCompareSubmitText}>Compare Selected</Text>
            <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: SPACING.sm,
  },
  titleLeftGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    ...FONTS.h1,
    fontSize: 26,
    fontWeight: "700",
  },
  intelBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  intelBadgeText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#10B981",
  },
  voiceBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    marginTop: 6,
  },
  voiceDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#EF4444",
  },
  voiceBannerText: {
    fontSize: 12,
    color: "#EF4444",
    fontWeight: "500",
  },
  categoryBar: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0,0,0,0.05)",
  },
  categoryScroll: {
    paddingHorizontal: SPACING.lg,
    gap: 8,
  },
  categoryPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
  },
  categoryPillActive: {
    backgroundColor: "#6366F1",
  },
  categoryText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: 100,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
  },
  // Comparison Spec Table
  comparisonCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
    ...SHADOWS.sm,
  },
  comparisonHeader: {
    marginBottom: SPACING.sm,
  },
  compBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: "rgba(99, 102, 241, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    marginBottom: 6,
  },
  compBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#6366F1",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  compTitle: {
    ...FONTS.h2,
    fontSize: 19,
    fontWeight: "700",
  },
  tableContainer: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    overflow: "hidden",
    marginVertical: SPACING.sm,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 9,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  tableHeaderRow: {
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0,0,0,0.08)",
  },
  featureCol: {
    width: "30%",
  },
  prodCol: {
    width: "35%",
    paddingLeft: 6,
  },
  tableCellHeader: {
    fontSize: 12,
    fontWeight: "700",
  },
  tableCellFeature: {
    fontSize: 12,
    fontWeight: "500",
  },
  tableCellVal: {
    fontSize: 12,
    fontWeight: "600",
  },
  recommendationBox: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.sm + 2,
    marginTop: SPACING.sm,
  },
  recommendationTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#6366F1",
  },
  recommendationText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  deepDiveButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#6366F1",
    borderRadius: RADIUS.md,
    paddingVertical: 11,
    paddingHorizontal: SPACING.md,
    gap: 8,
    marginTop: SPACING.md,
  },
  deepDiveText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  // Product item card
  productCard: {
    flexDirection: "row",
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    gap: SPACING.md,
    ...SHADOWS.sm,
  },
  productImage: {
    width: 90,
    height: 90,
    borderRadius: RADIUS.md,
  },
  productInfo: {
    flex: 1,
    justifyContent: "space-between",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  brandText: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  verifiedText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#10B981",
  },
  productName: {
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 19,
    marginBottom: 4,
  },
  productSpecs: {
    fontSize: 11.5,
    lineHeight: 16,
    marginBottom: 6,
  },
  pricingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  priceText: {
    fontSize: 15,
    fontWeight: "700",
  },
  mrpText: {
    fontSize: 10.5,
    textDecorationLine: "line-through",
  },
  compareBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(99, 102, 241, 0.1)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
  },
  compareBtnText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#6366F1",
  },
  sourceDisclaimer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 6,
  },
  sourceText: {
    fontSize: 9.5,
  },
  // Empty State
  emptyContainer: {
    alignItems: "center",
    paddingTop: 36,
    paddingHorizontal: SPACING.lg,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emptyHeading: {
    ...FONTS.h2,
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginBottom: 28,
  },
  trendingSection: {
    width: "100%",
  },
  trendingHeader: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  chipsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    gap: 6,
  },
  chipEmoji: {
    fontSize: 14,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  selectCompareBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  selectCompareText: {
    fontSize: 11,
    fontFamily: FONTS.medium,
  },
  floatingCompareBar: {
    position: "absolute",
    bottom: SPACING.md,
    left: SPACING.md,
    right: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.full,
    borderWidth: 1.5,
    zIndex: 10,
  },
  floatingCompareLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  floatingCompareCount: {
    fontSize: 13,
    fontFamily: FONTS.semiBold,
  },
  floatingCompareSubmit: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 3,
    borderRadius: RADIUS.full,
  },
  floatingCompareSubmitText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontFamily: FONTS.semiBold,
  },
});

export default SearchScreen;
