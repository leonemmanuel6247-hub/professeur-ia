import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { WebView } from "react-native-webview";
import { useAppStore } from "../store/useAppStore";
import { buildMessageHtml } from "./richText";
import { MarkdownView } from "./MarkdownView";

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
  const { width } = useWindowDimensions();
  const html = useMemo(() => buildMessageHtml(content, theme), [content, theme]);
  const [h, setH] = useState(24);
  const [failed, setFailed] = useState(false);
  const lastH = useRef(0);
  const gotMeasure = useRef(false);
  // Vrai tant que la page correspondant au html COURANT n'a pas fini de charger :
  // les postMessage recus avant sont ceux de l'ancienne page (contenu perime)
  // et ne doivent jamais influer sur la hauteur.
  const pageReady = useRef(false);

  const boundedWidth = Math.max(160, Math.min(maxWidth ?? width * 0.86, width - 48, 680));

  // Estimation haute de la hauteur attendue d'apres la longueur du texte :
  // sert de garde-fou contre les mesures aberrantes de la WebView Android.
  const estHeight = useMemo(() => {
    const text = content || "";
    const lines = text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 55)), 0);
    return Math.max(160, lines * 34 + 120);
  }, [content]);
  const maxHeight = Math.min(24000, Math.max(estHeight * 2.5, 700));

  const applyHeight = (raw: number) => {
    // Mesure d'une page perimee (ancien contenu pas encore remplace) : a ignorer,
    // sinon elle epingle une hauteur fausse et la bulle reste vide/desaxee.
    if (pageReady.current === false) return;
    if (!Number.isFinite(raw) || raw <= 4 || raw >= 200000) return;
    const n = Math.min(Math.ceil(raw), maxHeight);
    gotMeasure.current = true;
    if (Math.abs(n - lastH.current) >= 1) {
      lastH.current = n;
      setH(n);
    }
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
    pageReady.current = false;
    setFailed(false);
    // On ne rabote PAS la hauteur a 24 : la premiere mesure fraiche de la
    // nouvelle page la corrigera tres vite. Le collapse -> regrow donnait
    // l'impression d'une bulle qui "gonfle sans rien afficher".
  }, [content]);

  // Filet de securite : WebView chargee mais aucune mesure plausible apres
  // 2,5 s => on bascule sur le rendu texte pour ne jamais perdre le message.
  useEffect(() => {
    if (failed) return;
    const t = setTimeout(() => {
      if (!gotMeasure.current) setFailed(true);
    }, 2500);
    return () => clearTimeout(t);
  }, [failed, html]);

  if (failed) {
    return <MarkdownView content={content} />;
  }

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
      onError={() => setFailed(true)}
      onHttpError={() => setFailed(true)}
      onLoadEnd={(e) => {
        // La page correspondant au html courant a fini de charger : a partir de
        // maintenant les mesures poste par le probe/la page sont valides.
        pageReady.current = true;
        lastH.current = 0;
        gotMeasure.current = false;
        if (Platform.OS !== "web" && e?.nativeEvent?.loading === false && !gotMeasure.current) {
          // Laisse le probe/la page poster ; le timer de secours prend le relais.
        }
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
