import { z } from "zod";

export class InvalidRequestError extends Error {}

export class PayloadTooLargeError extends Error {}

export class UnsupportedMediaTypeError extends Error {}

export type RequestContentType =
  | "application/json"
  | "application/x-www-form-urlencoded"
  | "multipart/form-data";

const DEFAULT_CONTENT_TYPES: readonly RequestContentType[] = [
  "application/json",
  "application/x-www-form-urlencoded",
  "multipart/form-data",
];

export async function parseSchema<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
) {
  const result = await schema.safeParseAsync(value);

  if (!result.success) {
    throw new InvalidRequestError();
  }

  return result.data;
}

export async function parseBody(
  request: Request,
  maxBodyBytes?: number,
  contentTypes: readonly RequestContentType[] = DEFAULT_CONTENT_TYPES,
) {
  const contentType =
    request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() ??
    "";
  if (!contentTypes.includes(contentType as RequestContentType)) {
    throw new UnsupportedMediaTypeError();
  }
  const body =
    maxBodyBytes === undefined
      ? undefined
      : await readBoundedBody(request, maxBodyBytes);

  if (contentType === "application/json") {
    try {
      return body
        ? (JSON.parse(new TextDecoder().decode(body)) as unknown)
        : ((await request.json()) as unknown);
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new InvalidRequestError();
      }

      throw error;
    }
  }

  if (
    contentType === "multipart/form-data" ||
    contentType === "application/x-www-form-urlencoded"
  ) {
    let formData: FormData;

    try {
      formData = await (body ? requestWithBody(request, body) : request).formData();
    } catch (error) {
      if (error instanceof TypeError) {
        throw new InvalidRequestError();
      }

      throw error;
    }

    return normalizeEntries(formData.entries());
  }

  throw new UnsupportedMediaTypeError();
}

export function normalizeEntries(
  entries: Iterable<[string, FormDataEntryValue | string]>,
) {
  const values = new Map<
    string,
    FormDataEntryValue | string | Array<FormDataEntryValue | string>
  >();

  for (const [name, value] of entries) {
    const current = values.get(name);
    if (current === undefined) {
      values.set(name, value);
    } else if (Array.isArray(current)) {
      current.push(value);
    } else {
      values.set(name, [current, value]);
    }
  }

  return Object.fromEntries(values);
}

export function coerceArray<Schema extends z.ZodType>(schema: Schema) {
  return z
    .union([schema, z.array(schema)])
    .transform((value) => (Array.isArray(value) ? value : [value]));
}

async function readBoundedBody(request: Request, maxBodyBytes: number) {
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 0) {
    throw new TypeError("maxBodyBytes must be a non-negative safe integer.");
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
    throw new PayloadTooLargeError();
  }

  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    byteLength += value.byteLength;
    if (byteLength > maxBodyBytes) {
      await reader.cancel();
      throw new PayloadTooLargeError();
    }
    chunks.push(value);
  }

  const body = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function requestWithBody(request: Request, body: Uint8Array) {
  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: body.buffer.slice(
      body.byteOffset,
      body.byteOffset + body.byteLength,
    ) as ArrayBuffer,
  });
}
