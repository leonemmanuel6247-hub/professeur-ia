import React from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { NavigationProp, useNavigation } from "@react-navigation/native";
import * as DocumentPicker from "expo-document-picker";
import {
  Btn,
  Card,
  Chip,
  Divider,
  H1,
  H2,
  ListRow,
  Overline,
  P,
  Screen,
  ScreenScroll,
  SectionHeader,
  SwitchRow,
} from "../components/ui";
import { useAppStore } from "../store/useAppStore";
import type { RootStackParamList } from "../nav-types";
import { go } from "../nav";
import { restoreBackup, shareBackup } from "../services/backup";
import { readTextFile } from "../services/files";
import { spacing } from "../theme";

export function SettingsScreen() {
  const theme = useAppStore((s) => s.theme);
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const nav = useNavigation<NavigationProp<RootStackParamList>>();

  return (
    <Screen>
      <ScreenScroll>
        <View style={{ marginBottom: spacing.xs }}>
          <Overline>Preferences</Overline>
          <View style={{ height: 8 }} />
          <H1>Reglages</H1>
        </View>

        <Card>
          <H2>Confort de lecture</H2>
          <P muted>Taille du texte dans toute l'application.</P>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 12 }}>
            {[0.9, 1, 1.15, 1.3].map((v) => (
              <Chip
                key={v}
                label={`${Math.round(v * 100)}%`}
                active={settings.fontScale === v}
                onPress={() => setSettings({ ...settings, fontScale: v })}
              />
            ))}
          </View>
        </Card>

        <Card>
          <SwitchRow
            title="Bonus Hors cours"
            subtitle="Methodes rapides etiquetees, desactivables."
            value={settings.horsCoursEnabled}
            onValueChange={(v) => setSettings({ ...settings, horsCoursEnabled: v })}
          />
        </Card>

        <SectionHeader title="Intelligence artificielle" />
        <Card style={{ paddingVertical: 4 }}>
          <ListRow title="Profils IA" subtitle="Cles, modeles et fournisseurs" onPress={() => go(nav, "Profiles")} />
          <Divider />
          <ListRow title="Prompts" subtitle="Instructions systeme personnalisables" onPress={() => go(nav, "Prompts")} />
        </Card>

        <SectionHeader title="Donnees" />
        <Card>
          <H2>Sauvegarde</H2>
          <P muted>JSON local, sans les cles API (elles restent dans le coffre).</P>
          <View style={{ gap: 8, marginTop: 12 }}>
            <Btn
              title="Exporter la sauvegarde"
              onPress={async () => {
                try {
                  await shareBackup();
                } catch (e) {
                  Alert.alert("Sauvegarde", e instanceof Error ? e.message : "echec");
                }
              }}
            />
            <Btn
              title="Restaurer"
              variant="ghost"
              onPress={async () => {
                const picked = await DocumentPicker.getDocumentAsync({ type: "application/json" });
                if (picked.canceled || !picked.assets?.[0]) return;
                try {
                  const txt = await readTextFile(picked.assets[0].uri);
                  await restoreBackup(txt);
                  Alert.alert("Restauration", "Donnees restaurees. Relance l'app si besoin.");
                } catch (e) {
                  Alert.alert("Restauration", e instanceof Error ? e.message : "fichier invalide");
                }
              }}
            />
          </View>
        </Card>

        <Btn title="A propos" variant="ghost" onPress={() => go(nav, "About")} />
        <Text style={{ color: theme.textFaint, fontSize: 12, textAlign: "center", marginTop: 4 }}>
          Android 8+ · Donnees locales · Aucune telemetrie
        </Text>
      </ScreenScroll>
    </Screen>
  );
}
