// npm run steps — print every step sentence you can use in a .feature file.
// {string} means a value in double quotes, {int} a whole number, {word} one word (like GET or POST).
import { stepsAsText, listSteps } from "./steps-catalog.ts";

console.log(stepsAsText());
console.log(`\n${listSteps().length} steps. Steps in steps/common work on any REST API.`);
