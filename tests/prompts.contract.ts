import assert from "node:assert/strict";
import { DEFAULT_PROMPTS, fillPrompt } from "../src/prompts/defaults";

function expectIncludes(text: string, part: string) {
  assert.ok(text.includes(part), `Prompt incomplet : ${JSON.stringify(part)}`);
}

const professor = DEFAULT_PROMPTS.professeur;
expectIncludes(professor, "REPRODUCTIBLE");
expectIncludes(professor, "controle pertinent");
expectIncludes(professor, "donnees et hypotheses");
expectIncludes(professor, "<FIN>");

const lesson = DEFAULT_PROMPTS.lecon;
expectIncludes(lesson, "## Demonstration");
expectIncludes(lesson, "## Exemple resolu");
expectIncludes(lesson, "A refaire");
expectIncludes(lesson, "## Mini-quiz");

const exercise = DEFAULT_PROMPTS.exercice;
expectIncludes(exercise, "REGLES DE VARIETE");
expectIncludes(exercise, "recent_exercises");
expectIncludes(exercise, "weak_notions");
expectIncludes(exercise, "ENTIEREMENT REPRODUCTIBLE");

const filled = fillPrompt("Bonjour {name}, {missing}", { name: "Professeur IA" });
assert.equal(filled, "Bonjour Professeur IA, {missing}");

console.log("Prompt contracts passed.");
