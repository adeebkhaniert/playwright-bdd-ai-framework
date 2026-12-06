// npm run chat   — a conversation about your API. Type "bye" to stop.
import * as readline from "node:readline";
import { reply, type Turn } from "./rag.ts";
import { loadIndex } from "../rag/search.ts";

try {
  const { api } = loadIndex();
  const chat = readline.createInterface({ input: process.stdin });
  const history: Turn[] = [];
  console.log(`Ask me about the ${api} API. Type "bye" to stop.\n`);
  process.stdout.write("You: ");
  for await (const question of chat) {
    if (question.trim().toLowerCase() === "bye") break;
    if (!question.trim()) { process.stdout.write("You: "); continue; }
    try {
      const { answer, searchFor, cards } = await reply(question, history);
      if (searchFor !== question) console.log(`(Searched for: ${searchFor})`);
      console.log(`\nBot: ${answer}\n(Cards used: ${cards.join(" | ")})\n`);
      history.push({ question, answer });
    } catch (error: any) {
      console.log(`\n(Something went wrong: ${error.message})\n`);
    }
    process.stdout.write("You: ");
  }
  chat.close();
} catch (error: any) {
  console.error(error.message);
  process.exit(1);
}
