import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { NavigationProp } from "@react-navigation/native";
import { go } from "../nav";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useAppStore } from "../store/useAppStore";
import { Btn, Card, Chip, Overline, Screen, ProgressBar, useResponsive } from "../components/ui";
import { radius } from "../theme";
import { DiamondLogo } from "../components/DiamondLogo";
import { MessageBubble } from "../components/MessageBubble";
import type { RootStackParamList } from "../nav-types";
import { ChatMessage, Course, SchemaSpec } from "../types";
import { countChunks, getCourse, parsePlan, saveExperience, saveLesson, updateCourse, listLessons, ensureFreeChatCourse, isFreeChatCourse } from "../services/courses";
import { recordResult } from "../services/mastery";
import { ingestIntoCourse } from "../services/ingest";
import {
  addMessage,
  createConversation,
  listConversations,
  listMessages,
} from "../services/conversations";
import { buildProfessorMessages, extractSchemaBlocks, stripFinishMarker } from "../services/context";
import { chatComplete } from "../llm/router";
import { orderedForRole } from "../services/providers";
import { uid, logError } from "../db/database";
import { guessMime, readAsBase64, fileSize } from "../services/pdf";
import { LlmMessage } from "../llm/types";

type Attachment = { uri: string; mimeType: string; kind: "image" | "file"; fileName?: string };

