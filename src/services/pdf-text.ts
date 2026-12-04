import { unzlibSync } from "fflate";

/**
 * Extraction du texte d'un PDF, sans dependance a React Native ni a un service IA.
 *
 * Un PDF moderne encode rarement son texte en clair : les flux de contenu sont
 * compresses (FlateDecode, parfois precede d'ASCII85Decode) et le texte renvoie
 * des codes de glyphes propres a chaque police (sous-ensembles). Un simple scan
 * des octets bruts ne trouve donc rien.
 *
 * On reconstruit un vrai lecteur minimal :
 *   1. on isole chaque objet `N 0 obj ... endobj` ;
 *   2. on decompresse les flux (ASCII85 puis zlib) ;
 *   3. on lit les CMaps /ToUnicode (glyphe -> caractere Unicode) par police ;
 *   4. on parcourt les flux de contenu en suivant la police courante (`/Fx Tf`)
 *      et on traduit chaque code de glyphe via la CMap de cette police.
 *
 * Resultat : le texte exact, accents compris, pour les PDF a couche texte
 * (bureautique, imprimantes, exports web). Les PDF purement scannes restent
 * sans texte extractible : il faut alors un profil vision.
 */
export function extractPdfTextHeuristic(base64: string): string {
  try {
    const raw = base64ToBinary(base64);
    if (!raw) return "";
    const objects = splitPdfObjects(raw);

    const cmapText = new Map<string, string>();
    for (const [num, body] of objects) {
      const stream = extractStream(body);
      if (!stream) continue;
      const decoded = decodeStream(stream.head, stream.body);
      if (decoded && decoded.includes("begincmap")) cmapText.set(num, decoded);
    }

    const fontMaps = buildFontMaps(objects, cmapText);
    const pages = collectPageTexts(objects, fontMaps);
    const joined = pages.join("\n\f\n");
    if (joined.trim().length > 40) return joined.replace(/[ \t]+\n/g, "\n").trim();

    // Repli : PDF non compresse, texte directement dans les octets.
    return scanRawTextOperators(raw).replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

/** Decode une chaine base64 en chaine binaire (1 caractere = 1 octet). */
function base64ToBinary(base64: string): string {
  const clean = (base64 || "").replace(/^data:[^,]*,/, "");
  try {
    if (typeof globalThis.atob === "function") return globalThis.atob(clean);
  } catch {
    /* fall through */
  }
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  const s = clean.replace(/[^A-Za-z0-9+/]/g, "");
  for (let i = 0; i < s.length; i += 4) {
    const c1 = chars.indexOf(s[i]);
    const c2 = chars.indexOf(s[i + 1]);
    const c3 = chars.indexOf(s[i + 2]);
    const c4 = chars.indexOf(s[i + 3]);
    out += String.fromCharCode((c1 << 2) | (c2 >> 4));
    if (c3 !== -1 && s[i + 2] !== undefined) out += String.fromCharCode(((c2 & 15) << 4) | (c3 >> 2));
    if (c4 !== -1 && s[i + 3] !== undefined) out += String.fromCharCode(((c3 & 3) << 6) | c4);
  }
  return out;
}

/** Isole chaque objet `N 0 obj ... endobj` de la source PDF. */
function splitPdfObjects(raw: string): Map<string, string> {
  const objects = new Map<string, string>();
  const re = /(\d+)\s+0\s+obj([\s\S]*?)endobj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) objects.set(m[1], m[2]);
  return objects;
}

/** Separe l'entete (dictionnaire + mot-cle stream) du corps d'un objet flux. */
function extractStream(body: string): { head: string; body: string } | null {
  const m = body.match(/stream\r?\n?([\s\S]*?)endstream/);
  if (!m || m.index === undefined) return null;
  return { head: body.slice(0, m.index + 6), body: m[1] };
}

/** Decompresse un flux selon ses filtres (ASCII85Decode puis FlateDecode). */
function decodeStream(head: string, body: string): string {
  let bytes: Uint8Array = new Uint8Array(body.length);
  for (let i = 0; i < body.length; i++) bytes[i] = body.charCodeAt(i) & 0xff;
  if (/ASCII85Decode/.test(head)) bytes = ascii85Decode(body);
  if (/FlateDecode/.test(head)) {
    try {
      return bytesToLatin1(unzlibSync(bytes));
    } catch {
      try {
        // Certains producteurs emettent du deflate brut sans entete zlib.
        return bytesToLatin1(unzlibSync(bytes.subarray(2)));
      } catch {
        return "";
      }
    }
  }
  return bytesToLatin1(bytes);
}

function bytesToLatin1(bytes: Uint8Array): string {
  let out = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    out += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return out;
}

/** Decode ASCII85 (`<~ ... ~>`) en octets. */
function ascii85Decode(str: string): Uint8Array {
  let s = str.replace(/\s+/g, "");
  const end = s.indexOf("~>");
  if (end >= 0) s = s.slice(0, end);
  if (s.startsWith("<~")) s = s.slice(2);
  const out: number[] = [];
  let group: number[] = [];
  for (const ch of s) {
    if (ch === "z" && group.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    const v = ch.charCodeAt(0) - 33;
    if (v < 0 || v > 84) continue;
    group.push(v);
    if (group.length === 5) {
      let n = 0;
      for (const g of group) n = n * 85 + g;
      out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
      group = [];
    }
  }
  if (group.length) {
    const pad = 5 - group.length;
    while (group.length < 5) group.push(84);
    let n = 0;
    for (const g of group) n = n * 85 + g;
    const b = [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    for (let i = 0; i < 4 - pad; i++) out.push(b[i]);
  }
  return Uint8Array.from(out);
}

/** Construit, pour chaque police ressources (`F2+0`, ...), la table glyphe -> unicode. */
function buildFontMaps(
  objects: Map<string, string>,
  cmapText: Map<string, string>
): Map<string, Map<number, string>> {
  const fontMaps = new Map<string, Map<number, string>>();
  // Les pages referencent leur dictionnaire de polices via `/Font N 0 R`.
  const fontDictNums = new Set<string>();
  for (const body of objects.values()) {
    const re = /\/Font\s+(\d+)\s+0\s+R/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) fontDictNums.add(m[1]);
  }
  for (const dictNum of fontDictNums) {
    const dictBody = objects.get(dictNum) || "";
    const re = /\/([A-Za-z0-9+]+)\s+(\d+)\s+0\s+R/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(dictBody)) !== null) {
      const fontName = m[1];
      const fontObj = objects.get(m[2]) || "";
      const tu = fontObj.match(/\/ToUnicode\s+(\d+)\s+0\s+R/);
      if (tu && cmapText.has(tu[1])) {
        fontMaps.set(fontName, parseCMap(cmapText.get(tu[1]) as string));
      }
    }
  }
  return fontMaps;
}

