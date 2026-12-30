"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { registrarAuditoria } from "@/lib/auditoria";
import { caminhoFotoDaCrianca } from "@/lib/fotos";
import { enviarFoto, removerFoto } from "@/lib/fotos-dados";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { carregarImagem } from "./imagem-dados";
import { gravarRegistroDeImagem, lerRegistroDeImagem } from "./imagem-registro";
import { montarValores, TAMANHOS_DE_UNIFORME, type ValoresDaCrianca } from "./valores";

export type EstadoDaCrianca = { erro?: string; sucesso?: string };

const NAO_SALVOU = "Não foi possível salvar. Confira os campos e tente de novo.";

const opcional = (esquema: z.ZodString) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), esquema.optional());

const numeroOpcional = (min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : Number(v)),
    z.number().min(min).max(max).optional(),
  );

const cadastro = z.object({
  nome_completo: z.string().trim().min(3, "Informe o nome completo."),
  apelido: opcional(z.string().trim().max(40)),
  data_nascimento: z.string().min(1, "Informe a data de nascimento."),
  tem_problema_saude: z.coerce.boolean(),
  observacao_saude: opcional(z.string().max(300)),
  peso_kg: numeroOpcional(5, 200),
  altura_m: numeroOpcional(0.5, 2.5),
  numero_calcado: numeroOpcional(10, 50),
  uniforme: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.enum(TAMANHOS_DE_UNIFORME).optional(),
  ),
  observacoes_gerais: opcional(z.string().max(1000)),
  atividades: z.array(z.string().uuid()).default([]),

  // sensíveis
  cep: opcional(z.string().max(9)),
  logradouro: opcional(z.string().max(160)),
  numero: opcional(z.string().max(12)),
  complemento: opcional(z.string().max(80)),
  bairro: opcional(z.string().max(80)),
  cidade: opcional(z.string().max(80)),
  uf: opcional(z.string().length(2)),
  telefone_principal: opcional(z.string().max(20)),
  telefone_secundario: opcional(z.string().max(20)),
  nome_mae: opcional(z.string().max(120)),
  nome_pai: opcional(z.string().max(120)),
  autorizacao_responsavel_nome: opcional(z.string().max(120)),
  autorizacao_data: opcional(z.string()),
});

function lerFormulario(dados: FormData) {
  const bruto = Object.fromEntries(dados.entries());
  return cadastro.safeParse({
    ...bruto,
    tem_problema_saude: dados.get("tem_problema_saude") === "sim",
    atividades: dados.getAll("atividades").map(String),
  });
}

export async function salvarCrianca(
  _anterior: EstadoDaCrianca,
  dados: FormData,
): Promise<EstadoDaCrianca> {
  const pessoa = await exigirPessoaLogada();
  const analise = lerFormulario(dados);

  if (!analise.success) {
    return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
  }

  // Só coordenação e administração registram; confere antes de gravar o resto.
  const imagem =
    pessoa.isAdmin || pessoa.coordenaAlgumaArea ? lerRegistroDeImagem(dados) : { registro: null };
  if (imagem.erro) return { erro: imagem.erro };

  const v = analise.data;
  const id = dados.get("id") ? String(dados.get("id")) : null;
  const supabase = await criarClienteDoServidor();

  const basico = {
    nome_completo: v.nome_completo,
    apelido: v.apelido ?? null,
    data_nascimento: v.data_nascimento,
    tem_problema_saude: v.tem_problema_saude,
    observacao_saude: v.observacao_saude ?? null,
    // inteiros: gramas e centímetros, nunca ponto flutuante
    peso_g: v.peso_kg ? Math.round(v.peso_kg * 1000) : null,
    altura_cm: v.altura_m ? Math.round(v.altura_m * 100) : null,
    numero_calcado: v.numero_calcado ?? null,
    uniforme: v.uniforme ?? null,
    observacoes_gerais: v.observacoes_gerais ?? null,
  };

  let criancaId = id;

  if (id) {
    const { error } = await supabase.from("criancas").update(basico).eq("id", id);
    if (error) return { erro: NAO_SALVOU };
  } else {
    const { data, error } = await supabase
      .from("criancas")
      .insert({ ...basico, criado_por: pessoa.id })
      .select("id")
      .single();
    if (error || !data) return { erro: NAO_SALVOU };
    criancaId = data.id;
  }

  // Dado sensível vive em tabela própria, e só coordenação e administração
  // conseguem escrever. Voluntário salva o cadastro básico e esta parte é
  // simplesmente ignorada pela política do banco.
  if (pessoa.isAdmin || pessoa.coordenaAlgumaArea) {
    await supabase.from("criancas_dados_sensiveis").upsert(
      {
        crianca_id: criancaId!,
        cep: v.cep ?? null,
        logradouro: v.logradouro ?? null,
        numero: v.numero ?? null,
        complemento: v.complemento ?? null,
        bairro: v.bairro ?? null,
        cidade: v.cidade ?? null,
        uf: v.uf ?? null,
        telefone_principal: v.telefone_principal ?? null,
        telefone_secundario: v.telefone_secundario ?? null,
        nome_mae: v.nome_mae ?? null,
        nome_pai: v.nome_pai ?? null,
        autorizacao_responsavel_nome: v.autorizacao_responsavel_nome ?? null,
        autorizacao_data: v.autorizacao_data ?? null,
        autorizacao_colhida_por: v.autorizacao_responsavel_nome ? pessoa.id : null,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: "crianca_id" },
    );
  }

  // Inscrições: troca o conjunto inteiro pelo que veio do formulário.
  await supabase.from("crianca_atividades").delete().eq("crianca_id", criancaId!);
  if (v.atividades.length > 0) {
    await supabase
      .from("crianca_atividades")
      .insert(v.atividades.map((atividade_id) => ({ crianca_id: criancaId!, atividade_id })));
  }

  revalidatePath("/criancas");
  revalidatePath("/");

  // Sem redirect: quem chamou decide o que fazer. O diálogo fecha sobre a
  // lista já atualizada; a página própria volta para a lista.
  const salvo = id ? "Cadastro atualizado." : "Criança cadastrada.";
  if (imagem.registro) {
    const { erro } = await gravarRegistroDeImagem(supabase, pessoa.id, criancaId!, imagem.registro);
    if (erro) {
      const aviso = `O uso de imagem não foi registrado: ${erro}`;
      // Cadastro novo já existe: devolver erro faria salvar de novo e duplicar.
      return id ? { erro: aviso } : { sucesso: `${salvo} ${aviso}` };
    }
  }

  return { sucesso: salvo };
}

