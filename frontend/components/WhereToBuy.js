import React, { useState, useEffect, useMemo } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Linking } from "react-native";
import * as Haptics from "expo-haptics";
import { Ionicons } from "./Icon";
import { useTheme } from "../context/ThemeContext";
import { FONTS, RADIUS } from "../config/theme";
import MerchantService, {
  buildDeterministicOffers,
  validateMerchantUrl,
} from "../services/MerchantService";

function resolveOfferActionLabel(offer) {
  if (offer?.action_label) {
    if (offer.link_type === "retailer_search" && offer.action_label === "View product") {
      return "Search product";
    }
    if (offer.link_type === "official_store" && !offer.listing_verified && offer.action_label === "View product") {
      return "Official store";
    }
    return offer.action_label;
  }
  if (offer?.link_type === "verified_product" && offer?.listing_verified) {
    return "View product";
  }
  if (offer?.link_type === "official_store") {
    return "Official store";
  }
  return "Search product";
}

export default function WhereToBuy({
  product,
  query,
  brand,
  category,
  compact = false,
  surface = "app",
  maxItems,
  onOpenUrl,
  style,
}) {
  const { themeColors } = useTheme();

  const resolvedParams = useMemo(() => {
    const q = query || product?.name || product?.title || "";
    const b = brand || product?.brand || "";
    const c = category || product?.category || "";
    const links = product?.source_links || product?.sourceLinks || [];
    const officialUrl = links[0]?.url || "";
    const officialTitle = links[0]?.title || "";
    return { query: q, brand: b, category: c, officialUrl, officialTitle };
  }, [product, query, brand, category]);

  const initialData = useMemo(
    () => buildDeterministicOffers(resolvedParams),
    [resolvedParams]
  );

  const [offerData, setOfferData] = useState(initialData);
  const [expanded, setExpanded] = useState(!compact);

  useEffect(() => {
    setOfferData(initialData);
  }, [initialData]);

  // Only request backend merchant links when the Where to Buy panel is expanded (lazy fetch + cached)
  useEffect(() => {
    if (!expanded || !resolvedParams.query) {
      return undefined;
    }
    let mounted = true;
    MerchantService.getOffers(resolvedParams).then((remote) => {
      if (mounted && remote?.offers?.length > 0) {
        setOfferData(remote);
      }
    });
    return () => {
      mounted = false;
    };
  }, [expanded, resolvedParams]);

  const offers = useMemo(() => {
    const list = (offerData?.offers || []).filter((o) => validateMerchantUrl(o.url));
    if (maxItems && maxItems > 0) {
      return list.slice(0, maxItems);
    }
    return list;
  }, [offerData, maxItems]);

  if (!resolvedParams.query || offers.length === 0) {
    return null;
  }

  const handleOpenOffer = async (offer) => {
    if (!offer?.url || !validateMerchantUrl(offer.url)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // Privacy-safe outbound click tracking (no private prompt or query logged)
    MerchantService.trackClick({
      merchantId: offer.merchant_id,
      merchantName: offer.merchant_name,
      linkType: offer.link_type,
      category: offerData?.category || resolvedParams.category,
      brand: offerData?.brand || resolvedParams.brand,
      surface,
      isAffiliate: offer.is_affiliate,
    });

    if (onOpenUrl) {
      onOpenUrl(offer.url, `${offer.merchant_name} — ${offer.exact_variant || resolvedParams.query}`);
      return;
    }
    try {
      await Linking.openURL(offer.url);
    } catch {}
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: themeColors.card,
          borderColor: themeColors.line || themeColors.border,
        },
        compact && styles.compactContainer,
        style,
      ]}
    >
      <TouchableOpacity
        activeOpacity={compact ? 0.75 : 1}
        disabled={!compact}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setExpanded((prev) => !prev);
        }}
        style={styles.headerRow}
      >
        <View style={styles.headerLeft}>
          <Ionicons name="bag-check-outline" size={15} color={themeColors.primary} />
          <Text
            style={[
              FONTS.uiBodyBold,
              {
                fontSize: compact ? 12.5 : 14,
                color: themeColors.ink || themeColors.textPrimary,
                marginLeft: 6,
              },
            ]}
          >
            Where to buy
          </Text>
          {compact && (
            <Text
              style={[
                FONTS.uiBody,
                {
                  fontSize: 11.5,
                  color: themeColors.inkSoft || themeColors.textSecondary,
                  marginLeft: 6,
                },
              ]}
            >
              ({offers.length} retailers)
            </Text>
          )}
        </View>
        {compact && (
          <Ionicons
            name={expanded ? "chevron-up" : "chevron-down"}
            size={15}
            color={themeColors.inkSoft || themeColors.textSecondary}
          />
        )}
      </TouchableOpacity>

      {expanded && (
        <View style={styles.listWrap}>
          {offers.map((offer, idx) => {
            const actionLabel = resolveOfferActionLabel(offer);
            return (
              <View
                key={`${offer.merchant_id}-${idx}`}
                style={[
                  styles.merchantRow,
                  idx < offers.length - 1 && {
                    borderBottomWidth: 1,
                    borderBottomColor: themeColors.line || themeColors.border,
                  },
                ]}
              >
                <View style={styles.merchantInfo}>
                  <Text
                    style={[
                      FONTS.uiBodyBold,
                      {
                        fontSize: 13.5,
                        color: themeColors.ink || themeColors.textPrimary,
                      },
                    ]}
                  >
                    {offer.merchant_name}
                  </Text>
                  <Text
                    style={[
                      FONTS.uiBody,
                      {
                        fontSize: 11.5,
                        color: themeColors.inkSoft || themeColors.textSecondary,
                        marginTop: 1,
                      },
                    ]}
                  >
                    {offer.merchant_type}
                    {offer.price_verified && offer.price > 0
                      ? ` · ₹${offer.price.toLocaleString("en-IN")}`
                      : ""}
                  </Text>
                </View>

                <TouchableOpacity
                  style={[
                    styles.viewProductBtn,
                    {
                      backgroundColor: `${themeColors.primary}15`,
                      borderColor: `${themeColors.primary}40`,
                    },
                  ]}
                  onPress={() => handleOpenOffer(offer)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      FONTS.uiBodyBold,
                      { fontSize: 12, color: themeColors.primary },
                    ]}
                  >
                    {actionLabel}
                  </Text>
                  <Ionicons
                    name="open-outline"
                    size={12}
                    color={themeColors.primary}
                    style={{ marginLeft: 4 }}
                  />
                </TouchableOpacity>
              </View>
            );
          })}

          <Text
            style={[
              FONTS.uiBody,
              styles.disclaimerText,
              { color: themeColors.inkFaint || themeColors.textTertiary },
            ]}
          >
            {offerData?.price_disclaimer ||
              "Prices and availability must be confirmed on the retailer's website."}
          </Text>

          {offerData?.affiliate_disclosure ? (
            <Text
              style={[
                FONTS.uiBody,
                styles.affiliateText,
                { color: themeColors.inkFaint || themeColors.textTertiary },
              ]}
            >
              {offerData.affiliate_disclosure}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: RADIUS?.md || 14,
    borderWidth: 1,
    padding: 14,
    marginTop: 12,
  },
  compactContainer: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 10,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  listWrap: {
    marginTop: 8,
  },
  merchantRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 9,
  },
  merchantInfo: {
    flex: 1,
    paddingRight: 10,
  },
  viewProductBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  disclaimerText: {
    fontSize: 11,
    marginTop: 8,
  },
  affiliateText: {
    fontSize: 10.5,
    marginTop: 4,
    fontStyle: "italic",
  },
});
