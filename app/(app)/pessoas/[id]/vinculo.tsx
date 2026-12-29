"use client";

import { Button } from "@/components/ui/button";
import { CampoSelecao, GradeDeCampos } from "@/components/ui/campo";
import { DialogoDeFormulario } from "@/components/ui/dialogo-de-formulario";

import { salvarVinculo } from "../actions";

export function DialogoDeVinculo({ perfilId, atual }: { perfilId: string; atual?: string }) {
  return (
    <DialogoDeFormulario gatilho={<Button variant="outline" size="sm">Alterar</Button>} titulo="Vínculo com o projeto" acao={salvarVinculo}>
      <input type="hidden" name="perfil_id" value={perfilId} />
      <GradeDeCampos>
        <CampoSelecao
          id="vinculo"
          name="vinculo"
          rotulo="Vínculo"
          defaultValue={atual ?? "voluntario"}
          opcoes={[
            { value: "voluntario", label: "Voluntário" },
            { value: "remunerado", label: "Remunerado" },
          ]}
        />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}
