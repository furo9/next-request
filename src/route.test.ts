import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const cookieStore = vi.hoisted(() => ({
  cookies: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => {
    cookieStore.cookies();
    return cookieStore;
  },
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => undefined }));

import { defineCookie } from "./cookies";
import { RequestError } from "./errors";
import { coerceArray } from "./input";
import { defineRoute } from "./route";

beforeEach(() => {
  cookieStore.get.mockReset();
  cookieStore.set.mockReset();
  cookieStore.cookies.mockReset();
});

describe("defineRoute", () => {
  it("parses repeated query values and supplies request metadata", async () => {
    const route = defineRoute({
      query: z.object({ tag: coerceArray(z.string()) }),
      response: (tags: string[], receivedAt: boolean, requestUrl: string) => ({
        status: 200,
        body: { tags, receivedAt, requestUrl },
      }),
      handler({ query, receivedAt, request, respond }) {
        return respond(query.tag, receivedAt instanceof Date, request.url);
      },
    });

    const response = await route(
      new NextRequest("https://example.test/api?tag=one&tag=two"),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      tags: ["one", "two"],
      receivedAt: true,
      requestUrl: "https://example.test/api?tag=one&tag=two",
    });
    expect(cookieStore.cookies).not.toHaveBeenCalled();
  });

  it("returns stable input, body-limit, and request errors", async () => {
    const limited = defineRoute({
      body: z.object({ value: z.string() }),
      contentTypes: ["application/json"],
      maxBodyBytes: 4,
      response: { status: 200, body: { ok: true } },
      handler({ respond }) {
        return respond();
      },
    });
    const failing = defineRoute({
      handler() {
        throw new RequestError(409, "conflict", "Conflict.");
      },
    });

    const oversized = await limited(
      new NextRequest("https://example.test/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ value: "large" }),
      }),
    );
    const invalid = await limited(
      new NextRequest("https://example.test/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    const conflict = await failing(new NextRequest("https://example.test/api"));
    const unsupported = await limited(
      new NextRequest("https://example.test/api", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: "test",
      }),
    );

    expect(oversized.status).toBe(413);
    expect(invalid.status).toBe(400);
    expect(conflict.status).toBe(409);
    expect(unsupported.status).toBe(415);
    await expect(conflict.json()).resolves.toEqual({
      error: { code: "conflict", message: "Conflict." },
    });
  });

  it("rejects invalid response and request-error statuses", async () => {
    expect(() => new RequestError(200, "invalid", "Invalid.")).toThrow(
      RangeError,
    );
    const route = defineRoute({
      response: { status: 700, body: null },
      handler({ respond }) {
        return respond();
      },
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await route(new NextRequest("https://example.test/api"));

    expect(response.status).toBe(500);
    error.mockRestore();
  });

  it("supports responses without bodies", async () => {
    const route = defineRoute({
      response: { status: 204 },
      handler({ respond }) {
        return respond();
      },
    });

    const response = await route(new NextRequest("https://example.test/api"));

    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
  });

  it("commits cookie mutations for typed errors and redirects", async () => {
    const session = defineCookie({
      name: "session",
      schema: z.string(),
      deserialize: (value) => value,
      serialize: (value) => value,
    });
    cookieStore.get.mockReturnValue({ value: "current" });
    const errorRoute = defineRoute({
      cookies: {
        session: { cookie: session, access: "read-write" },
      },
      errors: {
        denied: { status: 403, code: "denied", message: "Denied." },
      },
      handler({ cookies, errors }) {
        cookies.session.clear();
        throw errors.denied();
      },
    });
    const redirectRoute = defineRoute({
      cookies: {
        session: { cookie: session, access: "write" },
      },
      handler({ cookies, redirect }) {
        cookies.session.set("next");
        return redirect("/next", 303);
      },
    });

    expect(
      (await errorRoute(new NextRequest("https://example.test/api"))).status,
    ).toBe(403);
    expect(
      (await redirectRoute(new NextRequest("https://example.test/api"))).status,
    ).toBe(303);
    expect(cookieStore.set).toHaveBeenCalledTimes(2);
  });
});