/** Lit les blocs `beginbfchar`/`beginbfrange` d'une CMap ToUnicode. */
function parseCMap(txt: string): Map<number, string> {
  const map = new Map<number, string>();
  let m: RegExpExecArray | null;
  const charRe = /beginbfchar([\s\S]*?)endbfchar/g;
  while ((m = charRe.exec(txt)) !== null) {
    const r = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let x: RegExpExecArray | null;
    while ((x = r.exec(m[1])) !== null) {
      const code = parseInt(x[1], 16);
      const uni = parseInt(x[2], 16);
      if (uni) map.set(code, String.fromCharCode(uni));
    }
  }
  const rangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = rangeRe.exec(txt)) !== null) {
    const r = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let x: RegExpExecArray | null;
    while ((x = r.exec(m[1])) !== null) {
      const lo = parseInt(x[1], 16);
      const hi = parseInt(x[2], 16);
      const start = parseInt(x[3], 16);
      for (let c = lo; c <= hi; c++) {
        const u = start + (c - lo);
        if (u) map.set(c, String.fromCharCode(u));
      }
    }
  }
  return map;
}

/** Parcourt les flux de contenu (page par page) et traduit le texte. */
function collectPageTexts(
  objects: Map<string, string>,
  fontMaps: Map<string, Map<number, string>>
): string[] {
  const pages: { num: number; text: string }[] = [];
  for (const [num, body] of objects) {
    const stream = extractStream(body);
    if (!stream) continue;
    if (/\/Subtype\s*\/Image/.test(stream.head)) continue;
    const decoded = decodeStream(stream.head, stream.body);
    if (!decoded || !decoded.includes("BT")) continue;
    if (!decoded.includes("Tj") && !decoded.includes("TJ")) continue;
    pages.push({ num: Number(num), text: decodeContentStream(decoded, fontMaps) });
  }
  pages.sort((a, b) => a.num - b.num);
  return pages.map((p) => p.text.replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim());
}

