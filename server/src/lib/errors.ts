/** An error that maps cleanly to an HTTP status + JSON body. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const unauthorized = (msg = "Authentication required") =>
  new ApiError(401, "UNAUTHENTICATED", msg);
export const forbidden = (msg = "You do not have access to this resource") =>
  new ApiError(403, "FORBIDDEN", msg);
export const notFound = (msg = "Not found") => new ApiError(404, "NOT_FOUND", msg);
export const conflict = (msg: string, code = "CONFLICT") => new ApiError(409, code, msg);
export const gone = (msg: string, code = "GONE") => new ApiError(410, code, msg);
