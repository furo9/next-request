import { describe, expect, it } from "vitest";

import {
  createErrorFunctions,
  createRedirect,
  createRespond,
  executeHandler,
  isDefinedRedirect,
  isDefinedResponse,
} from "./request";

describe("request outcomes", () => {
  it("creates response and redirect tokens", () => {
    const response = createRespond((value: string) => ({ value }))("test");
    const redirect = createRedirect("/next", 303);

    expect(isDefinedResponse(response)).toBe(true);
    expect(response.value).toEqual({ value: "test" });
    expect(isDefinedRedirect(redirect)).toBe(true);
  });

  it("resolves explicitly thrown typed errors", async () => {
    const errors = createErrorFunctions(
      { missing: { code: "missing", message: "Missing." } },
      (error) => ({ error }),
    );
    const outcome = await executeHandler(() => {
      throw errors.missing();
    });

    expect(outcome).toEqual({
      type: "error",
      value: { error: { code: "missing", message: "Missing." } },
    });
  });
});
