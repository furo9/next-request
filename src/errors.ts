export class RequestError<Code extends string = string> extends Error {
  constructor(
    readonly status: number,
    readonly code: Code,
    message: string,
  ) {
    if (!Number.isInteger(status) || status < 400 || status > 599) {
      throw new RangeError("RequestError status must be an integer from 400 to 599.");
    }
    super(message);
    this.name = "RequestError";
  }
}

export function requestErrorResponse(error: RequestError) {
  return Response.json(
    {
      error: {
        code: error.code,
        message: error.message,
      },
    },
    { status: error.status },
  );
}
