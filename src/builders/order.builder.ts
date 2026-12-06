// A valid order with safe defaults. newOrder({ status: undefined }) leaves the status out.
import type { Order } from "../api/store-client.ts";
import { randomInt } from "../utils/random.ts";

// The cards say: GET works for order IDs up to 5 or above 10, DELETE for IDs below 1000.
// Orders 1 to 3 already exist on the shared Petstore server, so we stay away from them: 11 to 999.
export function randomOrderId(): number {
  return randomInt(11, 999);
}

export function newOrder(changes: Partial<Order> = {}): Order {
  return {
    id: randomOrderId(),
    petId: 1,
    quantity: 1,
    shipDate: new Date().toISOString(),
    status: "placed",
    complete: true,
    ...changes,
  };
}
