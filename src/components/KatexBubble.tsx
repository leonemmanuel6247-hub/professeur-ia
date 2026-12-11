import React, { useEffect, useMemo, useRef, useState } from "react";
import { useWindowDimensions } from "react-native";
import { WebView } from "react-native-webview";
import { useAppStore } from "../store/useAppStore";
import { buildMessageHtml } from "./richText";

/**
 * Bulle KaTeX : rend le Markdown/LaTeX dans un WebView dont la hauteur suit
 * exactement la hauteur du contenu (mesuree dans la page). La largeur est fixe
 * a la largeur de la cellule : mesurer et afficher a la meme largeur evite tout
 * reflow qui fausserait la hauteur (vide en bas ou texte coupe).
 */
export function KatexBubble({ content, maxWidth }: { content: string; maxWidth?: number }) {
  const theme = useAppStore((s) => s.theme);
  const { width } = useWindowDimensions();
  const html = useMemo(() => buildMessageHtml(content, theme), [content, theme]);
  const [h, setH] = useState(24);
  const lastH = useRef(0);

  const boundedWidth = Math.max(160, Math.min(maxWidth ?? width * 0.86, width - 48, 680));

  const applyHeight = (n: number) => {
    if (!Number.isFinite(n) || n <= 4 || n >= 200000) return;
    if (Math.abs(n - lastH.current) >= 1) {
      lastH.current = n;
      setH(n);
    }
  };

  // Mesure = bas reel du dernier bloc enfant. On evite scrollHeight /
  // getBoundingClientRect du body qui, sur Android WebView, peuvent renvoyer la
  // hauteur du viewport (=> bulle bien plus haute que le texte, vide en bas).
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
        if(window.ReactNativeWebView){ window.ReactNativeWebView.postMessage(String(h)); }
      }catch(e){}
    }
    post();
    if(window.ResizeObserver){ try{ new ResizeObserver(post).observe(document.body); }catch(e){} }
    if(window.MutationObserver){ try{ new MutationObserver(post).observe(document.body,{childList:true,subtree:true,characterData:true}); }catch(e){} }
    window.addEventListener('load', post);
    if(document.fonts && document.fonts.ready){ document.fonts.ready.then(post); }
    setTimeout(post, 60);
    setTimeout(post, 180);
    setTimeout(post, 400);
    true;
  })();`;

  useEffect(() => {
    lastH.current = 0;
    setH(24);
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
        lastH.current = 0;
      }}
      onMessage={(e) => {
        applyHeight(Number(e.nativeEvent.data));
      }}
      style={{
        width: boundedWidth,
        height: h,
        backgroundColor: theme.bubbleAi || theme.bg,
      }}
    />
  );
}
