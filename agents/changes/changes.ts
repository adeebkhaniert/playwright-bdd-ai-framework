// npm run changes — what changed in your API since the last "npm run setup", and which tests and schema files it touches.
// No AI: it compares the cards and the stored schemas with the Swagger file. To let the test agent update your tests:
//   npm run agent -- "Update our tests for the API changes"
import { projectSpec } from "../rag/project-cards.ts";
import { changeReport } from "./compare.ts";

try {
  console.log(changeReport(await projectSpec()));
} catch (error: any) {
  console.error(`Could not compare: ${error.message}`);
  process.exit(1);
}
