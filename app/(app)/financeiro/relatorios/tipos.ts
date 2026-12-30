export const RELATORIOS = [
  { value: "lancamentos", label: "Lançamentos" },
  { value: "resumo", label: "Resumo por conta e categoria" },
  { value: "verbas", label: "Prestação de contas por verba" },
  { value: "parceiros", label: "Por fornecedor e doador" },
  { value: "folha", label: "Folha de pagamento" },
  { value: "centros", label: "Por centro de custo" },
] as const;

export type TipoDeRelatorio = (typeof RELATORIOS)[number]["value"];

export const MAXIMO_DE_MESES = 24;
