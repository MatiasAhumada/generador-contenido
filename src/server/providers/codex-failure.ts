import { StageFailure } from "@/server/errors/job-errors";

export function codexFailure(stdout: string, stderr: string, exitCode: number | null): StageFailure {
  const text = `${stderr}\n${stdout}`;
  let code = "CODEX_FAILED";
  if (/invalid_json_schema|invalid schema|schema.{0,100}(not permitted|not supported)|unsupported.{0,30}schema/i.test(text)) code = "CODEX_SCHEMA_REJECTED";
  else if (/usage limit|quota|rate.limit|límite de uso|cuota/i.test(text)) code = "CODEX_QUOTA";
  else if (/unauthorized|authentication|token.{0,30}(expired|invalid)|please.{0,20}(log|sign).?in|not.logged.in/i.test(text)) code = "CODEX_LOGIN_REQUIRED";
  else if (/model_not_found|model.{0,100}(not supported|does not exist|not available|unsupported)/i.test(text)) code = "CODEX_MODEL_UNAVAILABLE";
  else if (/unexpected argument|unrecognized (option|argument)|error parsing|invalid.{0,20}config|unknown feature/i.test(text)) code = "CODEX_CONFIGURATION";
  let reason = code;
  if (code === "CODEX_SCHEMA_REJECTED") {
    if (/required.{0,160}(missing|every key|supplied|array)|missing.{0,60}guion_huella/i.test(text)) reason = "SCHEMA_REQUIRED_PROPERTIES";
    else if (/'default'.{0,60}(not permitted|not supported)/i.test(text)) reason = "SCHEMA_DEFAULT_UNSUPPORTED";
    else if (/format.{0,100}uri.{0,80}(not permitted|not supported|invalid)|uri.{0,50}not.{0,20}(valid|supported)/i.test(text)) reason = "SCHEMA_URI_UNSUPPORTED";
  }
  return new StageFailure(code, "Codex no pudo completar la solicitud.", { cause: { code: reason, exitCode } });
}
