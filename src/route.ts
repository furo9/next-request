import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import type { z } from "zod";

import { createRequestCookies } from "./cookies";
import { RequestError, requestErrorResponse } from "./errors";
import {
  InvalidRequestError,
  normalizeEntries,
  parseBody,
  parseSchema,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
} from "./input";
import * as request from "./request";
import type * as types from "./typings";

export function defineRoute<
  const Body extends z.ZodType | undefined = undefined,
  const Query extends z.ZodType | undefined = undefined,
  const Cookies extends types.CookieBindings | undefined = undefined,
  const Response extends
    | types.RouteResult
    | types.Factory<types.RouteResult>
    | undefined = undefined,
  const Errors extends types.RouteErrorDefinitions | undefined = undefined,
>(
  definition: types.RouteDefinition<Body, Query, Cookies, Response, Errors>,
): types.Route;
export function defineRoute(definition: types.RuntimeDefinition) {
  return async function routeHandler(incomingRequest: NextRequest) {
    const receivedAt = new Date();
    try {
      const rawBody = definition.body
        ? await parseBody(
            incomingRequest,
            definition.maxBodyBytes,
            definition.contentTypes,
          )
        : undefined;
      const rawQuery = definition.query
        ? normalizeEntries(incomingRequest.nextUrl.searchParams)
        : undefined;
      const [parsedBody, parsedQuery] = await Promise.all([
        definition.body ? parseSchema(definition.body, rawBody) : {},
        definition.query ? parseSchema(definition.query, rawQuery) : {},
      ]);
      const cookieContext = await createRequestCookies(definition.cookies);

      if (!cookieContext) {
        return Response.json(request.invalidRequest, { status: 400 });
      }

      const context = {
        body: parsedBody,
        query: parsedQuery,
        cookies: cookieContext.cookies,
        receivedAt,
        request: incomingRequest,
        respond: request.createRespond(definition.response),
        errors: request.createErrorFunctions(definition.errors, (error) => {
          const { status, ...body } = error as types.RouteErrorDefinition;
          return { status, body: { error: body } };
        }),
        redirect: (location: string | URL, status = 307) =>
          request.createRedirect(location, status),
      };
      const outcome = await request.executeHandler(() =>
        definition.handler(context as never),
      );
      await cookieContext.commit();

      if (outcome.type === "error") {
        return toResponse(outcome.value as types.RouteResult);
      }
      if (request.isDefinedRedirect(outcome.value)) {
        return Response.redirect(
          new URL(outcome.value.location, incomingRequest.url),
          outcome.value.status,
        );
      }
      if (request.isDefinedResponse(outcome.value)) {
        return toResponse(outcome.value.value as types.RouteResult);
      }

      throw new Error("Route handlers must return respond() or redirect().");
    } catch (error) {
      if (error instanceof InvalidRequestError) {
        return Response.json(request.invalidRequest, { status: 400 });
      }
      if (error instanceof PayloadTooLargeError) {
        return Response.json(request.payloadTooLarge, { status: 413 });
      }
      if (error instanceof UnsupportedMediaTypeError) {
        return Response.json(request.unsupportedMediaType, { status: 415 });
      }
      if (error instanceof RequestError) return requestErrorResponse(error);

      unstable_rethrow(error);
      console.error("Unhandled route handler error:", error);
      return Response.json(request.internalError, { status: 500 });
    }
  };
}

function toResponse(result: types.RouteResult | undefined) {
  if (!result) {
    throw new Error(
      "Route handlers must define a response before calling respond().",
    );
  }
  if (!Number.isInteger(result.status) || result.status < 200 || result.status > 599) {
    throw new RangeError("Response status must be an integer from 200 to 599.");
  }

  if ([204, 205, 304].includes(result.status) || result.body === undefined) {
    return new Response(null, {
      status: result.status,
      headers: result.headers,
    });
  }

  return Response.json(result.body, { status: result.status, headers: result.headers });
}
