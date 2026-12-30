import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Campo, CampoSelecao, GradeDeCampos } from "@/components/ui/campo";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmacao } from "@/components/ui/confirmacao";
import { DialogoDeFormulario } from "@/components/ui/dialogo-de-formulario";
import { Iniciais } from "@/components/ui/iniciais";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { decidirInscricao, salvarInscricao } from "../inscricoes-actions";

function resumo(c: { vagas: number | null; idade_min: number | null; idade_max: number | null }) {
  const idades =
    c.idade_min !== null && c.idade_max !== null
      ? `de ${c.idade_min} a ${c.idade_max} anos`
      : c.idade_min !== null
        ? `a partir de ${c.idade_min} anos`
        : c.idade_max !== null
          ? `até ${c.idade_max} anos`
          : "qualquer idade";
  return `${c.vagas ? `${c.vagas} vagas` : "Sem limite de vagas"}, ${idades}.`;
}

/** Abrir inscrições e decidir os pedidos. Só para administração e coordenação. */
export async function InscricoesPeloPortal({ atividadeId }: { atividadeId: string }) {
  const supabase = await criarClienteDoServidor();
  const [aberta, pedidos] = await Promise.all([
    supabase
      .from("inscricao_aberta")
      .select("vagas, idade_min, idade_max")
      .eq("atividade_id", atividadeId)
      .maybeSingle(),
    supabase
      .from("pedidos_de_inscricao")
      .select("id, crianca_id, criancas(nome_completo)")
      .eq("atividade_id", atividadeId)
      .eq("status", "pendente")
      .order("criado_em"),
  ]);
  const config = aberta.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex-1">Inscrições pelo portal</CardTitle>
        <DialogoDeFormulario
          gatilho={<Button variant="outline" size="sm">Configurar</Button>}
          titulo="Inscrições pelo portal"
          acao={salvarInscricao}
        >
          <input type="hidden" name="atividade_id" value={atividadeId} />
          <GradeDeCampos>
            <CampoSelecao
              id="aberta"
              name="aberta"
              rotulo="Inscrições"
              defaultValue={config ? "sim" : "nao"}
              opcoes={[
                { value: "sim", label: "Abertas" },
                { value: "nao", label: "Fechadas" },
              ]}
            />
            <Campo id="vagas" name="vagas" rotulo="Vagas" type="number" min={1} inputMode="numeric" defaultValue={config?.vagas ?? ""} ajuda="Em branco, sem limite." />
            <Campo id="idade_min" name="idade_min" rotulo="Idade mínima" type="number" min={0} inputMode="numeric" defaultValue={config?.idade_min ?? ""} />
            <Campo id="idade_max" name="idade_max" rotulo="Idade máxima" type="number" min={0} inputMode="numeric" defaultValue={config?.idade_max ?? ""} />
          </GradeDeCampos>
        </DialogoDeFormulario>
      </CardHeader>
      <CardBody>
        <p className="text-sm text-ink-muted">
          {config
            ? `Abertas para famílias e adolescentes. ${resumo(config)}`
            : "Fechadas. A atividade não aparece para pedido no portal."}
        </p>
      </CardBody>
      {pedidos.data?.length ? (
        <Lista className="border-t border-line">
          {pedidos.data.map((p) => {
            const nome = [p.criancas].flat()[0]?.nome_completo ?? "Cadastro";
            return (
              <Linha key={p.id}>
                <Iniciais nome={nome} tamanho="sm" />
                <LinhaTexto
                  principal={
                    <Link href={`/criancas/${p.crianca_id}`} className="hover:text-brand-ink">
                      {nome}
                    </Link>
                  }
                  secundario="Aguardando aprovação"
                />
                <div className="flex gap-2">
                  <Confirmacao
                    titulo={`Aprovar ${nome}?`}
                    descricao="O cadastro passa a constar como inscrito nesta atividade."
                    rotuloConfirmar="Aprovar"
                    acao={decidirInscricao}
                    campos={{ pedido: p.id, aprovar: "sim" }}
                    mensagemDeSucesso="Inscrição aprovada."
                  >
                    <Button size="sm">Aprovar</Button>
                  </Confirmacao>
                  <Confirmacao
                    titulo={`Recusar o pedido de ${nome}?`}
                    descricao="A família vê no portal que o pedido não foi aceito e pode pedir de novo."
                    rotuloConfirmar="Recusar"
                    perigoso
                    acao={decidirInscricao}
                    campos={{ pedido: p.id, aprovar: "nao" }}
                    mensagemDeSucesso="Pedido recusado."
                  >
                    <Button size="sm" variant="outline">Recusar</Button>
                  </Confirmacao>
                </div>
              </Linha>
            );
          })}
        </Lista>
      ) : null}
    </Card>
  );
}
