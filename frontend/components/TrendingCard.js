import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { Ionicons } from "./Icon";
import { FONTS, RADIUS } from "../config/theme";
import { useTheme } from "../context/ThemeContext";

export default function TrendingCard({ item, onPress }) {
  const { themeColors, isDark } = useTheme();

  if (!item) return null;

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onPress) onPress(item);
  };

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      style={[
        styles.card,
        {
          backgroundColor: isDark ? "#0F172A" : "#FFFFFF",
          borderColor: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)",
        },
      ]}
      onPress={handlePress}
    >
      {/* Thumbnail */}
      <View style={styles.thumbnailWrap}>
        <Image
          source={{ uri: item.hero_image }}
          style={styles.thumbnail}
          contentFit="cover"
          transition={200}
        />
      </View>

      {/* Info */}
      <View style={styles.textWrap}>
        <Text
          style={[
            FONTS.uiBodyBold,
            styles.title,
            { color: themeColors.ink || "#FFFFFF" },
          ]}
          numberOfLines={2}
        >
          {item.title}
        </Text>
        <Text
          style={[
            FONTS.uiBody,
            styles.subtitle,
            { color: isDark ? "#94A3B8" : "#64748B" },
          ]}
          numberOfLines={1}
        >
          {item.tag === "CONSUMER AWARENESS" ? "Consumer intelligence" : "AI buying guide"}
        </Text>
      </View>

      {/* Trailing arrow */}
      <View style={styles.arrowWrap}>
        <Ionicons
          name="chevron-forward"
          size={16}
          color={isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.3)"}
        />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: RADIUS.md || 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  thumbnailWrap: {
    width: 60,
    height: 60,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#1E293B",
  },
  thumbnail: {
    width: "100%",
    height: "100%",
  },
  textWrap: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  title: {
    fontSize: 14,
    lineHeight: 19,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 12,
  },
  arrowWrap: {
    paddingLeft: 4,
  },
});
