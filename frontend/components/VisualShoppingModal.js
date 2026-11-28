import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { Ionicons } from "./Icon";
import { FONTS, SPACING, RADIUS, SHADOWS } from "../config/theme";
import { useTheme } from "../context/ThemeContext";
import VisualIntelligenceService, {
  VISUAL_CAPABILITIES,
  VISUAL_MODES,
} from "../services/VisualIntelligenceService";

export default function VisualShoppingModal({ visible, onClose, onSelectVisualTask }) {
  const { themeColors, isDark } = useTheme();
  const [selectedMode, setSelectedMode] = useState(VISUAL_MODES.PRODUCT_SEARCH);

  const handleLaunchSample = (cap) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const query = VisualIntelligenceService.buildVisualResearchQuery({
      mode: cap.id,
      imageUrl: cap.demoSample?.imageUrl,
      barcode: cap.demoSample?.barcode,
    });
    onClose();
    if (onSelectVisualTask) {
      onSelectVisualTask({
        mode: cap.id,
        query,
        imageUrl: cap.demoSample?.imageUrl,
        barcode: cap.demoSample?.barcode,
        title: cap.title,
      });
    }
  };

  const handleSimulateCamera = (cap) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      `${cap.title}`,
      "Point your device camera at the product, label, or barcode.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Use Sample Photo",
          onPress: () => handleLaunchSample(cap),
        },
      ],
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={[styles.container, { backgroundColor: themeColors.paper || "#0F172A" }]}
      >
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: themeColors.line }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={[styles.headerIconWrap, { backgroundColor: "rgba(139, 92, 246, 0.15)" }]}>
              <Ionicons name="scan" size={20} color="#8B5CF6" />
            </View>
            <View>
              <Text style={[FONTS.editorialBold, styles.headerTitle, { color: themeColors.ink }]}>
                Visual Shopping Intelligence
              </Text>
              <Text style={[FONTS.uiBody, styles.headerSubtitle, { color: themeColors.inkSoft }]}>
                Photograph, scan, or analyze any product visually
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.closeBtn, { backgroundColor: isDark ? "rgba(255,255,255,0.08)" : "#F1F5F9" }]}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={20} color={themeColors.ink} />
          </TouchableOpacity>
        </View>

        {/* Content */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <Text style={[FONTS.monoBold, styles.sectionEyebrow, { color: themeColors.inkSoft }]}>
            SELECT VISUAL REASONING MODE
          </Text>

          {VISUAL_CAPABILITIES.map((cap) => {
            const isSelected = selectedMode === cap.id;
            return (
              <TouchableOpacity
                key={cap.id}
                activeOpacity={0.85}
                style={[
                  styles.card,
                  {
                    backgroundColor: themeColors.card,
                    borderColor: isSelected ? cap.badgeColor : themeColors.line,
                    borderWidth: isSelected ? 1.5 : 1,
                  },
                ]}
                onPress={() => setSelectedMode(cap.id)}
              >
                <View style={styles.cardHeader}>
                  <View style={[styles.badge, { backgroundColor: `${cap.badgeColor}18` }]}>
                    <Ionicons name={cap.icon} size={12} color={cap.badgeColor} />
                    <Text style={[FONTS.monoBold, styles.badgeText, { color: cap.badgeColor }]}>
                      {cap.badge}
                    </Text>
                  </View>
                  <Text style={[FONTS.mono, styles.capLabel, { color: themeColors.inkFaint }]}>
                    V8 AI
                  </Text>
                </View>

                <Text style={[FONTS.uiBodyBold, styles.cardTitle, { color: themeColors.ink }]}>
                  {cap.title}
                </Text>

                <Text style={[FONTS.uiBody, styles.cardSubtitle, { color: themeColors.inkSoft }]}>
                  {cap.subtitle}
                </Text>

                {/* Sample Preview Thumbnail if available */}
                {cap.demoSample?.imageUrl ? (
                  <View style={styles.previewContainer}>
                    <Image
                      source={{ uri: cap.demoSample.imageUrl }}
                      style={styles.previewImage}
                      contentFit="cover"
                      transition={200}
                    />
                    <View style={styles.previewOverlay}>
                      <Text style={styles.previewText} numberOfLines={1}>
                        Sample: {cap.demoSample.name}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {/* Card Action Buttons */}
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.primaryActionBtn, { backgroundColor: cap.badgeColor }]}
                    activeOpacity={0.8}
                    onPress={() => handleSimulateCamera(cap)}
                  >
                    <Ionicons name="camera" size={14} color="#FFFFFF" />
                    <Text style={styles.primaryActionText}>Scan / Photograph</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.sampleBtn,
                      {
                        borderColor: isDark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)",
                      },
                    ]}
                    activeOpacity={0.8}
                    onPress={() => handleLaunchSample(cap)}
                  >
                    <Ionicons name="sparkles" size={13} color={cap.badgeColor} />
                    <Text style={[styles.sampleBtnText, { color: themeColors.ink }]}>
                      Run Test Demo
                    </Text>
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 17,
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  sectionEyebrow: {
    fontSize: 11,
    letterSpacing: 0.8,
    marginBottom: 14,
  },
  card: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    ...SHADOWS.sm,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 5,
  },
  badgeText: {
    fontSize: 9.5,
    letterSpacing: 0.5,
  },
  capLabel: {
    fontSize: 11,
  },
  cardTitle: {
    fontSize: 17,
    marginBottom: 4,
  },
  cardSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  previewContainer: {
    height: 120,
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 14,
    position: "relative",
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  previewOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
  },
  previewText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  primaryActionBtn: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  primaryActionText: {
    color: "#FFFFFF",
    fontSize: 12.5,
    fontWeight: "700",
  },
  sampleBtn: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  sampleBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },
});
