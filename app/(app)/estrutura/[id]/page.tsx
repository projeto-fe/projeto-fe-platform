import type { Metadata } from "next";
import { X } from "lucide-react";
import { notFound } from "next/navigation";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { Iniciais } from "@/components/ui/iniciais";
import { encontrarNo, carregarEstrutura, listarAreasPrincipais, type NoDaEstrutura } from "@/lib/estrutura";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { AcoesDoNo } from "../acoes-do-no";
import { desvincularPessoa } from "../actions";
import { GradeDeCartoes } from "../cartoes";
import { NovoNoDialogo, VincularDialogo } from "../dialogos";
import { ABAS_DA_ATIVIDADE, PaginaDaAtividade } from "./atividade";
import { EquipeSomenteLeitura } from "./equipe";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const raizes = await carregarEstrutura();
  const achado = encontrarNo(raizes, id);
  return { title: achado?.no.nome ?? "Estrutura" };
}

export default async function DetalheDoNo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string }>;
}) {
  const [{ id }, { aba: abaPedida }] = await Promise.all([params, searchParams]);
  const pessoa = await exigirPessoaLogada();
  const podeEditar = pessoa.isAdmin;

  const raizes = await carregarEstrutura();
  const achado = encontrarNo(raizes, id);
  if (!achado) notFound();
  const { no, caminho } = achado;

  const areas = listarAreasPrincipais(raizes);
  const supabase = await criarClienteDoServidor();
  const equipe = await supabase.from("perfis").select("id, nome").eq("ativo", true).order("nome");

  const pai = caminho[caminho.length - 1];
  // Vínculo na própria atividade ou em qualquer área acima, como faz o banco.
  const vinculos = [no, ...caminho].flatMap((n) => n.membros).filter((m) => m.usuario_id === pessoa.id);

  return (
    <>
      <CabecalhoDaPagina
        titulo={no.nome}
        voltar={pai ? { href: `/estrutura/${pai.id}`, rotulo: pai.nome } : { href: "/estrutura", rotulo: "Estrutura" }}
        descricao={
          <span className="flex items-center gap-2">
            {caminho.length > 0 ? `${caminho.map((c) => c.nome).join(" / ")} / ` : ""}
            {no.tipo === "area" ? "Área" : "Atividade"}
            {!no.ativo ? <Badge variant="neutral">Desativada</Badge> : null}
          </span>
        }
        acao={
          podeEditar ? (
            <AcoesDoNo
              no={{
                id: no.id,
                nome: no.nome,
                tipo: no.tipo,
                parent_id: no.parent_id,
                descricao_horario: no.descricao_horario,
                ativo: no.ativo,
                temFilhosOuHistorico: no.tipo === "area" ? no.filhos.length > 0 : no.temHistoricoDePresenca,
              }}
              areas={areas}
            />
          ) : undefined
        }
      />

      <CorpoDaPagina>
        {no.tipo === "atividade" ? (
          <PaginaDaAtividade
            no={no}
            aba={ABAS_DA_ATIVIDADE.find((a) => a === abaPedida) ?? "geral"}
            pessoas={equipe.data ?? []}
            podeEditar={podeEditar}
            podeRegistrarExcecao={podeEditar || vinculos.some((v) => v.papel === "coordenador")}
            podeVerPresenca={podeEditar || vinculos.length > 0}
          />
        ) : (
          <PaginaDaArea no={no} areas={areas} pessoas={equipe.data ?? []} podeEditar={podeEditar} />
        )}
      </CorpoDaPagina>
    </>
  );
}

function PaginaDaArea({
  no,
  areas,
  pessoas,
  podeEditar,
}: {
  no: NoDaEstrutura;
  areas: { id: string; nome: string }[];
  pessoas: { id: string; nome: string }[];
  podeEditar: boolean;
}) {
  const atividades = no.filhos.filter((f) => f.tipo === "atividade");
  const subareasAntigas = no.filhos.filter((f) => f.tipo === "area");

  return (
    <>
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-md font-semibold tracking-tight">Atividades</h2>
          {podeEditar && !no.parent_id ? (
            <NovoNoDialogo
              areas={areas}
              tipoInicial="atividade"
              areaInicial={no.id}
              gatilho={<Button variant="outline" size="sm">Nova atividade</Button>}
            />
          ) : null}
        </div>
        {atividades.length > 0 ? (
          <GradeDeCartoes nos={atividades} />
        ) : (
          <p className="text-sm text-ink-muted">Nenhuma atividade nesta área.</p>
        )}
      </section>

      {/* Só aparece para o que foi criado antes de a estrutura ter dois níveis. */}
      {subareasAntigas.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-md font-semibold tracking-tight">Subáreas antigas</h2>
          <GradeDeCartoes nos={subareasAntigas} />
        </section>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex-1">Equipe da área</CardTitle>
          {podeEditar ? <VincularDialogo areaId={no.id} areaNome={no.nome} pessoas={pessoas} /> : null}
        </CardHeader>
        {!podeEditar ? (
          <EquipeSomenteLeitura membros={no.membros} />
        ) : no.membros.length > 0 ? (
                <ul className="flex flex-wrap gap-2 px-5 pb-5">
                  {no.membros.map((m) => (
                    <li
                      key={m.usuario_id}
                      className="inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-surface py-1 pr-1.5 pl-1"
                    >
                      <Iniciais nome={m.nome} tamanho="sm" tom={m.papel === "coordenador" ? "marca" : "neutro"} />
                      <span className="truncate text-sm font-semibold">{m.nome}</span>
                      <Badge variant={m.papel === "coordenador" ? "positive" : "neutral"}>
                        {m.papel === "coordenador" ? "Coordenação" : "Voluntário"}
                      </Badge>
                      {podeEditar ? (
                        <Confirmacao
                          titulo={`Remover ${m.nome} de ${no.nome}?`}
                          descricao="A pessoa continua com acesso ao portal, só deixa de ter papel nesta área."
                          rotuloConfirmar="Remover vínculo"
                          perigoso
                          acao={desvincularPessoa}
                          campos={{ usuario_id: m.usuario_id, area_id: no.id }}
                          mensagemDeSucesso="Vínculo removido."
                        >
                          <Button variant="ghost" size="icon-sm" className="size-6 rounded-full text-ink-subtle hover:bg-negative-soft hover:text-negative-strong" aria-label={`Remover ${m.nome}`}>
                            <X className="size-3.5" aria-hidden />
                          </Button>
                        </Confirmacao>
                      ) : null}
                    </li>
                  ))}
                </ul>
        ) : (
          <p className="px-5 pb-5 text-sm text-ink-muted">Ninguém vinculado ainda.</p>
        )}
      </Card>
    </>
  );
}
