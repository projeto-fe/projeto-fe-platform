"use client";

import { Campo, CampoSelecao, GradeDeCampos } from "@/components/ui/campo";
import { DialogoDeFormulario } from "@/components/ui/dialogo-de-formulario";

import { salvarColaborador } from "./actions";

export type Colaborador = {
  id: string;
  perfil_id: string | null;
  nome: string;
  funcao: string | null;
  salario: number;
  dia_pagamento: number;
  ativo: boolean;
};

export function DialogoDeColaborador({
  colaborador,
  sugestao,
  pessoas,
  gatilho,
}: {
  colaborador?: Colaborador;
  /** Pessoa da equipe marcada como remunerada e ainda sem salário. */
  sugestao?: { id: string; nome: string };
  pessoas: { id: string; nome: string }[];
  gatilho: React.ReactNode;
}) {
  return (
    <DialogoDeFormulario gatilho={gatilho} titulo={colaborador ? "Editar colaborador" : "Novo colaborador"} acao={salvarColaborador}>
      {colaborador ? <input type="hidden" name="id" value={colaborador.id} /> : null}
      <GradeDeCampos>
        <Campo id="nome" name="nome" rotulo="Nome" obrigatorio maxLength={120} defaultValue={colaborador?.nome ?? sugestao?.nome} />
        <CampoSelecao
          id="perfil_id"
          name="perfil_id"
          rotulo="Acesso ao sistema"
          defaultValue={colaborador?.perfil_id ?? sugestao?.id ?? ""}
          opcoes={[{ value: "", label: "Não usa o sistema" }, ...pessoas.map((p) => ({ value: p.id, label: p.nome }))]}
        />
        <Campo id="funcao" name="funcao" rotulo="Função" maxLength={80} defaultValue={colaborador?.funcao ?? ""} />
        <Campo
          id="salario"
          name="salario"
          rotulo="Salário mensal (R$)"
          inputMode="decimal"
          obrigatorio
          colunas={6}
          defaultValue={colaborador ? (colaborador.salario / 100).toFixed(2).replace(".", ",") : ""}
        />
        <Campo id="dia_pagamento" name="dia_pagamento" rotulo="Dia do pagamento" type="number" min={1} max={28} obrigatorio colunas={6} defaultValue={colaborador?.dia_pagamento ?? 5} />
        <CampoSelecao
          id="ativo"
          name="ativo"
          rotulo="Situação"
          defaultValue={colaborador?.ativo === false ? "nao" : "sim"}
          opcoes={[
            { value: "sim", label: "Na folha" },
            { value: "nao", label: "Fora da folha" },
          ]}
        />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}
