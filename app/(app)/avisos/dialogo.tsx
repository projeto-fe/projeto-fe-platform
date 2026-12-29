"use client";

import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Campo, CampoSelecao, CampoTexto, GradeDeCampos } from "@/components/ui/campo";
import { DialogoDeFormulario } from "@/components/ui/dialogo-de-formulario";

import { publicarAviso } from "./actions";
import { PUBLICOS } from "./publicos";

export function NovoAviso() {
  return (
    <DialogoDeFormulario
      gatilho={
        <Button>
          <Plus aria-hidden /> Novo aviso
        </Button>
      }
      titulo="Novo aviso"
      acao={publicarAviso}
      rotulo="Publicar"
    >
      <GradeDeCampos>
        <CampoSelecao
          id="publico"
          name="publico"
          rotulo="Para quem"
          obrigatorio
          opcoes={Object.entries(PUBLICOS).map(([value, label]) => ({ value, label }))}
        />
        <Campo id="titulo" name="titulo" rotulo="Título" obrigatorio maxLength={120} />
        <CampoTexto id="texto" name="texto" rotulo="Aviso" obrigatorio maxLength={2000} rows={6} />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}
