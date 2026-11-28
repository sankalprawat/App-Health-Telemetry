import { randomUUID } from "node:crypto";
import type { TelemetryClient } from "./client.js";
import { runWithRequestId } from "./context.js";

export interface ExpressLikeRequest {
  method?: string;
  baseUrl?: string;
  path?: string;
  originalUrl?: string;
  url?: string;
  route?: { path?: string };
  headers?: Record<string, string | string[] | undefined>;
}

export interface ExpressLikeResponse {
  statusCode: number;
  on(event: "finish", listener: () => void): unknown;
}

export type ExpressNextFn = (err?: unknown) => void;

function readHeaderRequestId(
  headers?: Record<string, string | string[] | undefined>
): string | undefined {
  const raw = headers?.["x-request-id"];
  if (typeof raw === "string" && raw.trim()) return raw.trim().slice(0, 64);
  if (Array.isArray(raw) && raw[0]?.trim()) return raw[0].trim().slice(0, 64);
  return undefined;
}

/**
 * Non-blocking Express middleware that assigns a request_id in AsyncLocalStorage
 * and records HTTP latency, status code, and errors into RAM.
 */
export function expressMiddleware(client: TelemetryClient) {
  return function appHealthExpressMiddleware(
    req: ExpressLikeRequest,
    res: ExpressLikeResponse,
    next: ExpressNextFn
  ): void {
    const requestId = readHeaderRequestId(req.headers) ?? randomUUID();
    const startNs = process.hrtime.bigint();
    let recorded = false;

    const record = (err?: unknown) => {
      if (recorded) return;
      recorded = true;
      const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      const route = req.route?.path
        ? `${req.baseUrl ?? ""}${req.route.path}`
        : (req.path ?? req.originalUrl ?? req.url ?? "/");
      const statusCode = err ? 500 : res.statusCode || 200;
      const errorObj = err instanceof Error ? err : undefined;

      client.recordHttpEvent({
        request_id: requestId,
        method: (req.method ?? "GET").toUpperCase(),
        route: route.split("?")[0] || "/",
        status_code: statusCode,
        latency_ms: Math.round(elapsedMs * 100) / 100,
        error_message: errorObj?.message,
        stack_trace: errorObj?.stack,
      });
    };

    res.on("finish", () => record());

    runWithRequestId(requestId, () => {
      try {
        next();
      } catch (err) {
        record(err);
        throw err;
      }
    });
  };
}

export interface NextRequestLike {
  method?: string;
  headers?: { get(name: string): string | null };
  nextUrl?: { pathname: string };
  url?: string;
}

export interface NextResponseLike {
  status: number;
}

/**
 * Wrapper for Next.js App Router route handlers (GET/POST/etc.).
 * Propagates request_id via AsyncLocalStorage to nested traceLlmCall() invocations.
 */
export function withTelemetry<
  TReq extends NextRequestLike,
  TRes extends NextResponseLike,
  TArgs extends unknown[],
>(
  client: TelemetryClient,
  route: string,
  handler: (req: TReq, ...args: TArgs) => Promise<TRes> | TRes
): (req: TReq, ...args: TArgs) => Promise<TRes> {
  return async (req: TReq, ...args: TArgs): Promise<TRes> => {
    const headerId = req.headers?.get?.("x-request-id")?.trim().slice(0, 64);
    const requestId = headerId || randomUUID();
    const startNs = process.hrtime.bigint();

    return runWithRequestId(requestId, async () => {
      try {
        const response = await handler(req, ...args);
        const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        client.recordHttpEvent({
          request_id: requestId,
          method: (req.method ?? "GET").toUpperCase(),
          route,
          status_code: response?.status ?? 200,
          latency_ms: Math.round(elapsedMs * 100) / 100,
        });
        return response;
      } catch (err) {
        const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        const errorObj = err instanceof Error ? err : new Error(String(err));
        client.recordHttpEvent({
          request_id: requestId,
          method: (req.method ?? "GET").toUpperCase(),
          route,
          status_code: 500,
          latency_ms: Math.round(elapsedMs * 100) / 100,
          error_message: errorObj.message,
          stack_trace: errorObj.stack,
        });
        throw err;
      }
    });
  };
}
