import React, { useState, useEffect } from "react";
import { Modal, View, Text, TouchableOpacity, StyleSheet } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { Ionicons } from "./Icon";
import { useTheme } from "../context/ThemeContext";
import { FONTS, SHADOWS } from "../config/theme";

export const ONBOARDING_STORAGE_KEY = "@comparez_onboarding_seen_v1";

const STEPS = [
  {
    number: "01",
    title: "Ask anything.",
    subtitle: "Curiosity meets intelligence.",
    description: "Research topics with cited sources, calculate loans, or get instant buying advice in one unified conversation.",
    icon: "sparkles",
  },
  {
    number: "02",
    title: "Compare better.",
    subtitle: "Make informed decisions.",
    description: "Evaluate verified specifications, real prices across Indian platforms, and objective trade-offs side by side.",
    icon: "git-compare-outline",
  },
  {
    number: "03",
    title: "See beyond.",
    subtitle: "Understand products with your camera.",
    description: "Identify products, decode nutrition and ingredient labels, or scan barcodes in seconds.",
    icon: "camera-outline",
  },
];

export default function OnboardingModal() {
  const { themeColors } = useTheme();
  const [visible, setVisible] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_STORAGE_KEY)
      .then((seen) => {
        if (!seen) {
          setVisible(true);
        }
      })
      .catch(() => {});
  }, []);

  const dismiss = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setVisible(false);
    try {
      await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, "true");
    } catch {}
  };

  const handleNext = () => {
    if (stepIndex < STEPS.length - 1) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setStepIndex(stepIndex + 1);
    } else {
      dismiss();
    }
  };

  if (!visible) return null;

  const step = STEPS[stepIndex];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={dismiss}>
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
          <View style={styles.topRow}>
            <Text style={[FONTS.monoBold, { fontSize: 12, color: themeColors.primary, letterSpacing: 1 }]}>
              {step.number} / 03
            </Text>
            <TouchableOpacity onPress={dismiss} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.inkSoft }]}>Skip</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.iconCircle, { backgroundColor: `${themeColors.primary}15` }]}>
            <Ionicons name={step.icon} size={30} color={themeColors.primary} />
          </View>

          <Text style={[FONTS.editorialBold, { fontSize: 26, color: themeColors.ink, marginTop: 18 }]}>
            {step.title}
          </Text>
          <Text style={[FONTS.uiBodyBold, { fontSize: 15, color: themeColors.primary, marginTop: 4 }]}>
            {step.subtitle}
          </Text>
          <Text style={[FONTS.uiBody, { fontSize: 13.5, color: themeColors.inkSoft, marginTop: 10, lineHeight: 20 }]}>
            {step.description}
          </Text>

          <View style={styles.footerRow}>
            <View style={styles.dotsRow}>
              {STEPS.map((s, idx) => (
                <View
                  key={s.number}
                  style={[
                    styles.dot,
                    {
                      backgroundColor: idx === stepIndex ? themeColors.primary : themeColors.line,
                      width: idx === stepIndex ? 18 : 6,
                    },
                  ]}
                />
              ))}
            </View>

            <TouchableOpacity
              style={[styles.nextBtn, { backgroundColor: themeColors.primary }]}
              onPress={handleNext}
              activeOpacity={0.85}
            >
              <Text style={[FONTS.uiBodyBold, { fontSize: 13.5, color: "#FFFFFF" }]}>
                {stepIndex === STEPS.length - 1 ? "Get Started" : "Next"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 22,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 1,
    padding: 24,
    ...SHADOWS.md,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 26,
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  nextBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
});
