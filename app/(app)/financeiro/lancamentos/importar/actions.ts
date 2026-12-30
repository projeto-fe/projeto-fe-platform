"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { apagarArquivo, guardarArquivo } from "@/lib/arquivos-dados";
import { registrarAuditoria } from "@/lib/auditoria";
import { conferir, decodificar, lerExtrato, type Existente, type Movimento, type Situacao } from "@/lib/extrato";
import { TAMANHO_MAXIMO_DO_EXTRATO, tipoDoExtrato } from "@/lib/relatorio";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

const SEM_ACESSO = "Você não tem acesso ao financeiro.";
const MAXIMO_DE_LINHAS = 500;

export type LinhaDoExtrato = Movimento & { situacao: Situacao; categoriaSugerida: string };
export type Analise = { erro?: string; linhas?: LinhaDoExtrato[] };

type Cliente = Awaited<ReturnType<typeof criarClienteDoServidor>>;

async function analisar(supabase: Cliente, contaId: string, arquivo: File): Promise<Analise> {
  if (!/\.(ofx|csv|txt)$/i.test(arquivo.name)) {
    return { erro: "Para lançar pelo extrato, envie o arquivo OFX ou CSV do banco. PDF não dá para ler." };
  }
  if (arquivo.size > TAMANHO_MAXIMO_DO_EXTRATO) return { erro: "O arquivo precisa ter no máximo 4 MB." };

  const movimentos = lerExtrato(decodificar(await arquivo.arrayBuffer()));
  if (movimentos.length === 0) {
    return { erro: "Não encontrei movimentações. No CSV, as colunas precisam ser data, descrição e valor." };
  }
  if (movimentos.length > MAXIMO_DE_LINHAS) {
    return { erro: `O arquivo tem mais de ${MAXIMO_DE_LINHAS} linhas. Exporte um período menor.` };
  }

  const datas = movimentos.map((m) => m.data).sort();
  const margem = (iso: string, dias: number) =>
    new Date(Date.parse(iso) + dias * 86_400_000).toISOString().slice(0, 10);
  const [de, ate] = [margem(datas[0], -15), margem(datas[datas.length - 1], 15)];

  const [abertos, pagos, transferencias, faturas, historico, categorias] = await Promise.all([
    supabase
      .from("fin_lancamentos")
      .select("id, tipo, descricao, valor, vencimento")
      .is("excluido_em", null)
      .is("pago_em", null)
      .is("cartao_id", null)
      .or(`conta_id.is.null,conta_id.eq.${contaId}`)
      .gte("vencimento", de)
      .lte("vencimento", ate),
    supabase
      .from("fin_lancamentos")
      .select("tipo, descricao, valor, pago_em, importado_id")
      .is("excluido_em", null)
      .eq("conta_id", contaId)
      .gte("pago_em", de)
      .lte("pago_em", ate),
    supabase
      .from("fin_transferencias")
      .select("de_conta_id, para_conta_id, valor, data")
      .is("excluido_em", null)
      .or(`de_conta_id.eq.${contaId},para_conta_id.eq.${contaId}`)
      .gte("data", de)
      .lte("data", ate),
    supabase.from("fin_pagamentos_de_fatura").select("valor, pago_em").eq("conta_id", contaId).gte("pago_em", de).lte("pago_em", ate),
    // a categoria usada da última vez na mesma descrição
    supabase
      .from("fin_lancamentos")
      .select("tipo, descricao, categoria_id")
      .is("excluido_em", null)
      .order("criado_em", { ascending: false })
      .limit(1000),
    supabase.from("fin_categorias").select("id, nome, tipo").eq("ativo", true),
  ]);
  if ([abertos, pagos, transferencias, faturas, historico, categorias].some((r) => r.error)) {
    return { erro: "Não foi possível conferir com o que já está lançado. Tente de novo." };
  }

  const comSinal = (tipo: string, valor: number) => (tipo === "receita" ? valor : -valor);
  const emAberto: Existente[] = abertos.data!.map((l) => ({
    id: l.id,
    valor: comSinal(l.tipo, l.valor),
    data: l.vencimento,
    descricao: l.descricao,
  }));
  // o que veio deste mesmo arquivo é reconhecido pela chave; o resto, inclusive o
  // que entrou por outro formato do mesmo extrato, é conferido por valor e data
  const chaves = new Set(movimentos.map((m) => m.chave));
  const importadas = new Set(pagos.data!.flatMap((l) => (chaves.has(l.importado_id) ? [l.importado_id as string] : [])));
  const registrados: Existente[] = [
    ...pagos.data!.filter((l) => !importadas.has(l.importado_id)).map((l) => ({ valor: comSinal(l.tipo, l.valor), data: l.pago_em, descricao: l.descricao })),
    ...transferencias.data!.map((t) => ({
      valor: t.de_conta_id === contaId ? -t.valor : t.valor,
      data: t.data,
      descricao: "Transferência entre contas",
    })),
    ...faturas.data!.map((f) => ({ valor: -f.valor, data: f.pago_em, descricao: "Pagamento de fatura do cartão" })),
  ];
  const situacoes = conferir(movimentos, importadas, emAberto, registrados);

  const usada = new Map<string, string>();
  for (const h of historico.data!) {
    const chave = `${h.tipo}|${h.descricao.toLowerCase()}`;
    if (!usada.has(chave)) usada.set(chave, h.categoria_id);
  }
  const ativas = new Set(categorias.data!.map((c) => c.id));

  return {
    linhas: movimentos.map((m, i) => {
      const tipo = m.valor > 0 ? "receita" : "despesa";
      const anterior = usada.get(`${tipo}|${m.descricao.toLowerCase()}`);
      const outras = categorias.data!.find((c) => c.tipo === tipo && c.nome.startsWith("Outras"))?.id ?? "";
      return { ...m, situacao: situacoes[i], categoriaSugerida: anterior && ativas.has(anterior) ? anterior : outras };
    }),
  };
}

