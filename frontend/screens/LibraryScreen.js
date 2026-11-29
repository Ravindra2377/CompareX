import React, { useState, useEffect, useContext } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Alert,
  Share,
  Image,
  ScrollView,
  TextInput,
  Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "../components/Icon";
import { useTheme } from "../context/ThemeContext";
import { WishlistContext } from "../context/WishlistContext";
import { FONTS, SPACING, RADIUS, SHADOWS } from "../config/theme";
import BrandHeader from "../components/BrandHeader";
import * as Haptics from "expo-haptics";

import ConversationService from "../services/ConversationService";
import ProductIntelligenceService from "../services/ProductIntelligenceService";
import DiscoverService from "../services/DiscoverService";

const LibraryScreen = ({ navigation }) => {
  const { themeColors, isDark } = useTheme();
  const { wishlist, toggleWishlist } = useContext(WishlistContext);

  const [activeTab, setActiveTab] = useState("answers"); // "answers" | "products" | "articles" | "collections" | "history"
  const [conversations, setConversations] = useState([]);
  const [savedAnswers, setSavedAnswers] = useState([]);
  const [searchHistory, setSearchHistory] = useState([]);
  const [savedProducts, setSavedProducts] = useState([]);
  const [savedArticles, setSavedArticles] = useState([]);
  const [collections, setCollections] = useState([]);

  // Create Collection Modal state
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);
  const [newPlanTitle, setNewPlanTitle] = useState("");
  const [newPlanBudget, setNewPlanBudget] = useState("");
  const [newPlanDesc, setNewPlanDesc] = useState("");

  useEffect(() => {
    loadLibraryData();
    const unsubscribe = navigation.addListener("focus", () => {
      loadLibraryData();
    });
    return unsubscribe;
  }, [navigation]);

  const loadLibraryData = async () => {
    try {
      const convList = await ConversationService.listConversations();
      if (Array.isArray(convList)) setConversations(convList);

      const answersRaw = await AsyncStorage.getItem("comparez_saved_research");
      if (answersRaw) setSavedAnswers(JSON.parse(answersRaw));

      const historyRaw = await AsyncStorage.getItem("comparex_search_history");
      if (historyRaw) setSearchHistory(JSON.parse(historyRaw));

      const prods = await ProductIntelligenceService.getSavedProducts();
      setSavedProducts(prods || []);

      const bookmarkIds = await DiscoverService.getBookmarks();
      if (bookmarkIds && bookmarkIds.length > 0) {
        const articlePromises = bookmarkIds.map((id) => DiscoverService.getArticle(id));
        const resolved = await Promise.all(articlePromises);
        setSavedArticles(resolved.filter(Boolean));
      } else {
        setSavedArticles([]);
      }

      // Load purchase plans / collections
      const collectionsRaw = await AsyncStorage.getItem("@comparez_user_collections");
      if (collectionsRaw) {
        setCollections(JSON.parse(collectionsRaw));
      } else {
        const seedCollections = [
          {
            id: "col-laptop-plan",
            title: "New Laptop Purchase",
            budget: "₹1,30,000",
            description: "Comparison and research for high-performance everyday productivity notebook",
            created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
            items: [
              {
                id: "apple-macbook-air-m3-16gb",
                type: "product",
                title: "Apple MacBook Air 15\" M3 (16GB / 512GB)",
                brand: "Apple",
                price: "₹1,34,900",
                subtitle: "Snapdragon / M3 battery benchmark leader",
              },
              {
                id: "comp-m3-vs-xps13",
                type: "comparison",
                title: "MacBook Air M3 vs Dell XPS 13 Core Ultra",
                productIds: ["apple-macbook-air-m3-16gb", "dell-xps-13-intel-core-ultra-7"],
                subtitle: "Unified memory vs Intel Lunar Lake battery comparison",
              },
              {
                id: "article-buying-guide-laptops-2026",
                type: "article",
                title: "Laptop Buying Guide 2026: RAM & Display Standards",
                subtitle: "Why 8GB is no longer recommended for sustained multitasking",
              },
            ],
          },
          {
            id: "col-audio-setup",
            title: "Travel Audio Setup",
            budget: "₹35,000",
            description: "Noise cancelling headphones and DAC accessories for long flights",
            created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
            items: [
              {
                id: "sony-wh-1000xm5",
                type: "product",
                title: "Sony WH-1000XM5 Wireless ANC Headphones",
                brand: "Sony",
                price: "₹26,990",
                subtitle: "Dual processors, 8 mics, 30h battery",
              },
              {
                id: "comp-xm5-vs-bose",
                type: "comparison",
                title: "Sony WH-1000XM5 vs Bose QuietComfort Ultra",
                productIds: ["sony-wh-1000xm5", "bose-quietcomfort-ultra"],
                subtitle: "LDAC audio vs Spatial Audio comparison",
              },
            ],
          },
        ];
        setCollections(seedCollections);
        await AsyncStorage.setItem("@comparez_user_collections", JSON.stringify(seedCollections));
      }
    } catch {}
  };

  const deleteSavedArticle = async (id) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const updated = savedArticles.filter((item) => item.id !== id);
    setSavedArticles(updated);
    await DiscoverService.toggleBookmark(id);
  };

  const deleteConversation = async (id) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const updated = conversations.filter((item) => String(item.id) !== String(id));
    setConversations(updated);
    await ConversationService.deleteConversation(id);
  };

  const deleteAnswer = async (id) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const updated = savedAnswers.filter((item) => item.id !== id);
    setSavedAnswers(updated);
    await AsyncStorage.setItem("comparez_saved_research", JSON.stringify(updated));
  };

  const deleteHistoryItem = async (queryToDelete) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const updated = searchHistory.filter((q) => q !== queryToDelete);
    setSearchHistory(updated);
    await AsyncStorage.setItem("comparex_search_history", JSON.stringify(updated));
  };

  const clearAllHistory = () => {
    Alert.alert("Clear Search History?", "This removes all past search queries.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: async () => {
          await AsyncStorage.removeItem("comparex_search_history");
          setSearchHistory([]);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        },
      },
    ]);
  };

  const handleShareAnswer = async (item) => {
    try {
      await Share.share({
        message: `${item.title || item.query}\n\n${item.summary || ""}\n\n— CompareZ AI Library`,
      });
    } catch {}
  };

  const deleteCollection = async (id) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const updated = collections.filter((item) => item.id !== id);
    setCollections(updated);
    await AsyncStorage.setItem("@comparez_user_collections", JSON.stringify(updated));
  };

  const removeItemFromCollection = async (collectionId, itemId) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const updated = collections.map((col) => {
      if (col.id === collectionId) {
        return {
          ...col,
          items: (col.items || []).filter((it) => it.id !== itemId),
        };
      }
      return col;
    });
    setCollections(updated);
    await AsyncStorage.setItem("@comparez_user_collections", JSON.stringify(updated));
  };

  const createCollection = async () => {
    if (!newPlanTitle.trim()) {
      Alert.alert("Title Required", "Please enter a title for your purchase plan collection.");
      return;
    }
    const newCol = {
      id: `col-${Date.now()}`,
      title: newPlanTitle.trim(),
      budget: newPlanBudget.trim() || "",
      description: newPlanDesc.trim() || "",
      created_at: new Date().toISOString(),
      items: [],
    };
    const updated = [newCol, ...collections];
    setCollections(updated);
    await AsyncStorage.setItem("@comparez_user_collections", JSON.stringify(updated));
    setNewPlanTitle("");
    setNewPlanBudget("");
    setNewPlanDesc("");
    setIsCreateModalVisible(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleOpenCollectionItem = (it) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (it.type === "product") {
      navigation.navigate("ProductIntelligence", { productId: it.id, product: it });
    } else if (it.type === "comparison") {
      navigation.navigate("ProductComparison", { productIds: it.productIds || [] });
    } else if (it.type === "article") {
      navigation.navigate("DiscoverArticle", { articleId: it.id, article: it });
    } else {
      navigation.navigate("AIResearch", { initialQuery: it.title || it.subtitle || "Purchase research" });
    }
  };

  const renderCollectionCard = ({ item: col }) => (
    <View style={[styles.card, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
      <View style={styles.cardHeader}>
        <View style={[styles.cardTag, { backgroundColor: "rgba(59, 130, 246, 0.15)" }]}>
          <Ionicons name="folder" size={11} color="#3B82F6" />
          <Text style={[FONTS.monoBold, { fontSize: 10, color: "#3B82F6", marginLeft: 4 }]}>
            PURCHASE PLAN
          </Text>
        </View>
        {col.budget ? (
          <View style={[styles.budgetBadge, { backgroundColor: `${themeColors.coriander || "#059669"}18`, marginLeft: 8 }]}>
            <Ionicons name="wallet-outline" size={11} color={themeColors.coriander || "#059669"} />
            <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.coriander || "#059669", marginLeft: 4 }]}>
              {col.budget}
            </Text>
          </View>
        ) : null}
        <TouchableOpacity
          style={[styles.iconBtn, { marginLeft: "auto" }]}
          onPress={() => deleteCollection(col.id)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="trash-outline" size={16} color={themeColors.inkFaint} />
        </TouchableOpacity>
      </View>

      <Text style={[FONTS.uiBodyBold, { fontSize: 16, color: themeColors.ink, marginTop: 8 }]}>
        {col.title}
      </Text>
      {col.description ? (
        <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, marginTop: 4, lineHeight: 18 }]} numberOfLines={2}>
          {col.description}
        </Text>
      ) : null}

      {/* Items list in collection */}
      <View style={styles.collectionItemsList}>
        <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.inkFaint, letterSpacing: 0.5, marginBottom: 6 }]}>
          GROUPED ASSETS ({col.items?.length || 0})
        </Text>
        {col.items && col.items.length > 0 ? (
          col.items.map((it) => (
            <TouchableOpacity
              key={it.id || it.title}
              style={[styles.collectionItemRow, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}
              onPress={() => handleOpenCollectionItem(it)}
              activeOpacity={0.7}
            >
              <Ionicons
                name={
                  it.type === "product"
                    ? "basket-outline"
                    : it.type === "comparison"
                    ? "git-compare-outline"
                    : it.type === "article"
                    ? "newspaper-outline"
                    : "sparkles-outline"
                }
                size={14}
                color={themeColors.primary}
              />
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.ink }]} numberOfLines={1}>
                  {it.title}
                </Text>
                {it.price || it.subtitle ? (
                  <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkSoft }]} numberOfLines={1}>
                    {it.price ? `${it.price} • ` : ""}{it.subtitle || ""}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                onPress={() => removeItemFromCollection(col.id, it.id)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={{ padding: 4 }}
              >
                <Ionicons name="close" size={14} color={themeColors.inkFaint} />
              </TouchableOpacity>
            </TouchableOpacity>
          ))
        ) : (
          <Text style={[FONTS.uiBody, { fontSize: 12, color: themeColors.inkFaint, fontStyle: "italic", marginVertical: 4 }]}>
            No products or research grouped yet.
          </Text>
        )}
      </View>

      {/* Card footer */}
      <View style={[styles.cardFooter, { borderTopColor: themeColors.line }]}>
        <TouchableOpacity
          style={styles.actionLink}
          onPress={() => {
            navigation.navigate("AIResearch", {
              initialQuery: `Evaluate my purchase plan for "${col.title}" with budget ${col.budget || "unspecified"}. Are there better alternative models or value considerations?`,
            });
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Ionicons name="sparkles" size={12} color={themeColors.primary} style={{ marginRight: 4 }} />
            <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.primary }]}>
              AI Purchase Advisor →
            </Text>
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderSavedItem = ({ item }) => {
    const isConv = !!item.title;
    const title = item.title || item.query;
    const dateStr = item.updated_at || item.created_at || item.savedAt;

    return (
      <View style={[styles.card, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
        <View style={styles.cardHeader}>
          <View style={[styles.cardTag, { backgroundColor: `${themeColors.primary}18` }]}>
            <Ionicons name={isConv ? "chatbubbles" : "sparkles"} size={11} color={themeColors.primary} />
            <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.primary, marginLeft: 4 }]}>
              {isConv ? (item.mode || "RESEARCH").toUpperCase() : "SAVED NOTE"}
            </Text>
          </View>
          {dateStr && (
            <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkFaint, marginLeft: "auto" }]}>
              {new Date(dateStr).toLocaleDateString([], { month: "short", day: "numeric" })}
            </Text>
          )}
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => (isConv ? deleteConversation(item.id) : deleteAnswer(item.id))}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="trash-outline" size={16} color={themeColors.inkFaint} />
          </TouchableOpacity>
        </View>

        <Text style={[FONTS.uiBodyBold, { fontSize: 16, color: themeColors.ink, marginTop: 8 }]}>
          {title}
        </Text>

        {item.summary ? (
          <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, marginTop: 6, lineHeight: 20 }]} numberOfLines={3}>
            {item.summary}
          </Text>
        ) : null}

        {/* Sources badge */}
        {item.sources && item.sources.length > 0 && (
          <View style={styles.sourcesRow}>
            <Ionicons name="globe-outline" size={12} color={themeColors.inkFaint} />
            <Text style={[FONTS.mono, { fontSize: 11, color: themeColors.inkFaint, marginLeft: 5 }]}>
              {item.sources.length} cited source{item.sources.length > 1 ? "s" : ""}
            </Text>
          </View>
        )}

        {/* Actions */}
        <View style={[styles.cardFooter, { borderTopColor: themeColors.line }]}>
          <TouchableOpacity
            style={styles.actionLink}
            onPress={() => {
              if (isConv) {
                navigation.navigate("AIResearch", {
                  conversationId: item.id,
                  initialQuery: item.title,
                  mode: item.mode || "all",
                });
              } else {
                navigation.navigate("AIResearch", { initialQuery: item.query });
              }
            }}
          >
            <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.primary }]}>
              {isConv ? "Resume Conversation →" : "Continue Research →"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => handleShareAnswer(item)}
          >
            <Ionicons name="share-outline" size={16} color={themeColors.inkSoft} />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderWishlistProduct = ({ item }) => {
    const price = item.benchmark_price || item.benchmarkPrice || item.price || (item.listings && item.listings[0]?.price) || 0;
    const name = item.name || item.title || "Product";
    const brand = item.brand || "Brand";

    return (
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          navigation.navigate("ProductIntelligence", { product: item, productId: item.id });
        }}
        style={[styles.card, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}
      >
        <View style={styles.productRow}>
          {item.image_url || item.image ? (
            <Image
              source={{ uri: item.image_url || item.image }}
              style={styles.productImage}
              resizeMode="contain"
            />
          ) : (
            <View style={[styles.productImagePlaceholder, { backgroundColor: themeColors.paper }]}>
              <Ionicons name="basket-outline" size={24} color={themeColors.inkFaint} />
            </View>
          )}

          <View style={styles.productInfo}>
            <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.primary, textTransform: "uppercase" }]}>
              {brand}
            </Text>
            <Text style={[FONTS.uiBodyBold, { fontSize: 14, color: themeColors.ink, marginTop: 2 }]} numberOfLines={2}>
              {name}
            </Text>
            <Text style={[FONTS.monoBold, { fontSize: 16, color: themeColors.coriander || "#059669", marginTop: 4 }]}>
              {price > 0 ? `₹${price.toLocaleString("en-IN")}` : "Unverified"}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.heartBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              toggleWishlist(item);
            }}
          >
            <Ionicons name="bookmark" size={20} color={themeColors.primary} />
          </TouchableOpacity>
        </View>

        <View style={[styles.productActions, { borderTopColor: themeColors.line }]}>
          <TouchableOpacity
            style={[styles.compareBtn, { backgroundColor: themeColors.paper }]}
            onPress={() => navigation.navigate("ProductIntelligence", { product: item, productId: item.id })}
          >
            <Ionicons name="analytics-outline" size={13} color={themeColors.ink} />
            <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.ink, marginLeft: 5 }]}>
              View Verified Intelligence
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  const renderHistoryItem = ({ item }) => (
    <View style={[styles.historyRow, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
      <TouchableOpacity
        style={styles.historyTextWrap}
        onPress={() => navigation.navigate("AIResearch", { initialQuery: item })}
      >
        <Ionicons name="time-outline" size={16} color={themeColors.inkFaint} />
        <Text style={[FONTS.uiBody, { fontSize: 14, color: themeColors.ink, marginLeft: 10, flex: 1 }]}>
          {item}
        </Text>
      </TouchableOpacity>

      <View style={styles.historyRightActions}>
        <TouchableOpacity
          style={styles.miniCompareBtn}
          onPress={() => navigation.navigate("Search", { query: item })}
        >
          <Text style={[FONTS.uiBodyBold, { fontSize: 11, color: themeColors.primary }]}>
            Prices
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => deleteHistoryItem(item)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="close" size={16} color={themeColors.inkFaint} />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: themeColors.paper }]}>
      <BrandHeader editorial title="Library" />

      {/* ── Tabs Segmented Bar ── */}
      <View style={{ borderBottomWidth: 1, borderBottomColor: themeColors.line }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsBarScroll}
        >
          {[
            { id: "answers", label: `Chats (${conversations.length + savedAnswers.length})`, icon: "chatbubbles-outline" },
            { id: "products", label: `Wishlist (${wishlist.length})`, icon: "heart-outline" },
            { id: "articles", label: `Articles (${savedArticles.length})`, icon: "newspaper-outline" },
            { id: "collections", label: `Collections (${collections.length})`, icon: "folder-open-outline" },
            { id: "history", label: `History (${searchHistory.length})`, icon: "time-outline" },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[
                  styles.tabScrollItem,
                  isActive && [styles.activeTabItem, { borderBottomColor: themeColors.primary }],
                ]}
                onPress={() => {
                  setActiveTab(tab.id);
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                }}
              >
                <Ionicons
                  name={tab.icon}
                  size={14}
                  color={isActive ? themeColors.primary : themeColors.inkSoft}
                />
                <Text
                  style={[
                    FONTS.uiBodyBold,
                    {
                      fontSize: 12,
                      marginLeft: 6,
                      color: isActive ? themeColors.primary : themeColors.inkSoft,
                    },
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* ── Content List ── */}
      {activeTab === "answers" && (
        <FlatList
          data={[...conversations, ...savedAnswers]}
          keyExtractor={(item, index) => (item.id ? String(item.id) : String(index))}
          renderItem={renderSavedItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyIconCircle, { backgroundColor: `${themeColors.primary}15` }]}>
                <Ionicons name="chatbubbles-outline" size={30} color={themeColors.primary} />
              </View>
              <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink, marginTop: 12 }]}>
                No conversations or notes yet
              </Text>
              <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, textAlign: "center", marginTop: 4, paddingHorizontal: 32 }]}>
                Ask CompareZ AI anything. Your multi-turn conversations and bookmarked notes will be saved here.
              </Text>
              <TouchableOpacity
                style={[styles.primaryActionBtn, { backgroundColor: themeColors.primary }]}
                onPress={() => navigation.navigate("AIResearch")}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#FFFFFF" }]}>
                  Start AI Research
                </Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {activeTab === "products" && (
        <FlatList
          data={[...savedProducts, ...(wishlist || []).filter((w) => !savedProducts.some((p) => p.id === w.id))]}
          keyExtractor={(item, index) => item.id || String(index)}
          renderItem={renderWishlistProduct}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyIconCircle, { backgroundColor: `${themeColors.primary}15` }]}>
                <Ionicons name="bookmark-outline" size={30} color={themeColors.primary} />
              </View>
              <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink, marginTop: 12 }]}>
                No saved products yet
              </Text>
              <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, textAlign: "center", marginTop: 4, paddingHorizontal: 32 }]}>
                Bookmark products from Shopping or AI Research to review verified specifications and comparisons anytime.
              </Text>
              <TouchableOpacity
                style={[styles.primaryActionBtn, { backgroundColor: themeColors.primary }]}
                onPress={() => navigation.navigate("Shopping")}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#FFFFFF" }]}>
                  Browse Products
                </Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {activeTab === "articles" && (
        <FlatList
          data={savedArticles}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <View style={[styles.card, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
              <View style={styles.cardHeader}>
                <View style={[styles.cardTag, { backgroundColor: "rgba(139, 92, 246, 0.15)" }]}>
                  <Ionicons name="sparkles" size={11} color="#8B5CF6" />
                  <Text style={[FONTS.monoBold, { fontSize: 10, color: "#8B5CF6", marginLeft: 4 }]}>
                    {item.tag || "DISCOVER ARTICLE"}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={() => deleteSavedArticle(item.id)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="trash-outline" size={16} color={themeColors.inkFaint} />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                onPress={() => navigation.navigate("DiscoverArticle", { article: item, articleId: item.id })}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 16, color: themeColors.ink, marginTop: 8 }]}>
                  {item.title}
                </Text>
                {item.subtitle ? (
                  <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, marginTop: 4, lineHeight: 18 }]} numberOfLines={2}>
                    {item.subtitle}
                  </Text>
                ) : null}
              </TouchableOpacity>
            </View>
          )}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyIconCircle, { backgroundColor: "rgba(139, 92, 246, 0.15)" }]}>
                <Ionicons name="newspaper-outline" size={30} color="#8B5CF6" />
              </View>
              <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink, marginTop: 12 }]}>
                No saved articles
              </Text>
              <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, textAlign: "center", marginTop: 4, paddingHorizontal: 32 }]}>
                Bookmark guides and consumer intelligence articles from Discover to read them anytime.
              </Text>
              <TouchableOpacity
                style={[styles.primaryActionBtn, { backgroundColor: "#8B5CF6" }]}
                onPress={() => navigation.navigate("Discover")}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#FFFFFF" }]}>
                  Open Discover
                </Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {activeTab === "collections" && (
        <FlatList
          data={collections}
          keyExtractor={(item) => item.id}
          renderItem={renderCollectionCard}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={styles.collectionsHeader}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.inkFaint, letterSpacing: 0.5 }]}>
                  PURCHASE PLANS & RESEARCH
                </Text>
                <Text style={[FONTS.uiBody, { fontSize: 12, color: themeColors.inkSoft, marginTop: 2 }]}>
                  Group products, comparisons and articles into actionable purchase plans.
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.addCollectionBtn, { backgroundColor: themeColors.primary }]}
                onPress={() => setIsCreateModalVisible(true)}
              >
                <Ionicons name="add" size={15} color="#FFFFFF" />
                <Text style={[FONTS.uiBodyBold, { fontSize: 11, color: "#FFFFFF", marginLeft: 4 }]}>
                  New Plan
                </Text>
              </TouchableOpacity>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyIconCircle, { backgroundColor: "rgba(59, 130, 246, 0.15)" }]}>
                <Ionicons name="folder-open-outline" size={30} color="#3B82F6" />
              </View>
              <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink, marginTop: 12 }]}>
                No purchase plans yet
              </Text>
              <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, textAlign: "center", marginTop: 4, paddingHorizontal: 32 }]}>
                Create collections like "New Laptop Purchase" or "Travel Audio" to organize your comparisons and verified intelligence.
              </Text>
              <TouchableOpacity
                style={[styles.primaryActionBtn, { backgroundColor: "#3B82F6" }]}
                onPress={() => setIsCreateModalVisible(true)}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#FFFFFF" }]}>
                  Create First Plan
                </Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {activeTab === "history" && (
        <FlatList
          data={searchHistory}
          keyExtractor={(item, idx) => `${item}-${idx}`}
          renderItem={renderHistoryItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            searchHistory.length > 0 ? (
              <View style={styles.historyHeader}>
                <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.inkFaint }]}>
                  RECENT QUERIES
                </Text>
                <TouchableOpacity onPress={clearAllHistory}>
                  <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.tomato || "#EF4444" }]}>
                    Clear all
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyIconCircle, { backgroundColor: `${themeColors.primary}15` }]}>
                <Ionicons name="time-outline" size={30} color={themeColors.primary} />
              </View>
              <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink, marginTop: 12 }]}>
                No search history
              </Text>
              <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, textAlign: "center", marginTop: 4, paddingHorizontal: 32 }]}>
                Your recent searches and price comparisons will appear here.
              </Text>
            </View>
          }
        />
      )}

      {/* ── Create Collection Modal ── */}
      <Modal
        visible={isCreateModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsCreateModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
            <View style={styles.modalHeader}>
              <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink }]}>
                New Purchase Plan
              </Text>
              <TouchableOpacity onPress={() => setIsCreateModalVisible(false)}>
                <Ionicons name="close" size={20} color={themeColors.inkFaint} />
              </TouchableOpacity>
            </View>

            <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.inkFaint, marginTop: 14, letterSpacing: 0.5 }]}>
              COLLECTION TITLE
            </Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: themeColors.paper, borderColor: themeColors.line, color: themeColors.ink }]}
              placeholder="e.g. Home Espresso Setup, Gaming PC 2026"
              placeholderTextColor={themeColors.inkFaint}
              value={newPlanTitle}
              onChangeText={setNewPlanTitle}
            />

            <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.inkFaint, marginTop: 12, letterSpacing: 0.5 }]}>
              TARGET BUDGET (OPTIONAL)
            </Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: themeColors.paper, borderColor: themeColors.line, color: themeColors.ink }]}
              placeholder="e.g. ₹50,000 or ₹1.5 Lakhs"
              placeholderTextColor={themeColors.inkFaint}
              value={newPlanBudget}
              onChangeText={setNewPlanBudget}
            />

            <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.inkFaint, marginTop: 12, letterSpacing: 0.5 }]}>
              NOTES OR GOALS (OPTIONAL)
            </Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: themeColors.paper, borderColor: themeColors.line, color: themeColors.ink, height: 60 }]}
              placeholder="e.g. Looking for dual-boiler machine with PID control..."
              placeholderTextColor={themeColors.inkFaint}
              multiline
              value={newPlanDesc}
              onChangeText={setNewPlanDesc}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, { borderColor: themeColors.line }]}
                onPress={() => setIsCreateModalVisible(false)}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.inkSoft }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, { backgroundColor: themeColors.primary }]}
                onPress={createCollection}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#FFFFFF" }]}>
                  Save Plan
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  tabsBar: {
    flexDirection: "row",
    borderBottomWidth: 1,
    paddingHorizontal: 8,
  },
  tabsBarScroll: {
    flexDirection: "row",
    paddingHorizontal: 12,
  },
  tabScrollItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  activeTabItem: {
    borderBottomWidth: 2,
  },
  budgetBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  collectionsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  addCollectionBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  collectionItemsList: {
    marginTop: 10,
  },
  collectionItemRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalBox: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    ...SHADOWS.md,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 6,
    fontSize: 13,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 20,
    gap: 10,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
  },
  modalSaveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 8,
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
    ...SHADOWS.sm,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  cardTag: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  iconBtn: {
    padding: 4,
  },
  sourcesRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  actionLink: {
    paddingVertical: 4,
  },
  productRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  productImage: {
    width: 60,
    height: 60,
    borderRadius: 8,
  },
  productImagePlaceholder: {
    width: 60,
    height: 60,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  productInfo: {
    flex: 1,
    marginLeft: 12,
  },
  heartBtn: {
    padding: 8,
  },
  productActions: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  compareBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: 8,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  historyTextWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  historyRightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  miniCompareBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "rgba(22, 132, 91, 0.08)",
  },
  historyHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  emptyWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryActionBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    marginTop: 18,
  },
});

export default LibraryScreen;
