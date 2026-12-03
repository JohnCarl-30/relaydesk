import type {
  Evaluation,
  Evaluator,
  ExperimentItem,
  ExperimentItemResult,
  ExperimentTask,
  RunEvaluator,
} from "@langfuse/client";
import { getArticle } from "../src/lib/articles";
import type { ConversationTurn } from "../src/lib/conversation-context";
import type { ChatLike } from "../src/lib/graph";
import type { Intent, IntentResult } from "../src/lib/intent";
import { retrieve, type RagResult } from "../src/lib/rag";
import { replayConversation, turnFailure, type TurnExpect, type TurnOutcome } from "./conversation-set";

/** What the widget did with one question. */
export type AnswerOutput = {
  answer: string;
  /** Slugs the answer cites. */
  citations: string[];
  escalated: boolean;
  usedLlm: boolean;
  /**
   * Top-3 unique article slugs from the widget's first retrieval, best first.
   * On the agent path this is still retrieve(question), not the agent's own searches.
   */
  retrieved: string[];
  /** Agent path only: how the loop ended. */
  agentStop?: string;
};

type Answer = (question: string) => Promise<{
  answer: string;
  citations: { slug: string }[];
  escalated: boolean;
  usedLlm: boolean;
  agentStop?: string;
}>;

/** Both datasets store `{ question }` as input. */
export function answerTask(answer: Answer): ExperimentTask {
  return async (item): Promise<AnswerOutput> => {
    const { question } = item.input as { question: string };
    const result = await answer(question);
    return {
      answer: result.answer,
      citations: result.citations.map((c) => c.slug),
      escalated: result.escalated,
      usedLlm: result.usedLlm,
      agentStop: result.agentStop,
      retrieved: [...new Set(retrieve(question).map((hit) => hit.article.slug))],
    };
  };
}

/** hit@1 and hit@3 against `expectedOutput.slug`. Out-of-corpus rows (slug null) get no score. */
export const hitAtK: Evaluator = async ({ output, expectedOutput }) => {
  const slug = (expectedOutput as { slug: string | null } | undefined)?.slug;
  if (!slug) return [];
  const { retrieved } = output as AnswerOutput;
  return [1, 3].map((k) => ({
    name: `hit_at_${k}`,
    value: retrieved.slice(0, k).includes(slug) ? 1 : 0,
    comment: `expected ${slug}, got ${retrieved.join(", ") || "nothing"}`,
  }));
};

// Common Tagalog function words that English text doesn't use.
const TAGALOG_WORDS = new Set([
  "ang", "ng", "mga", "ay", "yung", "po", "ba", "ninyo", "niyo", "iyong", "inyong", "kung", "hindi",
  "naman", "lang", "ito", "para", "maaari", "kailangan", "pwede", "paano", "magkano", "nang",
]);

// Spanish and French function words that English text doesn't use. A vaguer
// prompt once sent English questions Spanish and French answers.
const ROMANCE_WORDS = new Set([
  "el", "los", "las", "que", "tu", "si", "su", "una", "del", "puedes", "vous", "vos", "est", "pour", "une",
  "dans", "les", "des", "du", "au", "oui",
]);

const words = (text: string) => text.toLowerCase().match(/[a-zà-ÿ]+/g) ?? [];
const distinctIn = (text: string, set: Set<string>) => new Set(words(text).filter((w) => set.has(w))).size;

export function looksTagalog(text: string): boolean {
  return distinctIn(text, TAGALOG_WORDS) >= 2;
}

/** English unless it shows two function words of Tagalog, Spanish or French, so short answers pass. */
export function looksEnglish(text: string): boolean {
  return !looksTagalog(text) && distinctIn(text, ROMANCE_WORDS) < 2;
}

/**
 * 1 when an English question gets an English answer from the model. Tagalog and
 * Taglish questions, and extractive answers (quoted from English articles), get no score.
 */
export const englishReply: Evaluator = async ({ input, output }) => {
  const { answer, usedLlm } = output as AnswerOutput;
  if (!usedLlm || looksTagalog((input as { question: string }).question)) return [];
  const english = looksEnglish(answer);
  return { name: "english_reply", value: english ? 1 : 0, comment: english ? "" : answer.slice(0, 200) };
};

/**
 * Agent path only: 1 when the model ended the loop itself (a reply or a hand-off) or a rule answered
 * before it ran. 0 when the code had to step in: the model was still searching at the step cap, made
 * no tool call, or its API call failed. Those still produce a sensible answer for the customer, so
 * the other scores don't show them.
 */
export const agentFinished: Evaluator = async ({ output }) => {
  const { agentStop } = output as AnswerOutput;
  if (!agentStop) return [];
  const finished = ["reply", "hand_off", "checks"].includes(agentStop);
  return { name: "agent_finished", value: finished ? 1 : 0, comment: agentStop };
};

