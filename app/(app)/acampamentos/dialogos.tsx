"use client";

import { Campo, CampoSelecao, GradeDeCampos } from "@/components/ui/campo";
import { CampoData } from "@/components/ui/campo-data";
import { OpcaoMarcavel } from "@/components/ui/checkbox";
import { DialogoDeFormulario } from "@/components/ui/dialogo-de-formulario";
import { urlDoArquivo } from "@/lib/arquivos";
import { comArquivoReduzido } from "@/lib/reduzir-imagem";

import { criarItem, incluirCriancas, registrarAutorizacao, salvarAcampamento, type Estado } from "./actions";

export type ValoresDoAcampamento = {
  id: string;
  nome: string;
  local: string;
  inicio: string;
  fim: string;
  vagas: string;
  custo: string;
  observacao: string;
};

export function DialogoDeAcampamento({
  gatilho,
  valores,
}: {
  gatilho: React.ReactNode;
  valores?: ValoresDoAcampamento;
}) {
  return (
    <DialogoDeFormulario
      gatilho={gatilho}
      titulo={valores ? "Editar acampamento" : "Novo acampamento"}
      acao={salvarAcampamento}
    >
      {valores ? <input type="hidden" name="id" value={valores.id} /> : null}
      <GradeDeCampos>
        <Campo id="nome" name="nome" rotulo="Nome" obrigatorio maxLength={120} defaultValue={valores?.nome} />
        <Campo id="local" name="local" rotulo="Local" maxLength={160} defaultValue={valores?.local} />
        <CampoData id="inicio" name="inicio" rotulo="Ida" colunas={6} obrigatorio defaultValue={valores?.inicio} />
        <CampoData id="fim" name="fim" rotulo="Volta" colunas={6} obrigatorio defaultValue={valores?.fim} />
        <Campo id="vagas" name="vagas" type="number" min={1} rotulo="Vagas" colunas={6} defaultValue={valores?.vagas} />
        <Campo id="custo" name="custo" inputMode="decimal" placeholder="0,00" rotulo="Custo por criança (R$)" colunas={6} defaultValue={valores?.custo} />
        <Campo id="observacao" name="observacao" rotulo="Observação" maxLength={1000} defaultValue={valores?.observacao} />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}

export function DialogoDeInclusao({
  gatilho,
  acampamentoId,
  criancas,
}: {
  gatilho: React.ReactNode;
  acampamentoId: string;
  criancas: { id: string; nome: string }[];
}) {
  return (
    <DialogoDeFormulario gatilho={gatilho} titulo="Incluir crianças" acao={incluirCriancas} rotulo="Incluir">
      <input type="hidden" name="acampamento_id" value={acampamentoId} />
      {criancas.length === 0 ? (
        <p className="text-sm text-ink-muted">Todas as crianças ativas já estão na lista.</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {criancas.map((c) => (
            <OpcaoMarcavel key={c.id} id={`incluir-${c.id}`} name="crianca_id" value={c.id} titulo={c.nome} />
          ))}
        </div>
      )}
    </DialogoDeFormulario>
  );
}

const registrarComArquivoReduzido = async (anterior: Estado, dados: FormData) =>
  registrarAutorizacao(anterior, await comArquivoReduzido(dados));

export type Registro = {
  id: string;
  rotulo: string;
  detalhe: string;
  arquivo: string | null;
};

export function DialogoDeAutorizacao({
  gatilho,
  acampamentoId,
  criancaId,
  nome,
  hoje,
  historico,
}: {
  gatilho: React.ReactNode;
  acampamentoId: string;
  criancaId: string;
  nome: string;
  hoje: string;
  historico: Registro[];
}) {
  return (
    <DialogoDeFormulario gatilho={gatilho} titulo={`Autorização de ${nome}`} acao={registrarComArquivoReduzido} rotulo="Registrar">
      <input type="hidden" name="acampamento_id" value={acampamentoId} />
      <input type="hidden" name="crianca_id" value={criancaId} />
      <GradeDeCampos>
        <CampoSelecao
          id="situacao"
          name="situacao"
          rotulo="O que aconteceu"
          defaultValue="autorizada"
          opcoes={[
            { value: "autorizada", label: "Responsável autorizou" },
            { value: "enviada", label: "Termo enviado aos pais" },
            { value: "recusada", label: "Responsável não autorizou" },
            { value: "revogada", label: "Responsável revogou" },
          ]}
        />
        <Campo id="responsavel_nome" name="responsavel_nome" rotulo="Nome do responsável" colunas={8} maxLength={120} />
        <CampoData id="data" name="data" rotulo="Data" colunas={4} defaultValue={hoje} max={hoje} />
        <Campo id="arquivo" name="arquivo" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" rotulo="Termo assinado (PDF ou foto)" />
        <Campo id="observacao" name="observacao" rotulo="Observação" maxLength={500} />
      </GradeDeCampos>
      {historico.length > 0 ? (
        <ul className="mt-4 flex flex-col divide-y divide-line text-sm">
          {historico.map((h) => (
            <li key={h.id} className="flex flex-col gap-0.5 py-2">
              <span className="font-semibold">{h.rotulo}</span>
              <span className="text-ink-muted">{h.detalhe}</span>
              {h.arquivo ? (
                <a href={urlDoArquivo(h.arquivo)} target="_blank" rel="noopener noreferrer" className="w-fit font-semibold text-brand-ink underline">
                  Abrir termo
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </DialogoDeFormulario>
  );
}

export function DialogoDeItem({ gatilho, acampamentoId }: { gatilho: React.ReactNode; acampamentoId: string }) {
  return (
    <DialogoDeFormulario gatilho={gatilho} titulo="Novo item de conferência" acao={criarItem} rotulo="Criar">
      <input type="hidden" name="acampamento_id" value={acampamentoId} />
      <GradeDeCampos>
        <Campo id="rotulo" name="rotulo" rotulo="Item" placeholder="Ficha médica entregue" obrigatorio maxLength={80} />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}
