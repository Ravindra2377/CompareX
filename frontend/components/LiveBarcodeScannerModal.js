import React, { useState, useEffect, useRef } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Easing,
  Alert,
  TextInput,
  Dimensions,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { Ionicons } from "./Icon";
import { FONTS } from "../config/theme";
import VisualIntelligenceService from "../services/VisualIntelligenceService";

const { width, height } = Dimensions.get("window");
const SCAN_BOX_SIZE = Math.min(width * 0.75, 280);

export default function LiveBarcodeScannerModal({ visible, onClose, onBarcodeScanned }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [facing, setFacing] = useState("back");
  const [scanned, setScanned] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [manualInputOpen, setManualInputOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState("");

  const laserAnim = useRef(new Animated.Value(0)).current;

  // Reset scan state whenever modal becomes visible
  useEffect(() => {
    if (visible) {
      setScanned(false);
      setScanNotice("");
      setManualCode("");
      setManualInputOpen(false);
    }
  }, [visible]);

  // Animate scanning laser bar
  useEffect(() => {
    let animation;
    if (visible && !scanned) {
      laserAnim.setValue(0);
      animation = Animated.loop(
        Animated.sequence([
          Animated.timing(laserAnim, {
            toValue: 1,
            duration: 1800,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(laserAnim, {
            toValue: 0,
            duration: 1800,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ])
      );
      animation.start();
    }
    return () => {
      if (animation) animation.stop();
    };
  }, [visible, scanned]);

  const handleBarCodeScanned = ({ type, data }) => {
    if (scanned || !data) return;
    const clean = String(data).trim();

    // Check if valid GTIN
    if (VisualIntelligenceService.validateGTIN(clean)) {
      setScanned(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onClose();
      if (onBarcodeScanned) {
        onBarcodeScanned(clean);
      }
    } else {
      // Non-GTIN or invalid checksum (e.g. damaged code)
      setScanNotice(`Scanned ${clean} — checking checksum...`);
      setTimeout(() => {
        setScanNotice("Unrecognized checksum. Please hold steady over barcode.");
      }, 800);
    }
  };

  const handleManualSubmit = () => {
    const clean = manualCode.trim();
    if (!clean) return;
    if (!VisualIntelligenceService.validateGTIN(clean)) {
      Alert.alert(
        "Invalid GTIN Checksum",
        "The entered barcode is not a valid GS1 GTIN (must be 8, 12, 13, or 14 digits with a valid check digit)."
      );
      return;
    }
    setScanned(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onClose();
    if (onBarcodeScanned) {
      onBarcodeScanned(clean);
    }
  };

  const laserTranslateY = laserAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, SCAN_BOX_SIZE - 4],
  });

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Camera View or Permission Prompt */}
        {!permission?.granted ? (
          <SafeAreaView style={styles.permissionContainer}>
            <View style={styles.permissionCard}>
              <View style={styles.iconCircle}>
                <Ionicons name="camera-outline" size={36} color="#8B5CF6" />
              </View>
              <Text style={[FONTS.editorialBold, styles.permTitle]}>
                Camera Access Needed
              </Text>
              <Text style={[FONTS.uiBody, styles.permSubtitle]}>
                CompareZ needs camera permission to scan product barcodes in real-time.
              </Text>
              <TouchableOpacity
                style={styles.grantBtn}
                onPress={requestPermission}
                activeOpacity={0.85}
              >
                <Text style={styles.grantBtnText}>Grant Camera Access</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={onClose}
                activeOpacity={0.8}
              >
                <Text style={styles.cancelBtnText}>Enter Code Manually</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        ) : (
          <View style={StyleSheet.absoluteFillObject}>
            <CameraView
              style={StyleSheet.absoluteFillObject}
              facing={facing}
              enableTorch={torchEnabled}
              barcodeScannerSettings={{
                barcodeTypes: [
                  "ean13",
                  "ean8",
                  "upc_a",
                  "upc_e",
                  "code128",
                  "code39",
                  "qr",
                ],
              }}
              onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
            />

            {/* Viewfinder Overlay Mask */}
            <SafeAreaView style={styles.overlayContainer}>
              {/* Header */}
              <View style={styles.topBar}>
                <TouchableOpacity
                  style={styles.circleBtn}
                  onPress={onClose}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close" size={22} color="#FFFFFF" />
                </TouchableOpacity>

                <View style={styles.titleWrap}>
                  <Text style={[FONTS.editorialBold, styles.topTitle]}>
                    Scan Product Barcode
                  </Text>
                  <Text style={[FONTS.mono, styles.topSubtitle]}>
                    ALIGN CODE IN RETICLE
                  </Text>
                </View>

                <View style={styles.topActions}>
                  <TouchableOpacity
                    style={[styles.circleBtn, torchEnabled && styles.circleBtnActive]}
                    onPress={() => setTorchEnabled((prev) => !prev)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons
                      name={torchEnabled ? "flash" : "flash-outline"}
                      size={20}
                      color={torchEnabled ? "#F59E0B" : "#FFFFFF"}
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Central Target Reticle */}
              <View style={styles.reticleWrap}>
                <View style={styles.reticleBox}>
                  {/* Corner Markers */}
                  <View style={[styles.corner, styles.cornerTL]} />
                  <View style={[styles.corner, styles.cornerTR]} />
                  <View style={[styles.corner, styles.cornerBL]} />
                  <View style={[styles.corner, styles.cornerBR]} />

                  {/* Scanning Laser Beam */}
                  <Animated.View
                    style={[
                      styles.laserLine,
                      { transform: [{ translateY: laserTranslateY }] },
                    ]}
                  />
                </View>

                {scanNotice ? (
                  <View style={styles.noticePill}>
                    <Ionicons name="information-circle" size={14} color="#F59E0B" />
                    <Text style={styles.noticeText}>{scanNotice}</Text>
                  </View>
                ) : null}
              </View>

              {/* Bottom Bar Controls */}
              <View style={styles.bottomBar}>
                {manualInputOpen ? (
                  <View style={styles.manualInputRow}>
                    <TextInput
                      style={styles.inputField}
                      placeholder="e.g. 8901030381027"
                      placeholderTextColor="rgba(255,255,255,0.4)"
                      keyboardType="numeric"
                      value={manualCode}
                      onChangeText={setManualCode}
                      autoFocus
                      onSubmitEditing={handleManualSubmit}
                    />
                    <TouchableOpacity
                      style={styles.submitCodeBtn}
                      onPress={handleManualSubmit}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.submitCodeBtnText}>Lookup</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.manualToggleBtn}
                    onPress={() => setManualInputOpen(true)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="keypad-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.manualToggleText}>Type Barcode Digits</Text>
                  </TouchableOpacity>
                )}

                <Text style={styles.supportText}>
                  Supports GS1 EAN-13, GTIN-14 & UPC-A standards
                </Text>
              </View>
            </SafeAreaView>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000000",
  },
  permissionContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#0B0F19",
  },
  permissionCard: {
    width: "100%",
    maxWidth: 340,
    alignItems: "center",
    backgroundColor: "#111827",
    padding: 28,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(139, 92, 246, 0.15)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  permTitle: {
    fontSize: 20,
    color: "#FFFFFF",
    textAlign: "center",
  },
  permSubtitle: {
    fontSize: 13,
    color: "#9CA3AF",
    textAlign: "center",
    marginTop: 8,
    lineHeight: 18,
  },
  grantBtn: {
    width: "100%",
    backgroundColor: "#8B5CF6",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 24,
  },
  grantBtnText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
  },
  cancelBtn: {
    marginTop: 12,
    paddingVertical: 10,
  },
  cancelBtnText: {
    color: "#9CA3AF",
    fontSize: 13,
  },
  overlayContainer: {
    flex: 1,
    justifyContent: "space-between",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  topActions: {
    flexDirection: "row",
    gap: 10,
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  circleBtnActive: {
    backgroundColor: "rgba(245, 158, 11, 0.25)",
    borderColor: "#F59E0B",
  },
  titleWrap: {
    alignItems: "center",
  },
  topTitle: {
    color: "#FFFFFF",
    fontSize: 17,
  },
  topSubtitle: {
    color: "#9CA3AF",
    fontSize: 10,
    letterSpacing: 1,
    marginTop: 2,
  },
  reticleWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  reticleBox: {
    width: SCAN_BOX_SIZE,
    height: SCAN_BOX_SIZE,
    position: "relative",
  },
  corner: {
    position: "absolute",
    width: 28,
    height: 28,
    borderColor: "#8B5CF6",
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 3.5,
    borderLeftWidth: 3.5,
    borderTopLeftRadius: 6,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 3.5,
    borderRightWidth: 3.5,
    borderTopRightRadius: 6,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3.5,
    borderLeftWidth: 3.5,
    borderBottomLeftRadius: 6,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3.5,
    borderRightWidth: 3.5,
    borderBottomRightRadius: 6,
  },
  laserLine: {
    height: 2.5,
    backgroundColor: "#EC4899",
    shadowColor: "#EC4899",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
    elevation: 4,
  },
  noticePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(0,0,0,0.75)",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    marginTop: 16,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.4)",
  },
  noticeText: {
    color: "#F3F4F6",
    fontSize: 12,
  },
  bottomBar: {
    paddingHorizontal: 24,
    paddingBottom: 24,
    alignItems: "center",
  },
  manualInputRow: {
    flexDirection: "row",
    width: "100%",
    gap: 10,
    marginBottom: 12,
  },
  inputField: {
    flex: 1,
    height: 46,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 10,
    paddingHorizontal: 14,
    color: "#FFFFFF",
    fontSize: 15,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  submitCodeBtn: {
    backgroundColor: "#8B5CF6",
    paddingHorizontal: 18,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  submitCodeBtnText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
  },
  manualToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
    marginBottom: 12,
  },
  manualToggleText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 13,
  },
  supportText: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 11,
    textAlign: "center",
  },
});
