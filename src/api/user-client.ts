// The only file that knows the /user endpoints.
import type { ApiClient } from "./base-client.ts";
import type { Cleanup } from "../fixtures/cleanup.ts";

export type User = {
  id?: number; username?: string; firstName?: string; lastName?: string;
  email?: string; password?: string; phone?: string; userStatus?: number;
};

export class UserClient {
  constructor(private api: ApiClient, private cleanup: Cleanup) {}

  create(user: User) {
    if (user.username) this.cleanup.add(`delete user ${user.username}`, () => this.api.delete(`user/${encodeURIComponent(user.username!)}`));
    return this.api.post("user", { json: user });
  }

  get(username: string) {
    return this.api.get(`user/${encodeURIComponent(username)}`);
  }

  update(username: string, user: User) {
    return this.api.put(`user/${encodeURIComponent(username)}`, { json: user });
  }

  remove(username: string) {
    return this.api.delete(`user/${encodeURIComponent(username)}`);
  }

  login(username: string, password: string) {
    return this.api.get("user/login", { query: { username, password } });
  }

  logout() {
    return this.api.get("user/logout");
  }
}
