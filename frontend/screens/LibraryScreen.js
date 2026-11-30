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
import ScreenHeader from "../components/ScreenHeader";
import WhereToBuy from "../components/WhereToBuy";
import * as Haptics from "expo-haptics";

import ConversationService from "../services/ConversationService";
import ProductIntelligenceService from "../services/ProductIntelligenceService";
import DiscoverService from "../services/DiscoverService";
import { secureStorage } from "../services/secureStorage";

async function getAccountCollectionsKey() {
  try {
    const rawUser = await secureStorage.getItem("userData");
    if (rawUser) {
      const user = JSON.parse(rawUser);
      const uid = user?.id || user?.email || user?.userId;
      if (uid) return `@comparez_user_collections_${uid}`;
    }
  } catch {}
  return "@comparez_user_collections_guest";
}

const LibraryScreen = ({ navigation }) => {
  const { themeColors, isDark } = useTheme();
  const { wishlist, toggleWishlist } = useContext(WishlistContext);

  const [activeTab, setActiveTab] = useState("answers"); // "answers" | "products" | "articles" | "collections"
  const [searchQuery, setSearchQuery] = useState("");
  const [conversations, setConversations] = useState([]);
  const [savedAnswers, setSavedAnswers] = useState([]);
  const [searchHistory, setSearchHistory] = useState([]);
  const [savedProducts, setSavedProducts] = useState([]);
  const [savedArticles, setSavedArticles] = useState([]);
  const [collections, setCollections] = useState([]);

  // Rename Conversation Modal state
  const [isRenameModalVisible, setIsRenameModalVisible] = useState(false);
  const [renameTargetConv, setRenameTargetConv] = useState(null);
  const [renameTitleInput, setRenameTitleInput] = useState("");

  // Create Collection Modal state
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);
  const [newPlanTitle, setNewPlanTitle] = useState("");
  const [newPlanBudget, setNewPlanBudget] = useState("");
  const [newPlanDesc, setNewPlanDesc] = useState("");

  // Add Item to Plan Modal (from product/chat/article)
  const [isAddToPlanModalVisible, setIsAddToPlanModalVisible] = useState(false);
  const [selectedAssetForPlan, setSelectedAssetForPlan] = useState(null);

  // Asset Picker Modal (inside collection card)
  const [isAssetPickerModalVisible, setIsAssetPickerModalVisible] = useState(false);
  const [targetCollectionId, setTargetCollectionId] = useState(null);
  const [customItemTitle, setCustomItemTitle] = useState("");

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

      const [researchKey, historyKey] = await Promise.all([
        ConversationService.getSavedResearchKey(),
        ConversationService.getSearchHistoryKey(),
      ]);

      const answersRaw = await AsyncStorage.getItem(researchKey);
      setSavedAnswers(answersRaw ? JSON.parse(answersRaw) : []);

      const historyRaw = await AsyncStorage.getItem(historyKey);
      setSearchHistory(historyRaw ? JSON.parse(historyRaw) : []);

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

      // Load purchase plans / collections isolated by account (no forced demo data)
      const colKey = await getAccountCollectionsKey();
      const collectionsRaw = await AsyncStorage.getItem(colKey);
      if (collectionsRaw) {
        setCollections(JSON.parse(collectionsRaw));
      } else {
        setCollections([]);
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

  const togglePinConversation = async (item) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const nextPinned = !item.pinned;
    const updated = conversations
      .map((c) => (String(c.id) === String(item.id) ? { ...c, pinned: nextPinned } : c))
      .sort((a, b) => {
        const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
        if (pinDiff !== 0) return pinDiff;
        return new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime();
      });
    setConversations(updated);
    await ConversationService.togglePinConversation(item.id, nextPinned);
  };

  const openRenameModal = (item) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRenameTargetConv(item);
    setRenameTitleInput(item.title || "");
    setIsRenameModalVisible(true);
  };

  const submitRenameConversation = async () => {
    const trimmed = renameTitleInput.trim();
    if (!trimmed || !renameTargetConv) {
      Alert.alert("Title Required", "Please enter a valid conversation title.");
      return;
    }
    const targetId = renameTargetConv.id;
    const updated = conversations.map((c) =>
      String(c.id) === String(targetId) ? { ...c, title: trimmed } : c
    );
    setConversations(updated);
    setIsRenameModalVisible(false);
    setRenameTargetConv(null);
    setRenameTitleInput("");
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await ConversationService.renameConversation(targetId, trimmed);
  };

  const deleteAnswer = async (id) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const updated = savedAnswers.filter((item) => item.id !== id);
    setSavedAnswers(updated);
    const researchKey = await ConversationService.getSavedResearchKey();
    await AsyncStorage.setItem(researchKey, JSON.stringify(updated));
  };

  const deleteHistoryItem = async (queryToDelete) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const updated = searchHistory.filter((q) => q !== queryToDelete);
    setSearchHistory(updated);
    const historyKey = await ConversationService.getSearchHistoryKey();
    await AsyncStorage.setItem(historyKey, JSON.stringify(updated));
  };

  const clearAllHistory = () => {
    Alert.alert("Clear Search History?", "This removes all past search queries.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: async () => {
          const historyKey = await ConversationService.getSearchHistoryKey();
          await AsyncStorage.removeItem(historyKey);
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
    const colKey = await getAccountCollectionsKey();
    const updated = collections.filter((item) => item.id !== id);
    setCollections(updated);
    await AsyncStorage.setItem(colKey, JSON.stringify(updated));
  };

  const removeItemFromCollection = async (collectionId, itemId) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const colKey = await getAccountCollectionsKey();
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
    await AsyncStorage.setItem(colKey, JSON.stringify(updated));
  };

  const createCollection = async () => {
    if (!newPlanTitle.trim()) {
      Alert.alert("Title Required", "Please enter a title for your purchase plan collection.");
      return;
    }
    const colKey = await getAccountCollectionsKey();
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
    await AsyncStorage.setItem(colKey, JSON.stringify(updated));
    setNewPlanTitle("");
    setNewPlanBudget("");
    setNewPlanDesc("");
    setIsCreateModalVisible(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleLoadSamplePlan = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const colKey = await getAccountCollectionsKey();
    const sampleCol = {
      id: "col-sample-macbook-plan",
      is_sample: true,
      title: "New Laptop Purchase",
      budget: "₹1,30,000",
      description: "Comparison and research for high-performance everyday productivity notebook",
      created_at: new Date().toISOString(),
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
    };
    const updated = [sampleCol, ...collections];
    setCollections(updated);
    await AsyncStorage.setItem(colKey, JSON.stringify(updated));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const promptAddToPlan = (asset) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedAssetForPlan(asset);
    setIsAddToPlanModalVisible(true);
  };

  const addItemToCollection = async (collectionId, item) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const colKey = await getAccountCollectionsKey();
    const updated = collections.map((col) => {
      if (col.id === collectionId) {
        const existing = col.items || [];
        if (existing.some((it) => it.id === item.id)) {
          Alert.alert("Already in Plan", "This item is already added to this purchase plan.");
          return col;
        }
        return {
          ...col,
          items: [item, ...existing],
        };
      }
      return col;
    });
    setCollections(updated);
    await AsyncStorage.setItem(colKey, JSON.stringify(updated));
    setIsAddToPlanModalVisible(false);
    setSelectedAssetForPlan(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const openAssetPicker = (colId) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setTargetCollectionId(colId);
    setCustomItemTitle("");
    setIsAssetPickerModalVisible(true);
  };

  const addCustomNoteToPlan = async () => {
    if (!customItemTitle.trim() || !targetCollectionId) return;
    const noteItem = {
      id: `note-${Date.now()}`,
      type: "note",
      title: customItemTitle.trim(),
      subtitle: "Custom Plan Note",
    };
    await addItemToCollection(targetCollectionId, noteItem);
    setCustomItemTitle("");
    setIsAssetPickerModalVisible(false);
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
        {col.is_sample && (
          <View style={[styles.sampleTag, { backgroundColor: "rgba(245, 158, 11, 0.15)", marginLeft: 6 }]}>
            <Text style={[FONTS.monoBold, { fontSize: 9, color: "#D97706" }]}>
              EXAMPLE
            </Text>
          </View>
        )}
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

        {/* Add Asset button inside collection */}
        <TouchableOpacity
          style={[styles.addAssetRowBtn, { borderColor: themeColors.line, backgroundColor: themeColors.paper }]}
          onPress={() => openAssetPicker(col.id)}
        >
          <Ionicons name="add-circle-outline" size={14} color={themeColors.primary} />
          <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.primary, marginLeft: 6 }]}>
            + Add Product or Research to Plan
          </Text>
        </TouchableOpacity>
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
    if (item._sectionHeader) {
      return (
        <View style={styles.sectionHeaderRow}>
          <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.inkFaint, letterSpacing: 0.8 }]}>
            {item._sectionHeader}
          </Text>
          {item._showClearHistory && searchHistory.length > 0 && (
            <TouchableOpacity onPress={clearAllHistory}>
              <Text style={[FONTS.uiBodyBold, { fontSize: 11, color: themeColors.tomato || "#EF4444" }]}>
                Clear searches
              </Text>
            </TouchableOpacity>
          )}
        </View>
      );
    }

    if (item._isHistory) {
      return renderHistoryItem({ item: item.query });
    }

    const isConv = !!item.title;
    const title = item.title || item.query;
    const dateStr = item.updated_at || item.created_at || item.savedAt;

    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: themeColors.card,
            borderColor: item.pinned ? themeColors.primary : themeColors.line,
          },
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.cardTag, { backgroundColor: `${themeColors.primary}18` }]}>
            <Ionicons name={isConv ? "chatbubbles" : "sparkles"} size={11} color={themeColors.primary} />
            <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.primary, marginLeft: 4 }]}>
              {isConv ? (item.mode && item.mode !== "all" ? item.mode : "RESEARCH").toUpperCase() : "SAVED NOTE"}
            </Text>
          </View>
          {item.pinned && (
            <View style={[styles.pinBadge, { backgroundColor: `${themeColors.primary}15`, marginLeft: 6 }]}>
              <Ionicons name="pin" size={10} color={themeColors.primary} />
              <Text style={[FONTS.monoBold, { fontSize: 9, color: themeColors.primary, marginLeft: 3 }]}>
                PINNED
              </Text>
            </View>
          )}
          {dateStr && (
            <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkFaint, marginLeft: "auto", marginRight: 6 }]}>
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
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {isConv && (
              <>
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={() => togglePinConversation(item)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons
                    name={item.pinned ? "pin" : "pin-outline"}
                    size={16}
                    color={item.pinned ? themeColors.primary : themeColors.inkSoft}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={() => openRenameModal(item)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="pencil-outline" size={16} color={themeColors.inkSoft} />
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() =>
                promptAddToPlan({
                  id: String(item.id || item.title || item.query),
                  type: isConv ? "conversation" : "note",
                  title: title,
                  subtitle: item.summary ? item.summary.substring(0, 60) + "..." : "AI Research",
                })
              }
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="folder-outline" size={16} color={themeColors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => handleShareAnswer(item)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="share-outline" size={16} color={themeColors.inkSoft} />
            </TouchableOpacity>
          </View>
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

        <View style={[styles.productActions, { borderTopColor: themeColors.line, flexDirection: "row", gap: 8 }]}>
          <TouchableOpacity
            style={[styles.compareBtn, { flex: 1, backgroundColor: themeColors.paper }]}
            onPress={() => navigation.navigate("ProductIntelligence", { product: item, productId: item.id })}
          >
            <Ionicons name="analytics-outline" size={13} color={themeColors.ink} />
            <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.ink, marginLeft: 5 }]}>
              Intelligence
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.addToPlanMiniBtn, { borderColor: themeColors.line, backgroundColor: themeColors.paper }]}
            onPress={() =>
              promptAddToPlan({
                id: item.id,
                type: "product",
                title: name,
                brand,
                price: price > 0 ? `₹${price.toLocaleString("en-IN")}` : "Unverified",
                subtitle: brand,
              })
            }
          >
            <Ionicons name="folder-outline" size={13} color={themeColors.primary} />
            <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.primary, marginLeft: 4 }]}>
              + Plan
            </Text>
          </TouchableOpacity>
        </View>

        <WhereToBuy product={item} query={name} brand={brand} compact />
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

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const allProducts = [
    ...savedProducts,
    ...(wishlist || []).filter((w) => !savedProducts.some((p) => p.id === w.id)),
  ];

  const filteredProducts = normalizedQuery
    ? allProducts.filter((p) =>
        [p.name, p.title, p.brand].some((v) => String(v || "").toLowerCase().includes(normalizedQuery))
      )
    : allProducts;

  const filteredArticles = normalizedQuery
    ? savedArticles.filter((a) =>
        [a.title, a.subtitle, a.tag].some((v) => String(v || "").toLowerCase().includes(normalizedQuery))
      )
    : savedArticles;

  const filteredCollections = normalizedQuery
    ? collections.filter(
        (c) =>
          [c.title, c.description, c.budget].some((v) => String(v || "").toLowerCase().includes(normalizedQuery)) ||
          (c.items || []).some((it) => String(it.title || "").toLowerCase().includes(normalizedQuery))
      )
    : collections;

  // Integrate relevant search history into Chats (deduplicated against existing conversations/notes)
  const existingTitles = new Set(
    [...conversations, ...savedAnswers]
      .map((item) => String(item.title || item.query || "").trim().toLowerCase())
      .filter(Boolean)
  );
  const uniqueHistoryItems = searchHistory
    .filter((q) => q && !existingTitles.has(String(q).trim().toLowerCase()))
    .map((q) => ({ id: `hist-${q}`, _isHistory: true, query: q }));

  const filteredConvsAndNotes = [...conversations, ...savedAnswers].filter((item) => {
    if (!normalizedQuery) return true;
    return [item.title, item.query, item.summary, item.mode].some((v) =>
      String(v || "").toLowerCase().includes(normalizedQuery)
    );
  });

  const filteredHistoryItems = uniqueHistoryItems.filter((item) =>
    !normalizedQuery ? true : item.query.toLowerCase().includes(normalizedQuery)
  );

  // Build sectioned Chats list: PINNED, TODAY, EARLIER, RECENT SEARCHES
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayMs = todayStart.getTime();

  const pinnedChats = filteredConvsAndNotes.filter((c) => c.pinned);
  const unpinnedChats = filteredConvsAndNotes.filter((c) => !c.pinned);
  const todayChats = unpinnedChats.filter((c) => {
    const t = new Date(c.updated_at || c.created_at || c.savedAt || 0).getTime();
    return t >= todayMs;
  });
  const earlierChats = unpinnedChats.filter((c) => {
    const t = new Date(c.updated_at || c.created_at || c.savedAt || 0).getTime();
    return t < todayMs;
  });

  const chatFeedData = [];
  if (pinnedChats.length > 0) {
    chatFeedData.push({ id: "header-pinned", _sectionHeader: "PINNED" }, ...pinnedChats);
  }
  if (todayChats.length > 0) {
    chatFeedData.push({ id: "header-today", _sectionHeader: "TODAY" }, ...todayChats);
  }
  if (earlierChats.length > 0) {
    chatFeedData.push({ id: "header-earlier", _sectionHeader: "EARLIER" }, ...earlierChats);
  }
  if (filteredHistoryItems.length > 0) {
    chatFeedData.push(
      { id: "header-history", _sectionHeader: "RECENT SEARCHES", _showClearHistory: true },
      ...filteredHistoryItems
    );
  }

  const totalChatsCount = conversations.length + savedAnswers.length + uniqueHistoryItems.length;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: themeColors.paper }]}>
      <ScreenHeader
        leftAlign
        style={{ borderBottomWidth: 0 }}
        centerComponent={
          <Text
            style={[
              FONTS.editorialBold,
              {
                fontSize: 30,
                color: themeColors.ink,
                letterSpacing: -1,
              },
            ]}
          >
            Library
          </Text>
        }
      />

      {/* ── Search Saved Content ── */}
      <View style={styles.searchBarWrap}>
        <View style={[styles.searchInputBox, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
          <Ionicons name="search-outline" size={16} color={themeColors.inkFaint} />
          <TextInput
            style={[FONTS.uiBody, styles.searchInput, { color: themeColors.ink }]}
            placeholder="Search chats, products, articles, collections..."
            placeholderTextColor={themeColors.inkFaint}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery("")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={16} color={themeColors.inkFaint} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* ── Tabs Segmented Bar (4 Simplified Sections) ── */}
      <View style={{ borderBottomWidth: 1, borderBottomColor: themeColors.line }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsBarScroll}
        >
          {[
            { id: "answers", label: `Chats (${totalChatsCount})`, icon: "chatbubbles-outline" },
            { id: "products", label: `Products (${allProducts.length})`, icon: "bookmark-outline" },
            { id: "articles", label: `Articles (${savedArticles.length})`, icon: "newspaper-outline" },
            { id: "collections", label: `Collections (${collections.length})`, icon: "folder-open-outline" },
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
          data={chatFeedData}
          keyExtractor={(item, index) => (item.id ? String(item.id) : String(index))}
          renderItem={renderSavedItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyIconCircle, { backgroundColor: `${themeColors.primary}15` }]}>
                <Ionicons name={normalizedQuery ? "search-outline" : "chatbubbles-outline"} size={30} color={themeColors.primary} />
              </View>
              <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink, marginTop: 12 }]}>
                {normalizedQuery ? "No matching chats" : "No conversations or notes yet"}
              </Text>
              <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, textAlign: "center", marginTop: 4, paddingHorizontal: 32 }]}>
                {normalizedQuery
                  ? `No saved chats or searches matched "${searchQuery}".`
                  : "Ask CompareZ AI anything. Your conversations and search history will appear here."}
              </Text>
              <TouchableOpacity
                style={[styles.primaryActionBtn, { backgroundColor: themeColors.primary }]}
                onPress={() => (normalizedQuery ? setSearchQuery("") : navigation.navigate("AIResearch"))}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#FFFFFF" }]}>
                  {normalizedQuery ? "Clear Search" : "Start AI Research"}
                </Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {activeTab === "products" && (
        <FlatList
          data={filteredProducts}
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
                {normalizedQuery ? "No matching products" : "No saved products yet"}
              </Text>
              <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, textAlign: "center", marginTop: 4, paddingHorizontal: 32 }]}>
                {normalizedQuery
                  ? `No saved products matched "${searchQuery}".`
                  : "Bookmark products from Shopping or AI Research to review verified specifications and comparisons anytime."}
              </Text>
              <TouchableOpacity
                style={[styles.primaryActionBtn, { backgroundColor: themeColors.primary }]}
                onPress={() => (normalizedQuery ? setSearchQuery("") : navigation.navigate("Shopping"))}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#FFFFFF" }]}>
                  {normalizedQuery ? "Clear Search" : "Browse Products"}
                </Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {activeTab === "articles" && (
        <FlatList
          data={filteredArticles}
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
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <TouchableOpacity
                    style={styles.iconBtn}
                    onPress={() =>
                      promptAddToPlan({
                        id: item.id,
                        type: "article",
                        title: item.title,
                        subtitle: item.tag || "Discover Guide",
                      })
                    }
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="folder-outline" size={16} color={themeColors.primary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.iconBtn}
                    onPress={() => deleteSavedArticle(item.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="trash-outline" size={16} color={themeColors.inkFaint} />
                  </TouchableOpacity>
                </View>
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
                {normalizedQuery ? "No matching articles" : "No saved articles"}
              </Text>
              <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, textAlign: "center", marginTop: 4, paddingHorizontal: 32 }]}>
                {normalizedQuery
                  ? `No saved articles matched "${searchQuery}".`
                  : "Bookmark guides and consumer intelligence articles from Discover to read them anytime."}
              </Text>
              <TouchableOpacity
                style={[styles.primaryActionBtn, { backgroundColor: "#8B5CF6" }]}
                onPress={() => (normalizedQuery ? setSearchQuery("") : navigation.navigate("Discover"))}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#FFFFFF" }]}>
                  {normalizedQuery ? "Clear Search" : "Open Discover"}
                </Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {activeTab === "collections" && (
        <FlatList
          data={filteredCollections}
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
                Create purchase plans like "New Laptop Purchase" or "Travel Audio" to organize your comparisons and verified intelligence.
              </Text>
              <View style={{ flexDirection: "row", gap: 10, marginTop: 18, flexWrap: "wrap", justifyContent: "center" }}>
                <TouchableOpacity
                  style={[styles.primaryActionBtn, { backgroundColor: "#3B82F6", marginTop: 0 }]}
                  onPress={() => setIsCreateModalVisible(true)}
                >
                  <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#FFFFFF" }]}>
                    + Create First Plan
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.sampleActionBtn, { borderColor: themeColors.line, backgroundColor: themeColors.card }]}
                  onPress={handleLoadSamplePlan}
                >
                  <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.ink }]}>
                    💡 Load Example Plan
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          }
        />
      )}

      {/* ── 1. Create Collection Modal ── */}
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

      {/* ── 2. Add to Plan Modal (choose target plan for selected item) ── */}
      <Modal
        visible={isAddToPlanModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsAddToPlanModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink }]}>
                  Add to Purchase Plan
                </Text>
                <Text style={[FONTS.uiBody, { fontSize: 12, color: themeColors.inkSoft, marginTop: 2 }]} numberOfLines={1}>
                  {selectedAssetForPlan?.title || "Selected Item"}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsAddToPlanModalVisible(false)}>
                <Ionicons name="close" size={20} color={themeColors.inkFaint} />
              </TouchableOpacity>
            </View>

            <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.inkFaint, marginTop: 14, marginBottom: 8, letterSpacing: 0.5 }]}>
              SELECT DESTINATION PLAN ({collections.length})
            </Text>

            {collections.length > 0 ? (
              <ScrollView style={{ maxHeight: 220 }} showsVerticalScrollIndicator={false}>
                {collections.map((col) => (
                  <TouchableOpacity
                    key={col.id}
                    style={[styles.collectionSelectRow, { borderColor: themeColors.line, backgroundColor: themeColors.paper }]}
                    onPress={() => addItemToCollection(col.id, selectedAssetForPlan)}
                  >
                    <Ionicons name="folder" size={16} color="#3B82F6" />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.ink }]}>
                        {col.title}
                      </Text>
                      {col.budget ? (
                        <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkSoft }]}>
                          Budget: {col.budget} • {col.items?.length || 0} items
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons name="add-circle" size={18} color={themeColors.primary} />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : (
              <View style={{ paddingVertical: 16, alignItems: "center" }}>
                <Text style={[FONTS.uiBody, { fontSize: 13, color: themeColors.inkSoft, textAlign: "center" }]}>
                  You don't have any purchase plans yet.
                </Text>
                <TouchableOpacity
                  style={[styles.modalSaveBtn, { backgroundColor: themeColors.primary, marginTop: 12 }]}
                  onPress={() => {
                    setIsAddToPlanModalVisible(false);
                    setIsCreateModalVisible(true);
                  }}
                >
                  <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: "#FFFFFF" }]}>
                    + Create a Purchase Plan First
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={[styles.modalActions, { marginTop: 14 }]}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, { borderColor: themeColors.line }]}
                onPress={() => setIsAddToPlanModalVisible(false)}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.inkSoft }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── 3. Asset Picker Modal (add assets into selected plan) ── */}
      <Modal
        visible={isAssetPickerModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsAssetPickerModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: themeColors.card, borderColor: themeColors.line, maxHeight: "85%" }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink }]}>
                  Add to Purchase Plan
                </Text>
                <Text style={[FONTS.uiBody, { fontSize: 12, color: themeColors.inkSoft, marginTop: 2 }]}>
                  Select saved products or research to group into this plan
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsAssetPickerModalVisible(false)}>
                <Ionicons name="close" size={20} color={themeColors.inkFaint} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ marginTop: 12 }} showsVerticalScrollIndicator={false}>
              {/* Custom Note input */}
              <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.inkFaint, letterSpacing: 0.5, marginBottom: 6 }]}>
                CUSTOM NOTE OR REQUIREMENT
              </Text>
              <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
                <TextInput
                  style={[styles.modalInput, { flex: 1, marginTop: 0, backgroundColor: themeColors.paper, borderColor: themeColors.line, color: themeColors.ink }]}
                  placeholder="e.g. Need 16GB RAM model, check EMI offers"
                  placeholderTextColor={themeColors.inkFaint}
                  value={customItemTitle}
                  onChangeText={setCustomItemTitle}
                />
                <TouchableOpacity
                  style={[styles.modalSaveBtn, { backgroundColor: themeColors.primary, justifyContent: "center" }]}
                  onPress={addCustomNoteToPlan}
                >
                  <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: "#FFFFFF" }]}>
                    Add
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Wishlist Products */}
              {savedProducts.length > 0 && (
                <View style={{ marginBottom: 14 }}>
                  <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.inkFaint, letterSpacing: 0.5, marginBottom: 6 }]}>
                    SAVED PRODUCTS ({savedProducts.length})
                  </Text>
                  {savedProducts.map((p) => (
                    <View
                      key={p.id}
                      style={[styles.pickerAssetRow, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}
                    >
                      <Ionicons name="basket-outline" size={15} color={themeColors.primary} />
                      <View style={{ flex: 1, marginLeft: 8 }}>
                        <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.ink }]} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkSoft }]}>
                          {p.brand} {p.benchmark_price ? `• ₹${p.benchmark_price.toLocaleString("en-IN")}` : ""}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.pickerAddBtn, { backgroundColor: `${themeColors.primary}18` }]}
                        onPress={() =>
                          addItemToCollection(targetCollectionId, {
                            id: p.id,
                            type: "product",
                            title: p.name,
                            brand: p.brand,
                            price: p.benchmark_price ? `₹${p.benchmark_price.toLocaleString("en-IN")}` : "",
                            subtitle: p.brand,
                          })
                        }
                      >
                        <Text style={[FONTS.uiBodyBold, { fontSize: 11, color: themeColors.primary }]}>
                          + Add
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              {/* Saved Articles */}
              {savedArticles.length > 0 && (
                <View style={{ marginBottom: 14 }}>
                  <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.inkFaint, letterSpacing: 0.5, marginBottom: 6 }]}>
                    SAVED ARTICLES ({savedArticles.length})
                  </Text>
                  {savedArticles.map((a) => (
                    <View
                      key={a.id}
                      style={[styles.pickerAssetRow, { backgroundColor: themeColors.paper, borderColor: themeColors.line }]}
                    >
                      <Ionicons name="newspaper-outline" size={15} color="#8B5CF6" />
                      <View style={{ flex: 1, marginLeft: 8 }}>
                        <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.ink }]} numberOfLines={1}>
                          {a.title}
                        </Text>
                        <Text style={[FONTS.uiBody, { fontSize: 11, color: themeColors.inkSoft }]}>
                          {a.tag || "Discover Guide"}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.pickerAddBtn, { backgroundColor: "rgba(139, 92, 246, 0.15)" }]}
                        onPress={() =>
                          addItemToCollection(targetCollectionId, {
                            id: a.id,
                            type: "article",
                            title: a.title,
                            subtitle: a.tag || "Discover Guide",
                          })
                        }
                      >
                        <Text style={[FONTS.uiBodyBold, { fontSize: 11, color: "#8B5CF6" }]}>
                          + Add
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>

            <View style={[styles.modalActions, { marginTop: 10 }]}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, { borderColor: themeColors.line }]}
                onPress={() => setIsAssetPickerModalVisible(false)}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.inkSoft }]}>
                  Done
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── 4. Rename Conversation Modal ── */}
      <Modal
        visible={isRenameModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsRenameModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: themeColors.card, borderColor: themeColors.line }]}>
            <View style={styles.modalHeader}>
              <Text style={[FONTS.editorialBold, { fontSize: 18, color: themeColors.ink }]}>
                Rename Conversation
              </Text>
              <TouchableOpacity onPress={() => setIsRenameModalVisible(false)}>
                <Ionicons name="close" size={20} color={themeColors.inkFaint} />
              </TouchableOpacity>
            </View>

            <Text style={[FONTS.monoBold, { fontSize: 10, color: themeColors.inkFaint, marginTop: 14, letterSpacing: 0.5 }]}>
              CONVERSATION TITLE
            </Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: themeColors.paper, borderColor: themeColors.line, color: themeColors.ink }]}
              placeholder="Enter conversation title"
              placeholderTextColor={themeColors.inkFaint}
              value={renameTitleInput}
              onChangeText={setRenameTitleInput}
              autoFocus
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, { borderColor: themeColors.line }]}
                onPress={() => setIsRenameModalVisible(false)}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: themeColors.inkSoft }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, { backgroundColor: themeColors.primary }]}
                onPress={submitRenameConversation}
              >
                <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#FFFFFF" }]}>
                  Save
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
  searchBarWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchInputBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    marginLeft: 8,
    marginRight: 6,
    paddingVertical: 0,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  pinBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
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
  sampleTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  sampleActionBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
  },
  addToPlanMiniBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  addAssetRowBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    marginTop: 8,
  },
  collectionSelectRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  pickerAssetRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 6,
  },
  pickerAddBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
});

export default LibraryScreen;
