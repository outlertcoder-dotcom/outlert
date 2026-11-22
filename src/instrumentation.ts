import type { Instrumentation } from "next";

/** Called by Next for every uncaught server error (pages, route handlers, actions). */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const { reportError } = await import("@/server/observability");
  await reportError(error, { path: request.path, method: request.method, routerKind: context.routerKind, routePath: context.routePath, routeType: context.routeType });
};

export async function register() {
  // Fail fast on bad production configuration at boot rather than on first request.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.APP_ENV === "production") {
    const { serverEnv } = await import("@/server/env");
    serverEnv();
  }
}
