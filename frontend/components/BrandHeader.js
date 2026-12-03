import React, { useEffect, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import { Ionicons } from "./Icon";
import ScreenHeader from "./ScreenHeader";
import LocationPickerModal from "./LocationPickerModal";
import LocationService from "../services/LocationService";
import { FONTS } from "../config/theme";
import { useTheme } from "../context/ThemeContext";

export default function BrandHeader({
  editorial = false,
  backgroundColor,
  showBack = false,
  onBackPress,
  showProfile = true,
  showRegion = true,
  onProfilePress,
  onRegionChange,
  rightComponent,
}) {
  const { themeColors } = useTheme();
  const [city, setCity] = useState("");
  const [modalVisible, setModalVisible] = useState(false);

  let navigation = null;
  try {
    navigation = useNavigation();
  } catch {}

  useEffect(() => {
    if (!showRegion) return;
    LocationService.init().then((loc) => {
      if (loc?.city) setCity(loc.city);
    });
    const unsub = LocationService.subscribe?.((loc) => {
      setCity(loc?.city || "");
    });
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, [showRegion]);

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
    <>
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
            {showRegion && (
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setModalVisible(true);
                }}
                activeOpacity={0.75}
                style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}
              >
                <Ionicons
                  name="location-outline"
                  size={12}
                  color={themeColors.primary}
                />
                <Text
                  style={[
                    FONTS.uiBodyBold,
                    { fontSize: 12.5, color: themeColors.inkSoft, marginLeft: 4, marginRight: 3 },
                  ]}
                >
                  {city || "Set region"}
                </Text>
                <Ionicons
                  name="chevron-down"
                  size={11}
                  color={themeColors.inkFaint}
                />
              </TouchableOpacity>
            )}
          </View>
        }
      />
      {showRegion && (
        <LocationPickerModal
          visible={modalVisible}
          onClose={() => setModalVisible(false)}
          onSave={(loc) => {
            setCity(loc?.city || "");
            onRegionChange?.(loc);
          }}
        />
      )}
    </>
  );
}
