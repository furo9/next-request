import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const cookieStore = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => undefined }));

import { defineAction } from "./action";
import { defineCookie } from "./cookies";

beforeEach(() => {
  cookieStore.get.mockReset();
  cookieStore.set.mockReset();
});

describe("defineAction", () => {
  it("parses FormData and returns a typed response", async () => {
    const action = defineAction({
      body: z.object({ name: z.string() }),
      response: (name: string, receivedAt: boolean) => ({ name, receivedAt }),
      handler({ body, receivedAt, respond }) {
        return respond(body.name, receivedAt instanceof Date);
      },
    });
    const form = new FormData();
    form.set("name", "test");

    await expect(action(form)).resolves.toEqual({
      name: "test",
      receivedAt: true,
    });
  });

  it("commits cookie mutations after implicit completion", async () => {
    const session = defineCookie({
      name: "session",
      schema: z.string(),
      deserialize: (value) => value,
      serialize: (value) => value,
    });
    const action = defineAction({
      cookies: { session: { cookie: session, access: "write" } },
      handler({ cookies }) {
        cookies.session.set("next");
      },
    });

    await expect(action()).resolves.toBeUndefined();
    expect(cookieStore.set).toHaveBeenCalledWith(
      expect.objectContaining({ name: "session", value: "next" }),
    );
  });
});
