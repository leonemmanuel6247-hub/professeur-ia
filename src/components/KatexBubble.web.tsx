import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { useAppStore } from "../store/useAppStore";
import { buildMessageHtml } from "./richText";

/**
 * Variante web (iframe) de la bulle KaTeX : la largeur et la hauteur s'adaptent
 * au contenu mesure, bornees par la cellule parente, sans jamais depasser.
 */
export function KatexBubble({ content, maxWidth }: { content: string; maxWidth?: number }) {
  const theme = useAppStore((s) => s.theme);
  const { width } = useWindowDimensions();
  const id = useId();
  const [h, setH] = useState(60);
  const [w, setW] = useState(0);
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  const boundedWidth = Math.max(160, Math.min(maxWidth ?? width * 0.86, width - 48, 680));

  const html = useMemo(() => buildMessageHtml(content, theme, id), [content, theme, id]);

  useEffect(() => {
    // Reinitialise la hauteur quand le contenu change, pour ne pas conserver un
    // vide sous le texte si la reponse retrecit.
    setH(60);
  }, [content]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      const d = ev.data as { __katexH?: number; __katexW?: number; __katexId?: string } | null;
      if (!d || d.__katexId !== id) return;
      const n = d.__katexH;
      if (typeof n === "number" && n > 4 && n < 100000) setH(n);
      if (typeof d.__katexW === "number" && d.__katexW > 40) {
        setW(Math.max(120, Math.min(d.__katexW, boundedWidth)));
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [id, boundedWidth]);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => {
      try {
        const doc = el.contentDocument;
        if (!doc) return;
        const body = doc.body;
        if (body) {
          let lastBottom = 0;
          const kids = body.children;
          for (let i = 0; i < kids.length; i += 1) {
            const r = kids[i].getBoundingClientRect();
            if (r.height <= 0 && r.width <= 0) continue;
            const bottom = r.top + r.height;
            if (bottom > lastBottom) lastBottom = bottom;
          }
          if (lastBottom <= 0) {
            lastBottom = Math.max(body.scrollHeight, doc.documentElement.scrollHeight);
          }
          const padB = parseFloat(window.getComputedStyle(body).paddingBottom) || 0;
          const n = Math.ceil(lastBottom - body.getBoundingClientRect().top + padB);
          if (n > 4 && n < 100000) setH(n);

          let cw = 0;
          for (let i = 0; i < kids.length; i += 1) {
            const r = kids[i].getBoundingClientRect();
            const right = r.left + r.width;
            if (right > cw) cw = right;
          }
          if (cw <= 0) cw = body.scrollWidth;
          cw = Math.min(cw + 4, doc.documentElement.clientWidth || boundedWidth);
          if (cw > 40) setW(Math.max(120, Math.min(cw, boundedWidth)));
        }
      } catch {
        /* cross-origin ignore */
      }
    };
    measure();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => measure())
        : null;
    if (ro && el.contentDocument?.body) ro.observe(el.contentDocument.body);
    const timers = [80, 250, 600, 1200].map((t) => setTimeout(measure, t));
    return () => {
      ro?.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [html, boundedWidth]);

  const frameW = w || boundedWidth;
  return (
    <View style={{ width: frameW, minHeight: h }}>
      <iframe
        ref={frameRef}
        title={`message-${id}`}
        srcDoc={html}
        sandbox="allow-scripts"
        scrolling="no"
        style={{
          width: frameW,
          height: h,
          border: "none",
          background: "transparent",
          display: "block",
          overflow: "hidden",
        }}
      />
    </View>
  );
}
