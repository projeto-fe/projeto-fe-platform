"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { registrarAuditoria } from "@/lib/auditoria";
import { colunasDoCentro, FORMATO_DO_CENTRO, repartirNaProporcao } from "@/lib/centros";
import { dividirEmParcelas, lerValor, somarMeses } from "@/lib/financeiro";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export type Estado = { erro?: string; sucesso?: string };

const SEM_ACESSO = "Você não tem acesso ao financeiro.";

async function entrar() {
  const pessoa = await exigirPessoaLogada();
  if (!(await podeVerFinanceiro())) return null;
  return { pessoa, supabase: await criarClienteDoServidor() };
}

async function concluir(autorId: string, acao: string, entidade: string, entidadeId?: string) {
  await registrarAuditoria({ atorId: autorId, acao, entidade, entidadeId, sensivel: true });
  revalidatePath("/financeiro", "layout");
}

const vazio = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const opcional = z.preprocess(vazio, z.string().uuid().nullable());
const texto = (max: number) => z.preprocess(vazio, z.string().max(max).nullable());
const nome = z.string().trim().min(1, "Informe o nome.").max(120);
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const dataOpcional = z.preprocess(vazio, data.nullable());

/** Valor digitado em reais, guardado em centavos. */
const dinheiro = z.preprocess(
  (v) => lerValor(String(v ?? "")),
  z.number({ error: "Escreva o valor assim: 1.234,56." }).int(),
);
const positivo = dinheiro.pipe(z.number().positive("O valor precisa ser maior que zero."));
const dinheiroOpcional = z.preprocess(
  (v) => (vazio(v) === null ? null : lerValor(String(v))),
  z.number({ error: "Escreva o valor assim: 1.234,56." }).int().nonnegative().nullable(),
);

function ler<T extends z.ZodType>(esquema: T, dados: FormData) {
  const analise = esquema.safeParse(Object.fromEntries(dados.entries()));
  return analise.success
    ? { valores: analise.data as z.infer<T> }
    : { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
}

const lancamento = z.object({
  id: opcional,
  tipo: z.enum(["receita", "despesa"]),
  descricao: z.string().trim().min(1, "Descreva o lançamento.").max(160),
  valor: positivo,
  data,
  categoria_id: z.string().uuid("Escolha a categoria."),
  /** "conta:<id>" ou "cartao:<id>" */
  origem: z.preprocess(vazio, z.string().regex(/^(conta|cartao):[0-9a-f-]{36}$/).nullable()),
  pago: z.preprocess((v) => v === "sim", z.boolean()),
  parceiro_id: opcional,
  verba_id: opcional,
  /** "area:<id>", "acampamento:<id>", "campanha:<id>" ou "rateio", que fica como está */
  centro: z.preprocess(vazio, z.union([z.literal("rateio"), z.string().regex(FORMATO_DO_CENTRO)]).nullable()),
  modo: z.enum(["unico", "parcelado", "repetir"]).default("unico"),
  vezes: z.coerce.number().int().min(1).max(60).default(1),
});

export async function salvarLancamento(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem) return { erro: SEM_ACESSO };
  const { valores: v, erro } = ler(lancamento, dados);
  if (!v) return { erro };

  const [onde, origemId] = v.origem?.split(":") ?? [];
  const cartaoId = onde === "cartao" ? origemId : null;
  const contaId = onde === "conta" ? origemId : null;

  if (cartaoId && v.tipo === "receita") return { erro: "Receita não entra no cartão." };
  if (v.pago && !cartaoId && !contaId) return { erro: "Escolha a conta de onde saiu ou onde entrou." };
  if (!v.id && v.modo !== "unico" && v.vezes < 2) return { erro: "Informe pelo menos 2 vezes." };
  if (v.modo === "parcelado" && v.valor < v.vezes) return { erro: "Valor pequeno demais para parcelar." };

  const comum = {
    tipo: v.tipo,
    descricao: v.descricao,
    categoria_id: v.categoria_id,
    conta_id: contaId,
    cartao_id: cartaoId,
    parceiro_id: v.parceiro_id,
    verba_id: v.verba_id,
    ...(v.centro === "rateio" ? {} : colunasDoCentro(v.centro)),
  };

  if (v.id) {
    const atual = await quem.supabase.from("fin_lancamentos").select("pago_em").eq("id", v.id).maybeSingle();
    const { error } = await quem.supabase
      .from("fin_lancamentos")
      .update({
        ...comum,
        valor: v.valor,
        data: v.data,
        // mantém o dia em que foi pago; só marca ou desmarca
        pago_em: v.pago && !cartaoId ? (atual.data?.pago_em ?? v.data) : null,
      })
      .eq("id", v.id);
    if (error) return { erro: error.message.includes("fatura") ? error.message : "Não foi possível salvar." };
    await concluir(quem.pessoa.id, "alterou lançamento", "fin_lancamentos", v.id);
    return { sucesso: "Lançamento salvo." };
  }

  const vezes = v.modo === "unico" ? 1 : v.vezes;
  const valoresDasVezes =
    v.modo === "parcelado" ? dividirEmParcelas(v.valor, vezes) : Array<number>(vezes).fill(v.valor);
  const grupo = vezes > 1 ? crypto.randomUUID() : null;

  const linhas = valoresDasVezes.map((valor, i) => {
    const dia = somarMeses(v.data, i);
    return {
      ...comum,
      valor,
      data: dia,
      // o gatilho do banco recalcula
      vencimento: dia,
      // só a primeira pode nascer paga
      pago_em: v.pago && !cartaoId && i === 0 ? v.data : null,
      grupo_id: grupo,
      parcela: grupo ? i + 1 : null,
      parcelas: grupo ? vezes : null,
    };
  });

  const { error } = await quem.supabase.from("fin_lancamentos").insert(linhas);
  if (error) return { erro: error.message.includes("fatura") ? error.message : "Não foi possível lançar." };
  await concluir(quem.pessoa.id, "lançou no financeiro", "fin_lancamentos");
  return { sucesso: vezes > 1 ? `${vezes} lançamentos criados.` : "Lançado." };
}

