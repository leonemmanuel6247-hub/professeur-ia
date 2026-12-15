import React, { useMemo, useRef } from "react";
import { useWindowDimensions } from "react-native";
import { WebView } from "react-native-webview";
import { useAppStore } from "../store/useAppStore";
import { buildMessageHtml } from "./richText";
import { recordBubble, recordScreen } from "../services/diagnostics";

/**
 * Bulle KaTeX (native). Rendu RÉEL de KaTeX (HTML/CSS) dans une WebView.
 *
 * Sur certains appareils (ex. Chromebook Android 28), la WebView ne renvoie
 * JAMAIS de mesure de hauteur via onMessage (constaté : 11/11 bulles sans
 * mesure). On ne dépend donc PAS de onMessage : la hauteur est estimée côté
 * natif à partir de la largeur réelle et de la longueur du texte. La WebView
 * est défilable en interne (scrollEnabled) pour absorber les cas où le rendu
 * réel dépasse l'estimation. Résultat : KaTeX toujours affiché, jamais remplacé
 * par du texte Unicode approximatif.
 */
let bubbleCounter = 0;

export function KatexBubble({ content, maxWidth }: { content: string; maxWidth?: number }) {
  const theme = useAppStore((s) => s.theme);
  const { width, height } = useWindowDimensions();
  const html = useMemo(() => buildMessageHtml(content, theme), [content, theme]);
  const reported = useRef(false);

  const indexRef = useRef(0);
  if (indexRef.current === 0) indexRef.current = ++bubbleCounter;

  // Largeur reelle de la bulle : le nombre de caracteres par ligne en depend.
  const boundedWidth = Math.max(160, Math.min(maxWidth ?? width * 0.86, width - 48, 680));
  const charsPerLine = Math.max(20, Math.floor((boundedWidth - 24) / 8.5));

  const lineCount = useMemo(() => {
    const text = content || "";
    return text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / charsPerLine)), 0);
  }, [content, charsPerLine]);

  // Hauteur estimee : lignes * interligne + marge, majoree pour les formules
  // (KaTeX rend parfois plus haut que le texte). PAS de plafond a une fraction
  // de l'ecran : il tronquait les longs messages et rendait la fin inaccessible
  // au scroll. La marge de securite absorbe l'erreur d'estimation ; scrollEnabled
  // reste un filet pour les cas extremes.
  const estHeight = useMemo(() => {
    const byLines = lineCount * 28 + 90;
    return Math.max(140, byLines);
  }, [lineCount]);
  const boxHeight = Math.ceil(estHeight * 1.4) + 120;

  useMemo(() => {
    recordScreen(width, height);
    if (!reported.current) {
      reported.current = true;
      recordBubble({
        index: indexRef.current,
        chars: (content || "").length,
        lines: lineCount,
        estHeight,
        maxHeight: boxHeight,
        measured: null,
        appliedHeight: boxHeight,
        clamped: false,
        fellBack: false,
        msToMeasure: null,
      });
    }
  }, []);

  return (
    <WebView
      originWhitelist={["*"]}
      source={{ html }}
      scrollEnabled
      bounces={false}
      overScrollMode="never"
      javaScriptEnabled
      domStorageEnabled
      mixedContentMode="never"
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={(r) => r.url.startsWith("about:") || r.url.startsWith("data:")}
      style={{
        width: boundedWidth,
        height: boxHeight,
        backgroundColor: "transparent",
      }}
    />
  );
}