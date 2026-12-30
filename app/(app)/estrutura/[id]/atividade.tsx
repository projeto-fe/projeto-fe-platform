import { CalendarDays, ClipboardCheck, Users } from "lucide-react";
import Link from "next/link";

import { Abas } from "@/components/ui/abas";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaDeResumo, Indicador } from "@/components/ui/indicador";
import { Iniciais } from "@/components/ui/iniciais";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import { paraIso, dataReferenciaDoParametro, diaAdjacente } from "@/lib/calendario";
import { carregarAgendaInternaEntre } from "@/lib/calendario-dados";
import type { NoDaEstrutura } from "@/lib/estrutura";
import { rotuloDaRecorrencia } from "@/lib/recorrencia";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { CronogramaConteudo } from "../dialogos";
import { EquipeDaAtividadeConteudo } from "../equipe-da-atividade";
import { ExcecoesDaAtividade, type ExcecaoDaAtividade } from "../excecoes-da-atividade";
import { EquipeSomenteLeitura } from "./equipe";
import { InscricoesPeloPortal } from "./inscricoes";

export const ABAS_DA_ATIVIDADE = ["geral", "criancas", "presenca", "equipe", "horarios"] as const;
export type AbaDaAtividade = (typeof ABAS_DA_ATIVIDADE)[number];

type Crianca = { id: string; nome: string };
type Chamada = { id: string; data: string; presentes: number; marcadas: number };

function dataLonga(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "long",
  });
}

