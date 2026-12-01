import type { ErrorRequestHandler } from 'express';
import type { ApiError, ApiErrorCode } from '@ghostmile/shared';

/** Throw from any handler; errorHandler turns it into an ApiError response. */
export class ApiFail extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let fail: ApiFail;
  if (err instanceof ApiFail) fail = err;
  else if (err?.code === 'LIMIT_FILE_SIZE') fail = new ApiFail(422, 'too_long', 'That recording is too large.');
  else if (err?.name === 'MulterError' || err?.type === 'entity.parse.failed') fail = new ApiFail(400, 'bad_request', 'That request could not be read.');
  else {
    console.error(err);
    fail = new ApiFail(500, 'upstream', 'Something went wrong on the server.');
  }
  const body: ApiError = { error: fail.message, code: fail.code };
  res.status(fail.status).json(body);
};
