import { ChatResult, LlmMessage } from "./types";

export const FINISH_RE = /<\s*\/?\s*FIN\s*>/i;

/**
 * Le marqueur <FIN> est demande dans le prompt systeme : le modele ne l'ecrit
 * QUE lorsque toute sa reponse est terminee. On le retire ensuite de l'affichage.
 */
export function stripFinish(text: string): string {
  return (text || "")
    .replace(/[ \t]*<\s*\/?\s*FIN\s*>[ \t]*/gi, "")
    // Marqueur partiel en cours de flux (ex. "<FI", "</FI") en fin de texte.
    .replace(/[ \t]*<\s*\/?\s*(?:FIN?|FI|F)\s*$/i, "");
}

/**
 * Indices qu'une reponse a ete coupee en plein milieu. Utilise comme signal
 * SECONDAIRE : le signal principal reste l'absence de <FIN>. Une fin qui a
 * l'air complete (sans <FIN>) peut malgre tout etre une coupure (fin de flux
 * prematuree) : on continue dans tous les cas tant que <FIN> n'est pas la.
 */
export function looksTruncated(text: string): boolean {
  const t = (text || "").trimEnd();
  if (!t) return false;
  if ((t.match(/```/g) || []).length % 2 === 1) return true;
  if ((t.match(/\$\$/g) || []).length % 2 === 1) return true;
  if ((t.match(/\*\*/g) || []).length % 2 === 1) return true;
  if (/[(\[{,;:=+\-–—]$/.test(t)) return true;
  if (/\b(et|ou|de|du|des|le|la|les|un|une|avec|pour|dans|sur|donc|car|mais)\s*$/i.test(t)) return true;
  return false;
}

export const CONTINUE_INSTRUCTION =
  "Continue EXACTEMENT la ou tu t'es arrete, sans rien repeter et sans recommencer. " +
  "Reprends au mot suivant (n'inclus pas le fragment deja produit). " +
  "Rappel : tu ne dois ecrire la balise de fin <FIN> que lorsque toute ta reponse est totalement terminee.";

type Call = (messages: LlmMessage[]) => Promise<ChatResult>;

/**
 * Boucle de completion ROBUSTE.
 *
 * Pourquoi re-envoyer TOUT le contexte a chaque tour, et non un simple
 * [fragment + consigne] : sur une API *stateless* (OpenAI-compatible), le modele
 * ne se souvient de rien entre deux appels. Sans le prompt systeme + la question
 * d'origine, la reprise perd le cadre pedagogique et s'arrete aussitot (=> texte
 * tronque). On renvoie donc baseMessages + le fragment deja produit + une consigne
 * COURTE. La consigne est explicite pour que le modele ne recommence pas.
 *
 * La boucle s'arrete des que <FIN> est present (vraie fin), ou quand le
 * fournisseur ne renvoie plus rien de nouveau, ou apres maxRounds (garde-fou).
 */
export async function runCompletion(
  call: Call,
  baseMessages: LlmMessage[],
  opts: { maxRounds?: number } = {}
): Promise<ChatResult> {
  const maxRounds = Math.max(1, opts.maxRounds ?? 20);
  let acc = "";
  let promptTokens = 0;
  let completionTokens = 0;

  for (let round = 0; round < maxRounds; round++) {
    const history: LlmMessage[] = acc
      ? [
          ...baseMessages,
          { role: "assistant", content: acc },
          { role: "user", content: CONTINUE_INSTRUCTION },
        ]
      : baseMessages;

    const res = await call(history);
    promptTokens += res.promptTokens;
    completionTokens += res.completionTokens;

    // On teste le marqueur sur le texte BRUT de ce tour (avant suppression).
    const finished = FINISH_RE.test(res.text);
    const piece = stripFinish(res.text);

    if (piece.trim()) {
      acc += piece;
      if (finished) break;
    } else if (finished) {
      // Fin signalee sans nouveau texte : rien a ajouter.
      break;
    } else {
      // Le fournisseur n'a rien renvoye de plus : inutile de relancer.
      break;
    }
    // Signal secondaire : si la fin a manifestement l'air coupee, on veut
    // continuer meme si on pourrait croire qu'on a fini — mais la boucle
    // continue de toute facon tant que <FIN> est absent, donc rien a faire ici.
    void looksTruncated(acc);
  }

  return { text: stripFinish(acc).trim(), promptTokens, completionTokens };
}
