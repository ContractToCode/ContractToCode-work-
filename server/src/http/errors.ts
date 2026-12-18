import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import type { ZodType } from 'zod';

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string> | undefined;
  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const notFound = (what = 'That item'): HttpError =>
  new HttpError(404, 'NOT_FOUND', `${what} was not found.`);
export const forbidden = (): HttpError =>
  new HttpError(403, 'FORBIDDEN', 'You don’t have permission to do that.');

/** Parse and validate input; throws a 400 with per-field messages. */
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  const first = Object.values(fields)[0] ?? 'Check the form and try again.';
  throw new HttpError(400, 'VALIDATION', first, fields);
}

export const apiNotFound: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, 'NOT_FOUND', 'No such API route.'));
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, fields: err.fields } });
    return;
  }
  if (err instanceof mongoose.Error.VersionError) {
    const message = 'Someone else changed this at the same moment. Check the latest version and try again.';
    res.status(409).json({ error: { code: 'CHANGED', message } });
    return;
  }
  // Body parser errors (bad JSON, too large)
  const status = typeof err?.status === 'number' ? err.status : 500;
  if (status >= 400 && status < 500) {
    res.status(status).json({ error: { code: 'BAD_REQUEST', message: 'The request could not be read.' } });
    return;
  }
  console.error(err);
  res
    .status(500)
    .json({ error: { code: 'SERVER', message: 'Something went wrong on our side. Try again.' } });
};
