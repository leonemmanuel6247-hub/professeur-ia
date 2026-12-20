import React, { useMemo, useRef, useState } from "react";
import { Animated, Dimensions, Modal, Pressable, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { extractSchemaBlocks, stripSchemaFromText } from "../services/context";
import { useAppStore } from "../store/useAppStore";
import type { ChatMessage } from "../types";
import { ExperienceWeb } from "./ExperienceWeb";
import { KatexBubble } from "./KatexBubble";
import { MarkdownView } from "./MarkdownView";
import { useResponsive } from "./ui";

type MessageBubbleProps = {
  msg: ChatMessage;
  onCopy: () => void;
  streaming?: boolean;
};

/**
 * Bulle de message. La largeur s'adapte au contenu (== texte court reste
 * compact, texte long s'etire jusqu'a la limite de l'ecran) et la hauteur suit
 * la longueur du texte. Aucun contenu ne peut depasser le cadre de la cellule.
 */
export function MessageBubble({ msg, onCopy, streaming }: MessageBubbleProps) {
  const theme = useAppStore((s) => s.theme);
  const { isTablet, contentWidth, width } = useResponsive();
  const mine = msg.role === "user";
  const [schemaOpen, setSchemaOpen] = useState(true);
  const [schemaHidden, setSchemaHidden] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const { html: schemaHtml, spec: schemaSpec } = useMemo(() => {
    if (mine) return { html: null, spec: null };
    const blocks = extractSchemaBlocks(msg.content || "");
    return { html: blocks.html, spec: blocks.spec };
  }, [msg.content, mine]);
  const textContent = useMemo(() => {
    if (mine) return msg.content || "";
    return stripSchemaFromText(msg.content || "");
  }, [msg.content, mine]);

  const hasSchema = !!(schemaHtml || schemaSpec);

  // Largeur maximale de la cellule, bornee a l'ecran (et au contenu sur tablette).
  const screenMax = width - 48;
  const bubbleMax = Math.min(isTablet ? contentWidth : screenMax, isTablet ? 680 : screenMax);

  const handleCopy = () => {
    onCopy();
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <View
      style={{
        alignSelf: mine ? "flex-end" : "flex-start",
        maxWidth: bubbleMax,
        marginVertical: 10,
      }}
    >
      <Pressable
        onLongPress={handleCopy}
        style={{
          backgroundColor: mine ? theme.bubbleUser : theme.bubbleAi,
          padding: 14,
          borderRadius: 16,
          borderWidth: mine ? 0 : 1,
          borderColor: theme.border,
          overflow: "hidden",
        }}
      >
        {mine ? (
          <Text style={{ color: theme.bubbleUserText, fontSize: 15 }}>{msg.content}</Text>
        ) : (
          <>
            {textContent ? (
              streaming ? (
                <MarkdownView content={textContent} />
              ) : (
                <KatexBubble content={textContent} maxWidth={bubbleMax - 28} />
              )
            ) : null}
            {streaming && !textContent ? <TypingDots /> : null}
            {hasSchema && !schemaHidden && !streaming ? (
              <View style={{ marginTop: 12 }}>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <Pressable
                    onPress={() => setSchemaOpen((v) => !v)}
                    style={{
                      flex: 1,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      borderWidth: 1,
                      borderColor: theme.primary,
                      borderRadius: 12,
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      backgroundColor: theme.surface,
                    }}
                  >
                    <Text
                      style={{
                        color: theme.primary,
                        fontSize: 13,
                        fontWeight: "700",
                        letterSpacing: 0.5,
                      }}
                    >
                      {schemaOpen ? "Masquer le schema" : "Afficher le schema"}
                    </Text>
                    <Text style={{ color: theme.primary, fontSize: 14, fontWeight: "700" }}>
                      {schemaOpen ? "\u25B2" : "\u25BC"}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setSchemaOpen(false);
                      setSchemaHidden(true);
                    }}
                    style={{
                      borderWidth: 1,
                      borderColor: theme.danger || theme.border,
                      borderRadius: 12,
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      backgroundColor: theme.surface,
                    }}
                  >
                    <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700" }}>Fermer</Text>
                  </Pressable>
                </View>
                {schemaOpen ? (
                  <View
                    style={{
                      height: Math.min(520, Math.max(260, Math.round(screenMax * 0.9))),
                      marginTop: 8,
                      borderRadius: 14,
                      overflow: "hidden",
                      borderWidth: 1,
                      borderColor: theme.primary,
                      backgroundColor: theme.bg,
                      shadowColor: theme.primary,
                      shadowOpacity: 0.35,
                      shadowRadius: 12,
                      shadowOffset: { width: 0, height: 0 },
                      elevation: 6,
                    }}
                  >
                    <ExperienceWeb html={schemaHtml || ""} spec={null} />
                  </View>
                ) : null}
              </View>
            ) : null}
            {/* Onglet a tirer depuis la gauche pour revoir le schema / choisir */}
            {hasSchema && (schemaHidden || !schemaOpen) ? (
              <SchemaDock
                onOpen={() => {
                  setSchemaHidden(false);
                  setSchemaOpen(true);
                }}
                onPanel={() => setPanelOpen(true)}
              />
            ) : null}
          </>
        )}
      </Pressable>
      {!mine ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 6,
            marginTop: 6,
          }}
        >
          <Pressable
            accessibilityLabel="Copier la reponse"
            onPress={handleCopy}
            style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 4, paddingHorizontal: 6 }}
          >
            <Ionicons
              name={copied ? "checkmark" : "copy-outline"}
              size={15}
              color={copied ? theme.success || theme.primary : theme.primary}
            />
            <Text style={{ color: copied ? theme.success || theme.primary : theme.primary, fontSize: 12, fontWeight: "700" }}>
              {copied ? "Copie" : "Copier"}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {panelOpen ? (
        <Modal
          visible
          transparent
          animationType="none"
          onRequestClose={() => setPanelOpen(false)}
        >
          <SchemaPanel html={schemaHtml} onClose={() => setPanelOpen(false)} />
        </Modal>
      ) : null}
    </View>
  );
}

