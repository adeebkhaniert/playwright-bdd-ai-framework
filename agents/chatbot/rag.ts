// The API docs chatbot, for any API: rewrite follow-up questions, search, then answer from the cards only.
import { ask } from "../ai/index.ts";
import { loadIndex, search } from "../rag/search.ts";

export type Turn = { question: string; answer: string };
export const REFUSAL = "I can't find that in the Swagger file";

function asText(history: Turn[]): string {
  if (history.length === 0) return "(this is the first question)";
  return history.map((turn) => `Tester: ${turn.question}\nAssistant: ${turn.answer}`).join("\n\n");
}

// "And how do I remove them?" doesn't say WHAT "them" is, so rewrite it to stand on its own before searching.
export async function rewrite(question: string, history: Turn[]): Promise<string> {
  if (history.length === 0) return question;
  const prompt = `Rewrite the tester's new question so it makes sense on its own, without the conversation.
Replace words like "it", "them", "that" and "one" with what they refer to.
Reply with only the rewritten question.

Conversation so far:
${asText(history)}

New question: ${question}`;
  return (await ask(prompt)).trim();
}

export async function reply(question: string, history: Turn[] = []) {
  const searchFor = await rewrite(question, history);
  const cards = await search(searchFor);
  const prompt = `You help software testers understand the ${loadIndex().api} API.
Answer the question using ONLY the API cards below.
If the cards don't contain the answer, say "${REFUSAL}."
Mention which endpoint you used.

Conversation so far:
${asText(history)}

API cards:
${cards.map((c) => c.text).join("\n\n")}

Question: ${question}`;
  const answer = (await ask(prompt)).trim();
  return { answer, searchFor, cards: cards.map((c) => c.endpoint) };
}
