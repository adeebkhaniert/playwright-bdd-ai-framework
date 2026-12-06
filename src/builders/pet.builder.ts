// A valid pet with safe defaults and a random ID. Pass only what your test cares about:
//   newPet({ status: "sold" })        a sold pet
//   newPet({ name: undefined })       a pet with no name at all (the field is left out of the request)
import type { Pet } from "../api/pet-client.ts";
import { randomId } from "../utils/random.ts";

export function newPet(changes: Partial<Pet> = {}): Pet {
  return {
    id: randomId(),
    name: "Rex",
    photoUrls: ["https://example.com/rex.jpg"],
    status: "available",
    ...changes,
  };
}
