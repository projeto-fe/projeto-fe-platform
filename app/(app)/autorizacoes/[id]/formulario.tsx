"use client";

import { AlertCircle } from "lucide-react";
import { useActionState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AvisoDoFormulario, Campo, CampoSelecao, GradeDeCampos } from "@/components/ui/campo";
import { CampoData } from "@/components/ui/campo-data";
import { comArquivoReduzido } from "@/lib/reduzir-imagem";

import { registrarImagem, type EstadoDoRegistro } from "../actions";

async function enviar(anterior: EstadoDoRegistro, dados: FormData) {
  const resultado = await registrarImagem(anterior, await comArquivoReduzido(dados));
  if (resultado.sucesso) toast.success(resultado.sucesso);
  return resultado;
}

export function FormularioDeImagem({ criancaId }: { criancaId: string }) {
  const [estado, acao, enviando] = useActionState(enviar, {});
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

  return (
    <form action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="crianca_id" value={criancaId} />
      <GradeDeCampos>
        <CampoSelecao
          id="situacao"
          name="situacao"
          rotulo="O que aconteceu"
          colunas={6}
          defaultValue="autorizada"
          opcoes={[
            { value: "autorizada", label: "Responsável autorizou" },
            { value: "enviada", label: "Termo enviado aos pais" },
            { value: "recusada", label: "Responsável não autorizou" },
            { value: "revogada", label: "Responsável revogou" },
          ]}
        />
        <Campo id="responsavel_nome" name="responsavel_nome" rotulo="Nome do responsável" colunas={6} />
        <CampoData id="data" name="data" rotulo="Data" colunas={6} defaultValue={hoje} max={hoje} />
        <CampoData id="valida_ate" name="valida_ate" rotulo="Vale até (opcional)" colunas={6} />
        <Campo
          id="arquivo"
          name="arquivo"
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          rotulo="Termo assinado (obrigatório ao autorizar)"
          colunas={12}
        />
        <Campo id="observacao" name="observacao" rotulo="Observação" colunas={12} maxLength={500} />
      </GradeDeCampos>
      {estado.erro ? (
        <AvisoDoFormulario tom="erro" icone={<AlertCircle />}>
          {estado.erro}
        </AvisoDoFormulario>
      ) : null}
      <Button type="submit" loading={enviando} className="self-start">
        Registrar
      </Button>
    </form>
  );
}