/** Indicateur de frappe : la generation a demarre, le texte arrive. */
function TypingDots() {
  const theme = useAppStore((s) => s.theme);
  const opacity = useRef(new Animated.Value(0.3)).current;
  React.useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.3, duration: 500, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.Text
      style={{ color: theme.primary, fontSize: 18, letterSpacing: 6, opacity }}
    >
      •••
    </Animated.Text>
  );
}

/** Petit onglet rouge a tirer depuis le bord gauche pour rouvrir le schema. */
function SchemaDock({ onOpen, onPanel }: { onOpen: () => void; onPanel: () => void }) {
  const theme = useAppStore((s) => s.theme);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 }}>
      <Pressable
        onPress={onPanel}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          borderWidth: 1,
          borderColor: theme.danger || theme.primary,
          borderRadius: 12,
          paddingVertical: 8,
          paddingHorizontal: 12,
          backgroundColor: theme.surface,
        }}
      >
        <View
          style={{
            width: 9,
            height: 9,
            borderRadius: 5,
            backgroundColor: theme.danger || "#FF4D4D",
          }}
        />
        <Text style={{ color: theme.danger || theme.primary, fontSize: 12, fontWeight: "700" }}>
          Schema disponible
        </Text>
        <Ionicons name="chevron-back" size={14} color={theme.danger || theme.primary} />
      </Pressable>
      <Pressable onPress={onOpen}>
        <Text style={{ color: theme.primary, fontSize: 12, fontWeight: "700" }}>Afficher</Text>
      </Pressable>
    </View>
  );
}

/** Panneau lateral coulissant (depuis la gauche) pour visualiser le schema. */
function SchemaPanel({ html, onClose }: { html: string | null; onClose: () => void }) {
  const theme = useAppStore((s) => s.theme);
  const { width } = Dimensions.get("window");
  const panelW = Math.min(width * 0.9, 560);
  const x = useRef(new Animated.Value(-panelW)).current;

  React.useEffect(() => {
    Animated.timing(x, {
      toValue: 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [x]);

  return (
    <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }}>
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <Animated.View
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: panelW,
          backgroundColor: theme.bg,
          borderRightWidth: 1,
          borderColor: theme.primary,
          transform: [{ translateX: x }],
          paddingTop: 48,
          paddingHorizontal: 8,
          paddingBottom: 12,
        }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 6, paddingBottom: 8 }}>
          <Text style={{ color: theme.text, fontWeight: "800", fontSize: 15 }}>Schema</Text>
          <Pressable onPress={onClose} style={{ padding: 6 }}>
            <Ionicons name="close" size={22} color={theme.text} />
          </Pressable>
        </View>
        <View style={{ flex: 1, borderRadius: 14, overflow: "hidden", borderWidth: 1, borderColor: theme.primary }}>
          {html ? <ExperienceWeb html={html} spec={null} /> : null}
        </View>
      </Animated.View>
    </View>
  );
}
