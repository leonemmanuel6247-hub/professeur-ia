import React, { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import {
  Card,
  Empty,
  H1,
  H2,
  Overline,
  P,
  ProgressBar,
  Screen,
  ScreenScroll,
  SectionHeader,
  StatTile,
} from "../components/ui";
import { useAppStore } from "../store/useAppStore";
import { listMastery } from "../services/courses";
import { dueToday, fragile } from "../services/mastery";
import { MasteryRow } from "../types";
import { spacing } from "../theme";

export function ProgressScreen() {
  const theme = useAppStore((s) => s.theme);
  const courses = useAppStore((s) => s.courses);
  const [rows, setRows] = useState<MasteryRow[]>([]);

  useFocusEffect(
    useCallback(() => {
      listMastery().then(setRows);
    }, [])
  );

  const due = dueToday(rows);
  const weak = fragile(rows);
  const streak = studyStreak(rows);
  const avg = rows.length ? rows.reduce((a, r) => a + r.score, 0) / rows.length : 0;

  return (
    <Screen>
      <ScreenScroll>
        <View style={{ marginBottom: spacing.xs }}>
          <Overline>Tableau de bord</Overline>
          <View style={{ height: 8 }} />
          <H1>Progres</H1>
        </View>

        <View style={{ flexDirection: "row", gap: 12 }}>
          <StatTile value={streak} label="Serie (jours)" tone="accent" />
          <StatTile value={`${Math.round(avg * 100)}%`} label="Maitrise moy." tone="success" />
          <StatTile value={due.length} label="A reviser" tone="primary" />
        </View>

        <Card>
          <H2>Cours suivis</H2>
          <View style={{ height: 8 }} />
          {courses.length === 0 ? <P muted>Aucun cours pour l'instant.</P> : null}
          {courses.map((c, i) => (
            <View key={c.id} style={{ marginTop: i === 0 ? 0 : 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ color: theme.text, fontWeight: "600", flex: 1, paddingRight: 8 }} numberOfLines={1}>
                  {c.title}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: "600" }}>
                  {Math.round(c.progress * 100)} %
                </Text>
              </View>
              <View style={{ marginTop: 8 }}>
                <ProgressBar value={c.progress} tone={c.progress >= 1 ? "success" : "primary"} />
              </View>
            </View>
          ))}
        </Card>

        <SectionHeader title="A reviser aujourd'hui" />
        {due.length === 0 ? (
          <Empty title="Rien de prevu" subtitle="Tout est a jour. Bravo." />
        ) : (
          due.map((m) => (
            <Card key={m.id} style={{ marginBottom: 8 }}>
              <Text style={{ color: theme.text, fontWeight: "600" }}>{m.notion}</Text>
              <View style={{ marginTop: 10 }}>
                <ProgressBar value={m.score} />
              </View>
              <P muted>maitrise {(m.score * 100).toFixed(0)} %</P>
            </Card>
          ))
        )}

        {weak.length > 0 ? (
          <>
            <SectionHeader title="Notions fragiles" />
            {weak.map((m) => (
              <Card key={m.id} style={{ marginBottom: 8 }}>
                <Text style={{ color: theme.text, fontWeight: "600" }}>{m.notion}</Text>
                <View style={{ marginTop: 10 }}>
                  <ProgressBar value={m.score} tone="primary" />
                </View>
              </Card>
            ))}
          </>
        ) : null}
      </ScreenScroll>
    </Screen>
  );
}

function studyStreak(rows: MasteryRow[]): number {
  if (!rows.length) return 0;
  const days = new Set(
    rows.map((r) => new Date(r.nextReview - r.intervalDays * 86400000).toISOString().slice(0, 10))
  );
  let n = 0;
  const d = new Date();
  for (let i = 0; i < 60; i++) {
    const key = d.toISOString().slice(0, 10);
    if (days.has(key)) n += 1;
    else if (i > 0) break;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
