import { Button } from "@/components/ui/button";
import { Confirmacao } from "@/components/ui/confirmacao";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";

import { cancelarCompra } from "./actions";

export type Compra = {
  id: string;
  total: number;
  registrado_em: string;
  familia?: { nome: string } | null;
  itens: { nome: string; quantidade: number }[];
};

const quando = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

export function ListaDeCompras({ compras }: { compras: Compra[] }) {
  return (
    <Lista>
      {compras.map((c) => {
        const itens = c.itens.map((i) => `${i.quantidade}× ${i.nome}`).join(", ");
        return (
          <Linha key={c.id}>
            <LinhaTexto
              principal={c.familia?.nome ?? itens}
              secundario={[quando.format(new Date(c.registrado_em)), c.familia ? itens : null].filter(Boolean).join(" · ")}
            />
            <span className="ml-auto font-semibold tabular-nums">{c.total} moedas</span>
            <Confirmacao
              titulo="Cancelar esta compra?"
              descricao="As moedas voltam para a família e os itens voltam ao estoque."
              rotuloConfirmar="Cancelar compra"
              perigoso
              acao={cancelarCompra}
              campos={{ id: c.id }}
            >
              <Button variant="ghost" size="sm">Cancelar</Button>
            </Confirmacao>
          </Linha>
        );
      })}
    </Lista>
  );
}
