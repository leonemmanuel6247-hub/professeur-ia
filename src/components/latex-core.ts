/**
 * Coeur PUR du rendu LaTeX (aucun import React Native) : tokenisation, parse en
 * arbre et conversion en chaine Unicode pour les formules inline. Separe du
 * composant afin d'etre testable sans environnement RN.
 *
 * Pourquoi pas KaTeX : KaTeX produit du HTML/CSS, que React Native natif ne
 * sait pas rendre ; il faudrait une WebView, qui echoue sur Android 28 (aucune
 * mesure de hauteur renvoyee). Ce moteur dessine/compose directement.
 */

export type Node =
  | { k: "text"; v: string }
  | { k: "sym"; v: string }
  | { k: "script"; base: Node[]; sup?: Node[]; sub?: Node[] }
  | { k: "frac"; num: Node[]; den: Node[] }
  | { k: "sqrt"; body: Node[] }
  | { k: "group"; body: Node[] };

// Commandes -> symboles Unicode. Couvre le programme scientifique courant.
export const SYMBOLS: Record<string, string> = {
  to: "\u2192",
  rightarrow: "\u2192",
  leftarrow: "\u2190",
  leftrightarrow: "\u2194",
  Rightarrow: "\u21D2",
  Leftrightarrow: "\u21D4",
  implies: "\u21D2",
  iff: "\u21D4",
  infty: "\u221E",
  pm: "\u00B1",
  mp: "\u2213",
  times: "\u00D7",
  div: "\u00F7",
  cdot: "\u22C5",
  cap: "\u2229",
  cup: "\u222A",
  in: "\u2208",
  notin: "\u2209",
  subset: "\u2282",
  subseteq: "\u2286",
  supset: "\u2283",
  supseteq: "\u2287",
  subsetneq: "\u228A",
  neq: "\u2260",
  ne: "\u2260",
  leq: "\u2264",
  le: "\u2264",
  geq: "\u2265",
  ge: "\u2265",
  approx: "\u2248",
  equiv: "\u2261",
  propto: "\u221D",
  sim: "\u223C",
  forall: "\u2200",
  exists: "\u2203",
  partial: "\u2202",
  nabla: "\u2207",
  sum: "\u2211",
  prod: "\u220F",
  int: "\u222B",
  sqrt2: "\u221A",
  angle: "\u2220",
  perp: "\u22A5",
  parallel: "\u2225",
  ldots: "\u2026",
  dots: "\u2026",
  cdots: "\u22EF",
  vdots: "\u22EE",
  degree: "\u00B0",
  circ: "\u2218",
  prime: "\u2032",
  // lettres grecques minuscules
  alpha: "\u03B1", beta: "\u03B2", gamma: "\u03B3", delta: "\u03B4",
  epsilon: "\u03B5", varepsilon: "\u03B5", zeta: "\u03B6", eta: "\u03B7",
  theta: "\u03B8", iota: "\u03B9", kappa: "\u03BA", lambda: "\u03BB",
  mu: "\u03BC", nu: "\u03BD", xi: "\u03BE", pi: "\u03C0", rho: "\u03C1",
  sigma: "\u03C3", tau: "\u03C4", upsilon: "\u03C5", phi: "\u03C6",
  varphi: "\u03C6", chi: "\u03C7", psi: "\u03C8", omega: "\u03C9",
  // majuscules
  Gamma: "\u0393", Delta: "\u0394", Theta: "\u0398", Lambda: "\u039B",
  Xi: "\u039E", Pi: "\u03A0", Sigma: "\u03A3", Phi: "\u03A6",
  Psi: "\u03A8", Omega: "\u03A9",
  lim: "lim", log: "log", ln: "ln", exp: "exp", sin: "sin", cos: "cos",
  tan: "tan", cot: "cot", sec: "sec", csc: "csc", arcsin: "arcsin",
  arccos: "arccos", arctan: "arctan", max: "max", min: "min", sup: "sup",
  inf: "inf", det: "det", gcd: "gcd",
};

export const FUNC_WORDS = new Set([
  "lim", "log", "ln", "exp", "sin", "cos", "tan", "cot", "sec", "csc",
  "arcsin", "arccos", "arctan", "max", "min", "sup", "inf", "det", "gcd",
]);

type Tok = { type: "cmd" | "char" | "lbrace" | "rbrace" | "sup" | "sub"; v: string };

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "\\") {
      const m = /^\\([a-zA-Z]+)\s?/.exec(src.slice(i));
      if (m) {
        toks.push({ type: "cmd", v: m[1] });
        i += m[0].length;
      } else {
        toks.push({ type: "char", v: src[i + 1] ?? "\\" });
        i += 2;
      }
      continue;
    }
    if (c === "{") { toks.push({ type: "lbrace", v: c }); i += 1; continue; }
    if (c === "}") { toks.push({ type: "rbrace", v: c }); i += 1; continue; }
    if (c === "^") { toks.push({ type: "sup", v: c }); i += 1; continue; }
    if (c === "_") { toks.push({ type: "sub", v: c }); i += 1; continue; }
    toks.push({ type: "char", v: c });
    i += 1;
  }
  return toks;
}

