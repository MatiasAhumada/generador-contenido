export interface EditorActions {
  endpoint: string;
  busy: boolean;
  saving?: string;
  feedback?: { path: string; error?: string; notice?: string };
  save: (path: string, fields: object, message?: string, feedbackKey?: string) => Promise<boolean>;
  run: (path: string, fields?: object) => Promise<void>;
}
