// Gera o par de chaves das notificações. Rode uma vez e cole cada valor nas
// variáveis de ambiente da hospedagem. A privada não vai para o repositório,
// para o chat nem para mensagem nenhuma.
import { generateKeyPairSync } from "node:crypto";

const { x, y, d } = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });
const bytes = (v) => Buffer.from(v, "base64url");

console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${Buffer.concat([Buffer.from([4]), bytes(x), bytes(y)]).toString("base64url")}`);
console.log(`VAPID_PRIVATE_KEY=${d}`);
