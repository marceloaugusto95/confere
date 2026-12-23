export type ErrorCode =
  | "forbidden"
  | "already_decided"
  | "sale_taken"
  | "invalid_request"
  | "not_found"
  | "full";

/** A rule of the reconciliation said no. Anything else that is thrown is a bug or an outage. */
export class DomainError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode) {
    super(code);
    this.name = "DomainError";
    this.code = code;
  }
}
