import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, CardHeading, CardTitle } from "@/components/ui/card";
import { urlDoArquivo } from "@/lib/arquivos";
import { SITUACOES_DE_IMAGEM, type SituacaoDeImagem } from "@/lib/imagem";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { FormularioDeImagem } from "./formulario";

export const metadata: Metadata = { title: "Uso de imagem" };

const dia = (iso: string) => iso.split("-").reverse().join("/");

export default async function AutorizacaoDaCrianca({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pessoa = await exigirPessoaLogada();
  const gestao = pessoa.isAdmin || pessoa.coordenaAlgumaArea;
  const supabase = await criarClienteDoServidor();

  const [crianca, situacoes, historico] = await Promise.all([
    supabase.from("criancas").select("id, nome_completo").eq("id", id).maybeSingle(),
    supabase.rpc("situacoes_de_imagem"),
    // Para quem não é da coordenação o banco devolve vazio.
    supabase
      .from("documentos_crianca")
      .select("id, situacao, responsavel_nome, data, valida_ate, arquivo, observacao")
      .eq("crianca_id", id)
      .order("registrado_em", { ascending: false }),
  ]);
  if (!crianca.data) notFound();

  const situacao =
    ((situacoes.data ?? []) as { crianca_id: string; situacao: SituacaoDeImagem }[]).find(
      (s) => s.crianca_id === id,
    )?.situacao ?? "sem_registro";

  return (
    <>
      <CabecalhoDaPagina
        titulo={crianca.data.nome_completo}
        voltar={{ href: "/autorizacoes", rotulo: "Uso de imagem" }}
        descricao="Autorização de uso de imagem"
      />
      <CorpoDaPagina>
        <Badge variant={SITUACOES_DE_IMAGEM[situacao].tom} ponto className="self-start">
          {SITUACOES_DE_IMAGEM[situacao].rotulo}
        </Badge>

        {gestao ? (
          <>
            <Card>
              <CardHeader>
                <CardHeading>
                  <CardTitle>Registrar</CardTitle>
                </CardHeading>
              </CardHeader>
              <CardBody>
                <FormularioDeImagem criancaId={id} />
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <CardHeading>
                  <CardTitle>Histórico</CardTitle>
                </CardHeading>
              </CardHeader>
              <CardBody>
                {(historico.data ?? []).length === 0 ? (
                  <p className="text-sm text-ink-muted">Nada registrado ainda.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-line text-sm">
                    {(historico.data ?? []).map((h) => (
                      <li key={h.id} className="flex flex-col gap-0.5 py-2">
                        <span className="font-semibold">
                          {dia(h.data)} · {SITUACOES_DE_IMAGEM[h.situacao as SituacaoDeImagem].rotulo}
                        </span>
                        <span className="text-ink-muted">
                          {[h.responsavel_nome, h.valida_ate ? `vale até ${dia(h.valida_ate)}` : null, h.observacao]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {h.arquivo ? (
                          <a
                            href={urlDoArquivo(h.arquivo)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-fit font-semibold text-brand-ink underline"
                          >
                            Abrir termo
                          </a>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          </>
        ) : (
          <p className="text-sm text-ink-muted">O termo e o registro ficam com a coordenação.</p>
        )}
      </CorpoDaPagina>
    </>
  );
}
