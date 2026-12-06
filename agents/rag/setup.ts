// npm run setup — read your Swagger file, make the cards, and build the search index. Run it again whenever the API changes.
import { writeFileSync, mkdirSync } from "node:fs";
import { join, relative } from "node:path";
import { config } from "../ai/config.ts";
import { loadSpec } from "../../src/utils/swagger.ts";
import { makeCards } from "./cards.ts";
import { embed, embedLabel } from "../ai/index.ts";
import { saveIndex } from "./search.ts";

try {
  const spec = await loadSpec(config.spec, config.specHeader);
  console.log(`Loaded "${spec.title}" ${spec.version} (${spec.format}) from ${config.spec}`);

  const cards = makeCards(spec);
  if (cards.length === 0) throw new Error("Found no endpoints in this file.");
  mkdirSync(config.dataDir, { recursive: true });
  writeFileSync(join(config.dataDir, "cards.json"), JSON.stringify(cards, null, 2));
  console.log(`Made ${cards.length} cards (saved in data/cards.json so you can read them).`);

  let vectors: number[][] = [];
  if (config.embed.provider !== "none") {
    console.log(`Building the search index with ${embedLabel()}...`);
    vectors = await embed(cards.map((c) => c.text), "document");
  } else {
    console.log("EMBED_PROVIDER=none: using keyword search, no AI needed for searching.");
  }

  const where = saveIndex({
    api: spec.title,
    spec: config.spec,
    embedding: embedLabel(),
    created: new Date().toISOString(),
    cards: cards.map((card, i) => ({ ...card, vector: vectors[i] })),
  });
  console.log(`Ready: ${relative(config.root, where)}. Now try:  npm run ask -- "how do I ...?"   or   npm run chat`);
} catch (error: any) {
  console.error(`\nSetup stopped: ${error.message}`);
  process.exit(1);
}
