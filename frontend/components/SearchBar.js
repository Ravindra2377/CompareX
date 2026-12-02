import React from "react";
import { View, TextInput, StyleSheet, TouchableOpacity, Animated } from "react-native";
import { Ionicons } from "../components/Icon";
import { SPACING, RADIUS, FONTS } from "../config/theme";
import { useTheme } from "../context/ThemeContext";
import * as Haptics from "expo-haptics";
import LiquidGlass from "./LiquidGlass";

const SearchBar = ({
  value,
  onChangeText,
  onSubmitEditing,
  placeholder = "Search products...",
  onClear,
  onFilterPress,
  onMicPress,
  isRecording = false,
  autoFocus = false,
  testID,
}) => {
  const { themeColors } = useTheme();
  const pulseAnim = React.useRef(new Animated.Value(1)).current;
  const [focused, setFocused] = React.useState(false);

  React.useEffect(() => {
    if (isRecording) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.2,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 600,
            useNativeDriver: true,
          }),
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [isRecording]);

  return (
    <LiquidGlass
      radius={999}
      intensity={58}
      style={[
      styles.container,
      {
        borderColor: focused ? themeColors.aubergine : themeColors.line,
        borderWidth: focused ? 1.5 : 1,
        shadowColor: themeColors.ink,
        shadowOpacity: focused ? 0.08 : 0.03,
      },
      ]}
      contentStyle={styles.containerContent}
    >
      <TouchableOpacity
        style={[styles.iconWrap, { backgroundColor: "transparent" }]}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          if (onSubmitEditing) onSubmitEditing();
        }}
        accessibilityLabel="searchButton"
      >
        <Ionicons name="search" size={18} color={themeColors.ink} />
      </TouchableOpacity>
      <TextInput
        style={[styles.input, { color: themeColors.textPrimary }]}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmitEditing}
        placeholder={placeholder}
        placeholderTextColor={themeColors.textTertiary}
        returnKeyType="search"
        autoCorrect={false}
        autoFocus={autoFocus}
        selectionColor={themeColors.ink}
        testID={testID}
        accessibilityLabel={testID || "searchInput"}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {value ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              if (onClear) onClear();
            }}
            hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
            style={styles.clearBtn}
            accessibilityLabel="clearSearchButton"
          >
            <Ionicons name="close-circle" size={18} color={themeColors.textTertiary} />
          </TouchableOpacity>
          {onSubmitEditing && (
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onSubmitEditing();
              }}
              hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
              style={[
                styles.submitBtn,
                { backgroundColor: themeColors.primary || "#1F6F54" },
              ]}
              accessibilityLabel="submitSearchButton"
            >
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {/* Mic button — shown when no text typed */}
      {!value && onMicPress && (
        <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(
                isRecording
                  ? Haptics.ImpactFeedbackStyle.Heavy
                  : Haptics.ImpactFeedbackStyle.Medium
              );
              onMicPress();
            }}
            hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
            style={[styles.micBtn, { backgroundColor: isRecording ? "#EF4444" : themeColors.card, borderColor: themeColors.line, borderWidth: isRecording ? 0 : 1 }]}
            accessibilityLabel="voiceSearchButton"
          >
            <Ionicons
              name={isRecording ? "stop-circle" : "mic"}
              size={18}
              color={isRecording ? "#fff" : themeColors.ink}
            />
          </TouchableOpacity>
        </Animated.View>
      )}

      {onFilterPress && (
        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onFilterPress();
          }}
          hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
          style={styles.filterBtn}
          accessibilityLabel="filterSearchButton"
        >
          <Ionicons name="options-outline" size={20} color={themeColors.textSecondary} />
        </TouchableOpacity>
      )}
    </LiquidGlass>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 999,
    minHeight: 52,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 2,
  },
  containerContent: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: SPACING.md,
    gap: SPACING.sm,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    ...FONTS.body,
    fontWeight: "500",
    paddingVertical: 2,
  },
  clearBtn: {
    padding: 4,
  },
  submitBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  micBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    padding: 4,
  },
  filterBtn: {
    padding: 4,
    marginLeft: SPACING.xs,
  },
});

export default SearchBar;
