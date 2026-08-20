import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  coerceArray,
  InvalidRequestError,
  normalizeEntries,
  parseBody,
  parseSchema,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
} from "./input";

describe("request input", () => {
  it("parses JSON and validates schemas", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ name: "test" }),
    });

    await expect(parseBody(request)).resolves.toEqual({ name: "test" });
    await expect(
      parseSchema(z.object({ name: z.string() }), { name: "test" }),
    ).resolves.toEqual({ name: "test" });
  });

  it("rejects invalid media types and schemas", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "test",
    });

    await expect(parseBody(request)).rejects.toBeInstanceOf(
      UnsupportedMediaTypeError,
    );
    await expect(parseSchema(z.string(), 1)).rejects.toBeInstanceOf(
      InvalidRequestError,
    );
  });

  it("matches media types exactly", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      headers: { "content-type": "application/jsonp" },
      body: "{}",
    });

    await expect(parseBody(request)).rejects.toBeInstanceOf(
      UnsupportedMediaTypeError,
    );
  });

  it("rejects disallowed media types before reading the body", async () => {
    const request = new Request("https://example.test", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "value=" + "x".repeat(100),
    });

    await expect(
      parseBody(request, 4, ["application/json"]),
    ).rejects.toBeInstanceOf(UnsupportedMediaTypeError);
  });

  it("enforces body limits from headers and actual bytes", async () => {
    const declared = new Request("https://example.test", {
      method: "POST",
      headers: {
        "content-length": "100",
        "content-type": "application/json",
      },
      body: "{}",
    });
    const measured = new Request("https://example.test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ value: "large" }),
    });

    await expect(parseBody(declared, 10)).rejects.toBeInstanceOf(
      PayloadTooLargeError,
    );
    await expect(parseBody(measured, 4)).rejects.toBeInstanceOf(
      PayloadTooLargeError,
    );
  });

  it("preserves repeated entries for array coercion", () => {
    const value = normalizeEntries([
      ["tag", "one"],
      ["tag", "two"],
    ]);
    const schema = z.object({ tag: coerceArray(z.string()) });

    expect(schema.parse(value)).toEqual({ tag: ["one", "two"] });
    expect(schema.parse({ tag: "one" })).toEqual({ tag: ["one"] });
  });
});
