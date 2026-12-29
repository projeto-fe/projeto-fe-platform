import type { Metadata } from "next";
import { House, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { DialogoDeFamilia } from "./dialogos";

export const metadata: Metadata = { title: "Famílias" };

export default async function Familias() {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin && !pessoa.coordenaAlgumaArea) notFound();

  const supabase = await criarClienteDoServidor();
  const [familias, saldos] = await Promise.all([
    supabase.from("familias").select("id, nome, familia_criancas(count), familia_membros(count)").order("nome"),
    supabase.from("saldos_das_familias").select("familia_id, saldo"),
  ]);
  if (familias.error || saldos.error) throw new Error("Não foi possível carregar as famílias.");
  const saldoDe = new Map(saldos.data.map((s) => [s.familia_id, s.saldo as number]));

  return (
    <>
      <CabecalhoDaPagina
        titulo="Famílias"
        descricao="Quem mora em cada casa e as moedas Fé de cada família."
        acao={
          <DialogoDeFamilia
            gatilho={
              <Button>
                <Plus aria-hidden /> Nova família
              </Button>
            }
          />
        }
      />
      <CorpoDaPagina>
        <Card>
          {familias.data.length === 0 ? (
            <EstadoVazio icone={House} titulo="Nenhuma família" />
          ) : (
            <Lista>
              {familias.data.map((f) => {
                const criancas = f.familia_criancas[0]?.count ?? 0;
                const pessoas = criancas + (f.familia_membros[0]?.count ?? 0);
                return (
                  <Linha key={f.id}>
                    <Link href={`/familias/${f.id}`} className="min-w-0 flex-1">
                      <LinhaTexto
                        principal={f.nome}
                        secundario={`${pessoas} ${pessoas === 1 ? "pessoa" : "pessoas"} · ${criancas} ${criancas === 1 ? "criança" : "crianças"}`}
                      />
                    </Link>
                    <span className="tabular-nums">{saldoDe.get(f.id) ?? 0} moedas</span>
                  </Linha>
                );
              })}
            </Lista>
          )}
        </Card>
      </CorpoDaPagina>
    </>
  );
}
