"use client";

import { Plus } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Campo, CampoSelecao, GradeDeCampos, SecaoDoFormulario } from "@/components/ui/campo";
import { Confirmacao } from "@/components/ui/confirmacao";
import { DialogoDeFormulario } from "@/components/ui/dialogo-de-formulario";
import { urlDoArquivo } from "@/lib/arquivos";
import { formatarNota, MATERIAS } from "@/lib/notas";
import { comArquivoReduzido } from "@/lib/reduzir-imagem";

import { carregarBoletins, excluirBoletim, salvarBoletim, type Boletim } from "./boletins-actions";

function Campos({ boletim }: { boletim?: Boletim }) {
  // linhas livres para matéria que não está na lista; a pessoa abre quantas precisar
  const [extras, setExtras] = React.useState(1);
  const nota = new Map(boletim?.notas.map((n) => [n.materia, formatarNota(n.nota)]));
  const materias = [
    ...MATERIAS,
    ...(boletim?.notas.map((n) => n.materia).filter((m) => !MATERIAS.includes(m)) ?? []),
  ];

  return (
    <GradeDeCampos>
      <Campo id="boletim_ano" name="ano" type="number" rotulo="Ano" colunas={6} defaultValue={boletim?.ano ?? new Date().getFullYear()} readOnly={Boolean(boletim)} />
      {boletim ? (
        <>
          <input type="hidden" name="bimestre" value={boletim.bimestre} />
          <p className="col-span-full text-sm text-ink-muted">{boletim.bimestre}º bimestre</p>
        </>
      ) : (
        <CampoSelecao
          id="boletim_bimestre"
          name="bimestre"
          rotulo="Bimestre"
          colunas={6}
          opcoes={[1, 2, 3, 4].map((b) => ({ value: String(b), label: `${b}º bimestre` }))}
        />
      )}
      <div className="col-span-full grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-2 text-sm">
        {materias.map((m) => (
          <React.Fragment key={m}>
            <span>{m}</span>
            <input type="hidden" name="materia" value={m} />
            <input name="nota" aria-label={`Nota de ${m}`} inputMode="decimal" defaultValue={nota.get(m)} className="h-10 rounded-md border border-line-strong bg-surface-raised px-3 text-right text-base" />
          </React.Fragment>
        ))}
        {Array.from({ length: extras }, (_, i) => (
          <React.Fragment key={i}>
            <input name="materia" aria-label="Outra matéria" placeholder="Outra matéria" maxLength={60} className="h-10 rounded-md border border-line-strong bg-surface-raised px-3 text-base" />
            <input name="nota" aria-label="Nota da outra matéria" inputMode="decimal" className="h-10 rounded-md border border-line-strong bg-surface-raised px-3 text-right text-base" />
          </React.Fragment>
        ))}
      </div>
      <div className="col-span-full">
        <Button type="button" variant="outline" size="sm" onClick={() => setExtras((n) => n + 1)}>
          <Plus aria-hidden /> Adicionar matéria
        </Button>
      </div>
      <Campo id="boletim_arquivo" name="arquivo" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" rotulo={boletim?.arquivo ? "Trocar a foto do boletim" : "Foto do boletim (ou PDF)"} />
      <Campo id="boletim_observacao" name="observacao" rotulo="Observação" maxLength={500} defaultValue={boletim?.observacao ?? ""} />
    </GradeDeCampos>
  );
}

export function Boletins({ criancaId }: { criancaId: string }) {
  const [estado, setEstado] = React.useState<{ boletins?: Boletim[]; erro?: string }>({});

  const recarregar = React.useCallback(async () => {
    setEstado(await carregarBoletins(criancaId));
  }, [criancaId]);

  React.useEffect(() => {
    let vale = true;
    carregarBoletins(criancaId).then((r) => vale && setEstado(r));
    return () => {
      vale = false;
    };
  }, [criancaId]);

  const salvar = async (anterior: { erro?: string; sucesso?: string }, dados: FormData) => {
    const resultado = await salvarBoletim(anterior, await comArquivoReduzido(dados));
    if (resultado.sucesso) await recarregar();
    return resultado;
  };

  const dialogo = (gatilho: React.ReactNode, boletim?: Boletim) => (
    <DialogoDeFormulario gatilho={gatilho} titulo={boletim ? "Editar notas" : "Lançar notas"} acao={salvar}>
      <input type="hidden" name="crianca_id" value={criancaId} />
      <Campos boletim={boletim} />
    </DialogoDeFormulario>
  );

  return (
    <SecaoDoFormulario id="notas" titulo="Notas da escola" descricao="Um boletim por bimestre.">
      <div className="flex flex-col gap-3">
        {estado.erro ? <p className="text-sm text-negative-strong">{estado.erro}</p> : null}
        {!estado.erro && !estado.boletins ? <p className="text-sm text-ink-muted">Buscando...</p> : null}
        {estado.boletins?.length === 0 ? <p className="text-sm text-ink-muted">Nenhum boletim lançado.</p> : null}

        {estado.boletins?.length ? (
          <ul className="flex flex-col divide-y divide-line text-sm">
            {estado.boletins.map((b) => (
              <li key={b.id} className="flex flex-col gap-1 py-2.5">
                <span className="font-semibold">
                  {b.ano} · {b.bimestre}º bimestre
                </span>
                <span className="text-ink-muted">
                  {b.notas.map((n) => `${n.materia} ${formatarNota(n.nota)}`).join(" · ") || "Só a foto"}
                  {b.observacao ? ` · ${b.observacao}` : ""}
                </span>
                <span className="flex flex-wrap items-center gap-3">
                  {b.arquivo ? (
                    <a href={urlDoArquivo(b.arquivo)} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline">
                      Abrir boletim
                    </a>
                  ) : null}
                  {dialogo(
                    <Button type="button" variant="ghost" size="sm">
                      Editar
                    </Button>,
                    b,
                  )}
                  <Confirmacao
                    titulo={`Excluir o ${b.bimestre}º bimestre de ${b.ano}?`}
                    descricao="As notas e a foto são apagadas."
                    rotuloConfirmar="Excluir"
                    perigoso
                    acao={async (dados) => {
                      await excluirBoletim(dados);
                      await recarregar();
                    }}
                    campos={{ id: b.id }}
                  >
                    <Button type="button" variant="ghost" size="sm">
                      Excluir
                    </Button>
                  </Confirmacao>
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {dialogo(
          <Button type="button" variant="outline" size="sm" className="self-start">
            <Plus aria-hidden /> Lançar notas
          </Button>,
        )}
      </div>
    </SecaoDoFormulario>
  );
}