async function entrar(dados: FormData) {
  const pessoa = await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) return { erro: SEM_ACESSO };
  const conta = z.string().uuid().safeParse(dados.get("conta_id"));
  if (!conta.success) return { erro: "Escolha a conta do extrato." };
  const arquivo = dados.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o arquivo do extrato." };
  return { pessoa, contaId: conta.data, arquivo, supabase: await criarClienteDoServidor() };
}

export async function analisarExtrato(dados: FormData): Promise<Analise> {
  const quem = await entrar(dados);
  if ("erro" in quem) return { erro: quem.erro };
  return analisar(quem.supabase, quem.contaId, quem.arquivo);
}

const escolhas = z.array(
  z.object({
    chave: z.string(),
    descricao: z.string().trim().min(1).max(160),
    categoria_id: z.string(),
  }),
);

/**
 * Data e valor vêm de uma nova leitura do arquivo; da tela, só quais linhas
 * entram, com que descrição e categoria.
 */
export async function importarExtrato(dados: FormData): Promise<{ erro?: string; total?: number }> {
  const quem = await entrar(dados);
  if ("erro" in quem) return { erro: quem.erro };

  let lidas: z.infer<typeof escolhas>;
  try {
    lidas = escolhas.parse(JSON.parse(String(dados.get("escolhas"))));
  } catch {
    return { erro: "Confira as descrições: nenhuma pode ficar vazia." };
  }
  if (lidas.length === 0) return { erro: "Marque pelo menos uma linha." };

  const { linhas, erro } = await analisar(quem.supabase, quem.contaId, quem.arquivo);
  if (!linhas) return { erro };
  const porChave = new Map(linhas.map((l) => [l.chave, l]));

  const novos = [];
  const baixas = [];
  for (const e of lidas) {
    const l = porChave.get(e.chave);
    if (!l || l.situacao.tipo === "importado") continue;
    if (l.situacao.tipo === "baixa") {
      baixas.push({ id: l.situacao.id, data: l.data, importado_id: l.chave });
      continue;
    }
    if (!z.string().uuid().safeParse(e.categoria_id).success) return { erro: "Escolha a categoria de todas as linhas." };
    novos.push({
      tipo: l.valor > 0 ? "receita" : "despesa",
      descricao: e.descricao,
      valor: Math.abs(l.valor),
      data: l.data,
      categoria_id: e.categoria_id,
      importado_id: l.chave,
    });
  }

  const { data: total, error } = await quem.supabase.rpc("fin_importar_extrato", {
    p_conta: quem.contaId,
    p_novos: novos,
    p_baixas: baixas,
  });
  if (error) return { erro: "Não foi possível lançar. Nada foi gravado." };

  // o arquivo fica guardado para os relatórios; se falhar, os lançamentos já valem
  const caminho = `extratos/${crypto.randomUUID()}`;
  const ultima = linhas.map((l) => l.data).sort().at(-1)!;
  const guardado = await guardarArquivo(caminho, quem.arquivo, tipoDoExtrato(quem.arquivo.name)!);
  if (!guardado.erro) {
    const { error: semRegistro } = await quem.supabase.from("fin_extratos_bancarios").insert({
      conta_id: quem.contaId,
      mes: `${ultima.slice(0, 7)}-01`,
      nome_arquivo: quem.arquivo.name.slice(-200),
      caminho,
    });
    if (semRegistro) await apagarArquivo(caminho);
  }

  await registrarAuditoria({ atorId: quem.pessoa.id, acao: "lançou pelo extrato do banco", entidade: "fin_contas", entidadeId: quem.contaId, sensivel: true });
  revalidatePath("/financeiro", "layout");
  return { total: total as number };
}
