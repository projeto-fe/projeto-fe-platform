import { after } from "next/server";

import { cabecalhoVapid } from "@/lib/push";
import { criarClienteAdministrativo } from "@/lib/supabase/server";

type Destinos = "push_destinos_do_aviso" | "push_destinos_do_pedido" | "push_destinos_da_decisao" | "push_destinos_do_envio" | "push_destinos_da_autorizacao";

/**
 * Avisa os aparelhos depois que a resposta já saiu. Nunca derruba quem chamou:
 * sem chaves, sem migração ou sem rede, a notificação só não vai.
 */
export function notificar(funcao: Destinos, args: Record<string, string>) {
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privada = process.env.VAPID_PRIVATE_KEY;
  if (!publica || !privada) return;

  after(async () => {
    try {
      const admin = criarClienteAdministrativo();
      const { data, error } = await admin.rpc(funcao, args);
      if (error) return console.error("push: não foi possível listar os aparelhos", error.code);

      const vencidos: string[] = [];
      const destinos = (data as { endpoint: string }[]).map((d) => d.endpoint);
      for (let i = 0; i < destinos.length; i += 20) {
        await Promise.allSettled(
          destinos.slice(i, i + 20).map(async (endpoint) => {
            const resposta = await fetch(endpoint, {
              method: "POST",
              // o endereço vem do navegador: não seguir para outro lugar
              redirect: "manual",
              signal: AbortSignal.timeout(5000),
              headers: {
                TTL: "86400",
                Authorization: cabecalhoVapid(endpoint, { publica, privada }),
              },
            });
            if (resposta.status === 404 || resposta.status === 410) vencidos.push(endpoint);
          }),
        );
      }
      if (vencidos.length) await admin.from("push_assinaturas").delete().in("endpoint", vencidos);
    } catch {
      console.error("push: falhou o envio");
    }
  });
}
