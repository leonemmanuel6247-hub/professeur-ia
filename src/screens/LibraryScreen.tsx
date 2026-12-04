import React, { useCallback } from "react";
import { Alert, FlatList, Pressable, Text, View } from "react-native";
import { NavigationProp, useFocusEffect, useNavigation } from "@react-navigation/native";
import { useAppStore } from "../store/useAppStore";
import { Badge, Btn, Card, Content, Empty, H1, Overline, ProgressBar, Screen } from "../components/ui";
import { deleteCourse, isFreeChatCourse } from "../services/courses";
import { Course } from "../types";
import type { RootStackParamList } from "../nav-types";
import { go } from "../nav";
import { radius, spacing } from "../theme";

export function LibraryScreen() {
  const theme = useAppStore((s) => s.theme);
  const courses = useAppStore((s) => s.courses);
  const refresh = useAppStore((s) => s.refresh);
  const setActive = useAppStore((s) => s.setActiveCourse);
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const visibleCourses = React.useMemo(
    () => courses.filter((c) => !isFreeChatCourse(c)),
    [courses]
  );

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const onDelete = (c: Course) => {
    Alert.alert("Supprimer le cours", `Supprimer « ${c.title} » ?`, [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer",
        style: "destructive",
        onPress: async () => {
          await deleteCourse(c.id);
          await refresh();
        },
      },
    ]);
  };

  return (
    <Screen>
      <Content style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg, flex: 1 }}>
        <View style={{ marginBottom: spacing.lg }}>
          <Overline>Professeur IA</Overline>
          <View style={{ height: 8 }} />
          <H1>Bibliotheque</H1>
          <Text style={{ color: theme.textMuted, marginTop: 6, fontSize: 14 }}>
            {visibleCourses.length} cours · stockes sur l'appareil
          </Text>
        </View>

        <Btn title="+  Importer un cours" onPress={() => go(nav, "Import")} style={{ marginBottom: spacing.lg }} />

        <FlatList
          data={visibleCourses}
          keyExtractor={(c) => c.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 40 }}
          ListEmptyComponent={
            <Empty
              title="Aucun cours pour l'instant"
              subtitle="Importe un PDF ou photographie une page pour commencer ton premier cours."
            />
          }
          renderItem={({ item }) => {
            const pct = Math.round(item.progress * 100);
            const done = pct >= 100;
            const meta = [item.subject, item.level].filter(Boolean).join(" · ") || "Matiere non renseignee";
            return (
              <Pressable
                onPress={() => {
                  setActive(item.id);
                  go(nav, "Course", { courseId: item.id });
                }}
                onLongPress={() => onDelete(item)}
                accessibilityRole="button"
                style={({ pressed }) => ({ marginBottom: 14, opacity: pressed ? 0.9 : 1 })}
              >
                <Card style={{ overflow: "hidden" }}>
                  <View
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      bottom: 0,
                      width: 5,
                      backgroundColor: done ? theme.success : theme.primary,
                    }}
                  />
                  <View style={{ paddingLeft: 6 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text
                        numberOfLines={1}
                        style={{ color: theme.text, fontSize: 17, fontWeight: "700", flex: 1, letterSpacing: -0.3 }}
                      >
                        {item.title}
                      </Text>
                      <Badge label={`${pct}%`} tone={done ? "success" : "primary"} />
                    </View>
                    <Text style={{ color: theme.textMuted, marginTop: 6, fontSize: 13 }}>{meta}</Text>
                    <View style={{ marginTop: 14 }}>
                      <ProgressBar value={item.progress} tone={done ? "success" : "primary"} />
                      <Text style={{ color: theme.textFaint, fontSize: 11, marginTop: 7 }}>
                        Modifie le {new Date(item.createdAt).toLocaleDateString("fr-FR")}
                      </Text>
                    </View>
                  </View>
                </Card>
              </Pressable>
            );
          }}
        />
      </Content>
    </Screen>
  );
}
