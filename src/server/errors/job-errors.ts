export class JobStopped extends Error {}

export class StageFailure extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export class ProviderRejected extends StageFailure {}
