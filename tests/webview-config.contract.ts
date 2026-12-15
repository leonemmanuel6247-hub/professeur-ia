import * as fs from "fs";
import * as path from "path";

/**
 * Contrat de configuration WebView. Cause racine identifiee sur l'appareil
 * (Chromebook Android 28) : les schémas d'expérience (ExperienceWeb) s'affichent
 * bien, mais les bulles KaTeX ne renvoyaient AUCUNE mesure (mesure=null). La
 * seule difference structurelle etait baseUrl:"about:blank" cote KatexBubble,
 * qui donne a la page une origine opaque et perturbe le JS injecte / onMessage.
 * On verrouille ici l'invariant : aucune bulle de message ne doit fixer
 * baseUrl sur une origine opaque.
 */

function read(rel: string): string {
  return fs.readFileSync(path.resolve(__dirname, "..", rel), "utf8");
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

const katex = read("src/components/KatexBubble.tsx");

// RED avant correctif : baseUrl:"about:blank" etait present.
assert(
  !/baseUrl\s*:\s*["']about:blank["']/.test(katex),
  "KatexBubble ne doit pas utiliser baseUrl:\"about:blank\" (origine opaque -> onMessage muet sur Android)."
);

// La source HTML doit etre passee sans baseUrl opaque.
assert(
  /source=\{\{\s*html\s*\}\}/.test(katex) || /source=\{\{\s*html\b/.test(katex),
  "KatexBubble doit fournir source={{ html }} sans baseUrl."
);

// La mesure doit poster via ReactNativeWebView (inchangé).
assert(
  /ReactNativeWebView\s*\.\s*postMessage/.test(read("src/components/richText.ts")),
  "La page doit poster la hauteur via window.ReactNativeWebView.postMessage."
);

// On ne depend plus de onMessage (mesure indisponible sur l'appareil cible).

// Sur cet appareil, la mesure onMessage ne remonte jamais (11/11 bulles sans
// mesure). KatexBubble ne doit donc PLUS basculer sur le rendu texte Unicode
// faute de mesure : il rend KaTeX a une hauteur explicite et defile en interne.
assert(
  !/setFailed\(true\)/.test(katex) || !/!gotMeasure\.current/.test(katex),
  "KatexBubble ne doit plus abandonner KaTeX faute de mesure (mesure onMessage indisponible)."
);

// Bug rapporte : la bulle capture le geste (scroll interne) et la liste de
// chat ne defile plus. La WebView doit donc rester NON defilable ; c'est la
// FlatList parente qui defile, avec la hauteur reelle de la bulle.
assert(/scrollEnabled=\{false\}/.test(katex), "KatexBubble doit desactiver le scroll interne (scrollEnabled={false}).");

// Le bug rapporte : la bulle tronquee, contenu inaccessible au scroll. Causes :
// (a) hauteur plafonnee a une fraction de l'ecran, (b) overflow-y:visible dans
// la page qui denature le defilement natif.
const richText = read("src/components/richText.ts");
assert(
  !/height\s*\*\s*0\.\d+/.test(katex) && !/viewportCap/.test(katex),
  "KatexBubble ne doit plus plafonner la hauteur a une fraction de l'ecran (contenu tronque/inaccessible)."
);
assert(
  !/overflow-y\s*:\s*visible/.test(richText),
  "La page ne doit pas forcer overflow-y:visible (defilement natif denature)."
);

console.log("WebView config contracts passed.");
