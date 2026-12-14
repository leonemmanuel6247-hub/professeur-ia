import assert from "node:assert/strict";
import { DEFAULT_PROMPTS, fillPrompt } from "../src/prompts/defaults";

function expectIncludes(text: string, part: string) {
  assert.ok(text.includes(part), `Prompt incomplet : ${JSON.stringify(part)}`);
}

const professor = DEFAULT_PROMPTS.professeur;
expectIncludes(professor, "REPRODUCTIBLE");
expectIncludes(professor, "contrôle pertinent");
expectIncludes(professor, "données et hypothèses");
expectIncludes(professor, "<FIN>");

const lesson = DEFAULT_PROMPTS.lecon;
expectIncludes(lesson, "## Démonstration");
expectIncludes(lesson, "## Exemple résolu");
expectIncludes(lesson, "À refaire");
expectIncludes(lesson, "## Mini-quiz");

const exercise = DEFAULT_PROMPTS.exercice;
expectIncludes(exercise, "RÈGLES DE VARIÉTÉ");
expectIncludes(exercise, "recent_exercises");
expectIncludes(exercise, "weak_notions");
expectIncludes(exercise, "ENTIÈREMENT REPRODUCTIBLE");

const filled = fillPrompt("Bonjour {name}, {missing}", { name: "Professeur IA" });
assert.equal(filled, "Bonjour Professeur IA, {missing}");

console.log("Prompt contracts passed.");
