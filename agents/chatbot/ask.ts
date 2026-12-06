// npm run ask -- "your question"   — one question, one answer, and the cards it came from.
import { reply } from "./rag.ts";

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
  console.error('Usage: npm run ask -- "how do I add a new user?"');
  process.exit(1);
}
try {
  const { answer, cards } = await reply(question);
  console.log(`${answer}\n\n(Cards used: ${cards.join(" | ")})`);
} catch (error: any) {
  console.error(error.message);
  process.exit(1);
}
