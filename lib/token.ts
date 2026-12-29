import { createHash, randomBytes } from "node:crypto";

/** O valor em claro só vai no e-mail; no banco fica o hash. */
export function hashDoToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function novoToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashDoToken(token) };
}