/**
 * Carrega o cadastro de uma criança para abrir no diálogo da lista.
 *
 * Só o diálogo usa: a página `/criancas/[id]` já lê tudo no servidor. Roda
 * com a sessão de quem pediu, então a política do banco decide sozinha se os
 * dados sensíveis vêm ou não.
 */
export async function carregarCadastroDaCrianca(
  id: string,
): Promise<{ valores?: ValoresDaCrianca; erro?: string }> {
  await exigirPessoaLogada();
  const supabase = await criarClienteDoServidor();

  const [crianca, sensiveis, inscricoes, imagem] = await Promise.all([
    supabase.from("criancas").select("*").eq("id", id).maybeSingle(),
    supabase.from("criancas_dados_sensiveis").select("*").eq("crianca_id", id).maybeSingle(),
    supabase.from("crianca_atividades").select("atividade_id").eq("crianca_id", id),
    carregarImagem(supabase, id),
  ]);

  if (!crianca.data) return { erro: "Este cadastro não existe mais." };

  return {
    valores: { ...montarValores(crianca.data, sensiveis.data, inscricoes.data ?? []), imagem },
  };
}

/**
 * Tira a criança da operação sem apagar nada.
 *
 * É o caminho normal para quem saiu do projeto: o cadastro some das listas e
 * dos lançamentos, mas a pontuação do ano continua existindo e explicável.
 * Coordenação decide isso; voluntário não.
 */
export async function alternarAtivoDaCrianca(dados: FormData) {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin && !pessoa.coordenaAlgumaArea) return;

  const id = String(dados.get("crianca_id"));
  const ativar = dados.get("ativar") === "sim";

  const supabase = await criarClienteDoServidor();
  const { error } = await supabase.from("criancas").update({ ativo: ativar }).eq("id", id);
  if (error) return;

  await registrarAuditoria({
    atorId: pessoa.id,
    acao: ativar ? "reativou criança" : "desativou criança",
    entidade: "criancas",
    entidadeId: id,
    detalhe: { nome: String(dados.get("nome") ?? "") },
    sensivel: true,
  });

  revalidatePath("/criancas");
  revalidatePath("/");
}

/**
 * Apaga o cadastro de vez. Só administrador, e só enquanto não houver
 * pontuação lançada.
 *
 * A chave estrangeira de `pontuacao_eventos` é `on delete cascade`: apagar uma
 * criança com histórico levaria junto os lançamentos que sustentam o ranking
 * do ano, e ninguém conseguiria mais explicar à turma por que as posições
 * mudaram. Quem já pontuou se desativa, não se apaga.
 */
export async function excluirCrianca(dados: FormData) {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin) return;

  const id = String(dados.get("crianca_id"));
  const supabase = await criarClienteDoServidor();

  const { count } = await supabase
    .from("pontuacao_eventos")
    .select("id", { count: "exact", head: true })
    .eq("crianca_id", id);

  if ((count ?? 0) > 0) return;

  const { error } = await supabase.from("criancas").delete().eq("id", id);
  if (error) return;

  await registrarAuditoria({
    atorId: pessoa.id,
    acao: "excluiu cadastro de criança",
    entidade: "criancas",
    entidadeId: id,
    detalhe: { nome: String(dados.get("nome") ?? "") },
    sensivel: true,
  });

  revalidatePath("/criancas");
  revalidatePath("/");
}

export type EstadoDaFoto = { erro?: string };

/**
 * Foto de criança, visível a toda a equipe (mesmo acesso do cadastro
 * básico), decidida ao lado da Spec 0001, que originalmente excluía isso.
 */
export async function enviarFotoDaCrianca(
  _anterior: EstadoDaFoto,
  dados: FormData,
): Promise<EstadoDaFoto> {
  await exigirPessoaLogada();

  const criancaId = String(dados.get("crianca_id"));
  const arquivo = dados.get("foto");
  if (!(arquivo instanceof File)) return { erro: "Escolha um arquivo de imagem." };

  const resultado = await enviarFoto(caminhoFotoDaCrianca(criancaId), arquivo);
  if (resultado.erro) return resultado;

  revalidatePath("/criancas");
  revalidatePath(`/criancas/${criancaId}`);
  return {};
}

export async function removerFotoDaCrianca(dados: FormData) {
  await exigirPessoaLogada();

  const criancaId = String(dados.get("crianca_id"));
  await removerFoto(caminhoFotoDaCrianca(criancaId));

  revalidatePath("/criancas");
  revalidatePath(`/criancas/${criancaId}`);
}
