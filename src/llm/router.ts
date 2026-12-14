import { AiProfile } from "../types";
import { getApiKey } from "../services/keys";
import { GeminiProvider } from "./gemini";
import { OpenAICompatProvider } from "./openai";
import { ChatOptions, ChatResult, LlmMessage, LlmProvider, ProviderError } from "./types";
import { addTokens } from "../services/providers";

function isLocalOpenAi(profile: AiProfile): boolean {
  const u = (profile.baseUrl || "").toLowerCase();
  return (
    profile.type === "openai" &&
    (/^https?:\/\/(127\.0\.0\.1|localhost|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?/i.test(u) ||
      /8090/.test(u) ||
      /nemapi/i.test(profile.name))
  );
}

export async function buildProvider(profile: AiProfile): Promise<LlmProvider> {
  const stored = await getApiKey(profile.id);
  const key = stored || (isLocalOpenAi(profile) ? "nem" : "");
  if (!key) {
    throw new ProviderError("Aucune cle API pour ce profil. Ajoute-la dans Profils IA.", 401);
  }
  if (!profile.model.trim()) {
    throw new ProviderError("Nom du modele manquant. Renseigne-le dans Profils IA.", 400);
  }
  if (profile.type === "gemini") {
    return new GeminiProvider(
      profile.baseUrl || "https://generativelanguage.googleapis.com/v1beta",
      key,
      profile.model,
      profile.supportsVision,
      profile.supportsNativePdf,
      profile.maxContext
    );
  }
  if (!profile.baseUrl.trim()) {
    throw new ProviderError(
      "URL de base manquante. Exemple : https://mon-api.exemple.com/v1",
      400
    );
  }
  return new OpenAICompatProvider(
    profile.baseUrl,
    key,
    profile.model,
    profile.supportsVision,
    profile.supportsNativePdf,
    profile.maxContext
  );
}

export async function chatWithFallback(
  profiles: AiProfile[],
  messages: LlmMessage[],
  options: ChatOptions = {}
): Promise<ChatResult & { profileId: string }> {
  if (!profiles.length) {
    throw new ProviderError("Aucun profil IA configure. Va dans Profils IA.", 0);
  }
  let last: Error | null = null;
  for (const profile of profiles) {
    try {
      const provider = await buildProvider(profile);
      const result = await provider.chat(messages, options);
      await addTokens(profile.id, result.promptTokens + result.completionTokens);
      return { ...result, profileId: profile.id };
    } catch (e) {
      last = e instanceof Error ? e : new Error(String(e));
      const retryable = e instanceof ProviderError && e.retryable;
      if (!retryable && e instanceof ProviderError && e.status !== 429 && e.status < 500) {
        if (profiles.length === 1) throw e;
      }
    }
  }
  throw last ?? new ProviderError("Tous les fournisseurs ont echoue.", 0, true);
}

export const FINISH_RE = /<\s*\/?\s*FIN\s*>/i;
const MAX_CONTINUATIONS = 20;

/**
 * Indices qu'une reponse a ete coupee en plein milieu (fin de flux prematuree
 * par une passerelle qui ferme la connexion pendant une pause). Volontairement
 * prudent : on ne relance QUE si la fin est manifestement incomplete, pour
 * eviter tout redemarrage inutile du modele.
 */
function looksTruncated(text: string): boolean {
  const t = (text || "").trimEnd();
  if (!t) return false;
  // Marquages Markdown/LaTeX ouverts non fermes = coupure quasi certaine.
  if ((t.match(/```/g) || []).length % 2 === 1) return true;
  if ((t.match(/\$\$/g) || []).length % 2 === 1) return true;
  if ((t.match(/\*\*/g) || []).length % 2 === 1) return true;
  // Fin sur un connecteur/ouverture : la phrase ne peut pas s'arreter la.
  if (/[(\[{,;:=+\-–—]$/.test(t)) return true;
  if (/\b(et|ou|de|du|des|le|la|les|un|une|avec|pour|dans|sur|donc|car|mais)\s*$/i.test(t)) return true;
  return false;
}

const CONTINUE_INSTRUCTION =
  "Ta reponse precedente a ete interrompue par une coupure de connexion. " +
  "Reprends EXACTEMENT au mot suivant, sans rien repeter et sans recommencer. " +
  "N'ajoute aucune introduction. Termine par le marqueur <FIN> seul sur la derniere ligne.";

/**
 * Appel de chat ROBUSTE mais SANS le bug de la WebView Android : au lieu de la
 * boucle `chatUntilFinished` (qui reinjectait TOUT l'historique a chaque tour et
 * faisait repartir le 2e prompt hors de l'ecran), on fait UN appel normal, puis
 * une continuation COURTE ET BORNEE uniquement si la fin parait reellement
 * coupee. La continuation n'ajoute que le fragment deja produit + une consigne
 * courte (jamais le prompt complet), ce qui fonctionne pour les API stateless
 * comme pour les passerelles a session.
 */
export async function chatComplete(
  profiles: AiProfile[],
  messages: LlmMessage[],
  options: ChatOptions = {}
): Promise<ChatResult & { profileId: string }> {
  const baseMessages = [...messages];
  let acc = "";
  let promptTokens = 0;
  let completionTokens = 0;
  let profileId = "";
  const maxRounds = 3;

  for (let round = 0; round < maxRounds; round++) {
    // 1er tour : histoire complete. Tours suivants : uniquement [fragment + consigne].
    const history: LlmMessage[] = acc
      ? [
          { role: "assistant", content: acc },
          { role: "user", content: CONTINUE_INSTRUCTION },
        ]
      : baseMessages;

    const res = await chatWithFallback(profiles, history, options);
    profileId = profileId || res.profileId;
    promptTokens += res.promptTokens;
    completionTokens += res.completionTokens;

    const finished = FINISH_RE.test(res.text);
    const piece = stripFinish(res.text);
    if (piece.trim()) {
      acc += piece;
      if (finished) break;
    } else if (finished) {
      break;
    } else {
      // Rien de nouveau : inutile de relancer.
      break;
    }
    // On ne relance la continuation que si la fin semble coupee.
    if (!looksTruncated(acc)) break;
  }

  return { text: stripFinish(acc).trim(), promptTokens, completionTokens, profileId };
}

/**
 * Consigne ajoutee aux prompts : la reponse ne se termine que par le marqueur
 * <FIN>, ecrit uniquement quand tout le contenu est vraiment produit.
 */
export const FINISH_INSTRUCTION =
  "FIN DE REPONSE : quand ta reponse est VRAIMENT terminee, ecris le marqueur <FIN> seul sur la toute derniere ligne, apres tout le reste. N'ecris ce marqueur QUE lorsque tu as fini, jamais avant.";

function stripFinish(text: string): string {
  return (text || "")
    .replace(/[ \t]*<\s*\/?\s*FIN\s*>[ \t]*/gi, "")
    .replace(/[ \t]*<\s*\/?\s*(?:FIN?|FI|F)\s*$/i, "");
}

/**
 * Appelle l'IA et REJOUE tant que la balise de fin <FIN> n'est pas presente.
 * Certains chatbots-API ferment le flux pendant une pause de reflexion : le
 * texte s'arrete alors en plein milieu de la production. On relance en demandant
 * la suite tant que le marqueur n'apparait pas, pour ne jamais considerer une
 * pause comme une fin. Les morceaux sont streamés a l'ecran au fil des tours
 * via options.onToken, et le texte final est rendu sans le marqueur.
 */
export async function chatUntilFinished(
  profiles: AiProfile[],
  messages: LlmMessage[],
  options: ChatOptions = {}
): Promise<ChatResult & { profileId: string }> {
  const baseMessages = [...messages];
  let acc = "";
  let promptTokens = 0;
  let completionTokens = 0;
  let profileId = "";

  for (let round = 0; round < MAX_CONTINUATIONS; round++) {
    const history: LlmMessage[] = acc
      ? [
          ...baseMessages,
          { role: "assistant", content: acc },
          {
            role: "user",
            content:
              "Continue EXACTEMENT la ou tu t'es arrete, sans rien repeter et sans recommencer. " +
              "Rappel : tu ne dois ecrire la balise de fin <FIN> que lorsque toute ta reponse est totalement terminee.",
          },
        ]
      : baseMessages;

    const res = await chatWithFallback(profiles, history, options);
    profileId = profileId || res.profileId;
    promptTokens += res.promptTokens;
    completionTokens += res.completionTokens;

    // On teste la balise sur le texte BRUT de ce tour (sinon elle est deja
    // retiree) : c'est elle qui signale une vraie fin, pas la fermeture du flux.
    const finished = FINISH_RE.test(res.text);
    const piece = stripFinish(res.text);
    if (piece.trim()) {
      acc += piece;
      if (finished) {
        return { text: acc.trim(), promptTokens, completionTokens, profileId };
      }
    } else if (finished) {
      return { text: acc.trim(), promptTokens, completionTokens, profileId };
    } else {
      // Le fournisseur n'a rien renvoye de plus : inutile de relancer encore.
      break;
    }
  }
  return { text: stripFinish(acc).trim(), promptTokens, completionTokens, profileId };
}
