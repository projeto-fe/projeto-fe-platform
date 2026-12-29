"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useActionState, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { AvisoDoFormulario, Campo, CampoSelecao, GradeDeCampos } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { comArquivoReduzido } from "@/lib/reduzir-imagem";

import { aprovarPedido, convidarResponsavel, reenviarConvite, type EstadoDoAcesso } from "./actions";

const inicial: EstadoDoAcesso = {};

/**
 * Para ações que tiram o próprio formulário da tela. O aviso vive fora dele e
 * fica até ser fechado, porque pode trazer o link a passar à mão.
 */
function comAvisoFixo(acao: (a: EstadoDoAcesso, d: FormData) => Promise<EstadoDoAcesso>) {
  return async (anterior: EstadoDoAcesso, dados: FormData) => {
    const resultado = await acao(anterior, await comArquivoReduzido(dados));
    if (resultado.sucesso) toast.success(resultado.sucesso, { duration: Infinity, closeButton: true, className: "break-all" });
    return resultado;
  };
}

function Retorno({ estado }: { estado: EstadoDoAcesso }) {
  if (estado.erro) {
    return (
      <AvisoDoFormulario tom="erro" icone={<AlertCircle />}>
        {estado.erro}
      </AvisoDoFormulario>
    );
  }
  if (estado.sucesso) {
    return (
      <AvisoDoFormulario tom="sucesso" icone={<CheckCircle2 />}>
        <span className="break-all">{estado.sucesso}</span>
      </AvisoDoFormulario>
    );
  }
  return null;
}

type Opcao = { id: string; rotulo: string };

export function FormularioDeAprovacao({
  pedidoId,
  responsavel,
  parecidos,
}: {
  pedidoId: string;
  responsavel: string;
  /** Cadastros que já existem com a mesma data de nascimento. */
  parecidos: Opcao[];
}) {
  const [estado, acao, enviando] = useActionState(comAvisoFixo(aprovarPedido), inicial);

  return (
    <form action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <GradeDeCampos>
        <Campo
          id={`autorizou-${pedidoId}`}
          name="responsavel_nome"
          rotulo="Quem autorizou"
          colunas={6}
          obrigatorio
          defaultValue={responsavel}
        />
        <Campo id={`data-${pedidoId}`} name="data" type="date" rotulo="Data da autorização" colunas={6} obrigatorio />
        <Campo
          id={`arquivo-${pedidoId}`}
          name="arquivo"
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          rotulo="Autorização assinada"
          colunas={12}
          obrigatorio
        />
        {parecidos.length > 0 ? (
          <CampoSelecao
            id={`crianca-${pedidoId}`}
            name="crianca_id"
            rotulo="Já existe cadastro?"
            colunas={12}
            defaultValue=""
            placeholder="Não, criar um novo"
            ajuda="Há cadastro com a mesma data de nascimento. Se for a mesma pessoa, escolha aqui."
            opcoes={parecidos.map((p) => ({ value: p.id, label: p.rotulo }))}
          />
        ) : null}
      </GradeDeCampos>
      <Retorno estado={estado} />
      <Button type="submit" loading={enviando} className="self-start">
        Aprovar cadastro
      </Button>
    </form>
  );
}

export function BotaoDeReenvio({ conviteId }: { conviteId: string }) {
  const [estado, acao, enviando] = useActionState(comAvisoFixo(reenviarConvite), inicial);

  return (
    <form action={acao} className="flex flex-col items-end gap-1">
      <input type="hidden" name="convite_id" value={conviteId} />
      <Button type="submit" variant="outline" size="sm" loading={enviando}>
        Gerar novo link
      </Button>
      {estado.erro ? <span className="text-xs text-negative-strong">{estado.erro}</span> : null}
    </form>
  );
}

export function FormularioDeResponsavel({ criancas }: { criancas: Opcao[] }) {
  const [estado, acao, enviando] = useActionState(convidarResponsavel, inicial);
  const [busca, setBusca] = useState("");
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const termo = busca.trim().toLowerCase();

  return (
    <form action={acao} className="flex flex-col gap-4">
      <GradeDeCampos>
        <Campo id="nome-responsavel" name="nome" rotulo="Nome do responsável" colunas={6} obrigatorio />
        <Campo id="email-responsavel" name="email" type="email" rotulo="E-mail" colunas={6} obrigatorio />
        <Campo
          id="busca-crianca"
          rotulo="Crianças e adolescentes ligados"
          colunas={12}
          placeholder="Buscar pelo nome"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </GradeDeCampos>

      <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto">
        {criancas.map((c) => (
          // Escondido, não removido: o que foi marcado continua no envio.
          <li key={c.id} hidden={termo !== "" && !c.rotulo.toLowerCase().includes(termo)}>
            <label htmlFor={`liga-${c.id}`} className="flex items-center gap-2 py-1 text-sm">
              <Checkbox
                id={`liga-${c.id}`}
                checked={marcadas.includes(c.id)}
                onCheckedChange={(v) =>
                  setMarcadas((atual) => (v === true ? [...atual, c.id] : atual.filter((id) => id !== c.id)))
                }
              />
              {c.rotulo}
            </label>
          </li>
        ))}
      </ul>
      {marcadas.map((id) => (
        <input key={id} type="hidden" name="criancas" value={id} />
      ))}

      <Retorno estado={estado} />
      <Button type="submit" loading={enviando} className="self-start">
        Enviar acesso
      </Button>
    </form>
  );
}
