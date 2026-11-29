import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Share,
} from "react-native";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { Ionicons } from "./Icon";
import { FONTS, RADIUS } from "../config/theme";
import { useTheme } from "../context/ThemeContext";
import DiscoverService from "../services/DiscoverService";

export default function DiscoverCard({ article, onPress, onExploreAI }) {
  const { themeColors, isDark } = useTheme();
  const [isBookmarked, setIsBookmarked] = useState(false);

  useEffect(() => {
    if (article?.id) {
      DiscoverService.isArticleBookmarked(article.id).then(setIsBookmarked);
    }
  }, [article?.id]);

  if (!article) return null;

  const handleToggleBookmark = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const updated = await DiscoverService.toggleBookmark(article.id);
    setIsBookmarked(updated);
  };

  const handleShare = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await Share.share({
        title: article.title,
        message: `${article.title}\n${article.subtitle}\n\nRead more on CompareZ Intelligent Discover: ${article.source_url || ""}`,
      });
    } catch {}
  };

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      style={[
        styles.cardContainer,
        {
          backgroundColor: isDark ? "#0F172A" : "#FFFFFF",
          borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)",
        },
      ]}
      onPress={() => onPress && onPress(article)}
    >
      {/* Hero Image Container */}
      <View style={styles.imageContainer}>
        <Image
          source={{ uri: article.hero_image }}
          style={styles.heroImage}
          contentFit="cover"
          transition={250}
        />
        {/* Source domain tag in bottom-left corner of image */}
        {article.source_domain ? (
          <View style={styles.sourcePill}>
            <Text style={styles.sourceDomainText}>{article.source_domain}</Text>
          </View>
        ) : null}
      </View>

      {/* Content Body */}
      <View style={styles.body}>
        <Text style={[FONTS.monoBold, styles.tagText]}>
          {article.tag || "TODAY'S INTELLIGENCE"}
        </Text>

        <Text
          style={[
            FONTS.editorialBold,
            styles.titleText,
            { color: themeColors.ink || "#FFFFFF" },
          ]}
          numberOfLines={2}
        >
          {article.title}
        </Text>

        <Text
          style={[
            FONTS.uiBody,
            styles.subtitleText,
            { color: isDark ? "#94A3B8" : "#475569" },
          ]}
          numberOfLines={2}
        >
          {article.subtitle}
        </Text>

        {/* Action Row */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.exploreBtn}
            activeOpacity={0.8}
            onPress={(e) => {
              e.stopPropagation();
              onExploreAI && onExploreAI(article);
            }}
          >
            <Ionicons name="sparkles" size={14} color="#8B5CF6" />
            <Text style={styles.exploreText}>Explore with AI</Text>
          </TouchableOpacity>

          <View style={styles.iconActions}>
            <TouchableOpacity
              style={styles.iconBtn}
              activeOpacity={0.7}
              onPress={(e) => {
                e.stopPropagation();
                handleToggleBookmark();
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons
                name={isBookmarked ? "bookmark" : "bookmark-outline"}
                size={18}
                color={isBookmarked ? "#8B5CF6" : isDark ? "#94A3B8" : "#64748B"}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.iconBtn}
              activeOpacity={0.7}
              onPress={(e) => {
                e.stopPropagation();
                handleShare();
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons
                name="share-social-outline"
                size={18}
                color={isDark ? "#94A3B8" : "#64748B"}
              />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: RADIUS.lg || 16,
    overflow: "hidden",
    borderWidth: 1,
    marginBottom: 24,
  },
  imageContainer: {
    width: "100%",
    height: 220,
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
    left: 12,
    backgroundColor: "rgba(15, 23, 42, 0.75)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.15)",
  },
  sourceDomainText: {
    fontSize: 11,
    color: "#E2E8F0",
    fontFamily: "Inter",
  },
  body: {
    padding: 16,
  },
  tagText: {
    fontSize: 11,
    letterSpacing: 0.8,
    color: "#8B5CF6",
    marginBottom: 6,
    fontWeight: "700",
  },
  titleText: {
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  subtitleText: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
    borderTopWidth: 0.5,
    borderTopColor: "rgba(255,255,255,0.06)",
  },
  exploreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  exploreText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#8B5CF6",
    fontFamily: "InterSemiBold",
  },
  iconActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  iconBtn: {
    padding: 2,
  },
});
