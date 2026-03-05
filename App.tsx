import { useState, useEffect, useRef } from "react";
import { StatusBar } from "expo-status-bar";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Alert,
  Image,
  SafeAreaView,
  Animated,
} from "react-native";
import { scanMRZ } from "rn-mrz-scanner";
import {
  readPassport,
  PassportData,
  isNFCSupported,
  addPassportReadProgressListener,
} from "rn-passport-reader";

/**
 * Parse MRZ lines to extract document number, date of birth, and expiry date.
 * Supports TD3 (passport, 2 lines x 44 chars) and TD1 (ID card, 3 lines x 30 chars).
 */
function parseMRZ(mrz: string): {
  documentNumber: string;
  dateOfBirth: string;
  dateOfExpiry: string;
} | null {
  const lines = mrz
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 2 && lines[0].length >= 44) {
    // TD3 – Passport
    const line2 = lines[1];
    const documentNumber = line2.substring(0, 9).replace(/</g, "");
    const dateOfBirth = line2.substring(13, 19);
    const dateOfExpiry = line2.substring(21, 27);
    return { documentNumber, dateOfBirth, dateOfExpiry };
  }

  if (lines.length === 3 && lines[0].length >= 30) {
    // TD1 – ID Card
    const line1 = lines[0];
    const line2 = lines[1];
    const documentNumber = line1.substring(5, 14).replace(/</g, "");
    const dateOfBirth = line2.substring(0, 6);
    const dateOfExpiry = line2.substring(8, 14);
    return { documentNumber, dateOfBirth, dateOfExpiry };
  }

  return null;
}

type Step = "idle" | "mrz-done" | "reading-nfc" | "done";

