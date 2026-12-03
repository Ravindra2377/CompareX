import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "./Icon";
import { useTheme } from "../context/ThemeContext";
import { FONTS, RADIUS } from "../config/theme";

function formatINR(amount = 0) {
  const num = Math.round(Number(amount) || 0);
  if (num < 0) {
    return `-₹${Math.abs(num).toLocaleString("en-IN")}`;
  }
  return `₹${num.toLocaleString("en-IN")}`;
}

export default function TrueCostCard({ calculation, style }) {
  const { themeColors } = useTheme();
  if (!calculation || !Array.isArray(calculation.estimates) || calculation.estimates.length === 0) {
    return null;
  }

  const estimates = calculation.estimates;
  const isComparison = estimates.length >= 2;
  const breakdownRows = [];
  const seenKeys = new Set();
  estimates.forEach((est) => {
    (est?.breakdown || []).forEach((item) => {
      if (item?.key && !seenKeys.has(item.key)) {
        seenKeys.add(item.key);
        breakdownRows.push({ key: item.key, label: item.label });
      }
    });
  });

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: themeColors.card,
          borderColor: themeColors.line || themeColors.border,
        },
        style,
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Ionicons name="calculator-outline" size={18} color={themeColors.primary} />
          <Text
            style={[
              FONTS.uiBodyBold,
              { fontSize: 15, color: themeColors.ink || themeColors.textPrimary, marginLeft: 8 },
            ]}
          >
            True ownership cost
          </Text>
        </View>
        <View
          style={[
            styles.yearsPill,
            { backgroundColor: `${themeColors.primary}15` },
          ]}
        >
          <Text style={[FONTS.uiBodyBold, { fontSize: 11.5, color: themeColors.primary }]}>
            {calculation.ownership_years} years
          </Text>
        </View>
      </View>

      {/* Column Headers */}
      <View
        style={[
          styles.tableHeader,
          { borderBottomColor: themeColors.line || themeColors.border },
        ]}
      >
        <Text
          style={[
            FONTS.uiBodyBold,
            styles.labelCol,
            { color: themeColors.inkSoft || themeColors.textSecondary },
          ]}
        >
          Cost component
        </Text>
        {estimates.map((est, idx) => (
          <View key={est.id || idx} style={styles.valCol}>
            <Text
              numberOfLines={2}
              style={[
                FONTS.uiBodyBold,
                {
                  fontSize: 12.5,
                  color:
                    calculation.recommended_index === idx
                      ? themeColors.primary
                      : themeColors.ink || themeColors.textPrimary,
                  textAlign: "right",
                },
              ]}
            >
              {est.name}
            </Text>
          </View>
        ))}
      </View>

      {/* Breakdown Rows (union of all cost components across all compared products) */}
      {breakdownRows.map((item, rowIdx) => (
        <View
          key={item.key || rowIdx}
          style={[
            styles.tableRow,
            { borderBottomColor: themeColors.line || themeColors.border },
          ]}
        >
          <View style={styles.labelCol}>
            <Text
              style={[
                FONTS.uiBody,
                { fontSize: 13, color: themeColors.ink || themeColors.textPrimary },
              ]}
            >
              {item.label}
            </Text>
          </View>
          {estimates.map((est, colIdx) => {
            const cell = (est.breakdown || []).find((b) => b.key === item.key);
            const amt = cell ? cell.amount : 0;
            const isCredit = Boolean(cell?.is_credit && amt < 0);
            return (
              <Text
                key={`${item.key}-${colIdx}`}
                style={[
                  FONTS.uiBody,
                  styles.valCol,
                  {
                    fontSize: 13,
                    textAlign: "right",
                    color: isCredit
                      ? "#15803D"
                      : themeColors.ink || themeColors.textPrimary,
                  },
                ]}
              >
                {formatINR(amt)}
              </Text>
            );
          })}
        </View>
      ))}

      {/* Total Row */}
      <View
        style={[
          styles.totalRow,
          { backgroundColor: `${themeColors.primary}10` },
        ]}
      >
        <Text
          style={[
            FONTS.uiBodyBold,
            styles.labelCol,
            { fontSize: 14, color: themeColors.ink || themeColors.textPrimary },
          ]}
        >
          Total true cost
        </Text>
        {estimates.map((est, idx) => (
          <View key={`total-${idx}`} style={styles.valCol}>
            <Text
              style={[
                FONTS.uiBodyBold,
                {
                  fontSize: 14.5,
                  textAlign: "right",
                  color:
                    calculation.recommended_index === idx
                      ? themeColors.primary
                      : themeColors.ink || themeColors.textPrimary,
                },
              ]}
            >
              {formatINR(est.total_cost)}
            </Text>
            <Text
              style={[
                FONTS.uiBody,
                {
                  fontSize: 11,
                  textAlign: "right",
                  color: themeColors.inkSoft || themeColors.textSecondary,
                },
              ]}
            >
              {formatINR(est.monthly_cost)}/mo
            </Text>
          </View>
        ))}
      </View>

      {/* Savings Banner */}
      {isComparison && calculation.estimated_savings > 0 && calculation.recommended_name ? (
        <View
          style={[
            styles.savingsBanner,
            {
              backgroundColor: `${themeColors.primary}16`,
              borderColor: `${themeColors.primary}38`,
            },
          ]}
        >
          <View style={styles.savingsTopRow}>
            <Text
              style={[
                FONTS.uiBodyBold,
                { fontSize: 13.5, color: themeColors.primary, flex: 1 },
              ]}
            >
              Estimated savings with {calculation.recommended_name}
            </Text>
            <Text
              style={[
                FONTS.uiBodyBold,
                { fontSize: 15, color: themeColors.primary },
              ]}
            >
              {formatINR(calculation.estimated_savings)}
            </Text>
          </View>
          {calculation.payback_years ? (
            <Text
              style={[
                FONTS.uiBody,
                {
                  fontSize: 12,
                  color: themeColors.ink || themeColors.textPrimary,
                  marginTop: 4,
                },
              ]}
            >
              Higher upfront price pays back in ~{calculation.payback_years} years.
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Summary & Missing Inputs */}
      {calculation.summary ? (
        <Text
          style={[
            FONTS.uiBody,
            {
              fontSize: 13,
              lineHeight: 19,
              color: themeColors.ink || themeColors.textPrimary,
              marginTop: 10,
            },
          ]}
        >
          {calculation.summary}
        </Text>
      ) : null}

      {Array.isArray(calculation.missing_inputs) && calculation.missing_inputs.length > 0 ? (
        <View style={styles.missingBox}>
          {calculation.missing_inputs.map((m, i) => (
            <Text key={i} style={[FONTS.uiBody, { fontSize: 12, color: "#B45309" }]}>
              • {m}
            </Text>
          ))}
        </View>
      ) : null}

      <Text
        style={[
          FONTS.uiBody,
          {
            fontSize: 11,
            color: themeColors.inkFaint || themeColors.textTertiary,
            marginTop: 10,
          },
        ]}
      >
        {calculation.disclaimer ||
          "Estimated ownership costs depend on your inputs and tariff assumptions. Actual costs vary."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS?.lg || 16,
    borderWidth: 1,
    padding: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  yearsPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  totalRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 10,
    marginTop: 8,
  },
  labelCol: {
    flex: 1.2,
    paddingRight: 8,
  },
  valCol: {
    flex: 1,
    paddingLeft: 6,
  },
  savingsBanner: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  savingsTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  missingBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
  },
});
