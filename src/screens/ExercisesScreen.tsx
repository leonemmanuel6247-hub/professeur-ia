import React, { useEffect, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { RouteProp, useRoute } from "@react-navigation/native";
import { Badge, Btn, Card, Chip, Field, H1, H2, Overline, P, Screen, ScreenScroll, SectionHeader } from "../components/ui";
import { KatexBubble } from "../components/KatexBubble";
import type { RootStackParamList } from "../nav-types";
import { useAppStore } from "../store/useAppStore";
import { ExerciseRow } from "../types";
import { getCourse, listExercises, listMastery, saveExercise, searchChunks } from "../services/courses";
import { chatUntilFinished, FINISH_INSTRUCTION } from "../llm/router";
import { orderedForRole } from "../services/providers";
import { fillPrompt } from "../prompts/defaults";
import { uid } from "../db/database";
import { recordResult } from "../services/mastery";
import { spacing } from "../theme";

export function ExercisesScreen() {
  const theme = useAppStore((s) => s.theme);
  const route = useRoute<RouteProp<RootStackParamList, "Exercises">>();
  const profiles = useAppStore((s) => s.profiles);
  const settings = useAppStore((s) => s.settings);
  const [items, setItems] = useState<ExerciseRow[]>([]);
  const [n, setN] = useState(3);
  const [diff, setDiff] = useState(2);
  const [kind, setKind] = useState<ExerciseRow["kind"]>("calcul");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [hintLevel, setHintLevel] = useState(0);
  const [showSol, setShowSol] = useState(false);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [checking, setChecking] = useState(false);

  const courseId = route.params.courseId;

  const reload = async () => setItems(await listExercises(courseId));
  useEffect(() => {
    reload();
  }, [courseId]);

  const generate = async () => {
    setBusy(true);
    try {
      const course = await getCourse(courseId);
      if (!course) throw new Error("Cours introuvable");
      const chunks = await searchChunks(courseId, course.title, 5);
      const weakNotions = (await listMastery(courseId))
        .filter((row) => row.score < 0.7)
        .sort((a, b) => a.score - b.score)
        .slice(0, 5)
        .map((row) => `${row.notion} (${Math.round(row.score * 100)}% de maitrise)`)
        .join(", ") || "Aucune lacune mesuree pour le moment : couvre plusieurs competences du chapitre.";
      const prompt = fillPrompt(settings.prompts.exercice, {
        n: String(n),
        kind,
        difficulty: String(diff),
        fiche_identite: course.identityJson,
        passages: chunks.map((c) => c.text).join("\n"),
        recent_exercises: items
          .slice(0, 12)
          .map((exercise) => `- [${exercise.kind}, niveau ${exercise.difficulty}] ${exercise.prompt.slice(0, 500)}`)
          .join("\n") || "Aucun exercice precedent.",
        weak_notions: weakNotions,
      });
      const ordered = orderedForRole(profiles, "default", settings.defaultProviderId);
      // Rejoue tant que la balise <FIN> n'est pas recue : les productions
      // longues (JSON d'exercices) ne sont jamais coupees par une pause du
      // chatbot. FINISH_INSTRUCTION est ajoutee au cas ou le prompt stocke par
      // l'utilisateur date d'une version sans la regle.
      const res = await chatUntilFinished(ordered, [
        { role: "user", content: prompt + "\n\n" + FINISH_INSTRUCTION },
      ]);
      const json = extractJson(res.text);
      const list = (json?.exercises as Record<string, unknown>[]) || [];
      for (const e of list) {
        await saveExercise({
          id: await uid("ex"),
          courseId,
          sectionId: route.params.sectionId || "",
          prompt: String(e.prompt || ""),
          difficulty: Number(e.difficulty || diff),
          kind: (e.kind as ExerciseRow["kind"]) || kind,
          hintsJson: JSON.stringify(e.hints || []),
          solution: String(e.solution || ""),
          result: "",
        });
      }
      await reload();
    } catch (e) {
      Alert.alert("Exercices", e instanceof Error ? e.message : "echec");
    } finally {
      setBusy(false);
    }
  };

  const current = items.find((x) => x.id === openId);
  const hints: string[] = current ? JSON.parse(current.hintsJson || "[]") : [];

  return (
    <Screen>
      <ScreenScroll>
        <View>
          <Overline>Entrainement adapte</Overline>
          <View style={{ height: 8 }} />
          <H1>Exercices</H1>
          <P muted>Des enonces varies, des indices progressifs et des corriges reproductibles.</P>
        </View>

        {!current ? (
          <Card>
            <SectionHeader title="Configurer une serie" />
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: "700", marginBottom: 8 }}>Nombre d'exercices</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {[1, 2, 3, 5].map((x) => (
              <Chip key={x} label={`${x} exo`} active={n === x} onPress={() => setN(x)} />
            ))}
            </View>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: "700", marginTop: 6, marginBottom: 8 }}>Difficulte</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {[1, 2, 3, 4].map((x) => (
              <Chip key={x} label={`niv ${x}`} active={diff === x} onPress={() => setDiff(x)} />
            ))}
            </View>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: "700", marginTop: 6, marginBottom: 8 }}>Format</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {(["calcul", "demonstration", "qcm", "probleme"] as const).map((k) => (
              <Chip key={k} label={k} active={kind === k} onPress={() => setKind(k)} />
            ))}
            </View>
            <Btn title="Generer une nouvelle serie" onPress={generate} loading={busy} style={{ marginTop: 8 }} />
          </Card>
        ) : null}

        {current ? (
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <H2>Enonce</H2>
              <Badge label={`${current.kind} · niv ${current.difficulty}`} tone="primary" />
            </View>
            <KatexBubble content={current.prompt} />
            {hintLevel > 0
              ? hints.slice(0, hintLevel).map((h, i) => (
                  <P key={i} muted>
                    Indice {i + 1} : {h}
                  </P>
                ))
              : null}
            {hintLevel < 3 ? (
              <Btn title={`Indice ${hintLevel + 1}/3`} variant="ghost" onPress={() => setHintLevel((x) => x + 1)} />
            ) : null}
            <Field
              label="Ta solution"
              value={answer}
              onChangeText={setAnswer}
              multiline
            />
            <Btn
              title="Corriger ma reponse"
              variant="accent"
              loading={checking}
              disabled={!answer.trim() || checking}
              onPress={async () => {
                setChecking(true);
                try {
                  const course = await getCourse(courseId);
                  const chunks = await searchChunks(courseId, current.prompt, 4);
                  const prompt = fillPrompt(settings.prompts.correction, {
                    enonce: current.prompt,
                    solution: answer,
                    passages: chunks.map((c) => c.text).join("\n"),
                  });
                  const ordered = orderedForRole(profiles, "default", settings.defaultProviderId);
                  const res = await chatUntilFinished(ordered, [
                    { role: "user", content: prompt + "\n\n" + FINISH_INSTRUCTION },
                  ]);
                  setFeedback(res.text);
                  const ok = /juste|correct|bonne reponse/i.test(res.text) && !/erreur/i.test(res.text);
                  await recordResult(courseId, (course?.title || "notion") + " / exo", ok);
                  await saveExercise({ ...current, result: ok ? "ok" : "ko" });
                } catch (e) {
                  Alert.alert("Correction", e instanceof Error ? e.message : "echec");
                } finally {
                  setChecking(false);
                }
              }}
            />
            {feedback ? (
              <View style={{ marginTop: 12 }}>
                <SectionHeader title="Retour du professeur" />
                <KatexBubble content={feedback} />
              </View>
            ) : null}
            <Btn title={showSol ? "Cacher le corrige" : "Voir le corrige"} variant="ghost" onPress={() => setShowSol((s) => !s)} />
            {showSol ? <KatexBubble content={current.solution} /> : null}
            <Btn title="Retour liste" variant="ghost" onPress={() => setOpenId(null)} />
          </Card>
        ) : (
          <>
            {items.length > 0 ? <SectionHeader title={`Mes exercices · ${items.length}`} /> : null}
            {items.map((it) => (
              <Card key={it.id} style={{ marginBottom: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: "600", lineHeight: 21 }} numberOfLines={3}>
                      {it.prompt}
                    </Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
                      <Badge label={it.kind} tone="accent" />
                      <Text style={{ color: theme.textMuted, fontSize: 12 }}>niveau {it.difficulty}</Text>
                      {it.result ? <Badge label={it.result === "ok" ? "reussi" : "a revoir"} tone={it.result === "ok" ? "success" : "warning"} /> : null}
                    </View>
                  </View>
                </View>
                <Btn
                  title="Ouvrir l'exercice"
                  size="sm"
                  variant="ghost"
                  style={{ marginTop: 14 }}
                onPress={() => {
                  setOpenId(it.id);
                  setHintLevel(0);
                  setShowSol(false);
                  setAnswer("");
                  setFeedback("");
                }}
                />
              </Card>
            ))}
          </>
        )}
      </ScreenScroll>
    </Screen>
  );
}

function extractJson(text: string): Record<string, unknown> | null {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fence ? fence[1] : text;
  const a = raw.indexOf("{");
  const b = raw.lastIndexOf("}");
  if (a < 0) return null;
  try {
    return JSON.parse(raw.slice(a, b + 1));
  } catch {
    return null;
  }
}
