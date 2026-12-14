import { latexToUnicode } from "../src/components/latex-core";

function expect(label: string, got: string, mustContain: string[]) {
  for (const m of mustContain) {
    if (!got.includes(m)) {
      throw new Error(`${label}: attendu "${m}" dans "${got}"`);
    }
  }
  console.log(`ok  ${label} => ${got}`);
}

// Commandes courantes -> symboles Unicode.
expect("fleche", latexToUnicode("q^n \\to 1"), ["\u2192"]);
expect("infini", latexToUnicode("S_n \\to +\\infty"), ["\u2192", "\u221E"]);
expect("exposant", latexToUnicode("q^{n+1}"), ["\u207F", "\u207A"]);
expect("indice", latexToUnicode("S_n"), ["\u2099"]);
expect("inferieur", latexToUnicode("q < 1"), ["<"]);
expect("frac inline", latexToUnicode("\\frac{1-0}{1-q}"), ["(1-0)/(1-q)"]);
expect("neq", latexToUnicode("x \\neq y"), ["\u2260"]);
expect("pi", latexToUnicode("\\pi"), ["\u03C0"]);
expect("sum", latexToUnicode("\\sum_{n=1}"), ["\u2211"]);
expect("infty seul", latexToUnicode("\\infty"), ["\u221E"]);
expect("racine", latexToUnicode("\\sqrt{x+1}"), ["\u221A"]);

// Le texte normal ne doit pas etre perdu.
expect("texte conserve", latexToUnicode("soit a_i + b"), ["a", "b"]);

console.log("\nLaTeX contracts passed.");