/** Decode un flux de contenu en suivant la police courante via `/Fx Tf`. */
function decodeContentStream(
  content: string,
  fontMaps: Map<string, Map<number, string>>
): string {
  let out = "";
  let pending = "";
  let curMap: Map<number, string> | null = null;
  const flush = () => {
    out += pending;
    pending = "";
  };
  const re =
    /\/([A-Za-z0-9+]+)\s+[\d.]+\s+Tf|\((?:\\[\s\S]|[^\\()])*\)|<[0-9A-Fa-f\s]+>|\bTj\b|\bTJ\b|\bTm\b|\bTd\b|\bTD\b|\bT\*\b|\bET\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    const tok = m[0];
    if (tok[0] === "/") {
      curMap = fontMaps.get(m[1]) || null;
    } else if (tok[0] === "(") {
      pending += decodeLiteral(tok.slice(1, -1), curMap);
    } else if (tok[0] === "<") {
      pending += decodeHex(tok.slice(1, -1), curMap);
    } else if (tok === "Tj" || tok === "TJ") {
      flush();
    } else if (tok === "Tm" || tok === "Td" || tok === "TD" || tok === "T*" || tok === "ET") {
      flush();
      out += "\n";
    }
  }
  flush();
  return out;
}

/** Decode une chaine litterale PDF, en appliquant la CMap de la police courante. */
function decodeLiteral(s: string, map: Map<number, string> | null): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") {
      const n = s[i + 1];
      if (n >= "0" && n <= "7") {
        const oct = s.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] ?? "";
        const code = parseInt(oct, 8);
        out += map?.get(code) ?? String.fromCharCode(code);
        i += oct.length;
        continue;
      }
      if (n === "n") out += "\n";
      else if (n === "r") out += "\r";
      else if (n === "t") out += "\t";
      else if (n === "b") out += "\b";
      else if (n === "f") out += "\f";
      else if (n === "(" || n === ")" || n === "\\") out += n;
      else if (n === "\n") {
        /* saut de ligne echappe : ignore */
      } else if (n !== undefined) out += n;
      i += 1;
      continue;
    }
    const code = c.charCodeAt(0);
    out += map?.get(code) ?? c;
  }
  return out;
}

/** Decode une chaine hexadecimale PDF, en appliquant la CMap de la police courante. */
function decodeHex(s: string, map: Map<number, string> | null): string {
  const hex = s.replace(/\s/g, "");
  let out = "";
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const code = parseInt(hex.slice(i, i + 2), 16);
    if (Number.isNaN(code)) continue;
    out += map?.get(code) ?? String.fromCharCode(code);
  }
  return out;
}

/** Ancien scan direct des octets (PDF non compresse uniquement). */
function scanRawTextOperators(raw: string): string {
  const chunks: string[] = [];
  const re = /\((?:\\.|[^\\)]){2,}\)|<([0-9A-Fa-f\s]{8,})>/g;
  let m: RegExpExecArray | null;
  const limit = Math.min(raw.length, 8_000_000);
  while ((m = re.exec(raw)) && m.index < limit) {
    let inner: string;
    if (m[1] !== undefined) {
      const hex = m[1].replace(/\s/g, "");
      if (hex.length % 2 !== 0) continue;
      inner = decodeHex(hex, null);
    } else {
      inner = decodeLiteral(m[0].slice(1, -1), null);
    }
    if (/[\p{L}]{2,}/u.test(inner)) chunks.push(inner);
    if (chunks.length > 1500) break;
  }
  return chunks.join(" ");
}