import { Platform, Dimensions, PixelRatio } from "react-native";
import Constants from "expo-constants";
import { getErrorLog } from "../db/database";
import { getDb } from "../db/database";
import { listProfiles } from "./providers";
import { saveAndShare } from "./files";

/**
 * Journal de diagnostic : instantane structure, alimente par les composants
 * (notamment les bulles KaTeX) et par l'etat applicatif, puis restitue sous
 * forme de rapport texte exportable. Objectif : rendre observables sur
 * l'appareil des faits qu'on ne peut pas voir autrement (hauteurs reellement
 * mesurees, replis, dimensions), pour diagnostiquer le bug « seules les
 * premieres bulles visibles » sans deviner.
 */

export type BubbleRecord = {
  index: number;
  chars: number;
  lines: number;
  estHeight: number;
  maxHeight: number;
  measured: number | null;
  appliedHeight: number;
  clamped: boolean;
  fellBack: boolean;
  msToMeasure: number | null;
};

type DiagnosticsState = {
  startedAt: number;
  bubbles: BubbleRecord[];
  events: string[];
  lastScreen: { width: number; height: number; scale: number; fontScale: number } | null;
  webviews: { loadEnd: number; message: number; lastMessage: string; errors: number };
};

const state: DiagnosticsState = {
  startedAt: Date.now(),
  bubbles: [],
  events: [],
  lastScreen: null,
  webviews: { loadEnd: 0, message: 0, lastMessage: "", errors: 0 },
};

const MAX_EVENTS = 200;
const MAX_BUBBLES = 400;

export function recordEvent(label: string, detail?: unknown): void {
  const line = detail === undefined ? label : `${label} ${safeJson(detail)}`;
  state.events.push(`${new Date().toISOString()}  ${line}`);
  if (state.events.length > MAX_EVENTS) state.events.splice(0, state.events.length - MAX_EVENTS);
}

export function recordScreen(width: number, height: number): void {
  const win = Dimensions.get("window");
  state.lastScreen = {
    width,
    height,
    scale: PixelRatio.get(),
    fontScale: PixelRatio.getFontScale(),
  };
  recordEvent("screen", { width, height, winW: win.width, winH: win.height });
}

export function recordBubble(rec: BubbleRecord): void {
  state.bubbles.push(rec);
  if (state.bubbles.length > MAX_BUBBLES) state.bubbles.splice(0, state.bubbles.length - MAX_BUBBLES);
}

export function recordWebViewLoadEnd(): void {
  state.webviews.loadEnd += 1;
}

export function recordWebViewMessage(raw: string): void {
  state.webviews.message += 1;
  state.webviews.lastMessage = String(raw).slice(0, 80);
}

export function recordWebViewError(msg: string): void {
  state.webviews.errors += 1;
  recordEvent("webview-error", msg.slice(0, 120));
}

