export class FalseworkError extends Error {
  readonly exitCode: number;

  constructor(message: string, exitCode = 1) {
    super(message);
    this.name = "FalseworkError";
    this.exitCode = exitCode;
  }
}
