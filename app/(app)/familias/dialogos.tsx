"use client";

import { Button } from "@/components/ui/button";
import { Campo, CampoSelecao, GradeDeCampos } from "@/components/ui/campo";
import { CampoData } from "@/components/ui/campo-data";
import { OpcaoMarcavel } from "@/components/ui/checkbox";
import { DialogoDeFormulario } from "@/components/ui/dialogo-de-formulario";

import {
  incluirCriancas,
  incluirMembro,
  registrarAjuda,
  registrarCompra,
  salvarFamilia,
  salvarProduto,
} from "./actions";

export function DialogoDeFamilia({
  familia,
  gatilho,
}: {
  familia?: { id: string; nome: string; observacao: string | null };
  gatilho: React.ReactNode;
}) {
  return (
    <DialogoDeFormulario gatilho={gatilho} titulo={familia ? "Editar família" : "Nova família"} acao={salvarFamilia}>
      {familia ? <input type="hidden" name="id" value={familia.id} /> : null}
      <GradeDeCampos>
        <Campo id="nome" name="nome" rotulo="Nome da família" obrigatorio maxLength={120} defaultValue={familia?.nome} placeholder="Família Silva" />
        <Campo id="observacao" name="observacao" rotulo="Observação" maxLength={500} defaultValue={familia?.observacao ?? ""} />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}

export function DialogoDeCriancas({ familiaId, criancas }: { familiaId: string; criancas: { id: string; nome: string }[] }) {
  return (
    <DialogoDeFormulario gatilho={<Button variant="outline" size="sm">Incluir criança</Button>} titulo="Incluir na família" acao={incluirCriancas} rotulo="Incluir">
      <input type="hidden" name="familia_id" value={familiaId} />
      {criancas.length === 0 ? (
        <p className="text-sm text-ink-muted">Todas as crianças já estão em alguma família.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {criancas.map((c) => (
            <OpcaoMarcavel key={c.id} id={`familia-crianca-${c.id}`} name="crianca_id" value={c.id} titulo={c.nome} />
          ))}
        </div>
      )}
    </DialogoDeFormulario>
  );
}

export function DialogoDeMembro({ familiaId }: { familiaId: string }) {
  return (
    <DialogoDeFormulario gatilho={<Button variant="outline" size="sm">Incluir pessoa</Button>} titulo="Quem mora na casa" acao={incluirMembro}>
      <input type="hidden" name="familia_id" value={familiaId} />
      <GradeDeCampos>
        <Campo id="nome" name="nome" rotulo="Nome" obrigatorio maxLength={120} />
        <Campo id="parentesco" name="parentesco" rotulo="Parentesco com as crianças" obrigatorio maxLength={40} colunas={6} placeholder="Mãe, pai, avó..." />
        <CampoData id="data_nascimento" name="data_nascimento" rotulo="Nascimento" colunas={6} />
        <Campo id="telefone" name="telefone" rotulo="Telefone" type="tel" maxLength={20} colunas={6} />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}

export function DialogoDeAjuda({ familiaId, hoje }: { familiaId: string; hoje: string }) {
  return (
    <DialogoDeFormulario
      gatilho={<Button variant="outline" size="sm">Registrar ajuda</Button>}
      titulo="Ajuda da família"
      acao={registrarAjuda}
      rotulo="Registrar"
    >
      <input type="hidden" name="familia_id" value={familiaId} />
      <GradeDeCampos>
        <Campo id="descricao" name="descricao" rotulo="Como ajudou" obrigatorio maxLength={160} placeholder="Mutirão de limpeza da sede" />
        <CampoData id="data" name="data" rotulo="Data" colunas={6} defaultValue={hoje} max={hoje} />
        <Campo id="moedas" name="moedas" rotulo="Moedas Fé" type="number" min={1} max={10000} step={1} obrigatorio colunas={6} />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}

export function DialogoDeProduto({
  produto,
  gatilho,
}: {
  produto?: { id: string; nome: string; preco: number; estoque: number; ativo: boolean };
  gatilho: React.ReactNode;
}) {
  return (
    <DialogoDeFormulario gatilho={gatilho} titulo={produto ? "Editar item" : "Novo item"} acao={salvarProduto}>
      {produto ? <input type="hidden" name="id" value={produto.id} /> : null}
      <GradeDeCampos>
        <Campo id="nome" name="nome" rotulo="Item" obrigatorio maxLength={80} defaultValue={produto?.nome} />
        <Campo id="preco" name="preco" rotulo="Preço em moedas" type="number" min={1} step={1} obrigatorio colunas={6} defaultValue={produto?.preco} />
        <Campo id="estoque" name="estoque" rotulo="Estoque" type="number" min={0} step={1} obrigatorio colunas={6} defaultValue={produto?.estoque ?? 0} />
        <CampoSelecao
          id="ativo"
          name="ativo"
          rotulo="Situação"
          colunas={6}
          defaultValue={produto?.ativo === false ? "nao" : "sim"}
          opcoes={[
            { value: "sim", label: "No mercadinho" },
            { value: "nao", label: "Fora do mercadinho" },
          ]}
        />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}

export function DialogoDeCompra({
  familias,
  familiaId,
  produtos,
}: {
  familias: { id: string; nome: string; saldo: number }[];
  /** Já escolhida, quando se compra de dentro da família. */
  familiaId?: string;
  produtos: { id: string; nome: string; preco: number; estoque: number }[];
}) {
  return (
    <DialogoDeFormulario gatilho={<Button>Registrar compra</Button>} titulo="Registrar compra" acao={registrarCompra} rotulo="Registrar">
      {familiaId ? (
        <input type="hidden" name="familia_id" value={familiaId} />
      ) : (
        <GradeDeCampos>
          <CampoSelecao
            id="familia_id"
            name="familia_id"
            rotulo="Família"
            obrigatorio
            placeholder="Escolha"
            opcoes={familias.map((f) => ({ value: f.id, label: `${f.nome} (${f.saldo} moedas)` }))}
          />
        </GradeDeCampos>
      )}
      {produtos.length === 0 ? (
        <p className="text-sm text-ink-muted">Nenhum item com estoque no mercadinho.</p>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-2 text-sm">
          {produtos.map((p) => (
            <label key={p.id} className="contents">
              <span>
                {p.nome} <span className="text-ink-muted">· {p.preco} moedas · {p.estoque} em estoque</span>
              </span>
              <input name={`qtd:${p.id}`} type="number" min={0} max={p.estoque} step={1} aria-label={`Quantidade de ${p.nome}`} inputMode="numeric" className="h-10 rounded-md border border-line-strong bg-surface-raised px-3 text-right text-base" />
            </label>
          ))}
        </div>
      )}
    </DialogoDeFormulario>
  );
}
