import type { Metadata } from "next";
import { Plus, Tags } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { exigirFinanceiro } from "@/lib/sessao-do-financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { alternarCadastro } from "../actions";
import { DialogoDeCadastro, type CampoDoCadastro } from "../dialogos";
import { PaginaDoFinanceiro } from "../pecas";

export const metadata: Metadata = { title: "Cadastros do financeiro" };

const DA_CATEGORIA: CampoDoCadastro[] = [{ name: "nome", rotulo: "Nome", obrigatorio: true }];
const DO_PARCEIRO: CampoDoCadastro[] = [
  { name: "nome", rotulo: "Nome", obrigatorio: true },
  { name: "contato", rotulo: "Telefone ou e-mail" },
];

type Item = { id: string; nome: string; tipo: string; ativo: boolean; contato?: string | null };

function Grupo({
  titulo,
  tabela,
  tipo,
  campos,
  itens,
}: {
  titulo: string;
  tabela: "fin_categorias" | "fin_parceiros" | "fin_campanhas";
  tipo: string;
  campos: CampoDoCadastro[];
  itens: Item[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
        <DialogoDeCadastro
          titulo={`Novo em ${titulo.toLowerCase()}`}
          tabela={tabela}
          campos={campos}
          fixos={{ tipo }}
          gatilho={
            <Button size="sm">
              <Plus aria-hidden /> Novo
            </Button>
          }
        />
      </CardHeader>
      {itens.length === 0 ? (
        <EstadoVazio compacto icone={Tags} titulo="Nenhum cadastro" />
      ) : (
        <Lista className="border-t border-line">
          {itens.map((i) => (
            <Linha key={i.id}>
              <LinhaTexto principal={i.nome} secundario={[i.contato, i.ativo ? null : "arquivado"].filter(Boolean).join(" · ")} />
              <DialogoDeCadastro
                titulo="Editar"
                tabela={tabela}
                campos={campos}
                fixos={{ tipo }}
                valores={{ id: i.id, nome: i.nome, contato: i.contato ?? "" }}
                gatilho={
                  <Button variant="ghost" size="sm">
                    Editar
                  </Button>
                }
              />
              <Confirmacao
                titulo={i.ativo ? "Arquivar?" : "Reativar?"}
                descricao={i.ativo ? "Some das listas de escolha. O histórico continua." : "Volta a aparecer nas listas de escolha."}
                rotuloConfirmar={i.ativo ? "Arquivar" : "Reativar"}
                acao={alternarCadastro}
                campos={{ tabela, id: i.id, ativo: i.ativo ? "nao" : "sim" }}
              >
                <Button variant="ghost" size="sm">
                  {i.ativo ? "Arquivar" : "Reativar"}
                </Button>
              </Confirmacao>
            </Linha>
          ))}
        </Lista>
      )}
    </Card>
  );
}

export default async function Cadastros() {
  await exigirFinanceiro();
  const supabase = await criarClienteDoServidor();
  const [categorias, parceiros, campanhas] = await Promise.all([
    supabase.from("fin_categorias").select("id, nome, tipo, ativo").order("ativo", { ascending: false }).order("nome"),
    supabase.from("fin_parceiros").select("id, nome, tipo, ativo, contato").order("ativo", { ascending: false }).order("nome"),
    supabase.from("fin_campanhas").select("id, nome, ativo").order("ativo", { ascending: false }).order("nome"),
  ]);
  if (categorias.error || parceiros.error) throw new Error("Não foi possível carregar os cadastros.");

  const doTipo = (lista: Item[] | null, tipo: string) => (lista ?? []).filter((i) => i.tipo === tipo);

  return (
    <PaginaDoFinanceiro atual="cadastros">
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <Grupo titulo="Fornecedores" tabela="fin_parceiros" tipo="fornecedor" campos={DO_PARCEIRO} itens={doTipo(parceiros.data, "fornecedor")} />
        <Grupo titulo="Doadores e apoiadores" tabela="fin_parceiros" tipo="doador" campos={DO_PARCEIRO} itens={doTipo(parceiros.data, "doador")} />
        <Grupo titulo="Categorias de despesa" tabela="fin_categorias" tipo="despesa" campos={DA_CATEGORIA} itens={doTipo(categorias.data, "despesa")} />
        <Grupo titulo="Categorias de receita" tabela="fin_categorias" tipo="receita" campos={DA_CATEGORIA} itens={doTipo(categorias.data, "receita")} />
        {campanhas.error ? null : (
          <Grupo titulo="Campanhas" tabela="fin_campanhas" tipo="campanha" campos={DA_CATEGORIA} itens={campanhas.data.map((i) => ({ ...i, tipo: "campanha" }))} />
        )}
      </div>
    </PaginaDoFinanceiro>
  );
}
