export class JobStopped extends Error {}

export class StageFailure extends Error {
  constructor(readonly code: string, message: string, options?: ErrorOptions) {
    super(message, options);
  }
}

export class ProviderRejected extends StageFailure {}

// Built exclusively from validated clip capability/status metadata, never raw provider responses.
export class EditorialClipFailure extends StageFailure {}
