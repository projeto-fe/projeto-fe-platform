"use client";

import { Plus, Scissors, Trash2 } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Campo, CampoSelecao, GradeDeCampos } from "@/components/ui/campo";
import { CampoData } from "@/components/ui/campo-data";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogoDeFormulario } from "@/components/ui/dialogo-de-formulario";
import { formatarValor, lerValor } from "@/lib/financeiro";

import { pagarFatura, quitar, ratear, salvarCadastro, salvarLancamento, transferir, type Cadastro } from "./actions";

export type Opcao = { value: string; label: string };

/** A escolha vazia precisa ser uma opção, senão não há como voltar a ela. */
const comVazio = (label: string, opcoes: Opcao[]): Opcao[] => [{ value: "", label }, ...opcoes];

export type ValoresDoLancamento = {
  id: string;
  tipo: "receita" | "despesa";
  descricao: string;
  valor: string;
  data: string;
  categoria_id: string;
  origem: string;
  pago: boolean;
  parceiro_id: string;
  verba_id: string;
  centro: string;
  rateado: boolean;
};

export type OpcoesDoLancamento = {
  hoje: string;
  categorias: { receita: Opcao[]; despesa: Opcao[] };
  contas: Opcao[];
  cartoes: Opcao[];
  parceiros: Opcao[];
  verbas: Opcao[];
  centros: Opcao[];
};

function CamposDoLancamento({ valores, opcoes }: { valores?: ValoresDoLancamento; opcoes: OpcoesDoLancamento }) {
  const [tipo, setTipo] = React.useState(valores?.tipo ?? "despesa");
  const [origem, setOrigem] = React.useState(valores?.origem ?? "");
  const [modo, setModo] = React.useState("unico");
  const noCartao = origem.startsWith("cartao:");

  return (
    <GradeDeCampos>
      {valores ? <input type="hidden" name="id" value={valores.id} /> : null}
      <CampoSelecao
        id="tipo"
        name="tipo"
        rotulo="Tipo"
        colunas={4}
        value={tipo}
        onValueChange={(v) => {
          setTipo(v as "receita" | "despesa");
          if (v === "receita" && noCartao) setOrigem("");
        }}
        opcoes={[
          { value: "despesa", label: "Despesa" },
          { value: "receita", label: "Receita" },
        ]}
      />
      <Campo id="descricao" name="descricao" rotulo="Descrição" colunas={8} obrigatorio maxLength={160} defaultValue={valores?.descricao} />
      <Campo id="valor" name="valor" rotulo="Valor (R$)" colunas={4} obrigatorio inputMode="decimal" placeholder="0,00" defaultValue={valores?.valor} />
      <CampoData id="data" name="data" rotulo={noCartao ? "Data da compra" : "Vencimento"} colunas={4} obrigatorio defaultValue={valores?.data ?? opcoes.hoje} />
      <CampoSelecao
        key={tipo}
        id="categoria_id"
        name="categoria_id"
        rotulo="Categoria"
        colunas={4}
        obrigatorio
        defaultValue={valores?.tipo === tipo ? valores.categoria_id : ""}
        opcoes={comVazio("Escolha", opcoes.categorias[tipo])}
      />
      <CampoSelecao
        id="origem"
        name="origem"
        rotulo={tipo === "receita" ? "Entra na conta" : "Sai de onde"}
        colunas={12}
        value={origem}
        onValueChange={setOrigem}
        opcoes={comVazio("A definir", [...opcoes.contas, ...(tipo === "despesa" ? opcoes.cartoes : [])])}
      />
      {noCartao ? null : (
        <label htmlFor="pago" className="col-span-12 flex items-center gap-2 text-sm">
          <Checkbox id="pago" name="pago" value="sim" defaultChecked={valores?.pago} />
          {tipo === "receita" ? "Já foi recebido" : "Já foi pago"}
        </label>
      )}
      {valores ? null : (
        <>
          <CampoSelecao
            id="modo"
            name="modo"
            rotulo="Quantas vezes"
            colunas={8}
            value={modo}
            onValueChange={setModo}
            opcoes={[
              { value: "unico", label: "Uma vez" },
              { value: "parcelado", label: "Parcelado: divide o valor" },
              { value: "repetir", label: "Todo mês: repete o valor" },
            ]}
          />
          {modo === "unico" ? null : (
            <Campo id="vezes" name="vezes" type="number" rotulo={modo === "parcelado" ? "Parcelas" : "Meses"} colunas={4} min={2} max={60} defaultValue={modo === "parcelado" ? 2 : 12} />
          )}
        </>
      )}
      <CampoSelecao id="parceiro_id" name="parceiro_id" rotulo={tipo === "receita" ? "Doador" : "Fornecedor"} colunas={4} defaultValue={valores?.parceiro_id ?? ""} opcoes={comVazio("Nenhum", opcoes.parceiros)} />
      <CampoSelecao id="verba_id" name="verba_id" rotulo="Verba" colunas={4} defaultValue={valores?.verba_id ?? ""} opcoes={comVazio("Recurso livre", opcoes.verbas)} />
      {valores?.rateado ? (
        <p className="col-span-12 text-sm text-ink-muted">
          <input type="hidden" name="centro" value="rateio" />
          Este lançamento está rateado. Mudar o valor desfaz o rateio.
        </p>
      ) : (
        <CampoSelecao id="centro" name="centro" rotulo="Centro de custo" colunas={4} defaultValue={valores?.centro ?? ""} opcoes={comVazio("Instituto", opcoes.centros)} />
      )}
    </GradeDeCampos>
  );
}

