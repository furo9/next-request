# @furo9/next-request

Typed request utilities for Next.js App Router route handlers and Server
Actions. The package validates input with Zod, provides explicit typed response
and error outcomes, and binds validated cookies with read/write capabilities.

## Installation

```sh
pnpm add @furo9/next-request zod
```

Next.js 16 and Zod 4 are peer dependencies.

## Route handlers

```ts
import { defineRoute } from "@furo9/next-request";
import { z } from "zod";

export const POST = defineRoute({
  body: z.object({ name: z.string().min(1) }),
  contentTypes: ["application/json"],
  maxBodyBytes: 64 * 1024,
  response: (name: string) => ({
    status: 201,
    body: { name },
  }),
  handler({ body, respond }) {
    return respond(body.name);
  },
});
```

Routes can declare `body`, accepted `contentTypes`, `query`, `cookies`,
`response`, and `errors`.
Handlers also receive the `NextRequest` and a `receivedAt` timestamp. JSON,
form data, and URL-encoded bodies are supported.

## Server Actions

```ts
"use server";

import { defineAction } from "@furo9/next-request";
import { z } from "zod";

export const rename = defineAction({
  body: z.object({ name: z.string().min(1) }),
  response: (name: string) => ({ name }),
  handler({ body, respond }) {
    return respond(body.name);
  },
});
```

Actions accept typed values or `FormData`. Actions without a response
definition may complete without returning a value.

## Cookies

```ts
import { defineCookie } from "@furo9/next-request";
import { z } from "zod";

const session = defineCookie({
  name: "session",
  duration: { days: 30 },
  schema: z.object({ userId: z.string() }),
  deserialize: JSON.parse,
  serialize: JSON.stringify,
});

export const POST = defineRoute({
  cookies: {
    session: { cookie: session, access: "read-write", optional: true },
  },
  response: { status: 204 },
  handler({ cookies, respond }) {
    cookies.session.set({ userId: "user-1" });
    return respond();
  },
});
```

Cookie bindings can be `read`, `write`, or `read-write`. Missing required or
invalid readable cookies produce an invalid-request response. Mutations are
deferred until the handler has produced a response, typed error, or redirect.
Cookies default to `httpOnly`, `sameSite: "lax"`, `path: "/"`, and secure in
production.

## Errors

Declared errors are fully typed and are thrown from handlers:

```ts
const route = defineRoute({
  errors: {
    missing: { status: 404, code: "missing", message: "Not found." },
  },
  handler({ errors }) {
    throw errors.missing();
  },
});
```

`RequestError` is also exported for shared application services that need to
surface a dynamic HTTP status, code, and message through a route.