export function ChatScreen() {
  const theme = useAppStore((s) => s.theme);
  const scale = useAppStore((s) => s.settings.fontScale);
  const { contentWidth } = useResponsive();
  const settings = useAppStore((s) => s.settings);
  const profiles = useAppStore((s) => s.profiles);
  const storeCourseId = useAppStore((s) => s.activeCourseId);
  const setStreaming = useAppStore((s) => s.setStreaming);
  const streaming = useAppStore((s) => s.streaming);
  const setExp = useAppStore((s) => s.setActiveExperience);
  const setActiveCourse = useAppStore((s) => s.setActiveCourse);
  const refresh = useAppStore((s) => s.refresh);
  const route = useRoute();
  const params = ((route.params || {}) as RootStackParamList["Chat"]);
  const courseId = params.courseId || storeCourseId || "";

  const [course, setCourse] = useState<Course | null>(null);
  const [convId, setConvId] = useState(params.conversationId || "");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const sendStartRef = useRef(0);
  const runIdRef = useRef(0);
  const messagesRef = useRef<ChatMessage[]>([]);
  const listRef = useRef<FlatList>(null);
  const convIdRef = useRef(params.conversationId || "");
  const sendingRef = useRef(false);
  const [ingesting, setIngesting] = useState<{ step: string; ratio: number } | null>(null);
  const [pendingIntro, setPendingIntro] = useState(false);
  const nav = useNavigation<NavigationProp<RootStackParamList>>();

  // SUIVI DU FLUX (correctif bulles n>1 invisibles) : quand l'utilisateur est en
  // bas de la liste, la vue reste collee en bas pendant la generation — le texte
  // streamé et les re-mesures KaTeX font grandir le contenu en continu, et sans
  // suivi la reponse grandissait SOUS la zone visible (le seul scroll existant
  // etait celui de l'envoi : le premier echange paraissait correct car l'ecran
  // etait vide et la reponse d'accueil courte, mais des que la conversation se
  // remplit, "la bulle gagne du volume sans rien afficher"). Des que
  // l'utilisateur remonte lire (> 90 px du bas), on ne le tire plus ; il se
  // re-colle automatiquement en revenant en bas.
  const msgCount = messages.length;
  const lastRole = messages.length ? messages[messages.length - 1].role : "";
  const autoFollowRef = useRef(true);
  const lastFollowRef = useRef(0);
  // Vraie taille du contenu et du viewport, mesurees par la liste :
  // scrollToEnd calcule le bas avec des metriques ESTIMEES de la
  // VirtualizedList — avec des cellules a hauteur variable (WebViews KaTeX
  // re-mesurees), l'estimation est fausse et le scroll s'arrete bien avant le
  // bas (les reponses semblaient alors "ne jamais s'afficher"). On scrolle
  // donc avec scrollToOffset vers contentHeight - viewportHeight, exact.
  const contentHRef = useRef(0);
  const viewportHRef = useRef(0);

  const scrollToBottomNow = useCallback(() => {
    try {
      const list = listRef.current;
      if (!list) return;
      const contentH = contentHRef.current;
      const viewportH = viewportHRef.current;
      if (contentH > 0 && viewportH > 0) {
        list.scrollToOffset({ offset: Math.max(0, contentH - viewportH), animated: false });
      } else {
        list.scrollToEnd({ animated: false });
      }
    } catch {
      /* liste pas encore montee */
    }
  }, []);

  const followToBottom = useCallback(() => {
    if (!autoFollowRef.current) return;
    const now = Date.now();
    if (now - lastFollowRef.current < 150) return;
    lastFollowRef.current = now;
    scrollToBottomNow();
  }, [scrollToBottomNow]);

  const onListScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentSize, contentOffset, layoutMeasurement } = e.nativeEvent;
      contentHRef.current = contentSize.height;
      viewportHRef.current = layoutMeasurement.height;
      const dist = contentSize.height - contentOffset.y - layoutMeasurement.height;
      autoFollowRef.current = dist < 90;
    },
    []
  );

  const onListLayout = useCallback((e: LayoutChangeEvent) => {
    viewportHRef.current = e.nativeEvent.layout.height;
  }, []);

  const onListContentSizeChange = useCallback(
    (_w: number, h: number) => {
      contentHRef.current = h;
      followToBottom();
    },
    [followToBottom]
  );

  // Envoi : bulle UTILISATEUR ajoutee => collage immediat en bas, SANS
  // animation (un scroll anime est interrompu par les repaints de streaming
  // toutes les 80 ms et ne va jamais au bout sur Android), puis filet de
  // securite apres le layout. Le suivi du flux est relatif.
  useEffect(() => {
    if (msgCount === 0 || lastRole !== "user") return;
    autoFollowRef.current = true;
    const t1 = setTimeout(scrollToBottomNow, 60);
    const t2 = setTimeout(scrollToBottomNow, 220);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [msgCount, lastRole, scrollToBottomNow]);

  // Fin de generation (ou nouveau message pendant une pause) : rattrape le
  // reflow final — le passage Markdown natif -> WebView KaTeX re-mesure la
  // hauteur de la bulle terminee — pour rester en bas si on y etait.
  useEffect(() => {
    if (streaming || !autoFollowRef.current) return;
    const t1 = setTimeout(scrollToBottomNow, 350);
    const t2 = setTimeout(scrollToBottomNow, 900);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [streaming, msgCount, scrollToBottomNow]);

  const planSections = course && params.mode === "lesson" ? flattenPlan(parsePlan(course.planJson)) : [];
  const currentIdx = params.sectionId ? planSections.findIndex((s) => s.id === params.sectionId) : -1;

  const goToSection = (idx: number) => {
    const target = planSections[idx];
    if (!target) return;
    messagesRef.current = [];
    setMessages([]);
    setInput("");
    nav.setParams({ sectionId: target.id, mode: "lesson" } as any);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!courseId) return;
      const c = await getCourse(courseId);
      if (cancelled) return;
      setCourse(c);
      let cid = params.conversationId;
      // Si une conversation est deja chargee localement (et qu'aucune nouvelle
      // conversation n'est explicitement demandee), on la conserve : ne jamais
      // re-resoudre vers convs[0], sinon on change de conversation en pleine
      // discussion et les nouveaux messages disparaissent.
      if (!cid && convIdRef.current) {
        cid = convIdRef.current;
      }
      if (!cid && params.mode === "lesson" && params.sectionId && c) {
        const plan = parsePlan(c.planJson);
        const section = findSection(plan, params.sectionId);
        const convs = await listConversations(courseId);
        const existing = convs.find((x) => x.title === `Lecon: ${section?.title || params.sectionId}`);
        cid = existing ? existing.id : (await createConversation(courseId, `Lecon: ${section?.title || params.sectionId}`)).id;
      }
      if (!cid) {
        const convs = await listConversations(courseId);
        if (convs[0]) cid = convs[0].id;
        else cid = (await createConversation(courseId, c?.title || "Lecon")).id;
      }
      if (cancelled || sendingRef.current) return;
      // Deux cas distincts :
      // - Bascule EXPLICITE vers une autre conversation (params.conversationId
      //   change) : on recharge depuis la base.
      // - Sinon, l'etat local (messagesRef) reste la source de verite : recharger
      //   depuis la base ecraserait un message en cours d'envoi/generation, ce
      //   qui fait disparaitre les nouveaux prompts et reponses (bug historique
      //   deja corrige en v8/v9).
      const requestedId = params.conversationId;
      const explicitSwitch = !!requestedId && requestedId !== convIdRef.current;
      const conversationChanged = cid !== convIdRef.current;
      if (explicitSwitch || conversationChanged) {
        convIdRef.current = cid!;
        setConvId(cid!);
        if (explicitSwitch || messagesRef.current.length === 0) {
          const loaded = await listMessages(cid!);
          if (cancelled || sendingRef.current) return;
          messagesRef.current = loaded;
          setMessages(loaded);
        }
      }
      if (params.mode === "lesson" && params.sectionId && c && !sendingRef.current) {
        const plan = parsePlan(c.planJson);
        const section = findSection(plan, params.sectionId);
        if (section && messagesRef.current.length === 0) {
          setInput(`Commence la lecon : ${section.title} (pages ${section.pageStart}-${section.pageEnd}).`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, params.conversationId, params.sectionId]);

  const send = async (text: string, extra?: string, attachment?: Attachment) => {
    if (!course || !(convIdRef.current || convId)) {
      Alert.alert("Pas de cours", "Ouvre d'abord un cours depuis la bibliotheque.");
      return;
    }
    if (!profiles.length) {
      Alert.alert("Profil IA", "Ajoute une cle dans Profils IA.");
      return;
    }
    const userText = text.trim();
    if (!userText && !attachment) return;
    if (ingesting) return;
    // Un envoi est deja en cours (sendingRef est plus fiable que l'etat React
    // `streaming`, pas encore committe au moment du double-tap) : on l'interrompt
    // avant de relancer, comme le fait le bouton Stop.
    if (sendingRef.current || streaming) {
      try {
        abortRef.current?.abort();
      } catch {
        /* ignore */
      }
      setStreaming(false);
      sendStartRef.current = 0;
    }
    abortRef.current = null;
    sendingRef.current = true;
    const runId = ++runIdRef.current;
    const ac = new AbortController();
    abortRef.current = ac;
    let assistantId = "";
    try {
      if (!isFreeChatCourse(course)) {
        try {
          const n = await countChunks(course.id);
          if (n === 0) {
            Alert.alert(
              "Cours vide",
              "Ce cours ne contient aucun extrait de texte. Reimporte le document (PDF ou photos) depuis Importer, puis rouvre la lecon."
            );
          }
        } catch {
          /* ignore */
        }
      }
      setInput("");
      const activeConvId = convIdRef.current || convId;
      const joinedLabel = attachment?.kind === "file" ? "(PDF joint)" : "(image jointe)";
      const um = await addMessage({ conversationId: activeConvId, role: "user", content: userText || joinedLabel, tokens: 0 });
      messagesRef.current = [...messagesRef.current, um];
      setMessages([...messagesRef.current]);
      assistantId = await uid("msg");
      const placeholder: ChatMessage = {
        id: assistantId,
        conversationId: activeConvId,
        role: "assistant",
        content: "",
        tokens: 0,
        createdAt: Date.now(),
      };
      messagesRef.current = [...messagesRef.current, placeholder];
      setMessages([...messagesRef.current]);
      sendStartRef.current = Date.now();
      setStreaming(true);
      const history = messagesRef.current
        .filter((x) => x.role !== "system" && x.id !== assistantId && x.content)
        .slice(-12)
        .map((x) => ({ role: x.role as "user" | "assistant", content: x.content }));
      const tpl =
        params.mode === "lesson"
          ? settings.prompts.lecon || settings.prompts.professeur
          : settings.prompts.professeur;
      const freeNote = isFreeChatCourse(course)
        ? "MODE DISCUSSION LIBRE : aucun cours n'est charge. Si l'eleve a joint un document, appuie-toi dessus ; sinon reponds normalement comme professeur de sciences."
        : "";
      const mergedExtra = [extra, freeNote].filter(Boolean).join("\n") || undefined;
      const activeProfile =
        profiles.find((p) => p.id === settings.defaultProviderId) || profiles[0];
      let built = await buildProfessorMessages({
        systemTpl: tpl,
        course,
        userText: userText || joinedLabel,
        history,
        maxContext: Math.max(4096, activeProfile?.maxContext || 128000),
        horsCours: settings.horsCoursEnabled,
        extraInstruction: mergedExtra,
        sectionId: params.sectionId,
      });
      if (attachment) {
        const b64 = await readAsBase64(attachment.uri);
        if (attachment.kind === "file") {
          built = built.map((msg, idx) =>
            idx === built.length - 1
              ? {
                  role: "user" as const,
                  content: [
                    { type: "text" as const, text: userText || "Voici le PDF. Lis-le puis reponds en professeur a mes questions." },
                    {
                      type: "file" as const,
                      mimeType: attachment.mimeType,
                      dataBase64: b64,
                      fileName: attachment.fileName ?? "document.pdf",
                    },
                  ],
                }
              : msg
          ) as LlmMessage[];
        } else {
          const mime = await guessMime(attachment.uri, attachment.mimeType || "image/jpeg");
          built = built.map((msg, idx) =>
            idx === built.length - 1
              ? {
                  role: "user" as const,
                  content: [
                    { type: "text" as const, text: userText || "Transcris et resous cet exercice dans le cadre du cours." },
                    { type: "image_url" as const, image_url: { url: `data:${mime};base64,${b64}` } },
                  ],
                }
              : msg
          ) as LlmMessage[];
        }
      }
      const ordered = orderedForRole(profiles, "default", settings.defaultProviderId);
      let lastPaint = 0;
      // chatComplete : UN appel normal, puis une continuation COURTE ET BORNEE
      // uniquement si la fin de la reponse parait reellement coupee. On n'utilise
      // PAS chatUntilFinished ici : sa boucle reinjectait tout l'historique a
      // chaque tour et, sur la WebView Android, faisait repartir le 2e prompt et
      // sa reponse hors de l'ecran (bug des messages suivants invisibles).
      const res = await chatComplete(ordered, built, {
        abortSignal: ac.signal,
        maxTokens: Math.max(4096, Math.floor((activeProfile?.maxContext || 128000) * 0.5)),
        onToken: (chunk) => {
          messagesRef.current = messagesRef.current.map((x) =>
            x.id === assistantId ? { ...x, content: (x.content || "") + chunk } : x
          );
          // On accumule toujours dans messagesRef (source de verite), mais on ne
          // repeint l'ecran qu'au plus toutes les 80 ms : indispensable pour les
          // generations tres longues (aucune limite de duree cote provider).
          const now = Date.now();
          if (now - lastPaint >= 80) {
            lastPaint = now;
            setMessages([...messagesRef.current]);
          }
        },
      });
      const finalText = res.text && res.text.trim()
        ? stripFinishMarker(res.text)
        : "(Reponse vide recue du fournisseur. Verifie le modele et l'URL dans Profils IA.)";
      await addMessage({
        id: assistantId,
        conversationId: convIdRef.current || convId,
        role: "assistant",
        content: finalText,
        tokens: res.completionTokens,
      });
      messagesRef.current = messagesRef.current.map((x) =>
        x.id === assistantId ? { ...x, content: finalText, tokens: res.completionTokens } : x
      );
      setMessages([...messagesRef.current]);
      const blocks = extractSchemaBlocks(finalText);
      if (blocks.spec || blocks.html) {
        await maybeSaveSchema(course.id, blocks.spec, blocks.html, setExp);
      }
      if (params.mode === "lesson" && params.sectionId) {
        await saveLesson({
          id: `${course.id}_${params.sectionId}`,
          courseId: course.id,
          sectionId: params.sectionId,
          content: finalText,
          status: "seen",
        });
        const section = findSection(parsePlan(course.planJson), params.sectionId);
        const notionTitle = (section?.title || params.sectionId).trim();
        if (notionTitle) {
          // La notion expliquee est memorisee dans le suivi de maitrise,
          // pas seulement les schemas.
          await recordResult(course.id, notionTitle, true);
        }
        const lessons = await listLessons(course.id);
        const planLen = Math.max(1, flattenCount(parsePlan(course.planJson)));
        await updateCourse(course.id, { progress: Math.min(1, lessons.length / planLen) });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await logError(msg);
      if (assistantId) {
        messagesRef.current = messagesRef.current.map((x) =>
          x.id === assistantId ? { ...x, content: x.content || `Erreur : ${msg}` } : x
        );
        setMessages([...messagesRef.current]);
      }
      const aborted = ac.signal.aborted || /arretee|aborted/i.test(msg);
      if (!aborted && runId === runIdRef.current) Alert.alert("Generation", msg);
    } finally {
      if (runId === runIdRef.current) {
        sendingRef.current = false;
        setStreaming(false);
        abortRef.current = null;
      }
    }
  };

  const handleAsset = async (asset: { uri: string; name: string; mimeType?: string }) => {
    if (!course || ingesting) return;
    const isPdf = /pdf/i.test(asset.mimeType || asset.name);
    if (!isFreeChatCourse(course)) {
      // Cours charge : piece jointe ponctuelle dans le message (comme avant).
      await send(input, undefined, {
        uri: asset.uri,
        mimeType: asset.mimeType || (isPdf ? "application/pdf" : "image/jpeg"),
        kind: isPdf ? "file" : "image",
        fileName: asset.name,
      });
      return;
    }
    // Discussion libre : le document est traite EXACTEMENT comme un import normal
    // (extraction -> fiche d'identite + plan par l'IA -> RAG), puis le cours
    // devient un cours ordinaire.
    const ordered = orderedForRole(profiles, "documents", settings.documentsProviderId || settings.defaultProviderId);
    if (!ordered.length) {
      Alert.alert("Profil IA", "Ajoute une cle dans Profils IA.");
      return;
    }
    setIngesting({ step: "Lecture du document…", ratio: 0.08 });
    setInput("");
    try {
      const res = await ingestIntoCourse(
        course.id,
        { uri: asset.uri, name: asset.name || (isPdf ? "document.pdf" : "page.jpg"), mimeType: asset.mimeType },
        ordered,
        settings.prompts.ingestion,
        (step, ratio) => setIngesting({ step, ratio })
      );
      const updated = await getCourse(course.id);
      if (updated) setCourse(updated);
      await refresh();
      setIngesting(null);
      go(nav, "Course", { courseId: course.id });
    } catch (e) {
      setIngesting(null);
      Alert.alert("Import impossible", e instanceof Error ? e.message : String(e));
    }
  };

  const pickPdf = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      try {
        const size = await fileSize(asset.uri);
        if (size > 35 * 1024 * 1024) {
          Alert.alert("PDF trop grand", "Limite : 35 Mo.");
          return;
        }
      } catch {
        /* taille inconnue : on tente quand meme */
      }
      await handleAsset({ uri: asset.uri, name: asset.name || "document.pdf", mimeType: asset.mimeType || "application/pdf" });
    } catch (e) {
      Alert.alert("PDF", e instanceof Error ? e.message : String(e));
    }
  };

  const continueWithoutCourse = async () => {
    try {
      const c = await ensureFreeChatCourse();
      setActiveCourse(c.id);
      await refresh();
      setPendingIntro(true);
      nav.setParams({ courseId: c.id } as any);
    } catch (e) {
      Alert.alert("Erreur", e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    if (!pendingIntro || !convId || !course) return;
    if (messagesRef.current.length > 0) {
      setPendingIntro(false);
      return;
    }
    setPendingIntro(false);
    void send(
      "Nous allons commencer. Je vais t'envoyer un livre (document PDF) a etudier.",
      "ANNONCE D'ACCUEIL : l'eleve va t'envoyer un LIVRE (un long document PDF) a etudier. Reponds en professeur : dis que tu es pret a recevoir le livre, explique brievement que tu vas le lire, en extraire la fiche d'identite, construire un plan, puis l'enseigner chapitre par chapitre. Termine en demandant a l'eleve de joindre le PDF (bouton PDF). Reponse courte (5 lignes max), en francais, SANS schema."
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingIntro, convId, course]);

  if (!courseId) {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 28 }}>
          <DiamondLogo size={132} />
          <View style={{ height: 28 }} />
          <Overline>Assistant scientifique</Overline>
          <Text
            style={{
              color: theme.text,
              fontSize: 30,
              fontWeight: "800",
              letterSpacing: -1,
              marginTop: 8,
              textAlign: "center",
            }}
          >
            Professeur IA
          </Text>
          <Text
            style={{
              color: theme.textMuted,
              fontSize: 15,
              marginTop: 12,
              textAlign: "center",
              lineHeight: 23,
              maxWidth: 360,
            }}
          >
            Choisis un cours, importe un PDF, ou continue sans cours — tu pourras joindre ton PDF directement dans la
            conversation.
          </Text>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 32 }}>
            <Btn title="Mes cours" variant="ghost" icon={<Ionicons name="library-outline" size={18} color={theme.primary} />} onPress={() => go(nav, "Library")} />
            <Btn title="Importer" icon={<Ionicons name="add-circle-outline" size={18} color={theme.onPrimary} />} onPress={() => go(nav, "Import")} />
          </View>
          <Btn
            title="Continuer sans PDF"
            variant="accent"
            icon={<Ionicons name="chatbubbles-outline" size={18} color={theme.onPrimary} />}
            onPress={continueWithoutCourse}
            style={{ marginTop: 14, minWidth: 260 }}
          />
          <Card style={{ width: "100%", maxWidth: 360, marginTop: 28, padding: 16 }}>
            <Text style={{ color: theme.primary, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, textTransform: "uppercase" }}>
              Bien demarrer
            </Text>
            <View style={{ marginTop: 10, gap: 8 }}>
              <OnboardingStep number="1" label="Configure un profil IA" done={profiles.length > 0} />
              <OnboardingStep number="2" label="Importe un cours ou un PDF" done={false} />
              <OnboardingStep number="3" label="Apprends avec le professeur" done={false} />
            </View>
          </Card>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {planSections.length > 0 && currentIdx >= 0 ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 10,
              paddingVertical: 8,
              gap: 8,
              borderBottomWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.surface,
            }}
          >
            <Chip label="Precedent" onPress={() => goToSection(currentIdx - 1)} />
            <Text
              numberOfLines={1}
              style={{ flex: 1, textAlign: "center", color: theme.text, fontSize: 13 * scale }}
            >
              {planSections[currentIdx]?.title} ({currentIdx + 1}/{planSections.length})
            </Text>
            <Chip label="Suivant" onPress={() => goToSection(currentIdx + 1)} />
          </View>
        ) : null}
        <FlatList
          ref={listRef}
          data={messages}
          extraData={messages}
          keyExtractor={(m) => m.id}
          style={{ alignSelf: "center", width: "100%" }}
          contentContainerStyle={{
            padding: 12,
            paddingBottom: 32,
            width: "100%",
            alignSelf: "center",
            maxWidth: contentWidth + 24,
          }}
          keyboardShouldPersistTaps="handled"
          removeClippedSubviews={false}
          onScroll={onListScroll}
          onLayout={onListLayout}
          onContentSizeChange={onListContentSizeChange}
          scrollEventThrottle={60}
          renderItem={({ item }) => (
            <MessageBubble
              msg={item}
              streaming={streaming && item.id === messages[messages.length - 1]?.id}
              onCopy={() => {
                Clipboard.setStringAsync(item.content).catch(() => undefined);
              }}
            />
          )}
        />
        {ingesting ? (
          <View
            style={{
              marginHorizontal: 12,
              marginTop: 8,
              padding: 14,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.surface,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13 }}>{ingesting.step}</Text>
              <Text style={{ color: theme.primary, fontSize: 12, fontWeight: "800" }}>
                {Math.round(ingesting.ratio * 100)} %
              </Text>
            </View>
            <ProgressBar value={ingesting.ratio} />
          </View>
        ) : null}
        {course && isFreeChatCourse(course) && messages.length === 0 ? (
          <View
            style={{
              marginHorizontal: 12,
              marginTop: 12,
              padding: 16,
              borderRadius: radius.lg,
              borderWidth: 1.5,
              borderStyle: "dashed",
              borderColor: theme.primarySoft,
              backgroundColor: theme.primarySurface,
              gap: 6,
            }}
          >
            <Text style={{ color: theme.primary, fontWeight: "800", fontSize: 14 }}>Discussion libre</Text>
            <Text style={{ color: theme.textMuted, lineHeight: 20 }}>
              Joins ton PDF avec le bouton « PDF » (ou photographie une page) : il sera lu exactement comme un
              import normal — fiche d'identite, plan, lecons. Ensuite, tout fonctionne pareil.
            </Text>
          </View>
        ) : null}
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            padding: 8,
            gap: 8,
            borderTopWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.surface,
          }}
        >
          <Pressable
            accessibilityLabel="Joindre une photo"
            onPress={async () => {
              const perm = await ImagePicker.requestCameraPermissionsAsync();
              if (!perm.granted) return;
              const shot = await ImagePicker.launchCameraAsync({ quality: 0.8 });
              if (!shot.canceled && shot.assets[0])
                await handleAsset({ uri: shot.assets[0].uri, name: `page-${Date.now()}.jpg`, mimeType: "image/jpeg" });
            }}
            style={{ minHeight: 48, minWidth: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="image-outline" size={24} color={ingesting ? theme.textMuted : theme.primary} />
          </Pressable>
          <Pressable
            accessibilityLabel="Joindre un PDF"
            onPress={() => { if (!ingesting) void pickPdf(); }}
            style={{ minHeight: 48, minWidth: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="document-outline" size={24} color={ingesting ? theme.textMuted : theme.primary} />
          </Pressable>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={course && isFreeChatCourse(course) ? "Joins ton PDF, ou pose ta question…" : "Pose une question sur le cours…"}
            placeholderTextColor={theme.textMuted}
            multiline
            style={{
              flex: 1,
              minHeight: 48,
              maxHeight: 120,
              backgroundColor: theme.input,
              color: theme.text,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 10,
              fontSize: 15 * scale,
            }}
          />
          {streaming ? (
            <Pressable
              accessibilityLabel="Arreter"
              onPress={() => abortRef.current?.abort()}
              style={{ minHeight: 48, minWidth: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="stop-circle-outline" size={26} color={theme.danger || theme.primary} />
            </Pressable>
          ) : (
            <Pressable
              accessibilityLabel="Regenerer la reponse"
              onPress={() => {
                const lastUser = [...messages].reverse().find((m) => m.role === "user");
                if (lastUser) send("Regénère ta dernière réponse, plus claire.");
              }}
              style={{ minHeight: 48, minWidth: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="refresh" size={24} color={theme.primary} />
            </Pressable>
          )}
          <Pressable
            accessibilityLabel="Envoyer"
            onPress={() => send(input)}
            style={{ minHeight: 48, minWidth: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="paper-plane" size={24} color={theme.primary} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function OnboardingStep({ number, label, done }: { number: string; label: string; done: boolean }) {
  const theme = useAppStore((s) => s.theme);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          backgroundColor: done ? theme.successSurface : theme.primarySurface,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: done ? theme.success : theme.primary, fontWeight: "800", fontSize: 12 }}>{done ? "✓" : number}</Text>
      </View>
      <Text style={{ color: done ? theme.textMuted : theme.text, fontSize: 13.5, fontWeight: done ? "500" : "600" }}>{label}</Text>
    </View>
  );
}

function findSection(plan: ReturnType<typeof parsePlan>, id: string) {
  const stack = [...plan];
  while (stack.length) {
    const s = stack.pop()!;
    if (s.id === id) return s;
    s.children?.forEach((c) => stack.push(c));
  }
  return null;
}

function flattenCount(plan: ReturnType<typeof parsePlan>): number {
  let n = 0;
  const walk = (xs: typeof plan) => {
    for (const s of xs) {
      n += 1;
      if (s.children) walk(s.children);
    }
  };
  walk(plan);
  return n;
}

function flattenPlan(plan: ReturnType<typeof parsePlan>): ReturnType<typeof parsePlan> {
  const out: ReturnType<typeof parsePlan> = [];
  const walk = (xs: typeof plan) => {
    for (const s of xs) {
      out.push(s);
      if (s.children) walk(s.children);
    }
  };
  walk(plan);
  return out;
}

async function maybeSaveSchema(
  courseId: string,
  spec: string | null,
  html: string | null,
  setExp: (e: import("../types").ExperienceRow) => void
) {
  let parsed: SchemaSpec | null = null;
  if (spec) {
    try {
      parsed = JSON.parse(spec) as SchemaSpec;
    } catch {
      parsed = null;
    }
  }
  const row = {
    id: await uid("xp"),
    courseId,
    title: parsed?.titre || "Schema",
    specJson: spec || "{}",
    html: html || "<p>Specification uniquement</p>",
    status: "pending" as const,
    createdAt: Date.now(),
  };
  await saveExperience(row);
  setExp(row);
}
