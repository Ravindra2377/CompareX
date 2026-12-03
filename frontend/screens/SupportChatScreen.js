import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Linking,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Ionicons } from "../components/Icon";
import { useTheme } from "../context/ThemeContext";
import { FONTS, RADIUS } from "../config/theme";

const SUPPORT_EMAIL = "support@comparez.in";

const FAQS = [
  {
    q: "How does CompareZ verify product specifications?",
    a: "CompareZ prioritizes official manufacturer specifications and authoritative technical sources. Whenever live pricing or exact retailer stock cannot be verified, we clearly tell you instead of guessing.",
  },
  {
    q: "How are True Cost ownership numbers calculated?",
    a: "All True Cost calculations (electricity, servicing, battery replacement, repairs, and resale value) are computed deterministically from your inputs and clearly labelled editable assumptions — never invented by AI.",
  },
  {
    q: "Does CompareZ sell products directly?",
    a: "No. CompareZ is an independent purchase decision platform. When you are ready to buy, our Where to Buy links direct you to official brand stores and major Indian retailers.",
  },
  {
    q: "How do I delete my saved research or conversation history?",
    a: "Open Profile from the top-right header icon and use the Privacy & AI Memory controls to toggle memory or delete your conversation history at any time.",
  },
];

export default function SupportChatScreen({ navigation }) {
  const { themeColors } = useTheme();
  const [openIndex, setOpenIndex] = useState(0);
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");

  const handleSendReport = async () => {
    const cleanSubject = subject.trim() || "CompareZ Support Request";
    const cleanBody = details.trim();
    if (!cleanBody) {
      Alert.alert("Add details", "Please describe the issue or question before sending.");
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const mailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(cleanBody)}`;
    try {
      await Linking.openURL(mailto);
    } catch {
      Alert.alert("Contact Support", `Please email us at ${SUPPORT_EMAIL}`);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: themeColors.paper || themeColors.background }]}
      edges={["top"]}
    >
      <View style={[styles.header, { borderBottomColor: themeColors.line || themeColors.border }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[
            styles.backBtn,
            { backgroundColor: themeColors.card, borderColor: themeColors.line || themeColors.border },
          ]}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="arrow-back" size={18} color={themeColors.ink || themeColors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text
            style={[
              FONTS.displayHeading || FONTS.uiBodyBold,
              { fontSize: 20, color: themeColors.ink || themeColors.textPrimary },
            ]}
          >
            Help & Support
          </Text>
          <Text style={[FONTS.uiBody, { fontSize: 12.5, color: themeColors.inkSoft || themeColors.textSecondary }]}>
            Answers, issue reporting, and direct contact
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text
          style={[
            FONTS.uiBodyBold,
            { fontSize: 13, color: themeColors.inkSoft || themeColors.textSecondary, marginBottom: 10 },
          ]}
        >
          Frequently asked questions
        </Text>

        {FAQS.map((item, idx) => {
          const isOpen = openIndex === idx;
          return (
            <TouchableOpacity
              key={idx}
              activeOpacity={0.8}
              onPress={() => {
                Haptics.selectionAsync();
                setOpenIndex(isOpen ? -1 : idx);
              }}
              style={[
                styles.faqCard,
                {
                  backgroundColor: themeColors.card,
                  borderColor: themeColors.line || themeColors.border,
                },
              ]}
            >
              <View style={styles.faqHeader}>
                <Text
                  style={[
                    FONTS.uiBodyBold,
                    { fontSize: 14, color: themeColors.ink || themeColors.textPrimary, flex: 1, paddingRight: 10 },
                  ]}
                >
                  {item.q}
                </Text>
                <Ionicons
                  name={isOpen ? "chevron-up" : "chevron-down"}
                  size={16}
                  color={themeColors.inkSoft || themeColors.textSecondary}
                />
              </View>
              {isOpen && (
                <Text
                  style={[
                    FONTS.uiBody,
                    {
                      fontSize: 13,
                      lineHeight: 19,
                      color: themeColors.inkSoft || themeColors.textSecondary,
                      marginTop: 8,
                    },
                  ]}
                >
                  {item.a}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}

        <Text
          style={[
            FONTS.uiBodyBold,
            { fontSize: 13, color: themeColors.inkSoft || themeColors.textSecondary, marginTop: 18, marginBottom: 10 },
          ]}
        >
          Report an issue or inaccurate product spec
        </Text>

        <View
          style={[
            styles.formCard,
            {
              backgroundColor: themeColors.card,
              borderColor: themeColors.line || themeColors.border,
            },
          ]}
        >
          <TextInput
            value={subject}
            onChangeText={setSubject}
            placeholder="Subject (e.g. Incorrect AC spec or broken link)"
            placeholderTextColor={themeColors.textTertiary}
            style={[
              styles.input,
              {
                color: themeColors.ink || themeColors.textPrimary,
                borderColor: themeColors.line || themeColors.border,
              },
            ]}
          />
          <TextInput
            value={details}
            onChangeText={setDetails}
            placeholder="Describe what happened or which product specification needs review..."
            placeholderTextColor={themeColors.textTertiary}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            style={[
              styles.input,
              styles.textArea,
              {
                color: themeColors.ink || themeColors.textPrimary,
                borderColor: themeColors.line || themeColors.border,
              },
            ]}
          />
          <TouchableOpacity
            onPress={handleSendReport}
            activeOpacity={0.85}
            style={[styles.sendBtn, { backgroundColor: themeColors.primary }]}
          >
            <Ionicons name="mail-outline" size={16} color="#FFFFFF" />
            <Text style={[FONTS.uiBodyBold, { fontSize: 13.5, color: "#FFFFFF", marginLeft: 8 }]}>
              Email {SUPPORT_EMAIL}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    maxWidth: 720,
    width: "100%",
    alignSelf: "center",
  },
  faqCard: {
    borderRadius: RADIUS?.md || 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  faqHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  formCard: {
    borderRadius: RADIUS?.md || 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  textArea: {
    minHeight: 96,
  },
  sendBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 4,
  },
});