async function carregarCriancas(atividadeId: string): Promise<Crianca[]> {
  const supabase = await criarClienteDoServidor();
  const { data } = await supabase
    .from("crianca_atividades")
    .select("criancas!inner(id, nome_completo, ativo)")
    .eq("atividade_id", atividadeId)
    .eq("criancas.ativo", true);

  return (data ?? [])
    .flatMap((i) => i.criancas)
    .map((c) => ({ id: c.id, nome: c.nome_completo }))
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

/** Chamadas feitas, mais recente primeiro, contando só criança. */
async function carregarChamadas(atividadeId: string): Promise<Chamada[]> {
  const supabase = await criarClienteDoServidor();
  const [chamadas, presencas] = await Promise.all([
    supabase.from("chamadas").select("id, data").eq("atividade_id", atividadeId).order("data", { ascending: false }),
    supabase
      .from("presencas")
      .select("chamada_id, status")
      .eq("atividade_id", atividadeId)
      .not("crianca_id", "is", null),
  ]);

  return (chamadas.data ?? []).map((c) => {
    const daChamada = (presencas.data ?? []).filter((p) => p.chamada_id === c.id);
    return {
      id: c.id,
      data: c.data,
      presentes: daChamada.filter((p) => p.status === "presente").length,
      marcadas: daChamada.length,
    };
  });
}

/** Os próximos encontros em até 60 dias, já descontando data cancelada. */
async function carregarProximos(atividadeId: string) {
  const hoje = dataReferenciaDoParametro();
  const agenda = await carregarAgendaInternaEntre(hoje, diaAdjacente(hoje, 60));
  return [...agenda.entries()]
    .flatMap(([data, ocorrencias]) =>
      ocorrencias.filter((o) => o.atividadeId === atividadeId).map((o) => ({ ...o, data })),
    )
    .slice(0, 5);
}

export async function PaginaDaAtividade({
  no,
  aba,
  pessoas,
  podeEditar,
  podeCoordenar,
  podeVerPresenca,
}: {
  no: NoDaEstrutura;
  aba: AbaDaAtividade;
  pessoas: { id: string; nome: string }[];
  podeEditar: boolean;
  /** Administração ou coordenação da área. */
  podeCoordenar: boolean;
  /** A RLS esconde chamada de quem não é da área; sem isto a tela diria "nenhuma". */
  podeVerPresenca: boolean;
}) {
  const supabase = await criarClienteDoServidor();
  const [criancas, chamadas, proximos, excecoes] = await Promise.all([
    carregarCriancas(no.id),
    podeVerPresenca ? carregarChamadas(no.id) : Promise.resolve([] as Chamada[]),
    carregarProximos(no.id),
    supabase
      .from("atividade_eventos")
      .select("id, data, tipo, hora_inicio, hora_fim, titulo, local")
      .eq("atividade_id", no.id)
      .order("data", { ascending: false }),
  ]);

  const marcadas = chamadas.reduce((soma, c) => soma + c.marcadas, 0);
  const presentes = chamadas.reduce((soma, c) => soma + c.presentes, 0);
  const hoje = paraIso(dataReferenciaDoParametro());

  const base = `/estrutura/${no.id}`;

  return (
    <>
      <Abas
        rotulo="Seções da atividade"
        atual={aba}
        abas={[
          { id: "geral", rotulo: "Visão geral", href: base },
          { id: "criancas", rotulo: "Crianças", href: `${base}?aba=criancas`, total: criancas.length },
          { id: "presenca", rotulo: "Presença", href: `${base}?aba=presenca` },
          { id: "equipe", rotulo: "Equipe", href: `${base}?aba=equipe`, total: no.membros.length },
          { id: "horarios", rotulo: "Horários", href: `${base}?aba=horarios` },
        ]}
      />

      {aba === "geral" ? (
        <>
          <FaixaDeResumo>
            <Indicador rotulo="Crianças inscritas" valor={criancas.length} href={`${base}?aba=criancas`} />
            <Indicador rotulo="Equipe" valor={no.membros.length} href={`${base}?aba=equipe`} />
            <Indicador
              rotulo="Presença média"
              valor={marcadas > 0 ? `${Math.round((presentes / marcadas) * 100)}%` : "–"}
              detalhe={
                !podeVerPresenca
                  ? "Visível para a equipe da área"
                  : `${chamadas.length} ${chamadas.length === 1 ? "chamada feita" : "chamadas feitas"}`
              }
            />
            <Indicador
              rotulo="Próximo encontro"
              valor={
                proximos[0]
                  ? new Date(`${proximos[0].data}T12:00:00`).toLocaleDateString("pt-BR", {
                      day: "2-digit",
                      month: "2-digit",
                    })
                  : "–"
              }
              detalhe={proximos[0]?.horaInicio ? `às ${proximos[0].horaInicio.slice(0, 5)}` : undefined}
            />
          </FaixaDeResumo>

          <Card>
            <CardHeader>
              <CardTitle>Próximos encontros</CardTitle>
            </CardHeader>
            {proximos.length > 0 ? (
              <Lista className="border-t border-line">
                {proximos.map((p, i) => (
                  <Linha key={`${p.data}-${i}`}>
                    <LinhaTexto
                      principal={p.titulo ? `${dataLonga(p.data)} · ${p.titulo}` : dataLonga(p.data)}
                      secundario={[
                        p.horaInicio ? `${p.horaInicio.slice(0, 5)}–${p.horaFim?.slice(0, 5)}` : null,
                        p.local,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    />
                    {podeVerPresenca && p.data === hoje ? (
                      <Link href={`/calendario/${no.id}/${p.data}`} className="font-semibold text-brand-ink">
                        Fazer chamada
                      </Link>
                    ) : null}
                  </Linha>
                ))}
              </Lista>
            ) : (
              <EstadoVazio
                compacto
                icone={CalendarDays}
                titulo="Nenhum encontro nos próximos 60 dias"
                descricao="Cadastre o horário na aba Horários para a atividade entrar no calendário."
              />
            )}
          </Card>
        </>
      ) : null}

      {aba === "criancas" && podeCoordenar ? <InscricoesPeloPortal atividadeId={no.id} /> : null}

      {aba === "criancas" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex-1">Crianças inscritas</CardTitle>
            {criancas.length > 0 ? (
              <Link href={`/criancas?atividade=${no.id}`} className="text-sm font-semibold text-brand-ink">
                Ver na lista
              </Link>
            ) : null}
          </CardHeader>
          {criancas.length > 0 ? (
            <Lista className="border-t border-line">
              {criancas.map((c) => (
                <Linha key={c.id}>
                  <Iniciais nome={c.nome} tamanho="sm" />
                  <LinhaTexto
                    principal={
                      <Link href={`/criancas/${c.id}`} className="hover:text-brand-ink">
                        {c.nome}
                      </Link>
                    }
                  />
                </Linha>
              ))}
            </Lista>
          ) : (
            <EstadoVazio
              compacto
              icone={Users}
              titulo="Nenhuma criança inscrita"
              descricao="Inscreva pelo cadastro da criança ou aprove um pedido feito no portal."
            />
          )}
        </Card>
      ) : null}

      {aba === "presenca" ? (
        <Card>
          <CardHeader>
            <CardTitle>Chamadas feitas</CardTitle>
          </CardHeader>
          {chamadas.length > 0 ? (
            <Lista className="border-t border-line">
              {chamadas.map((c) => (
                <Linha key={c.id}>
                  <LinhaTexto
                    principal={
                      <Link href={`/calendario/${no.id}/${c.data}`} className="hover:text-brand-ink">
                        {dataLonga(c.data)}
                      </Link>
                    }
                    secundario={`${c.presentes} de ${c.marcadas} presentes`}
                  />
                </Linha>
              ))}
            </Lista>
          ) : (
            <EstadoVazio
              compacto
              icone={ClipboardCheck}
              titulo={podeVerPresenca ? "Nenhuma chamada ainda" : "Presença restrita"}
              descricao={
                podeVerPresenca
                  ? "A chamada é feita pelo calendário, no dia do encontro."
                  : "Só a equipe desta área e a administração veem a presença."
              }
            />
          )}
        </Card>
      ) : null}

      {aba === "equipe" ? (
        <Card>
          <CardHeader>
            <CardTitle>Equipe da atividade</CardTitle>
          </CardHeader>
          {podeEditar ? (
            <CardBody>
              <EquipeDaAtividadeConteudo atividadeId={no.id} atividadeNome={no.nome} membros={no.membros} pessoas={pessoas} />
            </CardBody>
          ) : (
            <EquipeSomenteLeitura membros={no.membros} />
          )}
        </Card>
      ) : null}

      {aba === "horarios" ? (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Horários fixos</CardTitle>
            </CardHeader>
            <CardBody>
              {podeEditar ? (
                <CronogramaConteudo atividadeId={no.id} horarios={no.horarios} />
              ) : no.horarios.length > 0 ? (
                <ul className="flex flex-col gap-2 text-sm">
                  {no.horarios.map((h) => (
                    <li key={h.id}>
                      <span className="font-semibold">{rotuloDaRecorrencia(h)}</span>
                      {` · ${h.hora_inicio.slice(0, 5)}–${h.hora_fim.slice(0, 5)}`}
                      {h.local ? ` · ${h.local}` : ""}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-muted">Nenhum horário fixo ainda.</p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Cancelamentos e eventos extras</CardTitle>
            </CardHeader>
            <CardBody>
              {podeCoordenar ? (
                <ExcecoesDaAtividade atividadeId={no.id} excecoes={(excecoes.data ?? []) as ExcecaoDaAtividade[]} />
              ) : (excecoes.data ?? []).length > 0 ? (
                <ul className="flex flex-col gap-2 text-sm">
                  {(excecoes.data ?? []).map((e) => (
                    <li key={e.id}>
                      <span className="font-semibold">{dataLonga(e.data)}</span>
                      {` · ${e.tipo === "cancelado" ? "Cancelada" : (e.titulo ?? "Evento extra")}`}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-muted">Nada registrado.</p>
              )}
            </CardBody>
          </Card>
        </div>
      ) : null}
    </>
  );
}
