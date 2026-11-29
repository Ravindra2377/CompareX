import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  Alert,
  TextInput,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "./Icon";
import { FONTS, SPACING, RADIUS, SHADOWS } from "../config/theme";
import { useTheme } from "../context/ThemeContext";
import VisualIntelligenceService, {
  VISUAL_CAPABILITIES,
  VISUAL_MODES,
} from "../services/VisualIntelligenceService";
import LiveBarcodeScannerModal from "./LiveBarcodeScannerModal";

export default function VisualShoppingModal({ visible, onClose, onSelectVisualTask }) {
  const { themeColors, isDark } = useTheme();
  const [selectedMode, setSelectedMode] = useState(VISUAL_MODES.PRODUCT_SEARCH);
  const [capturedImage, setCapturedImage] = useState(null); // { uri, base64, mode, title }
  const [userQuery, setUserQuery] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [zeroRetention, setZeroRetention] = useState(true);
  const [barcodeInputVisible, setBarcodeInputVisible] = useState(false);
  const [barcodeText, setBarcodeText] = useState("");
  const [liveScannerOpen, setLiveScannerOpen] = useState(false);

  // Submit direct barcode input with GTIN checksum validation
  const handleBarcodeSubmit = (customCode) => {
    const code = (customCode || barcodeText).trim();
    if (!code) {
      Alert.alert("Barcode Required", "Please enter a barcode number.");
      return;
    }
    if (!VisualIntelligenceService.validateGTIN(code)) {
      Alert.alert(
        "Invalid Barcode Checksum",
        "The entered barcode is not a valid GS1 GTIN format. Please enter an 8, 12, 13, or 14-digit code with a valid check digit.",
      );
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const query = VisualIntelligenceService.buildVisualResearchQuery({
      mode: VISUAL_MODES.BARCODE_LOOKUP,
      barcode: code,
    });
    handleResetModal();
    onClose();
    if (onSelectVisualTask) {
      onSelectVisualTask({
        mode: VISUAL_MODES.BARCODE_LOOKUP,
        barcode: code,
        query,
        title: `Barcode ${code}`,
      });
    }
  };

  // Capture photo with physical camera
  const handleCaptureCamera = async (cap) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Camera Permission Required",
          "CompareZ needs camera access to photograph products, barcode standards, and nutrition labels.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Use Demo Sample", onPress: () => handleLaunchSample(cap) },
          ],
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.7,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setCapturedImage({
          uri: asset.uri,
          base64: asset.base64,
          mode: cap.id,
          title: cap.title,
        });
        setSelectedMode(cap.id);
      }
    } catch (e) {
      console.log("[VisualShoppingModal] Camera capture error:", e.message);
      // Fallback to sample if camera unavailable (e.g. simulator)
      handleLaunchSample(cap);
    }
  };

  // Select image from media gallery
  const handlePickGallery = async (cap) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Gallery Permission Required",
          "CompareZ needs gallery access to upload product photographs and shopping screenshots.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.7,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setCapturedImage({
          uri: asset.uri,
          base64: asset.base64,
          mode: cap.id,
          title: cap.title,
        });
        setSelectedMode(cap.id);
      }
    } catch (e) {
      console.log("[VisualShoppingModal] Gallery pick error:", e.message);
      handleLaunchSample(cap);
    }
  };

  // Launch sample test
  const handleLaunchSample = (cap) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const query = VisualIntelligenceService.buildVisualResearchQuery({
      mode: cap.id,
      imageUrl: cap.demoSample?.imageUrl,
      barcode: cap.demoSample?.barcode,
    });
    handleResetModal();
    onClose();
    if (onSelectVisualTask) {
      onSelectVisualTask({
        mode: cap.id,
        query,
        imageUrl: cap.demoSample?.imageUrl,
        barcode: cap.demoSample?.barcode,
        title: cap.title,
        isSample: true,
      });
    }
  };

  // Submit captured image for AI visual analysis
  const handleAnalyzeCaptured = async () => {
    if (!capturedImage) return;
    setIsAnalyzing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    try {
      const cap = VISUAL_CAPABILITIES.find((c) => c.id === capturedImage.mode);
      const query = VisualIntelligenceService.buildVisualResearchQuery({
        mode: capturedImage.mode,
        customNotes: userQuery,
        imageUrl: capturedImage.uri,
      });

      handleResetModal();
      onClose();

      if (onSelectVisualTask) {
        onSelectVisualTask({
          mode: capturedImage.mode,
          query,
          imageUri: capturedImage.uri,
          imageBase64: capturedImage.base64,
          title: cap?.title || "Visual Analysis",
          userQuery,
          zeroRetention,
        });
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleResetModal = () => {
    setCapturedImage(null);
    setUserQuery("");
    setIsAnalyzing(false);
    setBarcodeInputVisible(false);
    setBarcodeText("");
    setLiveScannerOpen(false);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => {
        handleResetModal();
        onClose();
      }}
    >
      <SafeAreaView
        style={[styles.container, { backgroundColor: themeColors.paper || "#0F172A" }]}
      >
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: themeColors.line }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={[styles.headerIconWrap, { backgroundColor: "rgba(139, 92, 246, 0.15)" }]}>
              <Ionicons name="scan" size={20} color="#8B5CF6" />
            </View>
            <View>
              <Text style={[FONTS.editorialBold, styles.headerTitle, { color: themeColors.ink }]}>
                Visual Shopping Intelligence
              </Text>
              <Text style={[FONTS.uiBody, styles.headerSubtitle, { color: themeColors.inkSoft }]}>
                Real-time camera recognition, labels & screenshot analysis
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.closeBtn, { backgroundColor: isDark ? "rgba(255,255,255,0.08)" : "#F1F5F9" }]}
            onPress={() => {
              handleResetModal();
              onClose();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={20} color={themeColors.ink} />
          </TouchableOpacity>
        </View>

        {/* Content */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Active Image Preview Card if user took or selected a photo */}
          {capturedImage ? (
            <View
              style={[
                styles.capturedCard,
                { backgroundColor: themeColors.card, borderColor: "#8B5CF6" },
              ]}
            >
              <View style={styles.capturedHeader}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Ionicons name="checkmark-circle" size={16} color="#10B981" />
                  <Text style={[FONTS.uiBodyBold, { fontSize: 14, color: themeColors.ink }]}>
                    Photograph Ready for AI Analysis
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.removeImageBtn}
                  onPress={() => setCapturedImage(null)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle" size={20} color={themeColors.inkFaint} />
                </TouchableOpacity>
              </View>

              <View style={styles.capturedImageContainer}>
                <Image
                  source={{ uri: capturedImage.uri }}
                  style={styles.capturedImage}
                  contentFit="cover"
                  transition={200}
                />
              </View>

              <TextInput
                style={[
                  styles.notesInput,
                  {
                    color: themeColors.ink,
                    borderColor: themeColors.line,
                    backgroundColor: themeColors.paper,
                  },
                ]}
                placeholder="Optional: Ask specific question (e.g. Is this worth ₹20,000?)"
                placeholderTextColor={themeColors.inkFaint}
                value={userQuery}
                onChangeText={setUserQuery}
                returnKeyType="done"
              />

              <TouchableOpacity
                style={[styles.analyzeSubmitBtn, { backgroundColor: "#8B5CF6" }]}
                activeOpacity={0.85}
                onPress={handleAnalyzeCaptured}
                disabled={isAnalyzing}
              >
                {isAnalyzing ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="sparkles" size={16} color="#FFFFFF" />
                    <Text style={styles.analyzeSubmitText}>Analyze with Vision AI</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          <Text style={[FONTS.monoBold, styles.sectionEyebrow, { color: themeColors.inkSoft }]}>
            SELECT CAMERA OR SCANNER MODE
          </Text>

          {VISUAL_CAPABILITIES.map((cap) => {
            const isSelected = selectedMode === cap.id;
            return (
              <View
                key={cap.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: themeColors.card,
                    borderColor: isSelected ? cap.badgeColor : themeColors.line,
                    borderWidth: isSelected ? 1.5 : 1,
                  },
                ]}
              >
                <View style={styles.cardHeader}>
                  <View style={[styles.badge, { backgroundColor: `${cap.badgeColor}18` }]}>
                    <Ionicons name={cap.icon} size={12} color={cap.badgeColor} />
                    <Text style={[FONTS.monoBold, styles.badgeText, { color: cap.badgeColor }]}>
                      {cap.badge}
                    </Text>
                  </View>
                  <Text style={[FONTS.mono, styles.capLabel, { color: themeColors.inkFaint }]}>
                    V8 AI
                  </Text>
                </View>

                <Text style={[FONTS.uiBodyBold, styles.cardTitle, { color: themeColors.ink }]}>
                  {cap.title}
                </Text>

                <Text style={[FONTS.uiBody, styles.cardSubtitle, { color: themeColors.inkSoft }]}>
                  {cap.subtitle}
                </Text>

                {/* Sample Preview Thumbnail */}
                {cap.demoSample?.imageUrl ? (
                  <View style={styles.previewContainer}>
                    <Image
                      source={{ uri: cap.demoSample.imageUrl }}
                      style={styles.previewImage}
                      contentFit="cover"
                      transition={200}
                    />
                    <View style={styles.previewOverlay}>
                      <Text style={styles.previewText} numberOfLines={1}>
                        Sample: {cap.demoSample.name}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {/* Actual Capture & Selection Action Buttons */}
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.cameraActionBtn, { backgroundColor: cap.badgeColor }]}
                    activeOpacity={0.8}
                    onPress={() => {
                      if (cap.id === VISUAL_MODES.BARCODE_LOOKUP) {
                        setLiveScannerOpen(true);
                      } else {
                        handleCaptureCamera(cap);
                      }
                    }}
                  >
                    <Ionicons name="camera" size={14} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>
                      {cap.id === VISUAL_MODES.BARCODE_LOOKUP ? "Scan" : "Camera"}
                    </Text>
                  </TouchableOpacity>

                  {cap.id === VISUAL_MODES.BARCODE_LOOKUP ? (
                    <TouchableOpacity
                      style={[
                        styles.galleryActionBtn,
                        {
                          borderColor: isDark ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.14)",
                          backgroundColor: barcodeInputVisible
                            ? `${cap.badgeColor}22`
                            : isDark ? "rgba(255,255,255,0.04)" : "#F8FAFC",
                        },
                      ]}
                      activeOpacity={0.8}
                      onPress={() => setBarcodeInputVisible((prev) => !prev)}
                    >
                      <Ionicons name="barcode-outline" size={14} color={themeColors.ink} />
                      <Text style={[styles.galleryBtnText, { color: themeColors.ink }]}>Enter Code</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[
                        styles.galleryActionBtn,
                        {
                          borderColor: isDark ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.14)",
                          backgroundColor: isDark ? "rgba(255,255,255,0.04)" : "#F8FAFC",
                        },
                      ]}
                      activeOpacity={0.8}
                      onPress={() => handlePickGallery(cap)}
                    >
                      <Ionicons name="images-outline" size={14} color={themeColors.ink} />
                      <Text style={[styles.galleryBtnText, { color: themeColors.ink }]}>Upload</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={[
                      styles.sampleBtn,
                      {
                        borderColor: isDark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.10)",
                      },
                    ]}
                    activeOpacity={0.8}
                    onPress={() => handleLaunchSample(cap)}
                  >
                    <Ionicons name="sparkles" size={12} color={cap.badgeColor} />
                    <Text style={[styles.sampleBtnText, { color: themeColors.inkSoft }]}>
                      Demo Test
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Inline Barcode Direct Input Row */}
                {cap.id === VISUAL_MODES.BARCODE_LOOKUP && barcodeInputVisible ? (
                  <View
                    style={{
                      marginTop: 10,
                      padding: 10,
                      borderRadius: 8,
                      backgroundColor: isDark ? "rgba(255,255,255,0.05)" : "#F1F5F9",
                    }}
                  >
                    <Text style={[FONTS.monoBold, { fontSize: 11, color: themeColors.inkSoft, marginBottom: 6 }]}>
                      ENTER GS1 GTIN / EAN / UPC BARCODE:
                    </Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <TextInput
                        style={{
                          flex: 1,
                          height: 38,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: themeColors.line,
                          paddingHorizontal: 10,
                          color: themeColors.ink,
                          backgroundColor: themeColors.paper,
                        }}
                        placeholder="e.g. 8901030381027"
                        placeholderTextColor={themeColors.inkFaint}
                        keyboardType="numeric"
                        value={barcodeText}
                        onChangeText={setBarcodeText}
                        onSubmitEditing={() => handleBarcodeSubmit()}
                        returnKeyType="done"
                      />
                      <TouchableOpacity
                        style={{
                          backgroundColor: cap.badgeColor,
                          paddingHorizontal: 14,
                          borderRadius: 6,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                        onPress={() => handleBarcodeSubmit()}
                      >
                        <Text style={[FONTS.uiBodyBold, { fontSize: 12, color: "#FFFFFF" }]}>Verify</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}

          {/* Privacy & Zero-Retention Notice */}
          <View
            style={[
              styles.privacyNoticeBox,
              {
                backgroundColor: isDark ? "rgba(16, 185, 129, 0.08)" : "#F0FDF4",
                borderColor: "rgba(16, 185, 129, 0.25)",
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
              <Ionicons name="shield-checkmark" size={16} color="#10B981" />
              <Text style={[FONTS.uiBodyBold, { fontSize: 13, color: "#10B981" }]}>
                Zero-Retention Visual Privacy
              </Text>
            </View>
            <Text style={[FONTS.uiBody, { fontSize: 11.5, color: themeColors.inkSoft, lineHeight: 16 }]}>
              Photographs and screenshots are processed in-memory for inference only. Images are never retained, indexed, or shared with third-party advertisers.
            </Text>
          </View>
        </ScrollView>

        <LiveBarcodeScannerModal
          visible={liveScannerOpen}
          onClose={() => setLiveScannerOpen(false)}
          onBarcodeScanned={(scannedCode) => {
            setLiveScannerOpen(false);
            handleBarcodeSubmit(scannedCode);
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 17,
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  sectionEyebrow: {
    fontSize: 11,
    letterSpacing: 0.8,
    marginBottom: 14,
  },
  capturedCard: {
    borderRadius: 20,
    borderWidth: 2,
    padding: 16,
    marginBottom: 20,
    ...SHADOWS.md,
  },
  capturedHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  removeImageBtn: {
    padding: 2,
  },
  capturedImageContainer: {
    height: 180,
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 12,
  },
  capturedImage: {
    width: "100%",
    height: "100%",
  },
  notesInput: {
    ...FONTS.uiBody,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    marginBottom: 12,
  },
  analyzeSubmitBtn: {
    height: 42,
    borderRadius: 21,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  analyzeSubmitText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "700",
  },
  card: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    ...SHADOWS.sm,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 5,
  },
  badgeText: {
    fontSize: 9.5,
    letterSpacing: 0.5,
  },
  capLabel: {
    fontSize: 11,
  },
  cardTitle: {
    fontSize: 17,
    marginBottom: 4,
  },
  cardSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  previewContainer: {
    height: 110,
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 14,
    position: "relative",
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  previewOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 5,
    paddingHorizontal: 10,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
  },
  previewText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cameraActionBtn: {
    flex: 1.2,
    height: 38,
    borderRadius: 19,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  actionBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  galleryActionBtn: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  galleryBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },
  sampleBtn: {
    height: 38,
    paddingHorizontal: 10,
    borderRadius: 19,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  sampleBtnText: {
    fontSize: 11,
    fontWeight: "600",
  },
  privacyNoticeBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginTop: 8,
  },
});
