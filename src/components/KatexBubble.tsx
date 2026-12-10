import React, { useEffect, useMemo, useRef, useState } from "react";
import { useWindowDimensions } from "react-native";
import { WebView } from "react-native-webview";
import { useAppStore } from "../store/useAppStore";
import { buildMessageHtml } from "./richText";

/**
 * Bulle KaTeX : rend le Markdown/LaTeX dans un WebView. La largeur ET la
 * hauteur s'adaptent au contenu (mesurees dans la page), de sorte qu'une
 * reponse courte reste compacte et qu'une reponse longue s'etire jusqu'a la
 * limite de l'ecran sans jamais depasser le cadre de la cellule.
 */
export function KatexBubble({ content, maxWidth }: { content: string; maxWidth?: number }) {
  const theme = useAppStore((s) => s.theme);
  const { width } = useWindowDimensions();
  const html = useMemo(() => buildMessageHtml(content, theme), [content, theme]);
  const [box, setBox] = useState({ w: 0, h: 80 });
  const lastRef = useRef({ w: 0, h: 0 });

  const boundedWidth = Math.max(160, Math.min(maxWidth ?? width * 0.86, width - 48, 680));

  const applyMeasure = (w: number, h: number) => {
    if (!Number.isFinite(h) || h <= 4 || h >= 200000) return;
    const nw =
      Number.isFinite(w) && w > 40 ? Math.max(120, Math.min(w, boundedWidth)) : boundedWidth;
    const last = lastRef.current;
    if (Math.abs(nw - last.w) >= 1 || Math.abs(h - last.h) >= 1) {
      lastRef.current = { w: nw, h };
      setBox({ w: nw, h });
    }
  };

  // Force une mesure fiable meme si le script de la page n'a pas poste.
  const probe = `(function(){
    function post(){
      try{
        var b=document.body;
        var lastBottom=0, k=b.children;
        for(var i=0;i<k.length;i++){
          var r=k[i].getBoundingClientRect();
          if(r.height<=0 && r.width<=0) continue;
          var bottom=r.top+r.height;
          if(bottom>lastBottom) lastBottom=bottom;
        }
        if(lastBottom<=0){ lastBottom=Math.max(b.scrollHeight,document.documentElement.scrollHeight); }
        var padB=parseFloat(window.getComputedStyle(b).paddingBottom)||0;
        var h=Math.max(0, Math.ceil(lastBottom-b.getBoundingClientRect().top+padB));
        var w=0;
        for(var j=0;j<k.length;j++){ var rr=k[j].getBoundingClientRect(); if(rr.left+rr.width>w) w=rr.left+rr.width; }
        if(w<=0){ w=b.scrollWidth; }
        w=Math.min(w+4, document.documentElement.clientWidth);
        if(window.ReactNativeWebView){ window.ReactNativeWebView.postMessage(JSON.stringify({h:h,w:Math.ceil(w)})); }
      }catch(e){}
    }
    post();
    window.addEventListener('load', post);
    if(document.fonts && document.fonts.ready){ document.fonts.ready.then(post); }
    setTimeout(post, 120);
    setTimeout(post, 400);
    true;
  })();`;

  useEffect(() => {
    lastRef.current = { w: 0, h: 0 };
    // Reinitialise la hauteur : si le contenu retrecit (fin de streaming,
    // reponse re-mesuree), la bulle ne conserve pas l'ancienne hauteur, ce qui
    // laissait un vide sous le texte.
    setBox((b) => ({ w: b.w, h: 80 }));
  }, [content]);

  return (
    <WebView
      originWhitelist={["*"]}
      source={{ html, baseUrl: "about:blank" }}
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      javaScriptEnabled
      domStorageEnabled
      androidLayerType="hardware"
      mixedContentMode="always"
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={(r) => r.url.startsWith("about:") || r.url.startsWith("data:")}
      injectedJavaScript={probe}
      onLoadEnd={() => {
        lastRef.current = { w: 0, h: 0 };
      }}
      onMessage={(e) => {
        const raw = e.nativeEvent.data;
        try {
          const data = JSON.parse(raw) as { h: number; w: number };
          applyMeasure(Number(data.w), Number(data.h));
        } catch {
          const n = Number(raw);
          if (Number.isFinite(n)) applyMeasure(boundedWidth, n);
        }
      }}
      style={{
        width: box.w || boundedWidth,
        height: box.h,
        backgroundColor: theme.bubbleAi || theme.bg,
      }}
    />
  );
}
