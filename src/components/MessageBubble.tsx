import React, { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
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

export function MessageBubble({ msg, onCopy, streaming }: MessageBubbleProps) {
  const theme = useAppStore((s) => s.theme);
  const { isTablet, contentWidth } = useResponsive();
  const mine = msg.role === "user";
  const [schemaOpen, setSchemaOpen] = useState(true);
  const [schemaHidden, setSchemaHidden] = useState(false);
  const schema = useMemo(() => {
    if (mine) return null;
    const blocks = extractSchemaBlocks(msg.content || "");
    return blocks.html;
  }, [msg.content, mine]);
  const textContent = useMemo(() => {
    if (mine) return msg.content || "";
    // stripSchemaFromText retire aussi le marqueur <FIN> (et un marqueur partiel
    // en cours de reception) avant l'affichage, le streaming comme le final.
    return stripSchemaFromText(msg.content || "");
  }, [msg.content, mine]);

  return (
    <Pressable
      onLongPress={onCopy}
      style={{
        alignSelf: mine ? "flex-end" : "flex-start",
        backgroundColor: mine ? theme.bubbleUser : theme.bubbleAi,
        padding: 14,
        borderRadius: 16,
        marginVertical: 10,
        maxWidth: isTablet ? Math.min(contentWidth, 680) : "94%",
        width: mine ? undefined : isTablet ? undefined : "94%",
        borderWidth: mine ? 0 : 1,
        borderColor: theme.border,
      }}
    >
      {mine ? (
        <Text style={{ color: theme.bubbleUserText, fontSize: 15 }}>{msg.content}</Text>
      ) : (
        <>
          {textContent ? (
            // Pendant le streaming : rendu natif leger (le WebView serait
            // recharge a chaque repaint). Une fois la reponse close : bulle
            // KaTeX, qui rend reellement les formules mathematiques.
            streaming ? (
              <MarkdownView content={textContent} />
            ) : (
              <KatexBubble content={textContent} />
            )
          ) : null}
          {schema && !schemaHidden ? (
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
                    height: 520,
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
                  <ExperienceWeb html={schema} spec={null} />
                </View>
              ) : null}
            </View>
          ) : null}
        </>
      )}
    </Pressable>
  );
}
