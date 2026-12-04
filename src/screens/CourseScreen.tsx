import React, { useCallback, useState } from "react";
import { Alert, ScrollView, Text, TextInput, View } from "react-native";
import { NavigationProp, RouteProp, useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import {
  Badge,
  Banner,
  Btn,
  Card,
  Chip,
  Divider,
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
import type { RootStackParamList } from "../nav-types";
import {
  countChunks,
  getCourse,
  listExperiences,
  listLessons,
  listPages,
  parseIdentity,
  parsePlan,
  updateCourse,
} from "../services/courses";
import { deleteConversation, listConversationSummaries, ConversationSummary } from "../services/conversations";
import { exportCourseMarkdown } from "../services/export";
import { Course, CoursePlanSection, ExperienceRow } from "../types";
import { ExperienceWeb } from "../components/ExperienceWeb";
import { useAppStore } from "../store/useAppStore";
import { radius, spacing } from "../theme";

export function CourseScreen() {
  const theme = useAppStore((s) => s.theme);
  const route = useRoute<RouteProp<RootStackParamList, "Course">>();
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [course, setCourse] = useState<Course | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [chunkCount, setChunkCount] = useState(0);
  const [seen, setSeen] = useState(0);
  const [experiences, setExperiences] = useState<ExperienceRow[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeExp, setActiveExp] = useState<ExperienceRow | null>(null);
  const [preview, setPreview] = useState("");

  const load = async () => {
    const c = await getCourse(route.params.courseId);
    setCourse(c);
    if (c) {
      const pages = await listPages(c.id);
      setPageCount(pages.length);
      setPreview(pages[0]?.text?.slice(0, 600) ?? "");
      setChunkCount(await countChunks(c.id));
      const lessons = await listLessons(c.id);
      setSeen(lessons.filter((l) => l.status !== "pending").length);
      const exp = await listExperiences(c.id);
      setExperiences(exp);
      setConversations(await listConversationSummaries(c.id));
      setActiveExp((prev) => {
        if (prev && exp.some((e) => e.id === prev.id)) return prev;
        return exp[0] ?? null;
      });
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [route.params.courseId])
  );

  const removeConversation = (conv: ConversationSummary) => {
    Alert.alert("Supprimer la conversation", `Supprimer « ${conv.title} » et ses messages ?`, [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer",
        style: "destructive",
        onPress: async () => {
          await deleteConversation(conv.id);
          await load();
        },
      },
    ]);
  };

  if (!course) {
    return (
      <Screen>
        <View style={{ padding: spacing.lg }}>
          <P muted>Chargement…</P>
        </View>
      </Screen>
    );
  }

  const identity = parseIdentity(course.identityJson);
  const plan = parsePlan(course.planJson);
  const flat = flatten(plan);
  const pct = Math.round(course.progress * 100);
  const done = pct >= 100;

  return (
    <Screen>
      <ScreenScroll paddingBottom={56}>
        <View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Overline>Cours</Overline>
            <Badge label={done ? "Termine" : `${pct}%`} tone={done ? "success" : "primary"} />
          </View>
          <View style={{ height: 8 }} />
          <H1>{course.title}</H1>
          <P muted>
            {[course.subject, course.level].filter(Boolean).join(" · ") || "Matiere non renseignee"}
          </P>
        </View>

        <View style={{ flexDirection: "row", gap: 12 }}>
          <StatTile value={pageCount} label="Pages" />
          <StatTile value={chunkCount} label="Extraits" tone="accent" />
          <StatTile value={`${seen}/${flat.length}`} label="Lecons vues" tone="success" />
        </View>

        <ProgressBar value={course.progress} tone={done ? "success" : "primary"} />

        {chunkCount === 0 ? (
          <Banner
            tone="warning"
            title="Document illisible"
            message="Aucun extrait de texte : le document n'a pas pu etre lu. Reimporte-le depuis Importer."
          />
        ) : null}

        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
          <Chip label="Chat libre" onPress={() => nav.navigate("Chat", { courseId: course.id, mode: "free" })} />
          <Chip label="Exercices" onPress={() => nav.navigate("Exercises", { courseId: course.id })} />
          <Chip label="Flashcards" onPress={() => nav.navigate("Flashcards", { courseId: course.id })} />
          <Chip
            label="Exporter"
            onPress={async () => {
              try {
                await exportCourseMarkdown(course);
              } catch (e) {
                Alert.alert("Export", e instanceof Error ? e.message : "echec");
              }
            }}
          />
        </View>

        <SectionHeader title="Fiche du document" />
        <Card>
          <H2>Identite</H2>
          <P muted>{identity.summary || "Pas encore de resume."}</P>
          <View style={{ marginTop: 12 }}>
            <FieldEdit
              label="Titre"
              value={course.title}
              onSave={(v) => updateCourse(course.id, { title: v }).then(load)}
            />
            <FieldEdit
              label="Matiere"
              value={course.subject}
              onSave={(v) => updateCourse(course.id, { subject: v }).then(load)}
            />
            <FieldEdit
              label="Niveau"
              value={course.level}
              onSave={(v) => updateCourse(course.id, { level: v }).then(load)}
            />
          </View>
          {identity.notations.length > 0 ? (
            <>
              <Text style={{ color: theme.textMuted, marginTop: 12, fontWeight: "700", fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase" }}>
                Notations
              </Text>
              {identity.notations.map((n, i) => (
                <Text key={i} style={{ color: theme.text, marginTop: 4 }}>
                  · {n}
                </Text>
              ))}
            </>
          ) : null}
          {identity.restrictions.length > 0 ? (
            <>
              <Text style={{ color: theme.textMuted, marginTop: 12, fontWeight: "700", fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase" }}>
                Restrictions
              </Text>
              {identity.restrictions.map((n, i) => (
                <Text key={i} style={{ color: theme.horsCours, marginTop: 4 }}>
                  · {n}
                </Text>
              ))}
            </>
          ) : null}
          {preview ? (
            <>
              <View style={{ height: 16 }} />
              <Divider />
              <View style={{ height: 12 }} />
              <Text style={{ color: theme.textMuted, fontWeight: "700", fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase" }}>
                Extrait du document
              </Text>
              <P muted>{preview}</P>
            </>
          ) : null}
        </Card>

        <SectionHeader title={`Plan · ${flat.length} sections`} />
        <Card style={{ paddingVertical: 4 }}>
          {flat.length === 0 ? (
            <View style={{ paddingVertical: 12 }}>
              <P muted>Le plan n'est pas encore disponible.</P>
            </View>
          ) : (
            flat.map((s, idx) => (
              <View key={s.id}>
                {idx > 0 ? <Divider /> : null}
                <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12, gap: 10 }}>
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      backgroundColor: theme.primarySurface,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ color: theme.primary, fontWeight: "800", fontSize: 12 }}>{idx + 1}</Text>
                  </View>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ color: theme.text, fontWeight: "600" }} numberOfLines={1}>
                      {s.title}
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                      pages {s.pageStart}–{s.pageEnd}
                    </Text>
                  </View>
                  <Btn
                    title="Lecon"
                    size="sm"
                    onPress={() =>
                      nav.navigate("Chat", { courseId: course.id, sectionId: s.id, mode: "lesson" })
                    }
                  />
                </View>
              </View>
            ))
          )}
        </Card>

        <SectionHeader
          title={`Conversations · ${conversations.length}`}
          action={
            <Btn
              title="+ Nouvelle"
              size="sm"
              variant="ghost"
              onPress={() => nav.navigate("NewConversation", { courseId: course.id, mode: "free" })}
            />
          }
        />
        <Card style={{ paddingVertical: 4 }}>
          {conversations.length === 0 ? (
            <View style={{ paddingVertical: 12 }}>
              <P muted>Aucune conversation. Lance une discussion libre ou une lecon pour la retrouver ici.</P>
            </View>
          ) : (
            conversations.map((conv, idx) => (
              <View key={conv.id}>
                {idx > 0 ? <Divider /> : null}
                <View style={{ paddingVertical: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <Text style={{ color: theme.text, fontWeight: "600", flex: 1 }} numberOfLines={1}>
                      {conv.title}
                    </Text>
                    <Text style={{ color: theme.textFaint, fontSize: 11 }}>
                      {new Date(conv.updatedAt).toLocaleDateString("fr-FR")}
                    </Text>
                  </View>
                  <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 4 }} numberOfLines={2}>
                    {conv.messageCount} message{conv.messageCount > 1 ? "s" : ""}
                    {conv.preview ? ` · ${conv.preview}` : ""}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                    <Btn
                      title="Ouvrir"
                      size="sm"
                      onPress={() =>
                        nav.navigate("Chat", {
                          courseId: course.id,
                          conversationId: conv.id,
                          mode: "free",
                        })
                      }
                      style={{ flex: 1 }}
                    />
                    <Btn
                      title="Supprimer"
                      size="sm"
                      variant="danger"
                      onPress={() => removeConversation(conv)}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              </View>
            ))
          )}
        </Card>

        {experiences.length ? (
          <>
            <SectionHeader title={`Schemas · ${experiences.length}`} />
            <Card>
              <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 12 }}>
                {experiences.map((e, i) => (
                  <Chip
                    key={e.id}
                    label={e.title || `Schema ${i + 1}`}
                    active={activeExp?.id === e.id}
                    onPress={() => setActiveExp(e)}
                  />
                ))}
              </View>
              {activeExp ? (
                <View
                  style={{
                    height: 420,
                    borderRadius: radius.md,
                    overflow: "hidden",
                    borderWidth: 1,
                    borderColor: theme.border,
                  }}
                >
                  <ExperienceWeb html={activeExp.html} spec={parseSpec(activeExp.specJson)} />
                </View>
              ) : null}
            </Card>
          </>
        ) : null}
      </ScreenScroll>
    </Screen>
  );
}

function parseSpec(json: string): import("../types").SchemaSpec | null {
  try {
    return JSON.parse(json) as import("../types").SchemaSpec;
  } catch {
    return null;
  }
}

function flatten(plan: CoursePlanSection[], acc: CoursePlanSection[] = []): CoursePlanSection[] {
  for (const s of plan) {
    acc.push(s);
    if (s.children) flatten(s.children, acc);
  }
  return acc;
}

function FieldEdit({ label, value, onSave }: { label: string; value: string; onSave: (v: string) => void }) {
  const theme = useAppStore((s) => s.theme);
  const [v, setV] = useState(value);
  const [focused, setFocused] = React.useState(false);
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 6 }}>
        {label}
      </Text>
      <TextInput
        value={v}
        onChangeText={setV}
        onEndEditing={() => onSave(v)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          color: theme.text,
          backgroundColor: theme.input,
          borderRadius: radius.md,
          borderWidth: 1.5,
          borderColor: focused ? theme.primarySoft : theme.border,
          paddingHorizontal: 12,
          minHeight: 46,
          fontSize: 15,
        }}
      />
    </View>
  );
}
