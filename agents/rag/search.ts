// Save the cards with their numbers (the "index"), and search it by meaning.
// With EMBED_PROVIDER=none there are no numbers, so we search by matching words instead (no AI needed).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "../ai/config.ts";
import { embed, embedLabel } from "../ai/index.ts";
import type { Card } from "./cards.ts";

export type IndexedCard = Card & { vector?: number[] };
export type Index = { api: string; spec: string; embedding: string; created: string; cards: IndexedCard[] };
export type Hit = IndexedCard & { score: number };

const file = () => join(config.dataDir, "index.json");

export function saveIndex(index: Index): string {
  mkdirSync(config.dataDir, { recursive: true });
  writeFileSync(file(), JSON.stringify(index));
  return file();
}

let cached: Index | undefined;
export function forgetIndex(): void { cached = undefined; }     // after the index was built again
export function loadIndex(): Index {
  if (cached) return cached;
  if (!existsSync(file())) throw new Error(`No index yet in ${config.dataDir}. Run "npm run setup" first.`);
  const index: Index = JSON.parse(readFileSync(file(), "utf8"));
  if (index.embedding !== embedLabel()) {
    throw new Error(`The index was built with ${index.embedding}, but your .env now says ${embedLabel()}. Run "npm run setup" again.`);
  }
  return (cached = index);
}

// How close two lists of numbers are: 1 means "same meaning", around 0 means "unrelated".
export function similarity(a: number[], b: number[]): number {
  let dot = 0, lenA = 0, lenB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    lenA += a[i] * a[i];
    lenB += b[i] * b[i];
  }
  return dot / (Math.sqrt(lenA) * Math.sqrt(lenB));
}

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);

// Keyword search (BM25, the classic search-engine formula): rare words that appear in a card count the most.
function keywordScores(question: string, cards: IndexedCard[]): number[] {
  const docs = cards.map((c) => words(c.text));
  const avgLen = docs.reduce((n, d) => n + d.length, 0) / Math.max(docs.length, 1);
  return docs.map((doc) => {
    let score = 0;
    for (const term of new Set(words(question))) {
      const inDocs = docs.filter((d) => d.includes(term)).length;
      if (!inDocs) continue;
      const tf = doc.filter((w) => w === term).length;
      const idf = Math.log(1 + (docs.length - inDocs + 0.5) / (inDocs + 0.5));
      score += idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * doc.length / avgLen));
    }
    return score;
  });
}

export async function search(question: string, top = config.topK): Promise<Hit[]> {
  const { cards } = loadIndex();
  let scores: number[];
  if (config.embed.provider === "none") {
    scores = keywordScores(question, cards);
  } else {
    const [q] = await embed([question], "query");
    scores = cards.map((card) => similarity(q, card.vector!));
  }
  return cards
    .map((card, i) => ({ ...card, score: scores[i] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, top);
}
