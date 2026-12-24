export { errorForLog } from '../util/log-text.ts'; // the console's form: no message

/** An error's name, message, stack and cause as plain data (the learn result carries it on a failed embedding). */
export function errorDetails(error: unknown): {
  name: string;
  message: string;
  stack?: string;
  cause?: unknown;
} {
  if (error instanceof Error) {
    return {
      name: error.name || 'Error',
      message: error.message,
      ...(error.stack && { stack: error.stack }),
      ...('cause' in error && error.cause !== undefined && { cause: String(error.cause) }),
    };
  }
  return {
    name: 'NonError',
    message: String(error),
  };
}
