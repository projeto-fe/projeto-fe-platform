import { CabecalhoDaPagina, CorpoDaPagina } from "@/components/shell/cabecalho-da-pagina";
import { Abas } from "@/components/ui/abas";

const ABAS = [
  { id: "visao", rotulo: "Visão geral", href: "/financeiro" },
  { id: "lancamentos", rotulo: "Lançamentos", href: "/financeiro/lancamentos" },
  { id: "carteira", rotulo: "Contas e cartões", href: "/financeiro/carteira" },
  { id: "folha", rotulo: "Folha", href: "/financeiro/folha" },
  { id: "verbas", rotulo: "Verbas", href: "/financeiro/verbas" },
  { id: "relatorios", rotulo: "Relatórios", href: "/financeiro/relatorios" },
  { id: "cadastros", rotulo: "Cadastros", href: "/financeiro/cadastros" },
];

export function PaginaDoFinanceiro({
  atual,
  acao,
  children,
}: {
  atual: string;
  acao?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <CabecalhoDaPagina titulo="Financeiro" descricao="Entradas, saídas e prestação de contas." acao={acao} />
      <CorpoDaPagina>
        <Abas rotulo="Partes do financeiro" abas={ABAS} atual={atual} />
        {children}
      </CorpoDaPagina>
    </>
  );
}
