import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Ionicons } from "../components/Icon";
import TrueCostCard from "../components/TrueCostCard";
import WhereToBuy from "../components/WhereToBuy";
import { useTheme } from "../context/ThemeContext";
import { FONTS, RADIUS } from "../config/theme";
import LocationService from "../services/LocationService";
import DecisionService, {
  COST_CATEGORIES,
  calculateTrueCostLocal,
  getDefaultTrueCostPresets,
} from "../services/DecisionService";

const YEAR_OPTIONS = [3, 4, 5, 7];

function parseNum(val) {
  const cleaned = String(val || "").replace(/[^0-9.]/g, "");
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export default function TrueCostScreen({ navigation, route }) {
  const { themeColors } = useTheme();
  const presets = useMemo(() => getDefaultTrueCostPresets(), []);
  const initialCat =
    route?.params?.category === COST_CATEGORIES.SMARTPHONE
      ? COST_CATEGORIES.SMARTPHONE
      : COST_CATEGORIES.AIR_CONDITIONER;

  const [category, setCategory] = useState(initialCat);

  const initialPreset = useMemo(
    () => presets.find((p) => p.category === initialCat) || presets[0],
    [presets, initialCat]
  );

  const incomingProducts = Array.isArray(route?.params?.products) && route.params.products.length > 0
    ? route.params.products
    : null;

  const regionalTariff = useMemo(() => LocationService.getRegionalTariff(), []);

  const [years, setYears] = useState(initialPreset.request.ownership_years);
  const [electricityRate, setElectricityRate] = useState(
    String(regionalTariff?.rate || initialPreset.request.electricity_rate_per_kwh || 8)
  );
  const [products, setProducts] = useState(() =>
    (incomingProducts || initialPreset.request.products).map((p) => ({
      ...p,
      _costedName: String(p.name || "").trim().toLowerCase(),
    }))
  );

  const switchCategory = (nextCat) => {
    Haptics.selectionAsync();
    setCategory(nextCat);
    const preset = presets.find((p) => p.category === nextCat) || presets[0];
    setYears(preset.request.ownership_years);
    setElectricityRate(String(preset.request.electricity_rate_per_kwh || 8));
    setProducts(
      preset.request.products.map((p) => ({
        ...p,
        _costedName: String(p.name || "").trim().toLowerCase(),
      }))
    );
  };

  const handleYearsChange = (nextYears) => {
    Haptics.selectionAsync();
    setYears(nextYears);
    // Changing ownership horizon invalidates prior smartphone resale estimates so stale values are not reused
    if (category === COST_CATEGORIES.SMARTPHONE) {
      setProducts((prev) =>
        prev.map((item) => ({
          ...item,
          estimated_resale_value: undefined,
        }))
      );
    }
  };

  const normalizeProductIdentity = (name = "") =>
    String(name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();

  const updateProductField = (index, field, rawValue) => {
    setProducts((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        // Require exact normalized product identity to retain cost assumptions.
        // Changing e.g. "Apple iPhone 15 Pro" -> "Apple iPhone 16 Pro" clears stale cost data.
        if (field === "name") {
          const nextKey = normalizeProductIdentity(rawValue);
          const prevKey = normalizeProductIdentity(item._costedName || "");
          const hasCosts = Boolean(
            item.purchase_price || item.annual_kwh || item.estimated_resale_value
          );
          if (hasCosts && prevKey && nextKey !== prevKey) {
            return {
              id: `custom-${idx}`,
              name: rawValue,
              purchase_price: 0,
              annual_kwh: 0,
              _costedName: "",
            };
          }
          return {
            ...item,
            name: rawValue,
          };
        }
        return {
          ...item,
          _costedName: item.name,
          [field]: parseNum(rawValue),
        };
      })
    );
  };

  const calculation = useMemo(
    () =>
      calculateTrueCostLocal({
        category,
        ownership_years: years,
        electricity_rate_per_kwh: parseNum(electricityRate) || 8,
        products,
      }),
    [category, years, electricityRate, products]
  );

  const isAC = category === COST_CATEGORIES.AIR_CONDITIONER;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: themeColors.paper || themeColors.background }]}
      edges={["top"]}
    >
      {/* Header */}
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
            True Cost Intelligence
          </Text>
          <Text
            style={[
              FONTS.uiBody,
              { fontSize: 12.5, color: themeColors.inkSoft || themeColors.textSecondary },
            ]}
          >
            Compare total ownership cost, not just sticker price
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => switchCategory(category)}
          style={[
            styles.resetBtn,
            { backgroundColor: themeColors.card, borderColor: themeColors.line || themeColors.border },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Reset estimates"
        >
          <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: themeColors.primary }]}>
            Reset
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Category Switcher */}
        <View style={styles.segmentRow}>
          <TouchableOpacity
            onPress={() => switchCategory(COST_CATEGORIES.AIR_CONDITIONER)}
            style={[
              styles.segmentBtn,
              {
                backgroundColor: isAC ? themeColors.primary : themeColors.card,
                borderColor: isAC ? themeColors.primary : themeColors.line || themeColors.border,
              },
            ]}
          >
            <Ionicons
              name="snow-outline"
              size={15}
              color={isAC ? "#FFFFFF" : themeColors.ink || themeColors.textPrimary}
            />
            <Text
              style={[
                FONTS.uiBodyBold,
                {
                  fontSize: 13,
                  marginLeft: 6,
                  color: isAC ? "#FFFFFF" : themeColors.ink || themeColors.textPrimary,
                },
              ]}
            >
              Air Conditioners
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => switchCategory(COST_CATEGORIES.SMARTPHONE)}
            style={[
              styles.segmentBtn,
              {
                backgroundColor: !isAC ? themeColors.primary : themeColors.card,
                borderColor: !isAC ? themeColors.primary : themeColors.line || themeColors.border,
              },
            ]}
          >
            <Ionicons
              name="phone-portrait-outline"
              size={15}
              color={!isAC ? "#FFFFFF" : themeColors.ink || themeColors.textPrimary}
            />
            <Text
              style={[
                FONTS.uiBodyBold,
                {
                  fontSize: 13,
                  marginLeft: 6,
                  color: !isAC ? "#FFFFFF" : themeColors.ink || themeColors.textPrimary,
                },
              ]}
            >
              Smartphones
            </Text>
          </TouchableOpacity>
        </View>

        {/* Ownership Period & Electricity Rate */}
        <View
          style={[
            styles.controlsCard,
            { backgroundColor: themeColors.card, borderColor: themeColors.line || themeColors.border },
          ]}
        >
          <Text
            style={[
              FONTS.uiBodyBold,
              { fontSize: 12.5, color: themeColors.inkSoft || themeColors.textSecondary, marginBottom: 8 },
            ]}
          >
            Ownership horizon
          </Text>
          <View style={styles.yearRow}>
            {YEAR_OPTIONS.map((yr) => {
              const active = years === yr;
              return (
                <TouchableOpacity
                  key={yr}
                  onPress={() => handleYearsChange(yr)}
                  style={[
                    styles.yearChip,
                    {
                      backgroundColor: active ? themeColors.primary : "transparent",
                      borderColor: active ? themeColors.primary : themeColors.line || themeColors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      FONTS.uiBodyBold,
                      {
                        fontSize: 12.5,
                        color: active ? "#FFFFFF" : themeColors.ink || themeColors.textPrimary,
                      },
                    ]}
                  >
                    {yr} years
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {isAC && (
            <>
              <View style={styles.rateRow}>
                <Text
                  style={[
                    FONTS.uiBody,
                    { fontSize: 13, color: themeColors.ink || themeColors.textPrimary, flex: 1 },
                  ]}
                >
                  Electricity tariff (₹ / kWh)
                </Text>
                <TextInput
                  value={electricityRate}
                  onChangeText={setElectricityRate}
                  keyboardType="numeric"
                  style={[
                    styles.smallInput,
                    {
                      color: themeColors.ink || themeColors.textPrimary,
                      borderColor: themeColors.line || themeColors.border,
                      backgroundColor: themeColors.paper || themeColors.background,
                    },
                  ]}
                />
              </View>
              {regionalTariff?.note ? (
                <Text
                  style={[
                    FONTS.uiBody,
                    {
                      fontSize: 11,
                      color: themeColors.inkFaint || themeColors.textTertiary,
                      marginTop: 6,
                    },
                  ]}
                >
                  {regionalTariff.note}
                </Text>
              ) : null}
            </>
          )}
        </View>

        {/* Deterministic True Cost Output Card */}
        <TrueCostCard calculation={calculation} style={{ marginTop: 14 }} />

        {/* Editable Inputs for Product A and Product B */}
        <Text
          style={[
            FONTS.uiBodyBold,
            {
              fontSize: 13,
              color: themeColors.inkSoft || themeColors.textSecondary,
              marginTop: 18,
              marginBottom: 8,
            },
          ]}
        >
          Customize your inputs (all estimates editable)
        </Text>

        {products.map((prod, idx) => (
          <View
            key={prod.id || idx}
            style={[
              styles.inputCard,
              {
                backgroundColor: themeColors.card,
                borderColor: themeColors.line || themeColors.border,
              },
            ]}
          >
            <TextInput
              value={prod.name}
              onChangeText={(v) => updateProductField(idx, "name", v)}
              style={[
                FONTS.uiBodyBold,
                styles.nameInput,
                {
                  color: themeColors.ink || themeColors.textPrimary,
                  borderBottomColor: themeColors.line || themeColors.border,
                },
              ]}
              placeholder={`Option ${idx + 1} name`}
              placeholderTextColor={themeColors.textTertiary}
            />

            <View style={styles.gridRow}>
              <View style={styles.gridField}>
                <Text style={[FONTS.uiBody, styles.fieldLabel, { color: themeColors.inkSoft || themeColors.textSecondary }]}>
                  Purchase price (₹)
                </Text>
                <TextInput
                  value={String(prod.purchase_price || "")}
                  onChangeText={(v) => updateProductField(idx, "purchase_price", v)}
                  keyboardType="numeric"
                  style={[
                    styles.numInput,
                    {
                      color: themeColors.ink || themeColors.textPrimary,
                      borderColor: themeColors.line || themeColors.border,
                    },
                  ]}
                />
              </View>

              {isAC ? (
                <View style={styles.gridField}>
                  <Text style={[FONTS.uiBody, styles.fieldLabel, { color: themeColors.inkSoft || themeColors.textSecondary }]}>
                    Annual power (kWh/yr)
                  </Text>
                  <TextInput
                    value={String(prod.annual_kwh || "")}
                    onChangeText={(v) => updateProductField(idx, "annual_kwh", v)}
                    keyboardType="numeric"
                    style={[
                      styles.numInput,
                      {
                        color: themeColors.ink || themeColors.textPrimary,
                        borderColor: themeColors.line || themeColors.border,
                      },
                    ]}
                  />
                </View>
              ) : (
                <View style={styles.gridField}>
                  <Text style={[FONTS.uiBody, styles.fieldLabel, { color: themeColors.inkSoft || themeColors.textSecondary }]}>
                    Est. resale value (₹)
                  </Text>
                  <TextInput
                    value={String(prod.estimated_resale_value ?? "")}
                    onChangeText={(v) => updateProductField(idx, "estimated_resale_value", v)}
                    keyboardType="numeric"
                    style={[
                      styles.numInput,
                      {
                        color: themeColors.ink || themeColors.textPrimary,
                        borderColor: themeColors.line || themeColors.border,
                      },
                    ]}
                  />
                </View>
              )}
            </View>

            <View style={styles.gridRow}>
              {isAC ? (
                <>
                  <View style={styles.gridField}>
                    <Text style={[FONTS.uiBody, styles.fieldLabel, { color: themeColors.inkSoft || themeColors.textSecondary }]}>
                      Installation (₹)
                    </Text>
                    <TextInput
                      value={String(prod.installation_cost ?? "")}
                      onChangeText={(v) => updateProductField(idx, "installation_cost", v)}
                      keyboardType="numeric"
                      style={[
                        styles.numInput,
                        {
                          color: themeColors.ink || themeColors.textPrimary,
                          borderColor: themeColors.line || themeColors.border,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.gridField}>
                    <Text style={[FONTS.uiBody, styles.fieldLabel, { color: themeColors.inkSoft || themeColors.textSecondary }]}>
                      Servicing / yr (₹)
                    </Text>
                    <TextInput
                      value={String(prod.annual_maintenance_cost ?? "")}
                      onChangeText={(v) => updateProductField(idx, "annual_maintenance_cost", v)}
                      keyboardType="numeric"
                      style={[
                        styles.numInput,
                        {
                          color: themeColors.ink || themeColors.textPrimary,
                          borderColor: themeColors.line || themeColors.border,
                        },
                      ]}
                    />
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.gridField}>
                    <Text style={[FONTS.uiBody, styles.fieldLabel, { color: themeColors.inkSoft || themeColors.textSecondary }]}>
                      Battery replacement (₹)
                    </Text>
                    <TextInput
                      value={String(prod.battery_replacement_cost ?? "")}
                      onChangeText={(v) => updateProductField(idx, "battery_replacement_cost", v)}
                      keyboardType="numeric"
                      style={[
                        styles.numInput,
                        {
                          color: themeColors.ink || themeColors.textPrimary,
                          borderColor: themeColors.line || themeColors.border,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.gridField}>
                    <Text style={[FONTS.uiBody, styles.fieldLabel, { color: themeColors.inkSoft || themeColors.textSecondary }]}>
                      Repair allowance (₹)
                    </Text>
                    <TextInput
                      value={String(prod.expected_repair_cost ?? "")}
                      onChangeText={(v) => updateProductField(idx, "expected_repair_cost", v)}
                      keyboardType="numeric"
                      style={[
                        styles.numInput,
                        {
                          color: themeColors.ink || themeColors.textPrimary,
                          borderColor: themeColors.line || themeColors.border,
                        },
                      ]}
                    />
                  </View>
                </>
              )}
            </View>

            <WhereToBuy
              query={prod.name}
              category={isAC ? "Home Appliances" : "Smartphones"}
              compact
              surface="true_cost"
            />
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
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
  resetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    maxWidth: 760,
    width: "100%",
    alignSelf: "center",
  },
  segmentRow: {
    flexDirection: "row",
    gap: 10,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  controlsCard: {
    marginTop: 12,
    padding: 14,
    borderRadius: RADIUS?.md || 14,
    borderWidth: 1,
  },
  yearRow: {
    flexDirection: "row",
    gap: 8,
  },
  yearChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  rateRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    gap: 10,
  },
  smallInput: {
    width: 72,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    textAlign: "right",
    fontSize: 13.5,
  },
  inputCard: {
    borderRadius: RADIUS?.md || 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  nameInput: {
    fontSize: 14.5,
    paddingBottom: 8,
    marginBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  gridRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
  },
  gridField: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: 11.5,
    marginBottom: 4,
  },
  numInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13.5,
  },
});
