// The only file that knows the /store endpoints.
import type { ApiClient } from "./base-client.ts";
import type { Cleanup } from "../fixtures/cleanup.ts";

export type Order = { id?: number; petId?: number; quantity?: number; shipDate?: string; status?: string; complete?: boolean };

export class StoreClient {
  constructor(private api: ApiClient, private cleanup: Cleanup) {}

  inventory() {
    return this.api.get("store/inventory");
  }

  placeOrder(order: Order) {
    if (order.id !== undefined) this.cleanup.add(`delete order ${order.id}`, () => this.api.delete(`store/order/${order.id}`));
    return this.api.post("store/order", { json: order });
  }

  getOrder(id: number | string) {
    return this.api.get(`store/order/${id}`);
  }

  deleteOrder(id: number | string) {
    return this.api.delete(`store/order/${id}`);
  }
}
