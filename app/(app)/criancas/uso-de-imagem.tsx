"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Campo, CampoSelecao, GradeDeCampos, SecaoDoFormulario } from "@/components/ui/campo";
import { CampoData } from "@/components/ui/campo-data";
import { urlDoArquivo } from "@/lib/arquivos";
import { SITUACOES_DE_IMAGEM } from "@/lib/imagem";

import type { ImagemDaCrianca } from "./valores";

const dia = (iso: string) => iso.split("-").reverse().join("/");

export function UsoDeImagem({
  imagem,
  podeRegistrar,
  hoje,
}: {
  imagem?: ImagemDaCrianca;
  podeRegistrar: boolean;
  hoje: string;
}) {
  const [situacao, setSituacao] = useState("");
  const atual = imagem ? imagem.situacao : "sem_registro";

  return (
    <SecaoDoFormulario id="uso-de-imagem" titulo="Uso de imagem" descricao="Só fotografe quem está como Autorizado.">
      <div className="flex flex-col gap-4">
        {atual ? (
          <Badge variant={SITUACOES_DE_IMAGEM[atual].tom} ponto className="self-start">
            {SITUACOES_DE_IMAGEM[atual].rotulo}
          </Badge>
        ) : (
          <p className="text-sm text-negative-strong">Não foi possível consultar. Na dúvida, não fotografe.</p>
        )}

        {podeRegistrar ? (
          <GradeDeCampos>
            <CampoSelecao
              id="imagem_situacao"
              name="imagem_situacao"
              rotulo="Registrar"
              colunas={12}
              value={situacao}
              onValueChange={setSituacao}
              placeholder="Nada a registrar"
              opcoes={[
                { value: "autorizada", label: "Responsável autorizou" },
                { value: "enviada", label: "Termo enviado aos pais" },
                { value: "recusada", label: "Responsável não autorizou" },
                { value: "revogada", label: "Responsável revogou" },
              ]}
            />
            {situacao ? (
              <>
                <Campo id="imagem_responsavel" name="imagem_responsavel" rotulo="Nome do responsável" colunas={6} />
                <CampoData id="imagem_data" name="imagem_data" rotulo="Data" colunas={6} defaultValue={hoje} max={hoje} />
                {situacao === "autorizada" ? (
                  <CampoData id="imagem_valida_ate" name="imagem_valida_ate" rotulo="Vale até (opcional)" colunas={6} />
                ) : null}
                <Campo
                  id="arquivo"
                  name="arquivo"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  rotulo={situacao === "autorizada" ? "Termo assinado (PDF ou foto)" : "Termo (opcional)"}
                  colunas={12}
                />
                <Campo
                  id="imagem_observacao"
                  name="imagem_observacao"
                  rotulo="Observação"
                  colunas={12}
                  maxLength={500}
                />
              </>
            ) : null}
          </GradeDeCampos>
        ) : null}

        {imagem && imagem.historico.length > 0 ? (
          <ul className="flex flex-col divide-y divide-line text-sm">
            {imagem.historico.map((h) => (
              <li key={h.id} className="flex flex-col gap-0.5 py-2">
                <span className="font-semibold">
                  {dia(h.data)} · {SITUACOES_DE_IMAGEM[h.situacao].rotulo}
                </span>
                <span className="text-ink-muted">
                  {[h.responsavel_nome, h.valida_ate ? `vale até ${dia(h.valida_ate)}` : null, h.observacao]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {h.arquivo ? (
                  <a
                    href={urlDoArquivo(h.arquivo)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-fit font-semibold text-brand-ink underline"
                  >
                    Abrir termo
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </SecaoDoFormulario>
  );
}
