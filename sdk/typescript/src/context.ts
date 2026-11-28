import { AsyncLocalStorage } from "node:async_hooks";

const requestContext = new AsyncLocalStorage<string>();

export function getCurrentRequestId(): string | undefined {
  return requestContext.getStore();
}

export function runWithRequestId<T>(requestId: string, fn: () => T): T {
  return requestContext.run(requestId, fn);
}
