import type { Metadata } from "next";
import { Bell } from "lucide-react";

import { AtivarNotificacoes } from "@/components/notificacoes/ativar";
import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardDescription, CardHeader, CardHeading, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { excluirAviso, marcarComoLido } from "./actions";
import { NovoAviso } from "./dialogo";
import { PUBLICOS } from "./publicos";

export const metadata: Metadata = { title: "Avisos" };

const quando = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

export default async function Avisos() {
  const pessoa = await exigirPessoaLogada();
  const gestao = pessoa.isAdmin || pessoa.coordenaAlgumaArea;
  const supabase = await criarClienteDoServidor();
  const [avisos, lidos] = await Promise.all([
    supabase.from("avisos").select("id, titulo, texto, publico, criado_por, criado_em").order("criado_em", { ascending: false }).limit(50),
    supabase.from("avisos_lidos").select("aviso_id, conta_id"),
  ]);
  if (avisos.error || lidos.error) throw new Error("Não foi possível carregar os avisos.");

  return (
    <>
      <CabecalhoDaPagina titulo="Avisos" acao={gestao ? <NovoAviso /> : undefined} />
      <CorpoDaPagina>
        <AtivarNotificacoes />
        {avisos.data.length === 0 ? (
          <Card>
            <EstadoVazio icone={Bell} titulo="Nenhum aviso" />
          </Card>
        ) : (
          avisos.data.map((a) => {
            const leituras = lidos.data.filter((l) => l.aviso_id === a.id);
            // o mesmo recorte do número no sino
            const novo =
              (a.publico === "todos" || a.publico === "equipe") &&
              a.criado_por !== pessoa.id &&
              !leituras.some((l) => l.conta_id === pessoa.id);
            return (
              <Card key={a.id}>
                <CardHeader>
                  <CardHeading>
                    <CardTitle>{a.titulo}</CardTitle>
                    <CardDescription>
                      {[
                        novo ? "Novo" : null,
                        quando.format(new Date(a.criado_em)),
                        PUBLICOS[a.publico as keyof typeof PUBLICOS],
                        gestao ? `lido por ${leituras.length}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </CardDescription>
                  </CardHeading>
                  {gestao ? (
                    <Confirmacao
                      titulo={`Excluir "${a.titulo}"?`}
                      descricao="O aviso some para todo mundo."
                      rotuloConfirmar="Excluir"
                      perigoso
                      acao={excluirAviso}
                      campos={{ id: a.id }}
                    >
                      <Button variant="ghost" size="sm">Excluir</Button>
                    </Confirmacao>
                  ) : null}
                </CardHeader>
                <CardBody className="flex flex-col items-start gap-3">
                  <p className="text-sm whitespace-pre-line">{a.texto}</p>
                  {novo ? (
                    <form action={marcarComoLido}>
                      <input type="hidden" name="id" value={a.id} />
                      <Button type="submit" variant="outline" size="sm">Li este aviso</Button>
                    </form>
                  ) : null}
                </CardBody>
              </Card>
            );
          })
        )}
      </CorpoDaPagina>
    </>
  );
}
