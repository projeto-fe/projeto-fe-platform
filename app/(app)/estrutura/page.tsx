import type { Metadata } from "next";

import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Network } from "lucide-react";

import { Card } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { carregarEstrutura, listarAreasPrincipais } from "@/lib/estrutura";
import { exigirPessoaLogada } from "@/lib/sessao";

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

  return (
    <>
      <CabecalhoDaPagina
        titulo="Estrutura"
        descricao="Área reúne atividades, e é na atividade que a criança se inscreve. O papel de cada pessoa vale dentro da área."
        acao={pessoa.isAdmin ? <NovoNoDialogo areas={areas} /> : undefined}
      />

      <CorpoDaPagina>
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
