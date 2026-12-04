import assert from "node:assert/strict";
import { zlibSync } from "fflate";
import { extractPdfTextHeuristic } from "../src/services/pdf-text";

// Construit un PDF minimal mais realiste : contenu compresse en FlateDecode,
// police a encodage de glyphes avec une CMap /ToUnicode (comme un vrai PDF
// de traitement de texte). L'extraction doit retrouver le texte, accents inclus.
function buildSyntheticPdf(): string {
  // Police "F1" : glyphe 0x01 -> 'é' (U+00E9), 0x02 -> 'è', le reste ASCII.
  const cmap = [
    "/CIDInit /ProcSet findresource begin",
    "12 dict begin",
    "begincmap",
    "1 begincodespacerange",
    "<00> <7F>",
    "endcodespacerange",
    "2 beginbfchar",
    "<01> <00E9>",
    "<02> <00E8>",
    "endbfchar",
    "endcmap",
    "end",
    "end",
  ].join("\n");

  // Flux de contenu : plusieurs lignes pour depasser le seuil de repli (40 car.).
  const content = [
    "BT",
    "/F1 12 Tf",
    "72 720 Td",
    "(Caf\\001 d\\001j\\002 vu) Tj",
    "0 -16 Td",
    "(Deuxieme ligne de texte) Tj",
    "0 -16 Td",
    "(Troisieme ligne pour le test) Tj",
    "0 -16 Td",
    "(Quatrieme ligne de controle) Tj",
    "ET",
  ].join("\n");

  const contentZ = zlibSync(Buffer.from(content, "latin1"));
  const cmapZ = zlibSync(Buffer.from(cmap, "latin1"));

  const header = "%PDF-1.4\n";
  const objects: Buffer[] = [];
  const push = (s: string) => objects.push(Buffer.from(s, "latin1"));

  // Structure calquee sur un vrai PDF : Page -> /Font 5 0 R (dict) ->
  // /F1 6 0 R (objet police) -> /ToUnicode 7 0 R (flux CMap).
  push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  push("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
  push(
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /Font 5 0 R >> /Contents 4 0 R >>\nendobj\n"
  );
  const parts: Buffer[] = [];
  parts.push(Buffer.from(`4 0 obj\n<< /Length ${contentZ.length} /Filter /FlateDecode >>\nstream\n`, "latin1"));
  parts.push(Buffer.from(contentZ));
  parts.push(Buffer.from("\nendstream\nendobj\n", "latin1"));
  push("5 0 obj\n<< /F1 6 0 R >>\nendobj\n");
  push("6 0 obj\n<< /Type /Font /Subtype /Type0 /BaseFont /ABC+DejaVuSans /ToUnicode 7 0 R >>\nendobj\n");
  const cmapParts: Buffer[] = [];
  cmapParts.push(Buffer.from(`7 0 obj\n<< /Length ${cmapZ.length} /Filter /FlateDecode >>\nstream\n`, "latin1"));
  cmapParts.push(Buffer.from(cmapZ));
  cmapParts.push(Buffer.from("\nendstream\nendobj\n", "latin1"));

  const body = Buffer.concat([
    Buffer.from(header, "latin1"),
    ...objects,
    ...parts,
    ...cmapParts,
  ]);
  return body.toString("base64");
}

const pdf = buildSyntheticPdf();
const text = extractPdfTextHeuristic(pdf);

assert.ok(text.includes("Café déjè vu"), `texte accentue manquant: ${JSON.stringify(text)}`);
assert.ok(text.includes("Deuxieme ligne de texte"), `deuxieme ligne manquante: ${JSON.stringify(text)}`);

// PDF vide / invalide : ne doit jamais lever, renvoie une chaine vide.
assert.equal(extractPdfTextHeuristic(""), "");
assert.equal(extractPdfTextHeuristic("pas un pdf"), "");

console.log("PDF text contracts passed.");