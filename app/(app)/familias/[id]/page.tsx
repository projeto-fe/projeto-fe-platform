import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { idadeEm } from "@/lib/cadastro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { excluirAjuda, excluirFamilia, retirarCrianca, retirarMembro } from "../actions";
import { ListaDeCompras, type Compra } from "../compras";
import { DialogoDeAjuda, DialogoDeCompra, DialogoDeCriancas, DialogoDeFamilia, DialogoDeMembro } from "../dialogos";

export const metadata: Metadata = { title: "Família" };

export default async function Familia({ params }: { params: Promise<{ id: string }> }) {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin && !pessoa.coordenaAlgumaArea) notFound();

  const { id } = await params;
  const supabase = await criarClienteDoServidor();
  const [familia, vinculos, membros, saldo, compras, produtos, todas, ajudas] = await Promise.all([
    supabase.from("familias").select("id, nome, observacao").eq("id", id).maybeSingle(),
    supabase.from("familia_criancas").select("familia_id, crianca_id"),
    supabase.from("familia_membros").select("id, nome, parentesco, data_nascimento, telefone").eq("familia_id", id).order("nome"),
    supabase.from("saldos_das_familias").select("saldo").eq("familia_id", id).maybeSingle(),
    supabase.from("compras").select("id, total, registrado_em, itens:compra_itens(nome, quantidade)").eq("familia_id", id).order("registrado_em", { ascending: false }),
    supabase.from("produtos").select("id, nome, preco, estoque").eq("ativo", true).gt("estoque", 0).order("nome"),
    supabase.from("criancas").select("id, nome_completo, data_nascimento, ativo").order("nome_completo"),
    supabase.from("familia_ajudas").select("id, descricao, data, moedas").eq("familia_id", id).order("data", { ascending: false }),
  ]);
  if (!familia.data) notFound();

  const comFamilia = new Set((vinculos.data ?? []).map((v) => v.crianca_id));
  const daqui = new Set((vinculos.data ?? []).filter((v) => v.familia_id === id).map((v) => v.crianca_id));
  const criancas = (todas.data ?? []).filter((c) => daqui.has(c.id));
  const livres = (todas.data ?? []).filter((c) => c.ativo && !comFamilia.has(c.id));
  const hoje = new Date();
  const moedas = (saldo.data?.saldo as number) ?? 0;

  return (
    <>
      <CabecalhoDaPagina
        titulo={familia.data.nome}
        descricao={familia.data.observacao ?? undefined}
        acao={<DialogoDeFamilia familia={familia.data} gatilho={<Button variant="outline">Editar</Button>} />}
      />
      <CorpoDaPagina>
        <Card>
          <CardHeader>
            <CardTitle className="tabular-nums">{moedas} moedas Fé</CardTitle>
            <DialogoDeCompra familiaId={id} familias={[]} produtos={produtos.data ?? []} />
          </CardHeader>
          {(compras.data ?? []).length === 0 ? (
            <CardBody>
              <p className="text-sm text-ink-muted">Nenhuma compra ainda.</p>
            </CardBody>
          ) : (
            <ListaDeCompras compras={compras.data as Compra[]} />
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ajuda no projeto</CardTitle>
            <DialogoDeAjuda familiaId={id} hoje={new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(hoje)} />
          </CardHeader>
          {(ajudas.data ?? []).length === 0 ? (
            <CardBody>
              <p className="text-sm text-ink-muted">Nenhuma ajuda registrada.</p>
            </CardBody>
          ) : (
            <Lista>
              {(ajudas.data ?? []).map((a) => (
                <Linha key={a.id}>
                  <LinhaTexto principal={a.descricao} secundario={a.data.split("-").reverse().join("/")} />
                  <span className="ml-auto font-semibold tabular-nums">+{a.moedas} moedas</span>
                  <Confirmacao
                    titulo="Excluir esta ajuda?"
                    descricao="As moedas dela saem do saldo da família."
                    rotuloConfirmar="Excluir"
                    perigoso
                    acao={excluirAjuda}
                    campos={{ id: a.id }}
                  >
                    <Button variant="ghost" size="sm">Excluir</Button>
                  </Confirmacao>
                </Linha>
              ))}
            </Lista>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Crianças</CardTitle>
            <DialogoDeCriancas familiaId={id} criancas={livres.map((c) => ({ id: c.id, nome: c.nome_completo }))} />
          </CardHeader>
          {criancas.length === 0 ? (
            <CardBody>
              <p className="text-sm text-ink-muted">Nenhuma criança ligada.</p>
            </CardBody>
          ) : (
            <Lista>
              {criancas.map((c) => (
                <Linha key={c.id}>
                  <Link href={`/criancas/${c.id}`} className="min-w-0 flex-1">
                    <LinhaTexto principal={c.nome_completo} secundario={`${idadeEm(c.data_nascimento, hoje)} anos`} />
                  </Link>
                  <Confirmacao
                    titulo={`Retirar ${c.nome_completo} da família?`}
                    descricao="Os pontos da criança deixam de contar no saldo desta família."
                    rotuloConfirmar="Retirar"
                    perigoso
                    acao={retirarCrianca}
                    campos={{ crianca_id: c.id }}
                  >
                    <Button variant="ghost" size="sm">Retirar</Button>
                  </Confirmacao>
                </Linha>
              ))}
            </Lista>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quem mais mora na casa</CardTitle>
            <DialogoDeMembro familiaId={id} />
          </CardHeader>
          {(membros.data ?? []).length === 0 ? (
            <CardBody>
              <p className="text-sm text-ink-muted">Ninguém além das crianças.</p>
            </CardBody>
          ) : (
            <Lista>
              {(membros.data ?? []).map((m) => (
                <Linha key={m.id}>
                  <LinhaTexto
                    principal={m.nome}
                    secundario={[m.parentesco, m.data_nascimento ? `${idadeEm(m.data_nascimento, hoje)} anos` : null, m.telefone].filter(Boolean).join(" · ")}
                  />
                  <Confirmacao
                    titulo={`Retirar ${m.nome}?`}
                    descricao="A pessoa sai da lista desta casa."
                    rotuloConfirmar="Retirar"
                    perigoso
                    acao={retirarMembro}
                    campos={{ id: m.id }}
                  >
                    <Button variant="ghost" size="sm" className="ml-auto">Retirar</Button>
                  </Confirmacao>
                </Linha>
              ))}
            </Lista>
          )}
        </Card>

        {(compras.data ?? []).length === 0 ? (
          <Confirmacao
            titulo={`Excluir a ${familia.data.nome}?`}
            descricao="As crianças continuam cadastradas, sem família."
            rotuloConfirmar="Excluir"
            perigoso
            acao={excluirFamilia}
            campos={{ id }}
          >
            <Button variant="ghost" size="sm" className="self-start">Excluir família</Button>
          </Confirmacao>
        ) : null}
      </CorpoDaPagina>
    </>
  );
}
