import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Ionicons } from "../components/Icon";
import { useTheme } from "../context/ThemeContext";
import { FONTS, SPACING, RADIUS } from "../config/theme";
import DiscoverService, { DISCOVER_TABS } from "../services/DiscoverService";
import DiscoverCard from "../components/DiscoverCard";
import ComparisonCard from "../components/ComparisonCard";
import TrendingCard from "../components/TrendingCard";

export default function DiscoverScreen({ navigation }) {
  const { themeColors, isDark } = useTheme();
  const [activeTab, setActiveTab] = useState("for_you");
  const [feed, setFeed] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [prefModalVisible, setPrefModalVisible] = useState(false);
  const [selectedTopics, setSelectedTopics] = useState(["tech", "auto", "lifestyle"]);

  useEffect(() => {
    DiscoverService.getPreferences().then((pref) => {
      if (pref && Array.isArray(pref.interests) && pref.interests.length > 0) {
        setSelectedTopics(pref.interests);
      }
    });
  }, []);

  const loadFeed = useCallback(async (tabId) => {
    try {
      const data = await DiscoverService.getDiscoverFeed(tabId);
      if (data) {
        setFeed(data);
      }
    } catch (e) {
      console.log("[DiscoverScreen] loadFeed error:", e.message);
    }
  }, []);

  useEffect(() => {
    loadFeed(activeTab);
  }, [activeTab, loadFeed]);

  const onRefresh = async () => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await loadFeed(activeTab);
    setRefreshing(false);
  };

  const handleTabChange = (tabId) => {
    if (tabId === activeTab) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setActiveTab(tabId);
  };

  const handleOpenArticle = (article) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    navigation.navigate("DiscoverArticle", {
      article,
      articleId: article.id,
    });
  };

  const handleExploreAI = (article) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    navigation.navigate("AIResearch", {
      initialQuery: article.ai_research_prompt || article.title,
      contextSource: article.title,
    });
  };

  const handleExploreComparison = (article) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (article.comparison_product_ids && article.comparison_product_ids.length >= 2) {
      navigation.navigate("ProductComparison", {
        productIds: article.comparison_product_ids,
        category: article.category,
      });
    } else {
      navigation.navigate("AIResearch", {
        initialQuery: article.ai_research_prompt || article.title,
      });
    }
  };

  const toggleTopicPreference = (topicId) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedTopics((prev) =>
      prev.includes(topicId) ? prev.filter((t) => t !== topicId) : [...prev, topicId]
    );
  };

  const todayArticle = feed?.today_intelligence;
  const comparisonArticle = feed?.comparison_of_the_day;
  const buyingGuides = feed?.buying_guides || [];
  const consumerAwareness = feed?.consumer_awareness || [];

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: isDark ? "#080B11" : "#FFFFFF" }]}
      edges={["top"]}
    >
      {/* ── Top Header Bar ── */}
      <View style={styles.headerBar}>
        <Text style={[FONTS.editorialBold, styles.headerTitle, { color: themeColors.ink }]}>
          Discover
        </Text>
        <TouchableOpacity
          style={[
            styles.prefButton,
            { backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "#F1F5F9" },
          ]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setPrefModalVisible(true);
          }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="options-outline" size={20} color={themeColors.ink} />
        </TouchableOpacity>
      </View>

      {/* ── Category Pill Tabs ── */}
      <View style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsScrollContent}
        >
          {DISCOVER_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                activeOpacity={0.8}
                style={[
                  styles.tabPill,
                  isActive
                    ? {
                        backgroundColor: isDark ? "#FFFFFF" : "#0F172A",
                        borderColor: isDark ? "#FFFFFF" : "#0F172A",
                      }
                    : {
                        backgroundColor: isDark ? "#1E293B" : "#F1F5F9",
                        borderColor: "transparent",
                      },
                ]}
                onPress={() => handleTabChange(tab.id)}
              >
                <Text
                  style={[
                    styles.tabPillText,
                    isActive
                      ? { color: isDark ? "#000000" : "#FFFFFF", fontWeight: "700" }
                      : { color: isDark ? "#94A3B8" : "#64748B", fontWeight: "500" },
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* ── Main Feed Content ── */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.mainScroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#8B5CF6"
            colors={["#8B5CF6"]}
          />
        }
      >
        {/* Section 1: Today's Intelligence Editorial Card */}
        {todayArticle ? (
          <DiscoverCard
            article={todayArticle}
            onPress={handleOpenArticle}
            onExploreAI={handleExploreAI}
          />
        ) : null}

        {/* Section 2: Comparison of the Day Dual Card */}
        {comparisonArticle ? (
          <ComparisonCard
            article={comparisonArticle}
            onExploreComparison={handleExploreComparison}
          />
        ) : null}

        {/* Section 3: Buying Intelligence Guides */}
        {buyingGuides.length > 0 ? (
          <View style={styles.sectionWrap}>
            <Text
              style={[
                FONTS.editorialBold,
                styles.sectionTitle,
                { color: themeColors.ink },
              ]}
            >
              Buying intelligence
            </Text>
            {buyingGuides.map((item) => (
              <TrendingCard
                key={item.id}
                item={item}
                onPress={() => handleOpenArticle(item)}
              />
            ))}
          </View>
        ) : null}

        {/* Section 4: Consumer Awareness */}
        {consumerAwareness.length > 0 ? (
          <View style={styles.sectionWrap}>
            <Text
              style={[
                FONTS.editorialBold,
                styles.sectionTitle,
                { color: themeColors.ink },
              ]}
            >
              Worth knowing
            </Text>
            {consumerAwareness.map((item) => (
              <TrendingCard
                key={item.id}
                item={item}
                onPress={() => handleOpenArticle(item)}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>

      {/* Topic Preferences Modal */}
      <Modal
        visible={prefModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPrefModalVisible(false)}
      >
        <SafeAreaView
          style={[styles.modalContainer, { backgroundColor: isDark ? "#0F172A" : "#FFFFFF" }]}
        >
          <View style={styles.modalHeader}>
            <Text style={[FONTS.editorialBold, { fontSize: 20, color: themeColors.ink }]}>
              Discover Preferences
            </Text>
            <TouchableOpacity
              onPress={() => setPrefModalVisible(false)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={24} color={themeColors.inkSoft} />
            </TouchableOpacity>
          </View>
          <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, marginHorizontal: 20, marginBottom: 16 }]}>
            Personalize your For You feed by selecting the shopping categories you research most.
          </Text>

          <View style={styles.topicsGrid}>
            {[
              { id: "tech", label: "Technology & Gadgets", icon: "phone-portrait" },
              { id: "auto", label: "Automobiles & EVs", icon: "car-sport" },
              { id: "lifestyle", label: "Food, Nutrition & Health", icon: "nutrition" },
              { id: "appliances", label: "Home Appliances", icon: "home" },
              { id: "audio", label: "Audio & Headphones", icon: "headset" },
            ].map((topic) => {
              const active = selectedTopics.includes(topic.id);
              return (
                <TouchableOpacity
                  key={topic.id}
                  style={[
                    styles.topicChip,
                    {
                      backgroundColor: active ? "rgba(139, 92, 246, 0.15)" : isDark ? "rgba(255,255,255,0.05)" : "#F1F5F9",
                      borderColor: active ? "#8B5CF6" : isDark ? "rgba(255,255,255,0.1)" : "#E2E8F0",
                    },
                  ]}
                  onPress={() => toggleTopicPreference(topic.id)}
                >
                  <Ionicons name={topic.icon} size={16} color={active ? "#8B5CF6" : themeColors.inkSoft} />
                  <Text
                    style={[
                      FONTS.uiBodyBold,
                      { fontSize: 13, color: active ? "#8B5CF6" : themeColors.ink },
                    ]}
                  >
                    {topic.label}
                  </Text>
                  {active ? (
                    <Ionicons name="checkmark-circle" size={16} color="#8B5CF6" style={{ marginLeft: "auto" }} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={styles.doneBtn}
            onPress={async () => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              const existingPrefs = await DiscoverService.getPreferences();
              const ok = await DiscoverService.savePreferences({
                ...existingPrefs,
                interests: selectedTopics,
                ai_memory_enabled: existingPrefs?.ai_memory_enabled !== false,
              });
              if (ok) {
                setPrefModalVisible(false);
                loadFeed(activeTab);
              }
            }}
          >
            <Text style={[FONTS.uiBodyBold, { color: "#FFFFFF", fontSize: 15 }]}>
              Save Preferences
            </Text>
          </TouchableOpacity>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 28,
    letterSpacing: -0.5,
  },
  prefButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  tabsWrap: {
    paddingBottom: 12,
  },
  tabsScrollContent: {
    paddingHorizontal: 20,
    gap: 8,
  },
  tabPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  tabPillText: {
    fontSize: 13,
    fontFamily: "Inter",
  },
  mainScroll: {
    paddingHorizontal: 20,
    paddingBottom: 100,
  },
  sectionWrap: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 19,
    lineHeight: 24,
    marginBottom: 12,
  },
  modalContainer: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  topicsGrid: {
    paddingHorizontal: 20,
    gap: 10,
    marginBottom: 24,
  },
  topicChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  doneBtn: {
    marginHorizontal: 20,
    backgroundColor: "#8B5CF6",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
});