export function clearDiagnostics(): void {
  state.bubbles = [];
  state.events = [];
  state.startedAt = Date.now();
  recordEvent("diagnostics-clear");
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

async function countTable(table: string): Promise<number | null> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) as n FROM ${table}`);
    return row?.n ?? 0;
  } catch {
    return null;
  }
}

export async function buildDiagnosticReport(): Promise<string> {
  const lines: string[] = [];
  const now = new Date();
  const version = Constants.expoConfig?.version || "?";
  const appName = Constants.expoConfig?.name || "?";
  const androidVersion = (Constants.platform as { android?: { versionCode?: number } } | undefined)?.android;

  lines.push("=== Professeur IA — RAPPORT DE DIAGNOSTIC ===");
  lines.push(`Genere : ${now.toISOString()}`);
  lines.push(`Version app : ${version} (versionCode ${androidVersion?.versionCode ?? "?"})`);
  lines.push(`Nom : ${appName}`);
  lines.push(`Plateforme : ${Platform.OS} ${String(Platform.Version)}`);
  lines.push(`Modele : ${(Constants.deviceName as string) || "?"}`);
  lines.push(`Session demarree : ${new Date(state.startedAt).toISOString()}`);
  lines.push("");

  lines.push("--- ECRAN / DIMENSIONS ---");
  const s = state.lastScreen;
  const win = Dimensions.get("window");
  const scr = Dimensions.get("screen");
  lines.push(`window (Dimensions) : ${Math.round(win.width)} x ${Math.round(win.height)}`);
  lines.push(`screen (Dimensions) : ${Math.round(scr.width)} x ${Math.round(scr.height)}`);
  lines.push(`dernier useWindowDimensions : ${s ? `${s.width} x ${s.height}` : "?"}`);
  lines.push(`scale (dp) : ${PixelRatio.get()}   fontScale : ${PixelRatio.getFontScale()}`);
  lines.push("");

  lines.push("--- WEBVIEWS (canal de mesure) ---");
  lines.push(
    `onLoadEnd=${state.webviews.loadEnd}  onMessage=${state.webviews.message}  ` +
      `erreurs=${state.webviews.errors}  dernierMessage="${state.webviews.lastMessage}"`
  );
  lines.push("");

  lines.push("--- BULLES KATEX (mesures reelles) ---");
  if (state.bubbles.length === 0) {
    lines.push("(aucune bulle enregistree)");
  } else {
    const clamped = state.bubbles.filter((b) => b.clamped).length;
    const fellBack = state.bubbles.filter((b) => b.fellBack).length;
    const noMeasure = state.bubbles.filter((b) => b.measured === null).length;
    lines.push(`total=${state.bubbles.length}  clamped=${clamped}  fallbackTexte=${fellBack}  sansMesure=${noMeasure}`);
    for (const b of state.bubbles) {
      lines.push(
        `#${b.index} chars=${b.chars} lignes=${b.lines} est=${b.estHeight} max=${b.maxHeight} ` +
          `mesure=${b.measured ?? "null"} applique=${b.appliedHeight} ` +
          `clamped=${b.clamped ? "OUI" : "non"} repli=${b.fellBack ? "OUI" : "non"} ` +
          `delaiMesure=${b.msToMeasure ?? "?"}ms`
      );
    }
  }
  lines.push("");

  lines.push("--- CONTENU EN BASE ---");
  const tables = ["conversations", "messages", "courses", "lessons", "experiences", "providers"];
  for (const t of tables) {
    const n = await countTable(t);
    lines.push(`${t} : ${n === null ? "?" : n}`);
  }
  lines.push("");

  lines.push("--- PROFILS IA (sans cles) ---");
  try {
    const profiles = await listProfiles();
    if (profiles.length === 0) lines.push("(aucun profil)");
    for (const p of profiles) {
      lines.push(`${p.name} — type=${p.type} model=${p.model} base=${(p as { baseUrl?: string }).baseUrl ?? "?"}`);
    }
  } catch (e) {
    lines.push(`(erreur lecture profils : ${e instanceof Error ? e.message : String(e)})`);
  }
  lines.push("");

  lines.push("--- EVENEMENTS (recents) ---");
  if (state.events.length === 0) lines.push("(aucun evenement)");
  else for (const ev of state.events) lines.push(ev);
  lines.push("");

  lines.push("--- JOURNAL D'ERREURS (base) ---");
  try {
    const logs = await getErrorLog();
    if (logs.length === 0) lines.push("(aucune erreur enregistree)");
    else
      for (const l of logs) {
        lines.push(`${new Date(l.createdAt).toISOString()}  ${l.message.replace(/sk-[A-Za-z0-9._-]+/g, "sk-****")}`);
      }
  } catch (e) {
    lines.push(`(erreur lecture journal : ${e instanceof Error ? e.message : String(e)})`);
  }
  lines.push("");
  lines.push("=== FIN DU RAPPORT ===");

  return lines.join("\n");
}

export async function shareDiagnosticReport(): Promise<string> {
  const report = await buildDiagnosticReport();
  return saveAndShare("professeur-ia-diagnostic.txt", report, "text/plain");
}