export default function App() {
  const [step, setStep] = useState<Step>("idle");
  const [mrzRaw, setMrzRaw] = useState<string | null>(null);
  const [passportData, setPassportData] = useState<PassportData | null>(null);
  const [nfcProgress, setNfcProgress] = useState(0);
  const [nfcMessage, setNfcMessage] = useState("");
  const [nfcStep, setNfcStep] = useState(0);
  const [nfcTotalSteps, setNfcTotalSteps] = useState(8);
  const progressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const subscription = addPassportReadProgressListener((event) => {
      setNfcProgress(event.progress);
      setNfcMessage(event.message);
      setNfcStep(event.step);
      setNfcTotalSteps(event.totalSteps);
      Animated.timing(progressAnim, {
        toValue: event.progress / 100,
        duration: 300,
        useNativeDriver: false,
      }).start();
    });
    return () => subscription.remove();
  }, []);

  const handleScanMRZ = async () => {
    try {
      const mrz = await scanMRZ();
      setMrzRaw(mrz);
      setPassportData(null);
      setStep("mrz-done");
    } catch (error: any) {
      if (error.code === "ERR_CANCELLED") {
        console.log("Tarama iptal edildi");
      } else {
        Alert.alert("Hata", "MRZ taraması sırasında bir hata oluştu.");
        console.error(error);
      }
    }
  };

  const handleReadPassport = async () => {
    if (!mrzRaw) return;

    if (!isNFCSupported()) {
      Alert.alert("Hata", "Bu cihaz NFC desteklemiyor.");
      return;
    }

    const parsed = parseMRZ(mrzRaw);
    if (!parsed) {
      Alert.alert("Hata", "MRZ verisi okunamadı. Lütfen tekrar tarayın.");
      return;
    }

    setStep("reading-nfc");
    setNfcProgress(0);
    setNfcMessage("NFC bağlantısı kuruluyor…");
    setNfcStep(0);
    progressAnim.setValue(0);
    try {
      const data = await readPassport(
        parsed.documentNumber,
        parsed.dateOfBirth,
        parsed.dateOfExpiry,
      );
      setPassportData(data);
      setStep("done");
    } catch (error: any) {
      if (error.code === "ERR_CANCELLED") {
        setStep("mrz-done");
        console.log("NFC okuma iptal edildi");
      } else {
        Alert.alert("Hata", "Pasaport okuma sırasında bir hata oluştu.");
        console.error(error);
        setStep("mrz-done");
      }
    }
  };

  const handleReset = () => {
    setStep("idle");
    setMrzRaw(null);
    setPassportData(null);
  };

  // ── Idle Screen ──
  if (step === "idle") {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <Text style={styles.title}>Pasaport Doğrulama</Text>
        <Text style={styles.subtitle}>
          Önce MRZ tarayın, ardından NFC ile pasaport çipini okuyun
        </Text>
        <TouchableOpacity style={styles.scanButton} onPress={handleScanMRZ}>
          <Text style={styles.scanButtonText}>1 — MRZ Tara</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  // ── MRZ Done → Read NFC ──
  if (step === "mrz-done") {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <Text style={styles.title}>MRZ Okundu ✓</Text>
        <ScrollView
          style={styles.mrzBox}
          contentContainerStyle={{ padding: 12 }}
        >
          <Text style={styles.monoText}>{mrzRaw}</Text>
        </ScrollView>
        <TouchableOpacity
          style={[styles.scanButton, { backgroundColor: "#0d7377" }]}
          onPress={handleReadPassport}
        >
          <Text style={styles.scanButtonText}>2 — NFC ile Oku</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkButton} onPress={handleReset}>
          <Text style={styles.linkText}>Başa Dön</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  // ── Reading NFC ──
  if (step === "reading-nfc") {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />

        {/* Circular progress indicator */}
        <View style={styles.circleContainer}>
          <View style={styles.circleOuter}>
            <View style={styles.circleInner}>
              <Text style={styles.progressPercent}>{nfcProgress}%</Text>
              <Text style={styles.progressStepLabel}>
                {nfcStep}/{nfcTotalSteps}
              </Text>
            </View>
          </View>
          {/* Animated ring overlay */}
          <View style={styles.ringOverlay}>
            <Animated.View
              style={[
                styles.ringFill,
                {
                  width: progressAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["0%", "100%"],
                  }),
                },
              ]}
            />
          </View>
        </View>

        {/* Progress bar */}
        <View style={styles.progressBarContainer}>
          <Animated.View
            style={[
              styles.progressBarFill,
              {
                width: progressAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ["0%", "100%"],
                }),
              },
            ]}
          />
        </View>

        {/* Status message */}
        <Text style={styles.nfcMessage}>{nfcMessage}</Text>
        <Text style={[styles.subtitle, { marginTop: 8 }]}>
          Pasaportunuzu telefonun arkasına yaklaştırın…
        </Text>
      </SafeAreaView>
    );
  }

  // ── Done → Show All Data ──
  const d = passportData!;
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <ScrollView
        style={{ flex: 1, width: "100%" }}
        contentContainerStyle={{ padding: 16 }}
      >
        {/* Verification Badge */}
        <View
          style={[
            styles.badge,
            { backgroundColor: d.isVerified ? "#0d7377" : "#e94560" },
          ]}
        >
          <Text style={styles.badgeText}>
            {d.isVerified ? "✓ Doğrulandı" : "✗ Doğrulanamadı"}
          </Text>
        </View>

        {/* Face Photo */}
        {d.faceImageBase64 && (
          <View style={styles.photoContainer}>
            <Image
              source={{
                uri: `data:image/jpeg;base64,${d.faceImageBase64}`,
              }}
              style={styles.faceImage}
            />
          </View>
        )}

        {/* Personal Info */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Kişisel Bilgiler</Text>
          <InfoRow label="Ad" value={d.firstName} />
          <InfoRow label="Soyad" value={d.lastName} />
          <InfoRow label="Cinsiyet" value={d.gender} />
          <InfoRow label="Uyruk" value={d.nationality} />
          <InfoRow label="Doğum Tarihi" value={d.dateOfBirth} />
          {d.placeOfBirth && (
            <InfoRow label="Doğum Yeri" value={d.placeOfBirth} />
          )}
          {d.fullName && <InfoRow label="Tam Ad" value={d.fullName} />}
          {d.personalNumber && (
            <InfoRow label="TC / Kişisel No" value={d.personalNumber} />
          )}
          {d.telephone && <InfoRow label="Telefon" value={d.telephone} />}
          {d.profession && <InfoRow label="Meslek" value={d.profession} />}
          {d.title && <InfoRow label="Unvan" value={d.title} />}
        </View>

        {/* Document Info */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Belge Bilgileri</Text>
          <InfoRow label="Belge No" value={d.documentNumber} />
          <InfoRow label="Seri No" value={d.serialNumber} />
          <InfoRow label="Son Geçerlilik" value={d.expiryDate} />
          {d.issuingAuthority && (
            <InfoRow label="Düzenleyen" value={d.issuingAuthority} />
          )}
          {d.dateOfIssue && (
            <InfoRow label="Düzenlenme Tarihi" value={d.dateOfIssue} />
          )}
          {d.endorsements && (
            <InfoRow label="Ciro / Onay" value={d.endorsements} />
          )}
          {d.taxOrExitRequirements && (
            <InfoRow label="Vergi / Çıkış" value={d.taxOrExitRequirements} />
          )}
        </View>

        {/* Auth Info */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Güvenlik</Text>
          <InfoRow
            label="Aktif Doğrulama"
            value={d.activeAuthentication ? "Evet" : "Hayır"}
          />
          <InfoRow
            label="Pasif Doğrulama"
            value={d.passiveAuthentication ? "Evet" : "Hayır"}
          />
          <InfoRow
            label="Doğrulama Durumu"
            value={d.isVerified ? "Doğrulandı" : "Doğrulanamadı"}
          />
          <InfoRow
            label="Veri Grupları"
            value={d.nfcDataGroups?.join(", ") ?? "-"}
          />
        </View>

        {/* Signature */}
        {d.signatureImageBase64 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>İmza</Text>
            <Image
              source={{
                uri: `data:image/jpeg;base64,${d.signatureImageBase64}`,
              }}
              style={styles.signatureImage}
              resizeMode="contain"
            />
          </View>
        )}

        {/* Reset Button */}
        <TouchableOpacity
          style={[styles.scanButton, { alignSelf: "center", marginTop: 16 }]}
          onPress={handleReset}
        >
          <Text style={styles.scanButtonText}>Yeni Tarama</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#1a1a2e",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#fff",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: "#aaa",
    textAlign: "center",
    marginBottom: 40,
  },
  scanButton: {
    backgroundColor: "#0f3460",
    paddingVertical: 16,
    paddingHorizontal: 48,
    borderRadius: 12,
    marginTop: 16,
  },
  scanButtonText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "600",
  },
  linkButton: {
    marginTop: 16,
  },
  linkText: {
    color: "#aaa",
    fontSize: 14,
    textDecorationLine: "underline",
  },
  mrzBox: {
    backgroundColor: "#16213e",
    borderRadius: 12,
    width: "100%",
    maxHeight: 120,
    marginBottom: 16,
  },
  monoText: {
    fontSize: 12,
    color: "#fff",
    fontFamily: "monospace",
  },
  badge: {
    alignSelf: "center",
    paddingVertical: 8,
    paddingHorizontal: 24,
    borderRadius: 20,
    marginBottom: 16,
  },
  badgeText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  photoContainer: {
    alignItems: "center",
    marginBottom: 16,
  },
  faceImage: {
    width: 140,
    height: 180,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#0d7377",
  },
  card: {
    backgroundColor: "#16213e",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    width: "100%",
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#e94560",
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#1a1a2e",
  },
  rowLabel: {
    fontSize: 13,
    color: "#aaa",
    flex: 1,
  },
  rowValue: {
    fontSize: 13,
    color: "#fff",
    flex: 1.5,
    textAlign: "right",
  },
  signatureImage: {
    width: "100%",
    height: 80,
    marginTop: 8,
  },
  circleContainer: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 32,
  },
  circleOuter: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 6,
    borderColor: "#16213e",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#16213e",
  },
  circleInner: {
    alignItems: "center",
    justifyContent: "center",
  },
  progressPercent: {
    fontSize: 36,
    fontWeight: "bold",
    color: "#0d7377",
  },
  progressStepLabel: {
    fontSize: 13,
    color: "#aaa",
    marginTop: 2,
  },
  ringOverlay: {
    position: "absolute",
    bottom: -8,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: "#16213e",
    borderRadius: 2,
    overflow: "hidden",
  },
  ringFill: {
    height: "100%",
    backgroundColor: "#0d7377",
    borderRadius: 2,
  },
  progressBarContainer: {
    width: "80%",
    height: 8,
    backgroundColor: "#16213e",
    borderRadius: 4,
    overflow: "hidden",
    marginBottom: 20,
  },
  progressBarFill: {
    height: "100%",
    backgroundColor: "#0d7377",
    borderRadius: 4,
  },
  nfcMessage: {
    fontSize: 15,
    fontWeight: "600",
    color: "#fff",
    textAlign: "center",
    marginBottom: 4,
  },
});
