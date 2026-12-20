import React, { useEffect, useMemo, useRef, useState } from "react";
import { useWindowDimensions } from "react-native";
import { WebView } from "react-native-webview";
import { useAppStore } from "../store/useAppStore";
import { buildMessageHtml } from "./richText";
import { recordBubble, recordScreen } from "../services/diagnostics";

/**
 * Bulle KaTeX (native). Rendu RÉEL de KaTeX (HTML/CSS) dans une WebView.
 *
 * Le scroll de la bulle doit rester celui de la liste de chat (FlatList) :
 * scrollEnabled={false} est indispensable — sinon la WebView capture les
 * gestes et la liste ne défile plus (bug rapporté). La hauteur est estimée
 * côté natif (largeur × lignes, généreuse) puis ajustée par la mesure réelle
 * onMessage quand elle arrive (bonus).
 */
let bubbleCounter = 0;

export function KatexBubble({ content, maxWidth }: { content: string; maxWidth?: number }) {
  const theme = useAppStore((s) => s.theme);
  const { width, height } = useWindowDimensions();
  const html = useMemo(() => buildMessageHtml(content, theme), [content, theme]);
  const reported = useRef(false);
  // Vrai tant que la page correspondant au html COURANT n'a pas fini de charger :
  // les postMessage recus avant sont ceux de l'ancienne page (contenu perime)
  // et ne doivent jamais influer sur la hauteur (sinon une hauteur fausse reste
  // epinglee et la bulle parait vide/decallee pendant le streaming).
  const pageReady = useRef(false);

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
  // de l'ecran : il tronquait les longs messages et rendait la fin inaccessible.
  const estHeight = useMemo(() => {
    const byLines = lineCount * 28 + 90;
    return Math.max(140, byLines);
  }, [lineCount]);
  const estBox = Math.ceil(estHeight * 1.4) + 120;
  const [measured, setMeasured] = useState<number | null>(null);

  // Nouveau contenu = nouvelle page WebView : on repart de l'estimation
  // genereuse et on bloque les mesures jusqu'a onLoadEnd de la page courante.
  // On ne rabote RIEN : le collapse -> regrow donnait l'impression d'une bulle
  // qui "gonfle sans rien afficher".
  useEffect(() => {
    pageReady.current = false;
    setMeasured(null);
  }, [html]);

  // Hauteur appliquee : la mesure reelle si elle arrive et est plausible,
  // sinon l'estimation genereuse. Jamais d'ecrasement de la liste parente.
  const boxHeight = measured !== null && measured > 4 && measured < 200000
    ? Math.ceil(measured) + 8
    : estBox;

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

  // Probe de mesure : poste le bas reel du dernier bloc (bonus d'ajustement).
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
        if(lastBottom<=0) return;
        var padB=parseFloat(window.getComputedStyle(b).paddingBottom)||0;
        var h=Math.max(0, Math.ceil(lastBottom-b.getBoundingClientRect().top+padB));
        if(h>0 && window.ReactNativeWebView){ window.ReactNativeWebView.postMessage(String(h)); }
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
    setTimeout(post, 900);
    true;
  })();`;

  return (
    <WebView
      originWhitelist={["*"]}
      source={{ html }}
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      javaScriptEnabled
      domStorageEnabled
      mixedContentMode="never"
      setSupportMultipleWindows={false}
      injectedJavaScript={probe}
      onLoadEnd={() => {
        // La page correspondant au html courant a fini de charger : a partir de
        // maintenant les mesures postees par le probe/la page sont valides.
        pageReady.current = true;
      }}
      onMessage={(e) => {
        if (!pageReady.current) return;
        const n = Number(e.nativeEvent.data);
        if (Number.isFinite(n) && n > 4 && n < 200000) setMeasured(n);
      }}
      onShouldStartLoadWithRequest={(r) => r.url.startsWith("about:") || r.url.startsWith("data:")}
      style={{
        width: boundedWidth,
        height: boxHeight,
        backgroundColor: "transparent",
      }}
    />
  );
}