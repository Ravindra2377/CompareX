import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { Ionicons } from "./Icon";
import { FONTS, RADIUS } from "../config/theme";
import { useTheme } from "../context/ThemeContext";

export default function ComparisonCard({ article, onExploreComparison }) {
  const { themeColors, isDark } = useTheme();

  if (!article) return null;

  const leftName = article.comparison_left_name || "Sony XM5";
  const leftImage =
    article.comparison_left_image ||
    "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=600&q=80";

  const rightName = article.comparison_right_name || "Bose QC Ultra";
  const rightImage =
    article.comparison_right_image ||
    "https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=600&q=80";

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (onExploreComparison) {
      onExploreComparison(article);
    }
  };

  return (
    <View style={styles.wrapper}>
      <Text
        style={[
          FONTS.editorialBold,
          styles.sectionHeader,
          { color: themeColors.ink || "#FFFFFF" },
        ]}
      >
        Comparison of the day
      </Text>

      <View
        style={[
          styles.container,
          {
            backgroundColor: isDark ? "#0A0F1D" : "#F8FAFC",
            borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)",
          },
        ]}
      >
        {/* Dual Split Cards Container */}
        <View style={styles.dualRow}>
          {/* Left Product */}
          <View style={styles.productColumn}>
            <View
              style={[
                styles.imageBox,
                { backgroundColor: isDark ? "#111827" : "#FFFFFF" },
              ]}
            >
              <Image
                source={{ uri: leftImage }}
                style={styles.productImage}
                contentFit="contain"
                transition={200}
              />
            </View>
            <Text
              style={[
                FONTS.uiBodyBold,
                styles.productName,
                { color: themeColors.ink || "#FFFFFF" },
              ]}
              numberOfLines={1}
            >
              {leftName}
            </Text>
          </View>

          {/* Center VS Indicator */}
          <View style={styles.centerBadge}>
            <Ionicons name="swap-horizontal" size={14} color="#FFFFFF" />
          </View>

          {/* Right Product */}
          <View style={styles.productColumn}>
            <View
              style={[
                styles.imageBox,
                { backgroundColor: isDark ? "#111827" : "#FFFFFF" },
              ]}
            >
              <Image
                source={{ uri: rightImage }}
                style={styles.productImage}
                contentFit="contain"
                transition={200}
              />
            </View>
            <Text
              style={[
                FONTS.uiBodyBold,
                styles.productName,
                { color: themeColors.ink || "#FFFFFF" },
              ]}
              numberOfLines={1}
            >
              {rightName}
            </Text>
          </View>
        </View>

        {/* Big Action Button */}
        <TouchableOpacity
          style={[
            styles.actionButton,
            { backgroundColor: isDark ? "#1E293B" : "#0F172A" },
          ]}
          activeOpacity={0.85}
          onPress={handlePress}
        >
          <Text style={styles.actionBtnText}>Explore comparison</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 26,
  },
  sectionHeader: {
    fontSize: 19,
    lineHeight: 24,
    marginBottom: 12,
  },
  container: {
    borderRadius: RADIUS.lg || 16,
    padding: 14,
    borderWidth: 1,
  },
  dualRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    position: "relative",
    marginBottom: 14,
  },
  productColumn: {
    flex: 1,
  },
  imageBox: {
    width: "100%",
    height: 140,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.06)",
  },
  productImage: {
    width: "90%",
    height: "90%",
  },
  productName: {
    fontSize: 13,
    marginTop: 8,
    textAlign: "left",
  },
  centerBadge: {
    position: "absolute",
    left: "50%",
    top: 54,
    marginLeft: -15,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(30, 41, 59, 0.95)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
    borderWidth: 1.5,
    borderColor: "#334155",
  },
  actionButton: {
    width: "100%",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  actionBtnText: {
    fontSize: 14,
    fontFamily: "InterSemiBold",
    fontWeight: "600",
    color: "#FFFFFF",
  },
});
