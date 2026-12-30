import { NextResponse } from "next/server";
import { z } from "zod";

import { baixarArquivo } from "@/lib/arquivos-dados";
import { tipoDoComprovante } from "@/lib/comprovante";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";
import { exigirPessoaLogada } from "@/lib/sessao";
import { criarClienteDoServidor } from "@/lib/supabase/server";

const naoHa = () => new NextResponse(null, { status: 404 });

export async function GET(_requisicao: Request, { params }: { params: Promise<{ id: string }> }) {
  await exigirPessoaLogada();
  const { id } = await params;
  if (!(await podeVerFinanceiro()) || !z.string().uuid().safeParse(id).success) return naoHa();

  const supabase = await criarClienteDoServidor();
  const { data } = await supabase
    .from("fin_comprovantes")
    .select("caminho, nome_arquivo")
    .eq("id", id)
    .is("excluido_em", null)
    .maybeSingle();
  if (!data) return naoHa();

  const arquivo = await baixarArquivo(data.caminho);
  if (!arquivo) return naoHa();

  return new NextResponse(arquivo, {
    headers: {
      "Content-Type": tipoDoComprovante(data.nome_arquivo) ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(data.nome_arquivo)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
