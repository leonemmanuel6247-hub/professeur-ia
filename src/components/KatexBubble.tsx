import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { WebView } from "react-native-webview";
import { useAppStore } from "../store/useAppStore";
import { buildMessageHtml } from "./richText";
import { MarkdownView } from "./MarkdownView";
import {
  recordBubble,
  recordScreen,
  recordWebViewLoadEnd,
  recordWebViewMessage,
  recordWebViewError,
} from "../services/diagnostics";

let bubbleCounter = 0;

/**
 * Bulle KaTeX (native) : rend le Markdown/LaTeX dans un WebView dont la
 * hauteur suit le contenu mesure dans la page. La largeur est fixe a la
 * largeur de la cellule : mesurer et afficher a la meme largeur evite tout
 * reflow qui fausserait la hauteur.
 *
 * Securites Android (la WebView native peut renvoyer la hauteur du viewport
 * au lieu de celle du contenu => bulle geante vide qui pousse les messages
 * suivants hors ecran) :
 * - la mesure page ne poste JAMAIS de hauteur de repli (scrollHeight) ;
 * - la hauteur acceptee est bornee par une estimation issue de la longueur
 *   du texte (une mesure aberrante est ramenee dans le raisonnable, puis
 *   les mesures suivantes, plus justes, la corrigent) ;
 * - si la WebView echoue ou ne produit aucune mesure plausible, on retombe
 *   sur le rendu texte (MarkdownView) : le message reste toujours visible.
 */
export function KatexBubble({ content, maxWidth }: { content: string; maxWidth?: number }) {
  const theme = useAppStore((s) => s.theme);
  const { width, height } = useWindowDimensions();
  const html = useMemo(() => buildMessageHtml(content, theme), [content, theme]);
  const indexRef = useRef<number>(0);
  const startedAtRef = useRef<number>(0);
  if (indexRef.current === 0) indexRef.current = ++bubbleCounter;

  // Largeur reelle de la bulle : sert AVANT l'estimation, car le nombre de
  // caracteres par ligne depend de la largeur. L'ancien calcul (chars/40)
  // supposait une colonne etroite : sur un ecran large (paysage) il estimait
  // ~4x trop de hauteur, d'ou une bulle geante au vide enorme sur l'appareil.
  const boundedWidth = Math.max(160, Math.min(maxWidth ?? width * 0.86, width - 48, 680));
  const charsPerLine = Math.max(20, Math.floor((boundedWidth - 24) / 8.5));

  const lineCount = useMemo(() => {
    const text = content || "";
    return text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / charsPerLine)), 0);
  }, [content, charsPerLine]);
  const estHeight = useMemo(() => {
    const lines = lineCount;
    const byLines = lines * 28 + 90;
    return Math.max(160, byLines);
  }, [lineCount]);
  // Plafond = estimation + marge proportionnelle (fractions/formules rendues
  // plus hautes que le texte). On garde une borne qui empeche la mesure
  // aberrante (hauteur de viewport) de creer une bulle geante.
  const maxHeight = Math.ceil(estHeight * 1.6 + 120);

  // Hauteur INITIALE = sobre (estimation, plafonnee a 90% ecran). On ne demarre
  // JAMAIS au maximum plein-ecran : sinon, avant meme la mesure, la bulle
  // occupe tout l'ecran et laisse un vide enorme. La mesure reelle agrandit
  // ensuite (jamais au-dela de maxHeight).
  const initialHeight = Math.min(estHeight, Math.max(120, Math.round(height * 0.9)));
  const [h, setH] = useState(initialHeight);
  const [failed, setFailed] = useState(false);
  const lastH = useRef(0);
  const gotMeasure = useRef(false);
  const rawMeasure = useRef<number | null>(null);
  const wasClamped = useRef(false);
  const reported = useRef(false);

  useEffect(() => {
    recordScreen(width, height);
  }, [width, height]);

  const report = (fellBack: boolean) => {
    if (reported.current) return;
    reported.current = true;
    recordBubble({
      index: indexRef.current,
      chars: (content || "").length,
      lines: lineCount,
      estHeight,
      maxHeight,
      measured: rawMeasure.current,
      appliedHeight: h,
      clamped: wasClamped.current,
      fellBack,
      msToMeasure: gotMeasure.current && startedAtRef.current ? Date.now() - startedAtRef.current : null,
    });
  };

  const applyHeight = (raw: number) => {
    if (!Number.isFinite(raw) || raw <= 4 || raw >= 200000) return;
    // On accepte la mesure seulement si elle est plausible (<= estimation + marge).
    // Une valeur plus grande est le bug du viewport : on la ramene a maxHeight.
    rawMeasure.current = Math.ceil(raw);
    const n = Math.min(Math.ceil(raw), maxHeight);
    if (Math.ceil(raw) > maxHeight) wasClamped.current = true;
    gotMeasure.current = true;
    if (Math.abs(n - lastH.current) >= 1) {
      lastH.current = n;
      setH(n);
    }
    report(false);
  };

  // Mesure = bas reel du dernier bloc enfant. On evite scrollHeight /
  // getBoundingClientRect du body qui, sur Android WebView, peuvent renvoyer
  // la hauteur du viewport (=> bulle bien plus haute que le texte, vide en bas).
  // Si rien n'est mesurable, on ne poste rien (le script de la page fait pareil).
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
    true;
  })();`;

  useEffect(() => {
    lastH.current = 0;
    gotMeasure.current = false;
    rawMeasure.current = null;
    wasClamped.current = false;
    startedAtRef.current = Date.now();
    setH(initialHeight);
    setFailed(false);
  }, [content, initialHeight]);

  // Filet de securite : WebView chargee mais aucune mesure plausible apres
  // 1,2 s => on bascule sur le rendu texte NATIF (MarkdownView), qui s'affiche
  // toujours. Priorite : ne jamais avoir de bulle vide ni de message invisible.
  useEffect(() => {
    if (failed) return;
    const t = setTimeout(() => {
      if (!gotMeasure.current) {
        report(true);
        setFailed(true);
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [failed, html]);

  // Si le composant est demonte avant toute mesure (ex. message hors ecran non
  // rendu), on enregistre tout de meme une ligne : le rapport montre les bulles
  // qui n'ont jamais produit de mesure, indices cles du bug d'affichage.
  useEffect(() => {
    return () => {
      report(false);
    };
  }, []);

  if (failed) {
    return <MarkdownView content={content} />;
  }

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
      onShouldStartLoadWithRequest={(r) => r.url.startsWith("about:") || r.url.startsWith("data:")}
      injectedJavaScript={probe}
      onError={() => {
        recordWebViewError("onError");
        setFailed(true);
      }}
      onHttpError={() => {
        recordWebViewError("onHttpError");
        setFailed(true);
      }}
      onLoadEnd={() => {
        lastH.current = 0;
        recordWebViewLoadEnd();
      }}
      onMessage={(e) => {
        recordWebViewMessage(e.nativeEvent.data);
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
