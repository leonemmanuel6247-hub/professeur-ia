import React, { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { RouteProp, useRoute } from "@react-navigation/native";
import { Badge, Btn, Content, Empty, H1, Overline, P, ProgressBar, Screen } from "../components/ui";
import type { RootStackParamList } from "../nav-types";
import { getCourse, parseIdentity } from "../services/courses";
import { recordResult } from "../services/mastery";
import { useAppStore } from "../store/useAppStore";
import { radius, spacing } from "../theme";

export function FlashcardsScreen() {
  const theme = useAppStore((s) => s.theme);
  const route = useRoute<RouteProp<RootStackParamList, "Flashcards">>();
  const [cards, setCards] = useState<{ q: string; a: string }[]>([]);
  const [i, setI] = useState(0);
  const [flip, setFlip] = useState(false);

  React.useEffect(() => {
    (async () => {
      const c = await getCourse(route.params.courseId);
      if (!c) return;
      const id = parseIdentity(c.identityJson);
      const next: { q: string; a: string }[] = [];
      id.definitions.forEach((d) => next.push({ q: "Definition", a: d }));
      id.formulas.forEach((d) => next.push({ q: "Formule", a: d }));
      id.theorems.forEach((d) => next.push({ q: "Theoreme", a: d }));
      id.notations.forEach((d) => next.push({ q: "Notation", a: d }));
      setCards(next);
    })();
  }, [route.params.courseId]);

  const card = cards[i];
  const progress = useMemo(() => (cards.length ? `${i + 1}/${cards.length}` : "0/0"), [i, cards.length]);
  const progressValue = cards.length ? (i + 1) / cards.length : 0;

  return (
    <Screen>
      <Content style={{ padding: spacing.lg, flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <View>
            <Overline>Revision active</Overline>
            <View style={{ height: 8 }} />
            <H1>Cartes memoire</H1>
          </View>
          {card ? <Badge label={progress} tone="primary" /> : null}
        </View>
        {card ? <ProgressBar value={progressValue} /> : null}
        {!card ? (
          <Empty title="Pas de cartes" subtitle="Importe un cours pour generer des cartes depuis la fiche d'identite." />
        ) : (
          <Pressable
            onPress={() => setFlip((f) => !f)}
            accessibilityRole="button"
            style={{
              flex: 1,
              marginVertical: 20,
              backgroundColor: theme.surface,
              borderRadius: radius.xl,
              borderWidth: 1.5,
              borderColor: flip ? theme.primarySoft : theme.border,
              padding: 28,
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                right: -50,
                top: -50,
                width: 180,
                height: 180,
                borderRadius: 90,
                backgroundColor: flip ? theme.glowAccent : theme.glow,
                opacity: 0.55,
              }}
            />
            <Text style={{ color: flip ? theme.accent : theme.primary, marginBottom: 14, fontWeight: "800", fontSize: 12, letterSpacing: 1.2, textTransform: "uppercase" }}>
              {flip ? "Reponse" : card.q}
            </Text>
            <Text style={{ color: theme.text, fontSize: 21, lineHeight: 30, fontWeight: "600" }}>
              {flip ? card.a : "Appuie pour retourner la carte"}
            </Text>
            {!flip ? <Text style={{ color: theme.textFaint, fontSize: 13, marginTop: 22 }}>Touchez la carte pour voir la reponse</Text> : null}
          </Pressable>
        )}
        {card ? (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Btn
              title="A revoir"
              variant="danger"
              style={{ flex: 1 }}
              onPress={async () => {
                await recordResult(route.params.courseId, card.a.slice(0, 80), false);
                setFlip(false);
                setI((x) => (x + 1) % Math.max(1, cards.length));
              }}
            />
            <Btn
              title="OK"
              style={{ flex: 1 }}
              onPress={async () => {
                await recordResult(route.params.courseId, card.a.slice(0, 80), true);
                setFlip(false);
                setI((x) => (x + 1) % Math.max(1, cards.length));
              }}
            />
          </View>
        ) : null}
      </Content>
    </Screen>
  );
}
