/** Funções puras do financeiro. Dinheiro é sempre centavo inteiro. */

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatarValor(centavos: number) {
  return moeda.format(centavos / 100);
}

/** "1.234,56", "1234,5", "R$ 80" → centavos. `null` se não for um valor. */
export function lerValor(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, "");
  if (!/^-?(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(limpo)) return null;
  const [reais, centavos = ""] = limpo.replace(/\./g, "").split(",");
  const sinal = reais.startsWith("-") ? -1 : 1;
  return sinal * (Math.abs(Number(reais)) * 100 + Number(centavos.padEnd(2, "0")));
}

/** Divide sem perder centavo: a sobra vai nas primeiras parcelas. */
export function dividirEmParcelas(total: number, parcelas: number): number[] {
  const base = Math.floor(total / parcelas);
  const sobra = total - base * parcelas;
  return Array.from({ length: parcelas }, (_, i) => base + (i < sobra ? 1 : 0));
}

/** Soma meses a uma data ISO; 31/01 + 1 vira o último dia de fevereiro. */
export function somarMeses(iso: string, meses: number): string {
  const [ano, mes, dia] = iso.split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano, mes - 1 + meses + 1, 0));
  return new Date(Date.UTC(ultimo.getUTCFullYear(), ultimo.getUTCMonth(), Math.min(dia, ultimo.getUTCDate())))
    .toISOString()
    .slice(0, 10);
}

export function hojeEmSaoPaulo() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

export const dataCurta = (iso: string) => iso.split("-").reverse().join("/");

/** "2026-03" vindo do endereço, ou o mês atual. */
export function mesValido(texto: string | undefined) {
  return texto && /^\d{4}-(0[1-9]|1[0-2])$/.test(texto) ? texto : hojeEmSaoPaulo().slice(0, 7);
}

export function nomeDoMes(mes: string) {
  const [ano, m] = mes.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(ano, m - 1, 1)),
  );
}
