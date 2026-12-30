import type { Metadata } from "next";
import { Pencil, Plus, Users } from "lucide-react";
import { notFound } from "next/navigation";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaDeResumo, Indicador } from "@/components/ui/indicador";
import { LinhaTexto, Lista } from "@/components/ui/lista";
import { dataCurta, formatarValor, hojeEmSaoPaulo } from "@/lib/financeiro";
import { SITUACOES_DE_IMAGEM } from "@/lib/imagem";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { apagarItem, retirarCrianca } from "../actions";
import { DialogoDeAcampamento, DialogoDeAutorizacao, DialogoDeInclusao, DialogoDeItem } from "../dialogos";
import { Marca } from "../marca";

export const metadata: Metadata = { title: "Acampamento" };

type Situacao = "sem_registro" | "enviada" | "autorizada" | "recusada" | "revogada";

export default async function Acampamento({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pessoa = await exigirPessoaLogada();
  const gestao = pessoa.isAdmin || pessoa.coordenaAlgumaArea;
  const supabase = await criarClienteDoServidor();

  const { data: a } = await supabase.from("acampamentos").select("*").eq("id", id).maybeSingle();
  if (!a) notFound();

  const [participantes, situacoes, itens, documentos, ativas] = await Promise.all([
    supabase
      .from("acampamento_participantes")
      .select("crianca_id, criancas(nome_completo, tem_problema_saude, observacao_saude)")
      .eq("acampamento_id", id),
    supabase.rpc("situacoes_de_acampamento", { p_acampamento: id }),
    supabase
      .from("acampamento_itens")
      .select("id, rotulo, acampamento_marcas(crianca_id)")
      .eq("acampamento_id", id)
      .order("criado_em"),
    // o banco só entrega à coordenação
    supabase
      .from("documentos_crianca")
      .select("id, crianca_id, situacao, responsavel_nome, data, arquivo, observacao")
      .eq("acampamento_id", id)
      .order("registrado_em", { ascending: false }),
    gestao
      ? supabase.from("criancas").select("id, nome_completo").eq("ativo", true).order("nome_completo")
      : Promise.resolve({ data: [] as { id: string; nome_completo: string }[] }),
  ]);
  if (participantes.error || situacoes.error || itens.error) {
    throw new Error("Não foi possível carregar o acampamento.");
  }

  type Participante = {
    crianca_id: string;
    criancas: { nome_completo: string; tem_problema_saude: boolean; observacao_saude: string | null };
  };
  const lista = (participantes.data as unknown as Participante[]).sort((x, y) =>
    x.criancas.nome_completo.localeCompare(y.criancas.nome_completo, "pt-BR"),
  );
  const situacaoDe = new Map(
    ((situacoes.data ?? []) as { crianca_id: string; situacao: Situacao }[]).map((s) => [s.crianca_id, s.situacao]),
  );
  const autorizadas = lista.filter((p) => situacaoDe.get(p.crianca_id) === "autorizada").length;
  const jaNaLista = new Set(lista.map((p) => p.crianca_id));
  const hoje = hojeEmSaoPaulo();

  return (
    <>
      <CabecalhoDaPagina
        titulo={a.nome}
        voltar={{ href: "/acampamentos", rotulo: "Acampamentos" }}
        descricao={[`${dataCurta(a.inicio)} a ${dataCurta(a.fim)}`, a.local, a.custo === null ? null : `${formatarValor(a.custo)} por criança`, a.observacao]
          .filter(Boolean)
          .join(" · ")}
        acao={
          gestao ? (
            <DialogoDeAcampamento
              valores={{
                id: a.id,
                nome: a.nome,
                local: a.local ?? "",
                inicio: a.inicio,
                fim: a.fim,
                vagas: a.vagas === null ? "" : String(a.vagas),
                custo: a.custo === null ? "" : (a.custo / 100).toFixed(2).replace(".", ","),
                observacao: a.observacao ?? "",
              }}
              gatilho={
                <Button variant="outline">
                  <Pencil aria-hidden /> Editar
                </Button>
              }
            />
          ) : undefined
        }
      />
      <CorpoDaPagina>
        <FaixaDeResumo>
          <Indicador rotulo="Na lista" valor={String(lista.length)} detalhe={a.vagas ? `de ${a.vagas} vagas` : undefined} />
          <Indicador rotulo="Autorizadas" valor={String(autorizadas)} />
          <Indicador rotulo="Sem autorização" valor={String(lista.length - autorizadas)} detalhe="não podem ir" />
        </FaixaDeResumo>

        <Card>
          <CardHeader>
            <CardTitle>Quem vai</CardTitle>
            {gestao ? (
              <DialogoDeInclusao
                acampamentoId={id}
                criancas={(ativas.data ?? []).filter((c) => !jaNaLista.has(c.id)).map((c) => ({ id: c.id, nome: c.nome_completo }))}
                gatilho={
                  <Button size="sm">
                    <Plus aria-hidden /> Incluir
                  </Button>
                }
              />
            ) : null}
          </CardHeader>
          {lista.length === 0 ? (
            <EstadoVazio compacto icone={Users} titulo="Ninguém na lista ainda" />
          ) : (
            <Lista className="border-t border-line">
              {lista.map((p) => {
                const situacao = situacaoDe.get(p.crianca_id) ?? "sem_registro";
                const nome = p.criancas.nome_completo;
                return (
                  <li key={p.crianca_id} className="flex flex-col gap-2 px-5 py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-3">
                      <LinhaTexto
                        // sem largura mínima o nome encolhe até sumir ao lado dos botões
                        className="min-w-48"
                        principal={nome}
                        secundario={p.criancas.tem_problema_saude ? `Saúde: ${p.criancas.observacao_saude ?? "ver cadastro"}` : undefined}
                      />
                      <Badge variant={SITUACOES_DE_IMAGEM[situacao].tom} ponto>
                        {SITUACOES_DE_IMAGEM[situacao].rotulo}
                      </Badge>
                      {gestao ? (
                        <>
                          <DialogoDeAutorizacao
                            acampamentoId={id}
                            criancaId={p.crianca_id}
                            nome={nome}
                            hoje={hoje}
                            historico={(documentos.data ?? [])
                              .filter((d) => d.crianca_id === p.crianca_id)
                              .map((d) => ({
                                id: d.id,
                                rotulo: `${dataCurta(d.data)} · ${SITUACOES_DE_IMAGEM[d.situacao as Situacao].rotulo}`,
                                detalhe: [d.responsavel_nome, d.observacao].filter(Boolean).join(" · "),
                                arquivo: d.arquivo,
                              }))}
                            gatilho={
                              <Button variant="outline" size="sm">
                                Autorização
                              </Button>
                            }
                          />
                          <Confirmacao
                            titulo={`Retirar ${nome} da lista?`}
                            descricao="A autorização já registrada continua guardada."
                            rotuloConfirmar="Retirar"
                            perigoso
                            acao={retirarCrianca}
                            campos={{ acampamento_id: id, crianca_id: p.crianca_id }}
                          >
                            <Button variant="ghost" size="sm">
                              Retirar
                            </Button>
                          </Confirmacao>
                        </>
                      ) : null}
                    </div>
                    {(itens.data ?? []).length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {(itens.data ?? []).map((item) => (
                          <Marca
                            key={item.id}
                            itemId={item.id}
                            criancaId={p.crianca_id}
                            rotulo={item.rotulo}
                            marcado={item.acampamento_marcas.some((m) => m.crianca_id === p.crianca_id)}
                          />
                        ))}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </Lista>
          )}
        </Card>

        {gestao ? (
          <Card>
            <CardHeader>
              <CardTitle>Itens de conferência</CardTitle>
              <DialogoDeItem
                acampamentoId={id}
                gatilho={
                  <Button size="sm">
                    <Plus aria-hidden /> Item
                  </Button>
                }
              />
            </CardHeader>
            <Lista className="border-t border-line">
              {(itens.data ?? []).map((item) => (
                <li key={item.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <LinhaTexto principal={item.rotulo} secundario={`${item.acampamento_marcas.filter((m) => jaNaLista.has(m.crianca_id)).length} de ${lista.length} conferidos`} />
                  <Confirmacao
                    titulo={`Apagar “${item.rotulo}”?`}
                    descricao="As marcas deste item somem junto."
                    rotuloConfirmar="Apagar"
                    perigoso
                    acao={apagarItem}
                    campos={{ id: item.id }}
                  >
                    <Button variant="ghost" size="sm">
                      Apagar
                    </Button>
                  </Confirmacao>
                </li>
              ))}
            </Lista>
          </Card>
        ) : null}
      </CorpoDaPagina>
    </>
  );
}
