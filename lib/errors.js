export class ApiError extends Error {
  constructor(message, code = 500) {
    super(message);
    this.code = code;
  }
}
