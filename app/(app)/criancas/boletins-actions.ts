"use server";

import { z } from "zod";

import { apagarArquivo, enviarArquivo } from "@/lib/arquivos-dados";
import { registrarAuditoria } from "@/lib/auditoria";
import { lerNota } from "@/lib/notas";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export type Boletim = {
  id: string;
  ano: number;
  bimestre: number;
  arquivo: string | null;
  observacao: string | null;
  notas: { materia: string; nota: number }[];
};

type Estado = { erro?: string; sucesso?: string };

const SO_COORDENACAO = "Só a coordenação vê e lança notas.";

async function entrar() {
  const pessoa = await exigirPessoaLogada();
  if (!pessoa.isAdmin && !pessoa.coordenaAlgumaArea) return null;
  return { pessoa, supabase: await criarClienteDoServidor() };
}

export async function carregarBoletins(criancaId: string): Promise<{ boletins?: Boletim[]; erro?: string }> {
  const quem = await entrar();
  if (!quem) return { erro: SO_COORDENACAO };
  const { data, error } = await quem.supabase
    .from("boletins")
    .select("id, ano, bimestre, arquivo, observacao, notas:notas_escolares(materia, nota)")
    .eq("crianca_id", criancaId)
    .order("ano", { ascending: false })
    .order("bimestre", { ascending: false });
  if (error) return { erro: "Não foi possível consultar as notas." };
  return { boletins: data as Boletim[] };
}

const boletim = z.object({
  crianca_id: z.string().uuid(),
  ano: z.coerce.number().int().min(2000, "Confira o ano.").max(2100, "Confira o ano."),
  bimestre: z.coerce.number().int().min(1).max(4),
  observacao: z.string().trim().max(500),
});

export async function salvarBoletim(_: Estado, dados: FormData): Promise<Estado> {
  const quem = await entrar();
  if (!quem) return { erro: SO_COORDENACAO };
  const analise = boletim.safeParse(Object.fromEntries(dados.entries()));
  if (!analise.success) return { erro: analise.error.issues[0]?.message ?? "Confira os campos." };
  const v = analise.data;

  const materias = dados.getAll("materia").map((m) => String(m).trim());
  const valores = dados.getAll("nota").map((n) => String(n).trim());
  const notas: { materia: string; nota: number }[] = [];
  for (const [i, texto] of valores.entries()) {
    if (!texto) continue;
    const materia = materias[i];
    if (!materia) return { erro: "Escreva o nome da matéria ao lado da nota." };
    if (notas.some((n) => n.materia.toLowerCase() === materia.toLowerCase())) {
      return { erro: `${materia} aparece duas vezes.` };
    }
    const nota = lerNota(texto);
    if (nota === null) return { erro: `${materia}: use uma nota de 0 a 10, como 7,5.` };
    notas.push({ materia, nota });
  }

  const enviado = dados.get("arquivo");
  const arquivo = enviado instanceof File && enviado.size > 0 ? enviado : null;

  const anterior = await quem.supabase
    .from("boletins")
    .select("arquivo")
    .eq("crianca_id", v.crianca_id)
    .eq("ano", v.ano)
    .eq("bimestre", v.bimestre)
    .maybeSingle();

  if (notas.length === 0 && !arquivo && !anterior.data?.arquivo) {
    return { erro: "Informe pelo menos uma nota ou envie a foto do boletim." };
  }

  const caminho = arquivo ? `boletim/${crypto.randomUUID()}` : null;
  if (arquivo && caminho) {
    const envio = await enviarArquivo(caminho, arquivo);
    if (envio.erro) return { erro: envio.erro };
  }

  const { data: id, error } = await quem.supabase.rpc("salvar_boletim", {
    p_crianca: v.crianca_id,
    p_ano: v.ano,
    p_bimestre: v.bimestre,
    p_notas: notas,
    p_arquivo: caminho,
    p_observacao: v.observacao || null,
  });
  if (error) {
    if (caminho) await apagarArquivo(caminho);
    return { erro: "Não foi possível salvar as notas." };
  }
  if (caminho && anterior.data?.arquivo) await apagarArquivo(anterior.data.arquivo);

  await registrarAuditoria({
    atorId: quem.pessoa.id,
    acao: "lançou boletim",
    entidade: "boletins",
    entidadeId: String(id),
    sensivel: true,
  });
  return { sucesso: "Notas salvas." };
}

export async function excluirBoletim(dados: FormData) {
  const quem = await entrar();
  if (!quem) throw new Error(SO_COORDENACAO);
  const id = String(dados.get("id"));
  const { data, error } = await quem.supabase.from("boletins").delete().eq("id", id).select("arquivo").single();
  if (error) throw new Error(error.message);
  if (data.arquivo) await apagarArquivo(data.arquivo);
  await registrarAuditoria({
    atorId: quem.pessoa.id,
    acao: "excluiu boletim",
    entidade: "boletins",
    entidadeId: id,
    sensivel: true,
  });
}
