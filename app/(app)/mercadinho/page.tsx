import type { Metadata } from "next";
import { Plus, ShoppingBasket } from "lucide-react";
import { notFound } from "next/navigation";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { ListaDeCompras, type Compra } from "../familias/compras";
import { DialogoDeCompra, DialogoDeProduto } from "../familias/dialogos";

export const metadata: Metadata = { title: "Mercadinho" };

export default async function Mercadinho() {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin && !pessoa.coordenaAlgumaArea) notFound();

  const supabase = await criarClienteDoServidor();
  const [produtos, familias, saldos, compras] = await Promise.all([
    supabase.from("produtos").select("id, nome, preco, estoque, ativo").order("nome"),
    supabase.from("familias").select("id, nome").order("nome"),
    supabase.from("saldos_das_familias").select("familia_id, saldo"),
    supabase
      .from("compras")
      .select("id, total, registrado_em, familia:familias(nome), itens:compra_itens(nome, quantidade)")
      .order("registrado_em", { ascending: false })
      .limit(20),
  ]);
  if (produtos.error || familias.error) throw new Error("Não foi possível carregar o mercadinho.");
  const saldoDe = new Map((saldos.data ?? []).map((s) => [s.familia_id, s.saldo as number]));

  return (
    <>
      <CabecalhoDaPagina
        titulo="Mercadinho"
        descricao="1 ponto do IDE JOGAI vale 1 moeda Fé."
        acao={
          <DialogoDeCompra
            familias={familias.data.map((f) => ({ ...f, saldo: saldoDe.get(f.id) ?? 0 }))}
            produtos={produtos.data.filter((p) => p.ativo && p.estoque > 0)}
          />
        }
      />
      <CorpoDaPagina>
        <Card>
          <CardHeader>
            <CardTitle>Itens</CardTitle>
            <DialogoDeProduto
              gatilho={
                <Button variant="outline" size="sm">
                  <Plus aria-hidden /> Novo item
                </Button>
              }
            />
          </CardHeader>
          {produtos.data.length === 0 ? (
            <EstadoVazio icone={ShoppingBasket} titulo="Nenhum item" />
          ) : (
            <Lista>
              {produtos.data.map((p) => (
                <Linha key={p.id}>
                  <LinhaTexto
                    principal={p.nome}
                    secundario={[`${p.estoque} em estoque`, p.ativo ? null : "fora do mercadinho"].filter(Boolean).join(" · ")}
                  />
                  <span className="ml-auto tabular-nums">{p.preco} moedas</span>
                  <DialogoDeProduto produto={p} gatilho={<Button variant="ghost" size="sm">Editar</Button>} />
                </Linha>
              ))}
            </Lista>
          )}
        </Card>

        {(compras.data ?? []).length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Últimas compras</CardTitle>
            </CardHeader>
            <ListaDeCompras compras={compras.data as unknown as Compra[]} />
          </Card>
        ) : null}
      </CorpoDaPagina>
    </>
  );
}
