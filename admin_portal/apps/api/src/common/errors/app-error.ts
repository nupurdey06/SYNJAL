/** Operational error that is safe to show to API clients. */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly errorCode: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }

  static badRequest(message: string, errorCode = 'BAD_REQUEST') {
    return new AppError(400, errorCode, message);
  }
  static unauthorized(message = 'Authentication required', errorCode = 'UNAUTHORIZED') {
    return new AppError(401, errorCode, message);
  }
  static forbidden(message = 'You do not have access to this resource', errorCode = 'FORBIDDEN') {
    return new AppError(403, errorCode, message);
  }
  static notFound(message = 'Resource not found', errorCode = 'NOT_FOUND') {
    return new AppError(404, errorCode, message);
  }
  static conflict(message: string, errorCode = 'CONFLICT') {
    return new AppError(409, errorCode, message);
  }
}
