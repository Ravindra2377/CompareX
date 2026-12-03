import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import { Ionicons } from "./Icon";
import ScreenHeader from "./ScreenHeader";
import { FONTS } from "../config/theme";
import { useTheme } from "../context/ThemeContext";

export default function BrandHeader({
  editorial = false,
  backgroundColor,
  showBack = false,
  onBackPress,
  showProfile = true,
  onProfilePress,
  rightComponent,
}) {
  const { themeColors } = useTheme();
  let navigation = null;
  try {
    navigation = useNavigation();
  } catch { }

  const handleProfile = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onProfilePress) {
      onProfilePress();
      return;
    }
    navigation?.navigate?.("Profile");
  };

  const resolvedRight =
    rightComponent !== undefined ? (
      rightComponent
    ) : showProfile ? (
      <TouchableOpacity
        onPress={handleProfile}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Profile and settings"
        style={{
          width: 38,
          height: 38,
          borderRadius: 19,
          borderWidth: 1,
          borderColor: themeColors.line || themeColors.border,
          backgroundColor: themeColors.card,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons
          name="person-outline"
          size={19}
          color={themeColors.ink || themeColors.textPrimary}
        />
      </TouchableOpacity>
    ) : null;

  return (
    <ScreenHeader
      leftAlign
      showBack={showBack}
      onBackPress={onBackPress}
      rightComponent={resolvedRight}
      backgroundColor={backgroundColor || themeColors.paper}
      style={{ borderBottomWidth: 0 }}
      centerComponent={
        <View>
          <Text
            style={[
              editorial ? FONTS.editorialBold : FONTS.heading,
              {
                fontSize: editorial ? 28 : 22,
                color: themeColors.ink,
                letterSpacing: editorial ? -0.8 : -0.5,
              },
            ]}
          >
            CompareZ
          </Text>
        </View>
      }
    />
  );
}
