import assert from "node:assert/strict";
import { runCompletion, stripFinish } from "../src/llm/completion-loop";
import { LlmMessage } from "../src/llm/types";

// Faux fournisseur : renvoie des morceaux scriptes, et enregistre les messages
// recus a chaque tour pour verifier ce qui est renvoye a la reprise.
function makeCaller(script: string[]) {
  const seen: LlmMessage[][] = [];
  let i = 0;
  const call = async (messages: LlmMessage[]) => {
    seen.push(JSON.parse(JSON.stringify(messages)));
    const text = script[Math.min(i, script.length - 1)];
    i += 1;
    return { text, promptTokens: 1, completionTokens: 1 };
  };
  return { call, seen };
}

const base: LlmMessage[] = [
  { role: "system", content: "SYSTEME COMPLET" },
  { role: "user", content: "QUESTION" },
];

async function main() {
  // 1) Reponse coupee puis reprise qui termine : le texte est recolle.
  {
    const { call } = makeCaller(["Debut de la lecon, phrase coupee", " suite et fin. <FIN>"]);
    const res = await runCompletion(call, base, { maxRounds: 20 });
    assert.ok(res.text.includes("Debut de la lecon"), "garde le debut");
    assert.ok(res.text.includes("suite et fin"), "garde la reprise");
    assert.ok(!/<\s*FIN\s*>/i.test(res.text), "retire le marqueur FIN");
  }

  // 2) A la reprise, le prompt systeme COMPLET doit etre renvoye (pas seulement le fragment).
  {
    const { call, seen } = makeCaller(["Fragment initial", " final <FIN>"]);
    await runCompletion(call, base, { maxRounds: 20 });
    assert.ok(seen.length >= 2, "au moins une reprise a eu lieu");
    const second = seen[1];
    assert.ok(
      second.some((m) => m.role === "system" && m.content === "SYSTEME COMPLET"),
      "le system prompt est renvoye a la reprise"
    );
    assert.ok(
      second.some((m) => m.role === "user" && m.content === "QUESTION"),
      "la question d'origine est renvoyee a la reprise"
    );
  }

  // 3) Ne boucle pas indefiniment : s'arrete des que <FIN> est present.
  {
    const { call, seen } = makeCaller(["Reponse complete. <FIN>", "NE DOIT PAS ETRE APPELE"]);
    const res = await runCompletion(call, base, { maxRounds: 20 });
    assert.equal(seen.length, 1, "un seul appel quand FIN est present");
    assert.ok(res.text.includes("Reponse complete"));
  }

  // 4) Backstop : on ne depasse jamais maxRounds meme sans <FIN>.
  {
    const { call, seen } = makeCaller(["toujours incomplet"]);
    await runCompletion(call, base, { maxRounds: 4 });
    assert.equal(seen.length, 4, "borne par maxRounds");
  }

  // 5) Si le fournisseur ne renvoie plus rien de neuf, on s'arrete.
  {
    const { call, seen } = makeCaller(["Fragment", "", ""]);
    await runCompletion(call, base, { maxRounds: 20 });
    assert.equal(seen.length, 2, "arret des qu'un tour ne renvoie rien");
  }

  // 6) stripFinish retire les marqueurs et les fragments partiels en fin de texte.
  {
    assert.equal(stripFinish("texte <FIN>"), "texte");
    assert.ok(!stripFinish("texte </FI").includes("</FI"));
  }

  console.log("Completion loop contracts passed.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
