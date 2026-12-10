// Make the cards and the search index. Used by "npm run setup", and by the test agent after it adds a team note.
// The cards of the last setup are kept as data/cards.previous.json, so "npm run changes" can say what changed.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "../ai/config.ts";
import { embed, embedLabel } from "../ai/index.ts";
import { saveIndex } from "./search.ts";
import { projectCards, projectSpec } from "./project-cards.ts";
import type { Card } from "./cards.ts";

export async function buildIndex(say: (line: string) => void = console.log): Promise<Card[]> {
  const spec = await projectSpec();
  say(`Loaded "${spec.title}" ${spec.version} (${spec.format}) from ${config.spec}`);

  const cards = projectCards(spec);
  if (cards.length === 0) throw new Error("Found no endpoints in this file.");
  mkdirSync(config.dataDir, { recursive: true });
  const file = join(config.dataDir, "cards.json");
  if (existsSync(file)) copyFileSync(file, join(config.dataDir, "cards.previous.json"));
  writeFileSync(file, JSON.stringify(cards, null, 2));
  say(`Made ${cards.length} cards (saved in data/cards.json so you can read them).`);

  let vectors: number[][] = [];
  if (config.embed.provider !== "none") {
    say(`Building the search index with ${embedLabel()}...`);
    vectors = await embed(cards.map((c) => c.text), "document");
  } else {
    say("EMBED_PROVIDER=none: using keyword search, no AI needed for searching.");
  }
  saveIndex({
    api: `${spec.title} ${spec.version}`.trim(),
    spec: config.spec,
    embedding: embedLabel(),
    created: new Date().toISOString(),
    cards: cards.map((card, i) => ({ ...card, vector: vectors[i] })),
  });
  return cards;
}
