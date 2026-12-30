// @vitest-environment node
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";

import { cabecalhoVapid } from "./push";

describe("assinatura da notificação", () => {
  it("é um JWT que a chave pública confere", () => {
    const jwk = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });
    const publica = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, "base64url"), Buffer.from(jwk.y!, "base64url")]);
    const cabecalho = cabecalhoVapid("https://fcm.googleapis.com/fcm/send/abc", {
      publica: publica.toString("base64url"),
      privada: jwk.d!,
    });

    const [cabeca, corpo, assinatura] = /t=([^,]+),/.exec(cabecalho)![1].split(".");
    const chave = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y } });
    expect(
      verify("sha256", Buffer.from(`${cabeca}.${corpo}`), { key: chave, dsaEncoding: "ieee-p1363" }, Buffer.from(assinatura, "base64url")),
    ).toBe(true);
    expect(JSON.parse(Buffer.from(corpo, "base64url").toString()).aud).toBe("https://fcm.googleapis.com");
  });
});
