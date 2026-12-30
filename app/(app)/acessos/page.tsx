import type { Metadata } from "next";
import Link from "next/link";
import { Inbox } from "lucide-react";
import { notFound } from "next/navigation";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardDescription, CardHeader, CardHeading, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { idadeEm } from "@/lib/cadastro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { alternarAcessoDoPortal, recusarPedido } from "./actions";
import { BotaoDeReenvio, FormularioDeAprovacao, FormularioDeResponsavel } from "./formularios";

export const metadata: Metadata = {
  title: "Acessos das famílias",
  description: "Pedidos de cadastro para aprovar e quem de fora da equipe tem acesso.",
};

export default async function Acessos() {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin && !pessoa.coordenaAlgumaArea) notFound();

  const supabase = await criarClienteDoServidor();
  const [pedidos, contas, criancas, convites, envios] = await Promise.all([
    supabase
      .from("pedidos_de_cadastro")
      .select("id, nome_completo, data_nascimento, email, responsavel_nome, responsavel_telefone")
      .eq("status", "pendente")
      .order("criado_em"),
    supabase
      .from("contas_portal")
      .select("id, nome, email, tipo, ativo, conta_criancas(criancas(nome_completo))")
      .order("nome"),
    supabase
      .from("criancas")
      .select("id, nome_completo, matricula, data_nascimento")
      .eq("ativo", true)
      .order("nome_completo"),
    supabase
      .from("convites_portal")
      .select("id, nome, email, expira_em")
      .is("aceito_em", null)
      .order("criado_em", { ascending: false }),
    supabase
      .from("envios_de_autorizacao")
      .select("id, crianca_id, responsavel_nome")
      .eq("status", "pendente")
      .order("enviado_em"),
  ]);

  const opcoes = (criancas.data ?? []).map((c) => ({
    id: c.id,
    rotulo: `${c.nome_completo} (matrícula ${c.matricula})`,
    nascimento: c.data_nascimento as string,
  }));

  return (
    <>
      <CabecalhoDaPagina
        titulo="Acessos das famílias"
        descricao="O responsável autoriza e a coordenação aprova. Sem a autorização, o cadastro não é criado."
      />

      <CorpoDaPagina>
        <section className="flex flex-col gap-3">
          <h2 className="text-md font-semibold tracking-tight">Pedidos para aprovar</h2>
          {(pedidos.data ?? []).length === 0 ? (
            <Card>
              <EstadoVazio
                icone={Inbox}
                titulo="Nenhum pedido esperando"
                descricao="Quando um adolescente se cadastrar pela página pública, o pedido aparece aqui."
              />
            </Card>
          ) : (
            (pedidos.data ?? []).map((p) => (
              <Card key={p.id}>
                <CardHeader>
                  <CardHeading>
                    <CardTitle>{p.nome_completo}</CardTitle>
                    <CardDescription>
                      {idadeEm(p.data_nascimento, new Date())} anos · {p.email} · responsável:{" "}
                      {p.responsavel_nome}, {p.responsavel_telefone}
                    </CardDescription>
                  </CardHeading>
                  <Confirmacao
                    titulo={`Recusar o pedido de ${p.nome_completo}?`}
                    descricao="Nada é criado. Um novo pedido pode ser enviado depois."
                    rotuloConfirmar="Recusar"
                    perigoso
                    acao={recusarPedido}
                    campos={{ pedido_id: p.id }}
                    mensagemDeSucesso="Pedido recusado."
                  >
                    <Button variant="ghost" size="sm">
                      Recusar
                    </Button>
                  </Confirmacao>
                </CardHeader>
                <CardBody>
                  <FormularioDeAprovacao
                    pedidoId={p.id}
                    responsavel={p.responsavel_nome}
                    parecidos={opcoes.filter((o) => o.nascimento === p.data_nascimento)}
                  />
                </CardBody>
              </Card>
            ))
          )}
        </section>

        {(envios.data ?? []).length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex-1">Autorizações de imagem para conferir</CardTitle>
            </CardHeader>
            <ul>
              {(envios.data ?? []).map((e) => (
                <li key={e.id} className="border-t border-line">
                  <Link href={`/criancas/${e.crianca_id}`} className="flex flex-col px-5 py-3">
                    <span className="text-sm font-semibold">
                      {(criancas.data ?? []).find((c) => c.id === e.crianca_id)?.nome_completo ?? "Cadastro inativo"}
                    </span>
                    <span className="text-xs text-ink-muted">Enviada por {e.responsavel_nome}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardHeading>
              <CardTitle>Dar acesso a um responsável</CardTitle>
              <CardDescription>Para quem é pequeno ou não tem celular: o responsável acompanha.</CardDescription>
            </CardHeading>
          </CardHeader>
          <CardBody>
            <FormularioDeResponsavel criancas={opcoes.map(({ id, rotulo }) => ({ id, rotulo }))} />
          </CardBody>
        </Card>

        {(convites.data ?? []).length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex-1">Links ainda não usados</CardTitle>
            </CardHeader>
            <ul>
              {(convites.data ?? []).map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{c.nome}</span>
                    <span className="text-xs text-ink-muted">{c.email}</span>
                  </span>
                  {new Date(c.expira_em) < new Date() ? <Badge variant="neutral">Vencido</Badge> : null}
                  <BotaoDeReenvio conviteId={c.id} />
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="flex-1">Quem tem acesso</CardTitle>
          </CardHeader>
          {(contas.data ?? []).length === 0 ? (
            <CardBody>
              <p className="text-sm text-ink-muted">Ninguém de fora da equipe criou acesso ainda.</p>
            </CardBody>
          ) : (
            <ul>
              {(contas.data ?? []).map((conta) => {
                // O cliente sem tipos gerados descreve a relação como lista.
                const vinculos = conta.conta_criancas as unknown as {
                  criancas: { nome_completo: string } | null;
                }[];
                const nomes = vinculos.map((v) => v.criancas?.nome_completo).filter(Boolean);
                return (
                  <li key={conta.id} className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold">{conta.nome}</span>
                      <span className="text-xs text-ink-muted">
                        {conta.email} · {nomes.join(", ")}
                      </span>
                    </span>
                    <Badge variant="neutral">{conta.tipo === "responsavel" ? "Responsável" : "Adolescente"}</Badge>
                    <form action={alternarAcessoDoPortal}>
                      <input type="hidden" name="conta_id" value={conta.id} />
                      <input type="hidden" name="ativar" value={conta.ativo ? "nao" : "sim"} />
                      <Button type="submit" variant="outline" size="sm">
                        {conta.ativo ? "Desativar" : "Reativar"}
                      </Button>
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </CorpoDaPagina>
    </>
  );
}
