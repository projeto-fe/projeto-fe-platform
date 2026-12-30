"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { registrarAuditoria } from "@/lib/auditoria";
import { decodificar, semAcento } from "@/lib/extrato";
import { CAMPOS, converter, lerPlanilha, sugerirColunas, type Colunas, type LinhaDaPlanilha, type LinhaRecusada } from "@/lib/planilha";
import { TAMANHO_MAXIMO_DO_EXTRATO } from "@/lib/relatorio";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

const MAXIMO_DE_LINHAS = 2000;

export type Analise = {
  erro?: string;
  titulos?: string[];
  colunas?: Colunas;
  linhas?: (LinhaDaPlanilha & { jaImportada: boolean })[];
  recusadas?: LinhaRecusada[];
};

const posicao = z.number().int().min(-1).max(200);
const escolhas = z.object({
  colunas: z.object(Object.fromEntries(CAMPOS.map((c) => [c.campo, posicao]))).nullable(),
  tipo: z.enum(["sinal", "receita", "despesa"]),
  quitado: z.boolean(),
  conta_id: z.string().uuid().nullable(),
});

type Cliente = Awaited<ReturnType<typeof criarClienteDoServidor>>;

async function entrar(dados: FormData) {
  const pessoa = await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) return { erro: "Você não tem acesso ao financeiro." };
  const arquivo = dados.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o arquivo." };
  if (!/\.(csv|txt)$/i.test(arquivo.name)) {
    return { erro: "Envie um arquivo CSV. No Excel: Salvar como, CSV UTF-8." };
  }
  if (arquivo.size > TAMANHO_MAXIMO_DO_EXTRATO) return { erro: "O arquivo precisa ter no máximo 4 MB." };
  let escolha: z.infer<typeof escolhas>;
  try {
    escolha = escolhas.parse(JSON.parse(String(dados.get("escolhas"))));
  } catch {
    return { erro: "Confira as escolhas." };
  }
  return { pessoa, arquivo, escolha, supabase: await criarClienteDoServidor() };
}

/** Chaves que já entraram numa importação anterior. */
async function jaImportadas(supabase: Cliente, chaves: string[]) {
  const achadas = new Set<string>();
  // em blocos, para o endereço da consulta não estourar
  for (let i = 0; i < chaves.length; i += 100) {
    const { data, error } = await supabase
      .from("fin_lancamentos")
      .select("importado_id")
      .is("excluido_em", null)
      .in("importado_id", chaves.slice(i, i + 100));
    if (error) return null;
    for (const l of data) achadas.add(l.importado_id);
  }
  return achadas;
}

async function analisar(supabase: Cliente, arquivo: File, escolha: z.infer<typeof escolhas>): Promise<Analise> {
  const planilha = lerPlanilha(decodificar(await arquivo.arrayBuffer()));
  if (!planilha || planilha.linhas.length === 0) {
    return { erro: "Não encontrei linhas. A primeira linha precisa ter o nome das colunas." };
  }
  if (planilha.linhas.length > MAXIMO_DE_LINHAS) {
    return { erro: `A planilha tem mais de ${MAXIMO_DE_LINHAS} linhas. Divida por ano.` };
  }

  const colunas = (escolha.colunas as Colunas | null) ?? sugerirColunas(planilha.titulos);
  const faltando = CAMPOS.filter((c) => c.obrigatorio && colunas[c.campo] < 0);
  if (faltando.length) {
    return { titulos: planilha.titulos, colunas, erro: `Diga qual coluna é: ${faltando.map((c) => c.rotulo.toLowerCase()).join(", ")}.` };
  }

  const { linhas, recusadas } = converter(planilha, colunas, escolha);
  const achadas = await jaImportadas(supabase, linhas.map((l) => l.chave));
  if (!achadas) return { erro: "Não foi possível conferir com o que já está lançado. Tente de novo." };
  return {
    titulos: planilha.titulos,
    colunas,
    linhas: linhas.map((l) => ({ ...l, jaImportada: achadas.has(l.chave) })),
    recusadas,
  };
}

export async function analisarPlanilha(dados: FormData): Promise<Analise> {
  const quem = await entrar(dados);
  if ("erro" in quem) return { erro: quem.erro };
  return analisar(quem.supabase, quem.arquivo, quem.escolha);
}

/** O arquivo é lido de novo aqui; da tela vêm só o arquivo e as escolhas. */
export async function importarPlanilha(dados: FormData): Promise<{ erro?: string; total?: number }> {
  const quem = await entrar(dados);
  if ("erro" in quem) return { erro: quem.erro };
  const { linhas, erro } = await analisar(quem.supabase, quem.arquivo, quem.escolha);
  if (!linhas) return { erro };
  const novas = linhas.filter((l) => !l.jaImportada);
  if (novas.length === 0) return { erro: "Tudo desta planilha já foi importado." };

  const contas = await quem.supabase.from("fin_contas").select("id, nome");
  if (contas.error) return { erro: "Não foi possível carregar as contas." };
  const porNome = new Map(contas.data.map((c) => [semAcento(c.nome).trim(), c.id as string]));

  const lancamentos = novas.map((l) => ({
    tipo: l.tipo,
    descricao: l.descricao,
    valor: l.valor,
    data: l.data,
    pago_em: l.pagoEm,
    conta_id: (l.conta && porNome.get(semAcento(l.conta).trim())) || quem.escolha.conta_id,
    categoria: l.categoria,
    parceiro: l.parceiro,
    importado_id: l.chave,
  }));
  if (lancamentos.some((l) => l.pago_em && !l.conta_id)) {
    return { erro: "Há linhas já pagas: escolha em qual conta elas entram." };
  }

  const { data: total, error } = await quem.supabase.rpc("fin_importar_planilha", { p_linhas: lancamentos });
  if (error) return { erro: "Não foi possível importar. Nada foi gravado." };

  await registrarAuditoria({ atorId: quem.pessoa.id, acao: "importou planilha no financeiro", entidade: "fin_lancamentos", sensivel: true });
  revalidatePath("/financeiro", "layout");
  return { total: total as number };
}
