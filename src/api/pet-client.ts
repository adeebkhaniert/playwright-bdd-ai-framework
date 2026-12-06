// The only file that knows the /pet endpoints. Steps call these methods, never URLs.
import type { ApiClient } from "./base-client.ts";
import type { Cleanup } from "../fixtures/cleanup.ts";

export type Tag = { id?: number; name?: string };
export type Pet = { id: number; name?: string; category?: { id?: number; name?: string }; photoUrls?: string[]; tags?: Tag[]; status?: string };

export class PetClient {
  constructor(private api: ApiClient, private cleanup: Cleanup) {}

  add(pet: Pet) {
    this.cleanup.add(`delete pet ${pet.id}`, () => this.api.delete(`pet/${pet.id}`));   // registered first, so it runs even if the add fails half-way
    return this.api.post("pet", { json: pet });
  }

  get(id: number | string) {
    return this.api.get(`pet/${id}`);
  }

  update(pet: Pet) {
    return this.api.put("pet", { json: pet });
  }

  remove(id: number | string) {
    return this.api.delete(`pet/${id}`);
  }

  findByStatus(status: string) {
    return this.api.get("pet/findByStatus", { query: { status } });
  }

  // The card: "Multiple tags can be provided with comma separated strings", e.g. tags=tag1,tag2.
  findByTags(tags: string[]) {
    return this.api.get("pet/findByTags", { query: { tags: tags.join(",") } });
  }

  // The same tags sent as repeated parameters: tags=tag1&tags=tag2.
  findByTagsRepeated(tags: string[]) {
    return this.api.get("pet/findByTags", { query: new URLSearchParams(tags.map((t) => ["tags", t])) });
  }

  // POST /pet/{petId}?name=...&status=... (the card calls it "update a pet with form data")
  updateWithForm(id: number, fields: { name?: string; status?: string }) {
    const query = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Record<string, string>;
    return this.api.post(`pet/${id}`, { query });
  }

  uploadImage(id: number, file?: Buffer, additionalMetadata?: string) {
    return this.api.post(`pet/${id}/uploadImage`, {
      query: additionalMetadata ? { additionalMetadata } : undefined,
      binary: file,
    });
  }
}
