import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Share,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { Ionicons } from "../components/Icon";
import { FONTS, RADIUS } from "../config/theme";
import { useTheme } from "../context/ThemeContext";
import DiscoverService from "../services/DiscoverService";

export default function DiscoverArticleScreen({ route, navigation }) {
  const { themeColors, isDark } = useTheme();
  const initialArticle = route.params?.article || null;
  const articleId = route.params?.articleId || initialArticle?.id;

  const [article, setArticle] = useState(initialArticle);
  const [isBookmarked, setIsBookmarked] = useState(false);

  useEffect(() => {
    if (articleId) {
      DiscoverService.isArticleBookmarked(articleId).then(setIsBookmarked);
      if (!article) {
        DiscoverService.getArticle(articleId).then((res) => {
          if (res) setArticle(res);
        });
      }
    }
  }, [articleId]);

  const handleToggleBookmark = async () => {
    if (!article?.id) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const updated = await DiscoverService.toggleBookmark(article.id);
    setIsBookmarked(updated);
  };

  const handleShare = async () => {
    if (!article) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await Share.share({
        title: article.title,
        message: `${article.title}\n${article.subtitle}\n\nRead on CompareZ: ${article.source_url || ""}`,
      });
    } catch {}
  };

  const handleExploreAI = () => {
    if (!article) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    navigation.navigate("AIResearch", {
      initialQuery: article.ai_research_prompt || article.title,
      contextSource: article.title,
    });
  };

  const handleOpenComparison = () => {
    if (!article?.comparison_product_ids?.length) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    navigation.navigate("ProductComparison", {
      productIds: article.comparison_product_ids,
      category: article.category,
    });
  };

  if (!article) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: themeColors.paper }]}>
        <View style={styles.navBar}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.navBtn}>
            <Ionicons name="arrow-back" size={22} color={themeColors.ink} />
          </TouchableOpacity>
        </View>
        <View style={styles.centerWrap}>
          <Text style={[FONTS.uiBody, { color: themeColors.inkSoft }]}>Loading article...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: themeColors.paper }]}>
      {/* Top Navigation Bar */}
      <View style={[styles.navBar, { borderBottomColor: themeColors.line }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.navBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="arrow-back" size={22} color={themeColors.ink} />
        </TouchableOpacity>

        <Text style={[FONTS.monoBold, styles.navTitle, { color: themeColors.inkSoft }]}>
          CONSUMER INTELLIGENCE
        </Text>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <TouchableOpacity
            onPress={handleToggleBookmark}
            style={styles.navBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name={isBookmarked ? "bookmark" : "bookmark-outline"}
              size={20}
              color={isBookmarked ? "#8B5CF6" : themeColors.ink}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleShare}
            style={styles.navBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="share-social-outline" size={20} color={themeColors.ink} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Hero Image */}
        {article.hero_image ? (
          <View style={styles.heroWrap}>
            <Image
              source={{ uri: article.hero_image }}
              style={styles.heroImage}
              contentFit="cover"
              transition={200}
            />
            {article.source_domain ? (
              <View style={styles.sourcePill}>
                <Ionicons name="link-outline" size={12} color="#CBD5E1" />
                <Text style={styles.sourceText}>{article.source_domain}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Header Metadata */}
        <View style={styles.headerBlock}>
          <Text style={[FONTS.monoBold, styles.tagText]}>
            {article.tag || "CONSUMER INTELLIGENCE"}
          </Text>

          <Text
            style={[
              FONTS.editorialBold,
              styles.articleTitle,
              { color: themeColors.ink },
            ]}
          >
            {article.title}
          </Text>

          <Text
            style={[
              FONTS.uiBody,
              styles.articleSubtitle,
              { color: themeColors.inkSoft },
            ]}
          >
            {article.subtitle}
          </Text>

          <View style={styles.metaRow}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Ionicons name="time-outline" size={13} color={themeColors.inkFaint} />
              <Text style={[FONTS.mono, styles.metaText, { color: themeColors.inkFaint }]}>
                {article.estimated_read_time || "4 min read"}
              </Text>
            </View>
            <Text style={[FONTS.mono, styles.metaText, { color: themeColors.inkFaint }]}>•</Text>
            <Text style={[FONTS.mono, styles.metaText, { color: themeColors.inkFaint }]}>
              Verified Editorial Analysis
            </Text>
          </View>
        </View>

        {/* Key Highlights Callout */}
        {article.highlights && article.highlights.length > 0 ? (
          <View
            style={[
              styles.highlightsBox,
              {
                backgroundColor: isDark ? "rgba(139, 92, 246, 0.08)" : "#F5F3FF",
                borderColor: "rgba(139, 92, 246, 0.25)",
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 }}>
              <Ionicons name="bulb-outline" size={16} color="#8B5CF6" />
              <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#8B5CF6" }]}>
                Key Findings & Intelligence
              </Text>
            </View>
            {article.highlights.map((h, idx) => (
              <View key={idx} style={styles.highlightRow}>
                <Ionicons name="checkmark-circle" size={14} color="#10B981" style={{ marginTop: 2 }} />
                <Text style={[FONTS.uiBody, styles.highlightText, { color: themeColors.ink }]}>
                  {h}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Structured Sections */}
        {article.sections && article.sections.length > 0 ? (
          article.sections.map((sec, idx) => (
            <View key={idx} style={styles.sectionWrap}>
              <Text
                style={[
                  FONTS.editorialBold,
                  styles.sectionHeading,
                  { color: themeColors.ink },
                ]}
              >
                {sec.heading}
              </Text>
              <Text
                style={[
                  FONTS.uiBody,
                  styles.sectionContent,
                  { color: themeColors.ink },
                ]}
              >
                {sec.content}
              </Text>
              {sec.key_takeaway ? (
                <View
                  style={[
                    styles.takeawayBox,
                    {
                      backgroundColor: isDark ? "#1E293B" : "#F1F5F9",
                      borderLeftColor: "#8B5CF6",
                    },
                  ]}
                >
                  <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: "#8B5CF6", marginBottom: 2 }]}>
                    VERIFIED TAKEAWAY:
                  </Text>
                  <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.ink, lineHeight: 18 }]}>
                    {sec.key_takeaway}
                  </Text>
                </View>
              ) : null}
            </View>
          ))
        ) : null}

        {/* Comparison CTA if article compares products */}
        {article.comparison_product_ids && article.comparison_product_ids.length >= 2 ? (
          <TouchableOpacity
            style={[styles.comparisonCta, { backgroundColor: isDark ? "#1E293B" : "#E2E8F0" }]}
            activeOpacity={0.85}
            onPress={handleOpenComparison}
          >
            <Ionicons name="git-compare-outline" size={16} color="#8B5CF6" />
            <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.ink }]}>
              Open Side-by-Side Product Comparison Matrix
            </Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      {/* Floating Bottom AI Bar */}
      <View
        style={[
          styles.bottomBar,
          {
            backgroundColor: themeColors.paper,
            borderTopColor: themeColors.line,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.aiButton}
          activeOpacity={0.85}
          onPress={handleExploreAI}
        >
          <Ionicons name="sparkles" size={16} color="#FFFFFF" />
          <Text style={styles.aiButtonText}>Continue in AI Conversation</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  navBtn: {
    padding: 4,
  },
  navTitle: {
    fontSize: 11,
    letterSpacing: 0.8,
  },
  centerWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    paddingBottom: 90,
  },
  heroWrap: {
    width: "100%",
    height: 240,
    position: "relative",
    backgroundColor: "#000000",
  },
  heroImage: {
    width: "100%",
    height: "100%",
  },
  sourcePill: {
    position: "absolute",
    bottom: 12,
    left: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(15, 23, 42, 0.8)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.15)",
  },
  sourceText: {
    fontSize: 11,
    color: "#E2E8F0",
    fontFamily: "Inter",
  },
  headerBlock: {
    padding: 18,
  },
  tagText: {
    fontSize: 11,
    letterSpacing: 0.8,
    color: "#8B5CF6",
    marginBottom: 6,
  },
  articleTitle: {
    fontSize: 24,
    lineHeight: 30,
    marginBottom: 8,
  },
  articleSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  metaText: {
    fontSize: 11,
  },
  highlightsBox: {
    marginHorizontal: 18,
    padding: 14,
    borderRadius: RADIUS.md || 12,
    borderWidth: 1,
    marginBottom: 20,
  },
  highlightRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  highlightText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  sectionWrap: {
    paddingHorizontal: 18,
    marginBottom: 22,
  },
  sectionHeading: {
    fontSize: 18,
    lineHeight: 24,
    marginBottom: 8,
  },
  sectionContent: {
    fontSize: 14.5,
    lineHeight: 22,
    marginBottom: 12,
    opacity: 0.9,
  },
  takeawayBox: {
    padding: 12,
    borderRadius: 8,
    borderLeftWidth: 3,
  },
  comparisonCta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 10,
    marginTop: 10,
    marginBottom: 20,
  },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  aiButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#8B5CF6",
    paddingVertical: 14,
    borderRadius: 12,
  },
  aiButtonText: {
    fontSize: 14,
    fontFamily: "InterSemiBold",
    fontWeight: "600",
    color: "#FFFFFF",
  },
});