export async function quitar(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem) return { erro: SEM_ACESSO };
  const { valores: v, erro } = ler(
    z.object({ id: z.string().uuid(), conta_id: z.string().uuid("Escolha a conta."), data }),
    dados,
  );
  if (!v) return { erro };

  const { error } = await quem.supabase
    .from("fin_lancamentos")
    .update({ pago_em: v.data, conta_id: v.conta_id })
    .eq("id", v.id);
  if (error) return { erro: "Não foi possível marcar." };
  await concluir(quem.pessoa.id, "quitou lançamento", "fin_lancamentos", v.id);
  return { sucesso: "Marcado." };
}

export async function excluirLancamento(dados: FormData) {
  const quem = await entrar();
  if (!quem) throw new Error(SEM_ACESSO);
  const id = String(dados.get("id"));
  const grupo = dados.get("grupo_id");

  const excluido = { excluido_em: new Date().toISOString() };
  // "esta e as próximas" não toca no que já foi pago
  const { error } = grupo
    ? await quem.supabase
        .from("fin_lancamentos")
        .update(excluido)
        .eq("grupo_id", String(grupo))
        .gte("parcela", Number(dados.get("parcela")))
        .is("pago_em", null)
        .is("excluido_em", null)
    : await quem.supabase.from("fin_lancamentos").update(excluido).eq("id", id);
  if (error) throw new Error(error.message);
  await concluir(quem.pessoa.id, "excluiu lançamento", "fin_lancamentos", id);
}

/** Cria ou altera um cadastro simples; a tabela diz quais campos valem. */
const CADASTROS = {
  fin_contas: z.object({ nome, tipo: z.enum(["banco", "caixa"]), saldo_inicial: dinheiro }),
  fin_cartoes: z.object({
    nome,
    dia_fechamento: z.coerce.number().int().min(1, "Dia de 1 a 28.").max(28, "Dia de 1 a 28."),
    dia_vencimento: z.coerce.number().int().min(1, "Dia de 1 a 28.").max(28, "Dia de 1 a 28."),
    limite: dinheiroOpcional,
  }),
  fin_categorias: z.object({ nome, tipo: z.enum(["receita", "despesa"]) }),
  fin_campanhas: z.object({ nome }),
  fin_parceiros: z.object({ nome, tipo: z.enum(["fornecedor", "doador"]), contato: texto(160) }),
  fin_verbas: z.object({
    nome,
    financiador: texto(120),
    valor_previsto: dinheiroOpcional,
    inicio: dataOpcional,
    fim: dataOpcional,
  }),
} as const;

export type Cadastro = keyof typeof CADASTROS;

const ehCadastro = (t: unknown): t is Cadastro => typeof t === "string" && Object.hasOwn(CADASTROS, t);

export async function salvarCadastro(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem) return { erro: SEM_ACESSO };
  const tabela = dados.get("tabela");
  if (!ehCadastro(tabela)) return { erro: "Cadastro desconhecido." };
  const { valores, erro } = ler(CADASTROS[tabela], dados);
  if (!valores) return { erro };

  const id = vazio(dados.get("id"));
  // cada tabela tem seu formato, já conferido acima pelo esquema dela
  const linha: Record<string, unknown> = valores;
  const { error } = id
    ? await quem.supabase.from(tabela).update(linha).eq("id", id)
    : await quem.supabase.from(tabela).insert(linha);
  if (error) {
    return { erro: error.code === "23505" ? "Já existe com esse nome." : "Não foi possível salvar. Confira os campos." };
  }
  await concluir(quem.pessoa.id, "salvou cadastro do financeiro", tabela, id ?? undefined);
  return { sucesso: "Salvo." };
}

export async function alternarCadastro(dados: FormData) {
  const quem = await entrar();
  if (!quem) throw new Error(SEM_ACESSO);
  const tabela = dados.get("tabela");
  if (!ehCadastro(tabela)) return;
  const id = String(dados.get("id"));
  const { error } = await quem.supabase.from(tabela).update({ ativo: dados.get("ativo") === "sim" }).eq("id", id);
  if (error) throw new Error(error.message);
  await concluir(quem.pessoa.id, "arquivou ou reativou cadastro", tabela, id);
}

