import type { Metadata } from "next";
import Link from "next/link";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Network } from "lucide-react";

import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { carregarEstrutura, listarAreasPrincipais } from "@/lib/estrutura";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { GradeDeCartoes } from "./cartoes";
import { NovoNoDialogo } from "./dialogos";

export const metadata: Metadata = {
  title: "Estrutura",
  description: "Áreas, atividades e quem coordena ou é voluntário em cada uma.",
};

export default async function Estrutura() {
  const pessoa = await exigirPessoaLogada();
  const raizes = await carregarEstrutura();

  const areas = listarAreasPrincipais(raizes);

  // a RLS só devolve pedidos das áreas que a pessoa coordena
  const supabase = await criarClienteDoServidor();
  const { data } = await supabase
    .from("pedidos_de_inscricao")
    .select("atividade_id, areas(nome)")
    .eq("status", "pendente");
  const pendentes = new Map<string, { nome: string; total: number }>();
  for (const p of data ?? []) {
    const atual = pendentes.get(p.atividade_id);
    const nome = [p.areas].flat()[0]?.nome ?? "Atividade";
    pendentes.set(p.atividade_id, { nome, total: (atual?.total ?? 0) + 1 });
  }

  return (
    <>
      <CabecalhoDaPagina
        titulo="Estrutura"
        descricao="Área reúne atividades, e é na atividade que a criança se inscreve. O papel de cada pessoa vale dentro da área."
        acao={pessoa.isAdmin ? <NovoNoDialogo areas={areas} /> : undefined}
      />

      <CorpoDaPagina>
        {pendentes.size > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Pedidos de inscrição aguardando</CardTitle>
            </CardHeader>
            <Lista className="border-t border-line">
              {[...pendentes].map(([id, a]) => (
                <Linha key={id}>
                  <LinhaTexto
                    principal={
                      <Link href={`/estrutura/${id}?aba=criancas`} className="hover:text-brand-ink">
                        {a.nome}
                      </Link>
                    }
                    secundario={`${a.total} ${a.total === 1 ? "pedido" : "pedidos"}`}
                  />
                </Linha>
              ))}
            </Lista>
          </Card>
        ) : null}

        {raizes.length > 0 ? (
          <GradeDeCartoes nos={raizes} />
        ) : (
          <Card>
            <EstadoVazio
              icone={Network}
              titulo="Nenhuma área ainda"
              descricao="Comece pelas grandes frentes do projeto, como Educacional ou Esportiva. Depois crie as atividades dentro de cada uma."
            />
          </Card>
        )}
      </CorpoDaPagina>
    </>
  );
}
