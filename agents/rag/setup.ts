// npm run setup — read your Swagger file, make the cards, and build the search index. Run it again whenever the API changes.
import { relative } from "node:path";
import { config } from "../ai/config.ts";
import { buildIndex } from "./build.ts";
import { cardChanges } from "../changes/compare.ts";

try {
  await buildIndex();
  const changes = cardChanges();
  if (changes && changes.length) {
    console.log(`\nThe API changed since the last setup: ${changes.length} endpoint(s). See what changed, and which tests it touches:  npm run changes`);
  }
  console.log(`Ready: ${relative(config.root, config.dataDir)}/index.json. Now try:  npm run ask -- "how do I ...?"   or   npm run chat`);
} catch (error: any) {
  console.error(`\nSetup stopped: ${error.message}`);
  process.exit(1);
}
