import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { colors } from "@/shared/theme/colors";

type Props = {
  visible: boolean;
  onClose: () => void;
  onOpenPrivacyPolicy: () => void;
  noticeVersion?: string;
  policyVersion?: string;
};

export const NOTICE_VERSION = "2026-12-18b";
export const POLICY_VERSION = "2026-12-18b";

export function ConsentTermsModal({
  visible,
  onClose,
  onOpenPrivacyPolicy,
  noticeVersion = NOTICE_VERSION,
  policyVersion = POLICY_VERSION,
}: Props) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <View><Text style={styles.title}>Privacy notice & terms</Text><Text style={styles.version}>Notice v{noticeVersion} · Policy v{policyVersion}</Text></View>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close terms and conditions">
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator>
          <Text style={styles.lead}>Smart Package Hub (SPH) and your society use your data only to operate the society mailroom and parcel service.</Text>
          <Section title="Data we use">Your name, mobile number, society, tower and flat identify the right recipient. We process package and return details, pickup OTPs, delivery preferences, authorised-collector details, and parcel or proof-of-handover photos when needed to receive, store, notify you about, deliver, return, or hand over a package.</Section>
          <Section title="Why we use it">We use this information to verify your account, send package and OTP notifications, match parcels, prevent fraud and unauthorised collection, resolve service issues, and meet applicable legal, security, and record-keeping obligations. We do not use core mailroom data for advertising.</Section>
          <Section title="Who may receive it">Access is limited to SPH, your society’s authorised staff, couriers and service providers who need it for the mailroom service, and authorities where required by law. Each recipient must protect the data and use it only for the stated purpose.</Section>
          <Section title="Your choices and rights">You may ask to access, correct, update, or erase your personal data from Profile → Privacy & data in this app. If you are an active member of a live society, erase waits for society admin Approve or Reject and the rights SLA is paused meanwhile. No society approval is needed if you were already removed, the society is offboarded, or a legally required retention purge runs. Approve and Reject actions are audited. You may withdraw optional marketing consent at any time. Withdrawing core consent may stop mailroom services. You may also contact your society office or SPH support.</Section>
          <Section title="Retention and security">Login OTPs live only minutes in cache (never more than 24 hours) and are removed when used. Pickup OTPs are deleted after delivery plus a short grace (default 7 days); unused expired codes are purged. Delivered package metadata is kept for 12–24 months (default 24; your society or DPA may set 12), then anonymised or deleted per configuration. After approved erase, operational personal data is removed and only audit ids and timestamps remain. If a society offboards, SPH exports a pack first, blocks access, waits a cool-off of 30–90 days as set in the DPA (default 60), then deletes or anonymises society-scoped data after platform-admin confirmation. Purge jobs are audited. We use reasonable technical and organisational safeguards, but no system can guarantee absolute security.</Section>
          <Section title="Your agreement">By accepting, you confirm that the information you provide is accurate, that you are entitled to register for the stated flat, and that you accept the core mailroom/service processing described above. Optional consents are separate and never required to receive parcel services. We will ask again if this notice or policy changes materially.</Section>
          <Pressable onPress={onOpenPrivacyPolicy} accessibilityRole="link"><Text style={styles.link}>Read the hosted Privacy Policy</Text></Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: string }) {
  return <View style={styles.section}><Text style={styles.sectionTitle}>{title}</Text><Text style={styles.body}>{children}</Text></View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background }, header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", padding: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border }, title: { fontSize: 18, fontWeight: "700", color: colors.primary }, version: { fontSize: 11, color: colors.textMuted, marginTop: 3 }, content: { padding: 20, gap: 18, paddingBottom: 36 }, lead: { color: colors.text, fontSize: 15, lineHeight: 22 }, section: { gap: 5 }, sectionTitle: { color: colors.text, fontSize: 15, fontWeight: "700" }, body: { color: colors.textMuted, fontSize: 14, lineHeight: 21 }, link: { color: colors.primary, fontWeight: "700", fontSize: 14, textDecorationLine: "underline" },
});
