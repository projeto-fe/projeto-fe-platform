/**
 * Web Push sem conteúdo (RFC 8030 e 8292): só a assinatura VAPID, sem
 * criptografia de mensagem e sem biblioteca. O texto que aparece no aparelho
 * está em public/sw.js.
 */

import { createPrivateKey, sign } from "node:crypto";

export type ChavesDePush = { publica: string; privada: string };

const emBase64 = (objeto: object) => Buffer.from(JSON.stringify(objeto)).toString("base64url");

export function cabecalhoVapid(endpoint: string, chaves: ChavesDePush, agora = Date.now()) {
  const ponto = Buffer.from(chaves.publica, "base64url");
  const chave = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      x: ponto.subarray(1, 33).toString("base64url"),
      y: ponto.subarray(33, 65).toString("base64url"),
      d: chaves.privada,
    },
  });
  const corpo = `${emBase64({ typ: "JWT", alg: "ES256" })}.${emBase64({
    aud: new URL(endpoint).origin,
    exp: Math.floor(agora / 1000) + 12 * 60 * 60,
    sub: "https://github.com/projeto-fe/projeto-fe-platform",
  })}`;
  const assinatura = sign("sha256", Buffer.from(corpo), { key: chave, dsaEncoding: "ieee-p1363" });
  return `vapid t=${corpo}.${assinatura.toString("base64url")}, k=${chaves.publica}`;
}
