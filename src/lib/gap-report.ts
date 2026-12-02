import { isVisitorEscalation } from "./escalate";
import { tokenize } from "./tokenize";

export type GapGroup = { term: string; questions: string[] };

// Words people use to ask that say nothing about the topic. tokenize's own stop list covers the rest.
const FILLER = new Set(["need", "want", "help", "please", "get", "there", "way", "any", "use", "using", "would", "could", "should", "will", "just", "like", "know", "why", "where", "which", "who", "possible", "able"]);

/**
 * Groups a week of questions the help center couldn't answer by the word most of them share, and keeps
 * the groups that came up at least twice, biggest first. Requests for a person aren't gaps, so they're
 * left out. `ignore` is the business's own name, which is in half the questions and is no topic.
 *
 * shortcut: one shared word decides the group, so "export to Salesforce" and "export to CSV" can land
 * together when "export" is the commoner word; use embeddings if owners report mixed groups.
 */
export function gapGroups(questions: string[], ignore: Iterable<string> = []): GapGroup[] {
  const skip = new Set([...FILLER, ...ignore]);
  const asked = questions.filter((q) => !isVisitorEscalation(q));
  const terms = asked.map((q) => [...new Set(tokenize(q))].filter((t) => !skip.has(t)));
  const counts = new Map<string, number>();
  for (const words of terms) for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);

  const groups = new Map<string, string[]>();
  asked.forEach((question, i) => {
    // The word the most questions share. Ties go alphabetically, the same for every question, so two
    // questions sharing "csv" and "export" land together whichever word each says first.
    let best: string | undefined;
    let bestCount = 1;
    for (const w of terms[i]) {
      const n = counts.get(w)!;
      if (n > bestCount || (n === bestCount && best !== undefined && w < best)) [best, bestCount] = [w, n];
    }
    if (best) groups.set(best, [...(groups.get(best) ?? []), question]);
  });
  return [...groups]
    .map(([term, qs]) => ({ term, questions: qs }))
    .filter((g) => g.questions.length >= 2)
    .sort((a, b) => b.questions.length - a.questions.length);
}
