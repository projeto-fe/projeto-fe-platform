"use client";

import { Mic, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AvisoDoFormulario, CampoTexto } from "@/components/ui/campo";
import { BotaoDeDitado } from "@/components/ui/campo-de-ditado";
import {
  Dialogo,
  DialogoCabecalho,
  DialogoConteudo,
  DialogoCorpo,
  DialogoDescricao,
  DialogoGatilho,
  DialogoRodape,
  DialogoTitulo,
} from "@/components/ui/dialogo";
import { entenderChamada, type PresencaDitada, type StatusDePresenca } from "@/lib/ditado";

import { lancarPresencas } from "./actions";

const ROTULOS: Record<StatusDePresenca, string> = {
  presente: "Presente",
  falta: "Falta",
  falta_justificada: "Justificada",
};

export function ChamadaPorVoz({
  atividadeId,
  data,
  criancas,
}: {
  atividadeId: string;
  data: string;
  criancas: { id: string; nome: string; apelido?: string | null }[];
}) {
  const [aberto, setAberto] = React.useState(false);
  const [texto, setTexto] = React.useState("");
  const [sugestao, setSugestao] = React.useState<ReturnType<typeof entenderChamada> | null>(null);
  const [ocupado, iniciar] = React.useTransition();
  const nomes = new Map(criancas.map((c) => [c.id, c.nome]));
  const presencas = sugestao?.presencas ?? [];

  function recomecar() {
    setTexto("");
    setSugestao(null);
  }

  function identificar(dito: string) {
    if (dito.trim()) setSugestao(entenderChamada(dito, criancas));
  }

  function mudar(novas: PresencaDitada[]) {
    setSugestao((atual) => atual && { ...atual, presencas: novas });
  }

  function marcar() {
    iniciar(async () => {
      const resultado = await lancarPresencas(atividadeId, data, presencas);
      if (resultado.erro) {
        toast.error(resultado.erro);
        return;
      }
      toast.success("Chamada atualizada.");
      recomecar();
      setAberto(false);
    });
  }

  return (
    <Dialogo
      open={aberto}
      onOpenChange={(valor) => {
        setAberto(valor);
        if (!valor) recomecar();
      }}
    >
      <DialogoGatilho asChild>
        <Button variant="brand">
          <Mic aria-hidden />
          Ditar chamada
        </Button>
      </DialogoGatilho>

      <DialogoConteudo>
        <DialogoCabecalho>
          <DialogoTitulo>Ditar chamada</DialogoTitulo>
          <DialogoDescricao>
            Diga quem chegou e quem faltou. Quem não for citado fica como está.
          </DialogoDescricao>
        </DialogoCabecalho>

        <DialogoCorpo className="flex flex-col gap-4">
          {sugestao ? (
            <>
              {sugestao.naoIdentificados.length > 0 ? (
                <AvisoDoFormulario tom="atencao">
                  Não sei quem é: {sugestao.naoIdentificados.join(", ")}. Marque na lista.
                </AvisoDoFormulario>
              ) : null}
              {presencas.length === 0 ? (
                <p className="text-sm text-ink-muted">Ninguém da lista foi reconhecido.</p>
              ) : null}

              <ul className="flex flex-col gap-2">
                {presencas.map((p) => (
                  <li
                    key={p.criancaId}
                    className="flex items-center gap-3 rounded-md border border-line px-3.5 py-2.5"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {nomes.get(p.criancaId)}
                    </span>
                    <span className="text-sm text-ink-muted">{ROTULOS[p.status]}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Tirar ${nomes.get(p.criancaId)}`}
                      onClick={() => mudar(presencas.filter((o) => o.criancaId !== p.criancaId))}
                    >
                      <X aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <BotaoDeDitado aoTranscrever={setTexto} aoParar={identificar} />
              <CampoTexto
                id="texto_da_chamada"
                rotulo="Ou escreva"
                value={texto}
                onChange={(evento) => setTexto(evento.target.value)}
              />
            </>
          )}
        </DialogoCorpo>

        <DialogoRodape>
          {sugestao ? (
            <>
              <Button type="button" variant="outline" onClick={recomecar} disabled={ocupado}>
                Ditar de novo
              </Button>
              <Button
                type="button"
                variant="brand"
                loading={ocupado}
                disabled={presencas.length === 0}
                onClick={marcar}
              >
                Confirmar {presencas.length}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="brand"
              disabled={!texto.trim()}
              onClick={() => identificar(texto)}
            >
              Identificar
            </Button>
          )}
        </DialogoRodape>
      </DialogoConteudo>
    </Dialogo>
  );
}