function parseSeq(toks: Tok[], start: number, stop: number): { nodes: Node[]; next: number } {
  const nodes: Node[] = [];
  let i = start;
  while (i < stop) {
    const t = toks[i];
    if (t.type === "rbrace") break;
    if (t.type === "cmd") {
      if (t.v === "frac") {
        const a = parseArg(toks, i + 1, stop);
        const b = parseArg(toks, a.next, stop);
        nodes.push({ k: "frac", num: a.nodes, den: b.nodes });
        i = b.next;
        continue;
      }
      if (t.v === "sqrt") {
        const a = parseArg(toks, i + 1, stop);
        nodes.push({ k: "sqrt", body: a.nodes });
        i = a.next;
        continue;
      }
      if (t.v === "left" || t.v === "right") {
        i += 1;
        continue;
      }
      const sym = SYMBOLS[t.v];
      if (sym !== undefined) {
        if (FUNC_WORDS.has(t.v)) nodes.push({ k: "text", v: sym });
        else nodes.push({ k: "sym", v: sym });
        i += 1;
        continue;
      }
      nodes.push({ k: "text", v: t.v });
      i += 1;
      continue;
    }
    if (t.type === "lbrace") {
      const inner = parseSeq(toks, i + 1, stop);
      nodes.push({ k: "group", body: inner.nodes });
      i = inner.next + 1;
      continue;
    }
    if (t.type === "sup" || t.type === "sub") {
      const arg = parseArg(toks, i + 1, stop);
      const prev = nodes.pop() as Node | undefined;
      if (prev && prev.k === "script") {
        nodes.push(t.type === "sup" ? { ...prev, sup: arg.nodes } : { ...prev, sub: arg.nodes });
      } else {
        nodes.push(
          t.type === "sup"
            ? { k: "script", base: prev ? [prev] : [], sup: arg.nodes }
            : { k: "script", base: prev ? [prev] : [], sub: arg.nodes }
        );
      }
      i = arg.next;
      continue;
    }
    nodes.push({ k: "text", v: t.v });
    i += 1;
  }
  return { nodes, next: i };
}

function parseArg(toks: Tok[], start: number, stop: number): { nodes: Node[]; next: number } {
  if (start >= stop) return { nodes: [], next: start };
  const t = toks[start];
  if (t.type === "lbrace") {
    const inner = parseSeq(toks, start + 1, stop);
    return { nodes: inner.nodes, next: inner.next + 1 };
  }
  const single = parseSeq(toks, start, Math.min(start + 1, stop));
  return { nodes: single.nodes, next: start + 1 };
}

export function parseLatex(src: string): Node[] {
  const toks = tokenize(src);
  return parseSeq(toks, 0, toks.length).nodes;
}

// --- Rendu inline (chaine Unicode) -----------------------------------------

export function latexToUnicode(src: string): string {
  return renderInline(parseLatex(src));
}

function renderInline(nodes: Node[]): string {
  return nodes
    .map((n) => {
      if (n.k === "text" || n.k === "sym") return n.v;
      if (n.k === "group") return renderInline(n.body);
      if (n.k === "frac") return `(${renderInline(n.num)})/(${renderInline(n.den)})`;
      if (n.k === "sqrt") return `\u221A(${renderInline(n.body)})`;
      if (n.k === "script") {
        const base = renderInline(n.base);
        const sup = n.sup ? superscript(renderInline(n.sup)) : "";
        const sub = n.sub ? subscript(renderInline(n.sub)) : "";
        return base + sup + sub;
      }
      return "";
    })
    .join("");
}

const SUP_MAP: Record<string, string> = {
  "0": "\u2070", "1": "\u00B9", "2": "\u00B2", "3": "\u00B3", "4": "\u2074",
  "5": "\u2075", "6": "\u2076", "7": "\u2077", "8": "\u2078", "9": "\u2079",
  "+": "\u207A", "-": "\u207B", "=": "\u207C", "(": "\u207D", ")": "\u207E",
  n: "\u207F", i: "\u2071", a: "\u1D43", b: "\u1D47", c: "\u1D9C", d: "\u1D48",
  e: "\u1D49", f: "\u1DA0", g: "\u1D4D", h: "\u02B0", j: "\u02B2", k: "\u1D4F",
  l: "\u02E1", m: "\u1D50", o: "\u1D52", p: "\u1D56", r: "\u02B3", s: "\u02E2",
  t: "\u1D57", u: "\u1D58", v: "\u1D5B", w: "\u02B7", x: "\u02E3", y: "\u02B8",
  z: "\u1DBB", T: "\u1D40",
};
const SUB_MAP: Record<string, string> = {
  "0": "\u2080", "1": "\u2081", "2": "\u2082", "3": "\u2083", "4": "\u2084",
  "5": "\u2085", "6": "\u2086", "7": "\u2087", "8": "\u2088", "9": "\u2089",
  "+": "\u208A", "-": "\u208B", "=": "\u208C", "(": "\u208D", ")": "\u208E",
  a: "\u2090", e: "\u2091", h: "\u2095", i: "\u1D62", j: "\u2C7C", k: "\u2096",
  l: "\u2097", m: "\u2098", n: "\u2099", o: "\u2092", p: "\u209A", r: "\u1D63",
  s: "\u209B", t: "\u209C", u: "\u1D64", v: "\u1D65", x: "\u2093",
};

function toScript(s: string, map: Record<string, string>): string | null {
  let out = "";
  for (const ch of s) {
    const m = map[ch];
    if (!m) return null;
    out += m;
  }
  return out;
}

function superscript(s: string): string {
  return toScript(s, SUP_MAP) ?? `^${s}`;
}

function subscript(s: string): string {
  return toScript(s, SUB_MAP) ?? `_${s}`;
}