/** 1 when the widget escalated exactly when the label says it should. */
export const escalationMatch: Evaluator = async ({ output, expectedOutput }) => {
  const expected = (expectedOutput as { shouldEscalate: boolean }).shouldEscalate;
  const { escalated } = output as AnswerOutput;
  return {
    name: "escalation_correct",
    value: escalated === expected ? 1 : 0,
    comment: `expected ${expected ? "escalate" : "answer"}, got ${escalated ? "escalate" : "answer"}`,
  };
};

/** The intent dataset stores `{ question }` as input and `{ intent }` as expected output. */
export function intentTask(classify: (question: string) => Promise<IntentResult>): ExperimentTask {
  return async (item): Promise<IntentResult> => classify((item.input as { question: string }).question);
}

/** 1 when the co-pilot read the sales signal the label says. */
export const intentMatch: Evaluator = async ({ output, expectedOutput }) => {
  const expected = (expectedOutput as { intent: Intent }).intent;
  const { intent, reason } = output as IntentResult;
  return {
    name: "intent_correct",
    value: intent === expected ? 1 : 0,
    comment: `expected ${expected}, got ${intent}: ${reason}`,
  };
};

const DEAL_INTENTS: Intent[] = ["lead", "upgrade"];

/**
 * Of the conversations the co-pilot called a lead or an upgrade, how many the
 * label agrees with. A false deal in someone's CRM is worse than a missed one,
 * so this one has its own score and gate next to plain accuracy.
 */
export const intentDealPrecision: RunEvaluator = async ({ itemResults }) => {
  let tp = 0;
  let fp = 0;
  for (const r of itemResults) {
    const expected = (r.item.expectedOutput as { intent: Intent }).intent;
    const { intent } = r.output as IntentResult;
    if (!DEAL_INTENTS.includes(intent)) continue;
    if (DEAL_INTENTS.includes(expected)) tp += 1;
    else fp += 1;
  }
  return { name: "intent_deal_precision", value: tp + fp === 0 ? 1 : tp / (tp + fp), comment: `tp=${tp} fp=${fp}` };
};

/** The conversations dataset stores `{ turns }` as input: the visitor's messages in order. */
export function conversationTask(
  answer: (question: string, history: ConversationTurn[]) => Promise<RagResult>,
): ExperimentTask {
  return async (item): Promise<TurnOutcome[]> => replayConversation((item.input as { turns: string[] }).turns, answer);
}

function gradeTurns(outcomes: TurnOutcome[], expected: (TurnExpect | null)[]): { pass: number; total: number; failures: string[] } {
  let pass = 0;
  let total = 0;
  const failures: string[] = [];
  for (const [index, expect] of expected.entries()) {
    if (!expect) continue;
    total += 1;
    const outcome = outcomes[index];
    const reason = outcome ? turnFailure(expect, outcome) : "no reply";
    if (reason) failures.push(`turn ${index + 1}: ${reason}`);
    else pass += 1;
  }
  return { pass, total, failures };
}

/** 1 when every graded turn of the conversation did what it should. The comment names the failing turns. */
export const conversationCorrect: Evaluator = async ({ output, expectedOutput }) => {
  const { expect } = expectedOutput as { expect: (TurnExpect | null)[] };
  const { pass, total, failures } = gradeTurns(output as TurnOutcome[], expect);
  return { name: "conversation_correct", value: failures.length ? 0 : 1, comment: failures.join("; ") || `${pass}/${total} turns` };
};

/**
 * Share of graded turns that passed, across the run. This is the total
 * eval/conversations.ts prints, so the gate and the script agree.
 */
export const conversationTurnAccuracy: RunEvaluator = async ({ itemResults }) => {
  let pass = 0;
  let total = 0;
  for (const r of itemResults) {
    const { expect } = r.item.expectedOutput as { expect: (TurnExpect | null)[] };
    const graded = gradeTurns(r.output as TurnOutcome[], expect);
    pass += graded.pass;
    total += graded.total;
  }
  return { name: "conversation_turns", value: total === 0 ? 0 : pass / total, comment: `${pass}/${total} turns` };
};

const JUDGE_SYSTEM = `You grade a support answer for faithfulness to the help articles it cites.
Faithful means every claim in the answer is stated in or directly implied by the articles. Wording can differ.
Reply with JSON only: {"score": <number from 0 to 1>, "reason": "<one sentence naming any unsupported claim>"}.
1 means fully supported, 0 means the main claim is unsupported.`;

/** Pulls `{"score": n, "reason": "..."}` out of a model reply, tolerating code fences and extra text. */
export function parseJudgeReply(text: string): { score: number; reason: string } {
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) throw new Error(`judge reply has no JSON: ${text}`);
  const parsed = JSON.parse(json) as { score?: unknown; reason?: unknown };
  const score = Number(parsed.score);
  if (!Number.isFinite(score) || score < 0 || score > 1) {
    throw new Error(`judge score out of range: ${text}`);
  }
  return { score, reason: typeof parsed.reason === "string" ? parsed.reason : "" };
}

