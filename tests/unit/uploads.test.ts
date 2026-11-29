import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { describeUploadFailure, UPLOAD_MESSAGES } from "@/lib/media/upload-errors";
import { __resetEnvCacheForTests } from "@/server/env";
import { storageDriver, UPLOADS_UNAVAILABLE } from "@/server/storage";

describe("upload failure messages", () => {
  it("explains storage being unavailable and server faults", () => {
    expect(describeUploadFailure({ step: "sign", status: 503, code: "SERVICE_UNAVAILABLE", message: UPLOADS_UNAVAILABLE })).toBe("Image uploads are temporarily unavailable.");
    expect(describeUploadFailure({ step: "sign", status: 503 })).toBe(UPLOAD_MESSAGES.unavailable);
    expect(describeUploadFailure({ step: "complete", status: 500, message: "Something went wrong." })).toBe(UPLOAD_MESSAGES.serverError);
  });
  it("passes through the server's own validation messages", () => {
    expect(describeUploadFailure({ step: "sign", status: 413, code: "PAYLOAD_TOO_LARGE", message: "That file is over 8 MB." })).toBe("That file is over 8 MB.");
    expect(describeUploadFailure({ step: "sign", status: 415, code: "UNSUPPORTED_MEDIA" })).toBe("Use a JPG, PNG or WebP image.");
    expect(describeUploadFailure({ step: "sign", status: 403, message: "Create a channel first." })).toBe("Create a channel first.");
    expect(describeUploadFailure({ step: "sign", status: 401 })).toBe(UPLOAD_MESSAGES.signedOut);
  });
  it("tells a CORS block from being offline", () => {
    expect(describeUploadFailure({ step: "put", status: 0, crossOrigin: true, online: true })).toBe("Upload blocked by storage settings (CORS).");
    expect(describeUploadFailure({ step: "put", status: 0, crossOrigin: true, online: false })).toBe(UPLOAD_MESSAGES.offline);
    expect(describeUploadFailure({ step: "put", status: 0, crossOrigin: false })).toBe(UPLOAD_MESSAGES.unreachable);
    expect(describeUploadFailure({ step: "put", status: 403 })).toMatch(/expired or was rejected/);
  });
});

describe("storage driver", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    Object.assign(process.env, { DATABASE_URL: "postgresql://x@localhost/x", BETTER_AUTH_SECRET: "x".repeat(40), BETTER_AUTH_URL: "http://localhost:3000", APP_ENV: "preview" });
    for (const k of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "VERCEL"]) delete process.env[k];
    __resetEnvCacheForTests();
  });
  afterEach(() => {
    process.env = { ...saved };
    __resetEnvCacheForTests();
  });

  it("uses local disk in dev and previews without R2", () => {
    expect(storageDriver()).toBe("local");
  });
  it("refuses local disk on Vercel and answers 503 instead", () => {
    process.env.VERCEL = "1";
    __resetEnvCacheForTests();
    expect(() => storageDriver()).toThrow(UPLOADS_UNAVAILABLE);
    try {
      storageDriver();
    } catch (e) {
      expect((e as { status?: number }).status).toBe(503);
    }
  });
  it("uses R2 when credentials are set", () => {
    Object.assign(process.env, { R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "key", R2_SECRET_ACCESS_KEY: "secret", VERCEL: "1" });
    __resetEnvCacheForTests();
    expect(storageDriver()).toBe("r2");
  });
});
