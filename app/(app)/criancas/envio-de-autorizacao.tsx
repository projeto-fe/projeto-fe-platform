"use client";

import { Button } from "@/components/ui/button";
import { Campo, GradeDeCampos } from "@/components/ui/campo";
import { CampoData } from "@/components/ui/campo-data";
import { Card, CardBody, CardDescription, CardHeader, CardHeading, CardTitle } from "@/components/ui/card";
import { DialogoDeFormulario } from "@/components/ui/dialogo-de-formulario";
import { urlDoArquivo } from "@/lib/arquivos";

import { decidirAutorizacao } from "./autorizacao-actions";

export function EnvioParaConferir({
  envio,
}: {
  envio: { id: string; responsavel_nome: string; arquivo: string; enviado_em: string };
}) {
  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(envio.enviado_em));

  return (
    <Card>
      <CardHeader>
        <CardHeading>
          <CardTitle>Autorização de imagem para conferir</CardTitle>
          <CardDescription>
            Enviada por {envio.responsavel_nome} em {quando}.
          </CardDescription>
        </CardHeading>
      </CardHeader>
      <CardBody className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <a href={urlDoArquivo(envio.arquivo)} target="_blank" rel="noopener noreferrer">
            Abrir termo
          </a>
        </Button>
        <DialogoDeFormulario
          gatilho={<Button size="sm">Aprovar</Button>}
          titulo="Aprovar autorização"
          acao={decidirAutorizacao}
          rotulo="Aprovar"
        >
          <input type="hidden" name="envio" value={envio.id} />
          <input type="hidden" name="aprovar" value="sim" />
          <p className="text-sm text-ink-muted">Confira no arquivo se o termo está assinado pelo responsável.</p>
          <GradeDeCampos>
            <CampoData id="valida_ate" name="valida_ate" rotulo="Vale até (opcional)" />
          </GradeDeCampos>
        </DialogoDeFormulario>
        <DialogoDeFormulario
          gatilho={
            <Button size="sm" variant="ghost">
              Recusar
            </Button>
          }
          titulo="Recusar envio"
          acao={decidirAutorizacao}
          rotulo="Recusar"
        >
          <input type="hidden" name="envio" value={envio.id} />
          <input type="hidden" name="aprovar" value="nao" />
          <GradeDeCampos>
            <Campo id="motivo" name="motivo" rotulo="Motivo (a família vê)" maxLength={300} />
          </GradeDeCampos>
        </DialogoDeFormulario>
      </CardBody>
    </Card>
  );
}