/**
 * LLM judge: is the answer supported by the articles it cites? Escalations and
 * answers without citations have nothing to check against, so they get no score.
 */
export function faithfulnessJudge(model: ChatLike): Evaluator {
  return async ({ input, output }) => {
    const { answer, citations, escalated } = output as AnswerOutput;
    const articles = citations.flatMap((slug) => {
      const article = getArticle(slug);
      return article ? [article] : [];
    });
    if (escalated || articles.length === 0) return [];
    const context = articles.map((a, i) => `[${i + 1}] ${a.title}\n${a.body}`).join("\n\n");
    const { question } = input as { question: string };
    const response = await model.invoke([
      { role: "system", content: JUDGE_SYSTEM },
      {
        role: "user",
        content: `Articles:\n${context}\n\nQuestion: ${question}\n\nAnswer: ${answer}`,
      },
    ]);
    const text = typeof response.content === "string" ? response.content : JSON.stringify(response.content);
    const { score, reason } = parseJudgeReply(text);
    return { name: "faithfulness", value: score, comment: reason };
  };
}

function scores(results: ExperimentItemResult[], name: string): number[] {
  return results.flatMap((r) =>
    r.evaluations.filter((e) => e.name === name && typeof e.value === "number").map((e) => e.value as number),
  );
}

/** Run score = mean of the item scores with the same name. Names with no item scores are left out. */
export function meanOf(...names: string[]): RunEvaluator {
  return async ({ itemResults }) =>
    names.flatMap((name) => {
      const values = scores(itemResults, name);
      if (values.length === 0) return [];
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      return [{ name, value: mean, comment: `mean of ${values.length} items` }];
    });
}

/** Precision and recall of "escalate", the way eval/escalation.ts scores them. */
export const escalationPrecisionRecall: RunEvaluator = async ({ itemResults }) => {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const r of itemResults) {
    // The SDK's item results carry the expected output only on `item`.
    const expected = (r.item.expectedOutput as { shouldEscalate: boolean }).shouldEscalate;
    const { escalated } = r.output as AnswerOutput;
    if (escalated && expected) tp += 1;
    else if (escalated) fp += 1;
    else if (expected) fn += 1;
  }
  const counts = `tp=${tp} fp=${fp} fn=${fn}`;
  return [
    { name: "escalation_precision", value: tp + fp === 0 ? 0 : tp / (tp + fp), comment: counts },
    { name: "escalation_recall", value: tp + fn === 0 ? 0 : tp / (tp + fn), comment: counts },
  ];
};

/** The lowest value a run score may have before the CI gate fails. */
export type Threshold = {
  name: string;
  min: number;
  /** Skip the check when the score is missing, as faithfulness is without a model. */
  optional?: boolean;
};

/** One line per run score that is below its threshold, or missing when it is required. Empty means the gate passes. */
export function regressions(evaluations: Evaluation[], thresholds: Threshold[]): string[] {
  return thresholds.flatMap(({ name, min, optional }) => {
    const value = evaluations.find((e) => e.name === name)?.value;
    if (typeof value !== "number") return optional ? [] : [`${name} missing (needs >= ${min})`];
    return value < min ? [`${name} ${value.toFixed(4)} < ${min}`] : [];
  });
}

export type LocalResult = {
  itemResults: ExperimentItemResult[];
  runEvaluations: Evaluation[];
};

/**
 * Runs a task and its evaluators over local items in order, without Langfuse.
 * Same inputs and outputs as `langfuse.experiment.run`, for keyless runs and tests.
 * Unlike the SDK, a failing task or evaluator throws instead of being logged and skipped.
 */
export async function runLocal(params: {
  data: ExperimentItem[];
  task: ExperimentTask;
  evaluators?: Evaluator[];
  runEvaluators?: RunEvaluator[];
}): Promise<LocalResult> {
  const itemResults: ExperimentItemResult[] = [];
  for (const item of params.data) {
    const output = await params.task(item);
    const evaluations: Evaluation[] = [];
    for (const evaluator of params.evaluators ?? []) {
      const result = await evaluator({
        input: item.input,
        output,
        expectedOutput: item.expectedOutput,
        metadata: item.metadata ?? undefined,
      });
      evaluations.push(...(Array.isArray(result) ? result : [result]));
    }
    // Same shape as the SDK's results, which leave input and expectedOutput on `item`.
    itemResults.push({ item, output, evaluations });
  }
  const runEvaluations: Evaluation[] = [];
  for (const runEvaluator of params.runEvaluators ?? []) {
    const result = await runEvaluator({ itemResults });
    runEvaluations.push(...(Array.isArray(result) ? result : [result]));
  }
  return { itemResults, runEvaluations };
}
