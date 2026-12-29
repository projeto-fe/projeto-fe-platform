import type { Metadata } from "next";
import { Plus, Tent } from "lucide-react";
import Link from "next/link";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { dataCurta } from "@/lib/financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { DialogoDeAcampamento } from "./dialogos";

export const metadata: Metadata = { title: "Acampamentos" };

export default async function Acampamentos() {
  const pessoa = await exigirPessoaLogada();
  const supabase = await criarClienteDoServidor();
  const { data, error } = await supabase
    .from("acampamentos")
    .select("id, nome, local, inicio, fim, vagas, acampamento_participantes(count)")
    .order("inicio", { ascending: false });
  if (error) throw new Error("Não foi possível carregar os acampamentos.");

  const novo =
    pessoa.isAdmin || pessoa.coordenaAlgumaArea ? (
      <DialogoDeAcampamento
        gatilho={
          <Button>
            <Plus aria-hidden /> Novo acampamento
          </Button>
        }
      />
    ) : undefined;

  return (
    <>
      <CabecalhoDaPagina titulo="Acampamentos" descricao="Quem vai e quem já está autorizado." acao={novo} />
      <CorpoDaPagina>
        <Card>
          {(data ?? []).length === 0 ? (
            <EstadoVazio icone={Tent} titulo="Nenhum acampamento" />
          ) : (
            <Lista>
              {(data ?? []).map((a) => {
                const inscritos = a.acampamento_participantes[0]?.count ?? 0;
                return (
                  <Linha key={a.id}>
                    <Link href={`/acampamentos/${a.id}`} className="min-w-0 flex-1">
                      <LinhaTexto
                        principal={a.nome}
                        secundario={[`${dataCurta(a.inicio)} a ${dataCurta(a.fim)}`, a.local].filter(Boolean).join(" · ")}
                      />
                    </Link>
                    <span className="tabular-nums text-ink-muted">
                      {inscritos}
                      {a.vagas ? ` de ${a.vagas}` : ""} {inscritos === 1 && !a.vagas ? "criança" : "crianças"}
                    </span>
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