export async function transferir(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem) return { erro: SEM_ACESSO };
  const { valores: v, erro } = ler(
    z.object({
      de_conta_id: z.string().uuid("Escolha a conta de origem."),
      para_conta_id: z.string().uuid("Escolha a conta de destino."),
      valor: positivo,
      data,
    }),
    dados,
  );
  if (!v) return { erro };
  if (v.de_conta_id === v.para_conta_id) return { erro: "Escolha duas contas diferentes." };

  const { error } = await quem.supabase.from("fin_transferencias").insert(v);
  if (error) return { erro: "Não foi possível transferir." };
  await concluir(quem.pessoa.id, "transferiu entre contas", "fin_transferencias");
  return { sucesso: "Transferência registrada." };
}

export async function excluirTransferencia(dados: FormData) {
  const quem = await entrar();
  if (!quem) throw new Error(SEM_ACESSO);
  const id = String(dados.get("id"));
  const { error } = await quem.supabase
    .from("fin_transferencias")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
  await concluir(quem.pessoa.id, "excluiu transferência", "fin_transferencias", id);
}

export async function pagarFatura(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem) return { erro: SEM_ACESSO };
  const { valores: v, erro } = ler(
    z.object({ cartao_id: z.string().uuid(), mes: data, conta_id: z.string().uuid("Escolha a conta."), data }),
    dados,
  );
  if (!v) return { erro };

  const { error } = await quem.supabase.rpc("fin_pagar_fatura", {
    p_cartao: v.cartao_id,
    p_mes: v.mes,
    p_conta: v.conta_id,
    p_data: v.data,
  });
  if (error) return { erro: "Não foi possível pagar a fatura." };
  await concluir(quem.pessoa.id, "pagou fatura", "fin_cartoes", v.cartao_id);
  return { sucesso: "Fatura paga." };
}

export async function desfazerPagamento(dados: FormData) {
  const quem = await entrar();
  if (!quem) throw new Error(SEM_ACESSO);
  const cartao = String(dados.get("cartao_id"));
  const { error } = await quem.supabase
    .from("fin_pagamentos_de_fatura")
    .delete()
    .eq("cartao_id", cartao)
    .eq("fatura_mes", String(dados.get("mes")));
  if (error) throw new Error(error.message);
  await concluir(quem.pessoa.id, "desfez pagamento de fatura", "fin_cartoes", cartao);
}

const parte = z.object({
  centro: z.preprocess(vazio, z.string().regex(FORMATO_DO_CENTRO).nullable()),
  valor: positivo,
});

export async function ratear(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem) return { erro: SEM_ACESSO };
  const id = z.string().uuid().safeParse(dados.get("id"));
  const valoresEnviados = dados.getAll("valor");
  const analise = z
    .array(parte)
    .min(1)
    .max(20)
    .safeParse(dados.getAll("centro").map((centro, i) => ({ centro, valor: valoresEnviados[i] })));
  if (!id.success || !analise.success) {
    return { erro: analise.error?.issues[0]?.message ?? "Confira as partes." };
  }
  const partes = analise.data;

  const atual = await quem.supabase
    .from("fin_lancamentos")
    .select("id, valor, grupo_id, parcela")
    .eq("id", id.data)
    .maybeSingle();
  if (!atual.data) return { erro: "Lançamento não encontrado." };
  if (partes.reduce((s, p) => s + p.valor, 0) !== atual.data.valor) {
    return { erro: "A soma das partes precisa ser igual ao valor do lançamento." };
  }

  let alvos = [{ id: atual.data.id as string, valor: atual.data.valor as number }];
  if (dados.get("proximas") === "sim" && atual.data.grupo_id) {
    const proximas = await quem.supabase
      .from("fin_lancamentos")
      .select("id, valor")
      .eq("grupo_id", atual.data.grupo_id)
      .gt("parcela", atual.data.parcela)
      .is("excluido_em", null);
    if (proximas.error) return { erro: "Não foi possível ratear." };
    alvos = [...alvos, ...proximas.data];
  }

  const ids = alvos.map((l) => l.id);
  // uma parte só não é rateio: o centro volta para o próprio lançamento
  const unico = partes.length === 1;
  const linhas = unico
    ? []
    : alvos.flatMap((l) => {
        const valores = repartirNaProporcao(partes.map((p) => p.valor), l.valor);
        return partes.map((p, i) => ({ lancamento_id: l.id, ...colunasDoCentro(p.centro), valor: valores[i] }));
      });

  const { error } = await quem.supabase.rpc("fin_ratear", { p_lancamentos: ids, p_partes: linhas });
  if (error) return { erro: "Não foi possível ratear. Confira os valores." };
  if (unico) {
    const volta = await quem.supabase.from("fin_lancamentos").update(colunasDoCentro(partes[0].centro)).in("id", ids);
    if (volta.error) return { erro: "Não foi possível salvar o centro de custo." };
  }
  await concluir(quem.pessoa.id, "rateou lançamento", "fin_lancamentos", id.data);
  return { sucesso: unico ? "Rateio desfeito." : "Rateio salvo." };
}
