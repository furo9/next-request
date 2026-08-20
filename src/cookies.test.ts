import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { createCookieContext, defineCookie } from "./cookies";

function cookieStore(value?: string) {
  return {
    get: vi.fn(() => (value === undefined ? undefined : { value })),
    set: vi.fn(),
  };
}

const session = defineCookie({
  name: "session",
  duration: { days: 1 },
  schema: z.object({ userId: z.string() }),
  deserialize: JSON.parse,
  serialize: (value) => JSON.stringify(value),
});

describe("request cookies", () => {
  it("provides validated values and commits the final mutation", async () => {
    const store = cookieStore('{"userId":"current"}');
    const context = await createCookieContext(
      { session: { cookie: session, access: "read-write" } } as const,
      store as never,
    );

    expect(context?.cookies.session.value).toEqual({ userId: "current" });
    context?.cookies.session.set({ userId: "next" });
    context?.cookies.session.clear();
    await context?.commit();

    expect(store.set).toHaveBeenCalledOnce();
    expect(store.set).toHaveBeenCalledWith(
      expect.objectContaining({ name: "session", value: "" }),
    );
  });

  it("accepts a missing optional cookie", async () => {
    const context = await createCookieContext(
      {
        session: {
          cookie: session,
          access: "read",
          optional: true,
        },
      } as const,
      cookieStore() as never,
    );

    expect(context?.cookies.session.value).toBeUndefined();
  });

  it("rejects missing required and malformed cookies", async () => {
    const bindings = {
      session: { cookie: session, access: "read" },
    } as const;

    await expect(
      createCookieContext(bindings, cookieStore() as never),
    ).resolves.toBeUndefined();
    await expect(
      createCookieContext(bindings, cookieStore("not-json") as never),
    ).resolves.toBeUndefined();
  });
});