export function DialogoDeLancamento({
  gatilho,
  valores,
  opcoes,
  aberto,
  aoMudar,
}: {
  gatilho?: React.ReactNode;
  valores?: ValoresDoLancamento;
  opcoes: OpcoesDoLancamento;
  aberto?: boolean;
  aoMudar?: (aberto: boolean) => void;
}) {
  return (
    <DialogoDeFormulario
      gatilho={gatilho}
      titulo={valores ? "Editar lançamento" : "Novo lançamento"}
      acao={salvarLancamento}
      aberto={aberto}
      aoMudar={aoMudar}
    >
      <CamposDoLancamento valores={valores} opcoes={opcoes} />
    </DialogoDeFormulario>
  );
}

export function DialogoDeQuitacao({
  gatilho,
  id,
  contaId,
  contas,
  hoje,
  titulo,
}: {
  gatilho: React.ReactNode;
  id: string;
  contaId: string | null;
  contas: Opcao[];
  hoje: string;
  titulo: string;
}) {
  return (
    <DialogoDeFormulario gatilho={gatilho} titulo={titulo} acao={quitar} rotulo="Confirmar">
      <input type="hidden" name="id" value={id} />
      <GradeDeCampos>
        <CampoSelecao id="conta_id" name="conta_id" rotulo="Conta" colunas={7} defaultValue={contaId ?? ""} opcoes={comVazio("Escolha", contas)} />
        <CampoData id="data" name="data" rotulo="Data" colunas={5} defaultValue={hoje} max={hoje} />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}

export function DialogoDeFatura({
  gatilho,
  cartaoId,
  mes,
  contas,
  hoje,
  titulo,
}: {
  gatilho: React.ReactNode;
  cartaoId: string;
  mes: string;
  contas: Opcao[];
  hoje: string;
  titulo: string;
}) {
  return (
    <DialogoDeFormulario gatilho={gatilho} titulo={titulo} acao={pagarFatura} rotulo="Pagar fatura">
      <input type="hidden" name="cartao_id" value={cartaoId} />
      <input type="hidden" name="mes" value={mes} />
      <GradeDeCampos>
        <CampoSelecao id="conta_id" name="conta_id" rotulo="Paga com a conta" colunas={7} opcoes={comVazio("Escolha", contas)} defaultValue="" />
        <CampoData id="data" name="data" rotulo="Data" colunas={5} defaultValue={hoje} max={hoje} />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}

export function DialogoDeTransferencia({ gatilho, contas, hoje }: { gatilho: React.ReactNode; contas: Opcao[]; hoje: string }) {
  return (
    <DialogoDeFormulario gatilho={gatilho} titulo="Transferir entre contas" acao={transferir} rotulo="Transferir">
      <GradeDeCampos>
        <CampoSelecao id="de_conta_id" name="de_conta_id" rotulo="De" colunas={6} defaultValue="" opcoes={comVazio("Escolha", contas)} />
        <CampoSelecao id="para_conta_id" name="para_conta_id" rotulo="Para" colunas={6} defaultValue="" opcoes={comVazio("Escolha", contas)} />
        <Campo id="valor" name="valor" rotulo="Valor (R$)" colunas={6} inputMode="decimal" placeholder="0,00" obrigatorio />
        <CampoData id="data" name="data" rotulo="Data" colunas={6} defaultValue={hoje} />
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}

export type CampoDoCadastro = {
  name: string;
  rotulo: string;
  tipo?: "texto" | "dinheiro" | "numero" | "data";
  opcoes?: Opcao[];
  obrigatorio?: boolean;
  colunas?: 4 | 6 | 8 | 12;
};

export function DialogoDeCadastro({
  gatilho,
  titulo,
  tabela,
  campos,
  valores = {},
  fixos = {},
}: {
  gatilho: React.ReactNode;
  titulo: string;
  tabela: Cadastro;
  campos: CampoDoCadastro[];
  valores?: Record<string, string>;
  /** Vão no envio sem aparecer, como o tipo de um parceiro. */
  fixos?: Record<string, string>;
}) {
  return (
    <DialogoDeFormulario gatilho={gatilho} titulo={titulo} acao={salvarCadastro}>
      <input type="hidden" name="tabela" value={tabela} />
      {valores.id ? <input type="hidden" name="id" value={valores.id} /> : null}
      {Object.entries(fixos).map(([nome, valor]) => (
        <input key={nome} type="hidden" name={nome} value={valor} />
      ))}
      <GradeDeCampos>
        {campos.map((c) => {
          const comum = { id: c.name, name: c.name, rotulo: c.rotulo, colunas: c.colunas ?? 12, obrigatorio: c.obrigatorio };
          if (c.opcoes) {
            return <CampoSelecao key={c.name} {...comum} opcoes={c.opcoes} defaultValue={valores[c.name] ?? c.opcoes[0]?.value} />;
          }
          if (c.tipo === "data") return <CampoData key={c.name} {...comum} defaultValue={valores[c.name]} />;
          return (
            <Campo
              key={c.name}
              {...comum}
              type={c.tipo === "numero" ? "number" : "text"}
              inputMode={c.tipo === "dinheiro" ? "decimal" : undefined}
              placeholder={c.tipo === "dinheiro" ? "0,00" : undefined}
              defaultValue={valores[c.name]}
            />
          );
        })}
      </GradeDeCampos>
    </DialogoDeFormulario>
  );
}

export type ParteDoRateio = { centro: string; valor: string };

function CamposDoRateio({ total, inicial, centros }: { total: number; inicial: ParteDoRateio[]; centros: Opcao[] }) {
  const [partes, setPartes] = React.useState(() => inicial.map((p, i) => ({ ...p, chave: i })));
  const proxima = React.useRef(inicial.length);
  const falta = total - partes.reduce((s, p) => s + (lerValor(p.valor) ?? 0), 0);
  const mudar = (chave: number, muda: Partial<ParteDoRateio>) =>
    setPartes((atuais) => atuais.map((p) => (p.chave === chave ? { ...p, ...muda } : p)));

  return (
    <div className="flex flex-col gap-3">
      {partes.map((p, i) => (
        <div key={p.chave} className="flex items-end gap-2">
          <GradeDeCampos className="min-w-0 flex-1">
            <CampoSelecao id={`centro-${p.chave}`} name="centro" rotulo={`Centro ${i + 1}`} colunas={8} value={p.centro} onValueChange={(centro) => mudar(p.chave, { centro })} opcoes={comVazio("Instituto", centros)} />
            <Campo id={`valor-${p.chave}`} name="valor" rotulo="Valor (R$)" colunas={4} inputMode="decimal" placeholder="0,00" obrigatorio value={p.valor} onChange={(e) => mudar(p.chave, { valor: e.target.value })} />
          </GradeDeCampos>
          <Button type="button" variant="ghost" size="icon" aria-label={`Tirar o centro ${i + 1}`} disabled={partes.length === 1} onClick={() => setPartes((atuais) => atuais.filter((x) => x.chave !== p.chave))}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setPartes((atuais) => [...atuais, { centro: "", valor: falta > 0 ? (falta / 100).toFixed(2).replace(".", ",") : "", chave: proxima.current++ }])}>
          <Plus aria-hidden /> Outro centro
        </Button>
        <p role="status" className={`text-sm tabular-nums ${falta === 0 ? "text-ink-muted" : "text-negative-strong"}`}>
          {falta === 0 ? `Fecha com ${formatarValor(total)}` : falta > 0 ? `Falta ${formatarValor(falta)}` : `Sobra ${formatarValor(-falta)}`}
        </p>
      </div>
    </div>
  );
}

export function DialogoDeRateio({
  id,
  descricao,
  total,
  inicial,
  centros,
  temProximas,
}: {
  id: string;
  descricao: string;
  total: number;
  inicial: ParteDoRateio[];
  centros: Opcao[];
  temProximas: boolean;
}) {
  return (
    <DialogoDeFormulario
      titulo={`Ratear ${descricao}`}
      acao={ratear}
      rotulo="Salvar rateio"
      gatilho={
        <Button variant="ghost" size="icon" aria-label="Ratear entre centros de custo">
          <Scissors aria-hidden />
        </Button>
      }
    >
      <input type="hidden" name="id" value={id} />
      <CamposDoRateio total={total} inicial={inicial} centros={centros} />
      {temProximas ? (
        <label htmlFor="proximas" className="mt-3 flex items-center gap-2 text-sm">
          <Checkbox id="proximas" name="proximas" value="sim" />
          Aplicar a mesma proporção às próximas parcelas
        </label>
      ) : null}
    </DialogoDeFormulario>
  );
}
