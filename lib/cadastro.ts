import { z } from "zod";

export const IDADE_MINIMA = 6;
export const IDADE_MAXIMA = 17;

/** Idade em anos completos numa data de referência, sem depender de fuso. */
export function idadeEm(nascimento: string, referencia: Date) {
  const [ano, mes, dia] = nascimento.split("-").map(Number);
  let anos = referencia.getFullYear() - ano;
  const faltaFazer =
    referencia.getMonth() + 1 < mes || (referencia.getMonth() + 1 === mes && referencia.getDate() < dia);
  if (faltaFazer) anos--;
  return anos;
}

export const pedidoDeCadastro = z.object({
  nome_completo: z.string().trim().min(3, "Informe o nome completo.").max(120),
  data_nascimento: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de nascimento.")
    .refine((data) => {
      const idade = idadeEm(data, new Date());
      return idade >= IDADE_MINIMA && idade <= IDADE_MAXIMA;
    }, `O cadastro é para quem tem de ${IDADE_MINIMA} a ${IDADE_MAXIMA} anos.`),
  email: z.email("Informe um e-mail válido.").max(254),
  responsavel_nome: z.string().trim().min(3, "Informe o nome do responsável.").max(120),
  responsavel_telefone: z
    .string()
    .trim()
    .min(8, "Informe o telefone do responsável.")
    .max(20),
});
