import type { Metadata } from "next";
import { LogOut, Users } from "lucide-react";

import { sair } from "@/app/(app)/conta/actions";
import { AtivarNotificacoes } from "@/components/notificacoes/ativar";
import { Logo } from "@/components/marca/logo";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardDescription, CardHeader, CardHeading, CardTitle } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { SITUACOES_DE_IMAGEM, type SituacaoDeImagem } from "@/lib/imagem";
import { formatarNota } from "@/lib/notas";
import { porBimestre, rotuloDaSaida, type LinhaDeNota } from "@/lib/portal";
import { rotuloDaRecorrencia } from "@/lib/recorrencia";
import { exigirContaDoPortal } from "@/lib/sessao-do-portal";
import { criarClienteDoServidor } from "@/lib/supabase/server";

import { desistirDaInscricao, lerAviso, pedirInscricao } from "./actions";
import { EnvioDeAutorizacao } from "./autorizacao";

export const metadata: Metadata = { title: "Meu acompanhamento", robots: { index: false } };

type Crianca = { crianca_id: string; nome_completo: string; matricula: number; pontos: number };
type Lancamento = { criado_em: string; rotulo: string | null; valor: number };
type Atividade = {
  atividade_id: string;
  atividade_nome: string;
  horario_id: string | null;
  frequencia: "semanal" | "mensal_dia_fixo" | "mensal_ordinal";
  dia_semana: number | null;
  dia_do_mes: number | null;
  semana_do_mes: number | null;
  hora_inicio: string;
  hora_fim: string;
  local: string | null;
};

const dataCurta = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "America/Sao_Paulo",
});

type Inscricao = {
  atividade_id: string;
  atividade_nome: string;
  area_nome: string;
  situacao: "disponivel" | "pendente" | "recusada" | "lotada";
  vagas_livres: number | null;
  horarios: Omit<Atividade, "atividade_id" | "atividade_nome" | "horario_id" | "local">[];
};

const SITUACOES_DE_INSCRICAO = {
  disponivel: "",
  pendente: "Aguardando a coordenação",
  recusada: "O último pedido não foi aceito",
  lotada: "Sem vagas",
};

type Acampamento = {
  acampamento_id: string;
  nome: string;
  local: string | null;
  inicio: string;
  fim: string;
  autorizacao: string | null;
};

const dia = (iso: string) => iso.split("-").reverse().join("/");

type Aviso = { aviso_id: string; titulo: string; texto: string; criado_em: string; lido: boolean };

export default async function Portal() {
  const conta = await exigirContaDoPortal();
  const supabase = await criarClienteDoServidor();

  const { data } = await supabase.rpc("portal_minhas_criancas");
  const avisos = ((await supabase.rpc("portal_avisos")).data ?? []) as Aviso[];
  const novos = avisos.filter((a) => !a.lido).length;
  const criancas = await Promise.all(
    ((data ?? []) as Crianca[]).map(async (crianca) => {
      const alvo = { p_crianca: crianca.crianca_id };
      const [extrato, atividades, imagem, moedas, inscricoes, envio, boletins, acampamentos] = await Promise.all([
        supabase.rpc("portal_extrato", alvo),
        supabase.rpc("portal_atividades", alvo),
        supabase.rpc("portal_uso_de_imagem", alvo),
        supabase.rpc("portal_moedas", alvo),
        supabase.rpc("portal_inscricoes", alvo),
        supabase.rpc("portal_envio_de_autorizacao", alvo),
        supabase.rpc("portal_boletins", alvo),
        supabase.rpc("portal_acampamentos", alvo),
      ]);
      return {
        ...crianca,
        // nulo quando a criança não está em família nenhuma
        moedas: moedas.data as number | null,
        imagem: ((imagem.data ?? []) as { situacao: SituacaoDeImagem }[])[0]?.situacao,
        extrato: (extrato.data ?? []) as Lancamento[],
        atividades: (atividades.data ?? []) as Atividade[],
        inscricoes: (inscricoes.data ?? []) as Inscricao[],
        // vazio para quem não é o responsável
        envio: ((envio.data ?? []) as { status: string | null; motivo: string | null }[])[0],
        bimestres: porBimestre((boletins.data ?? []) as LinhaDeNota[]),
        acampamentos: (acampamentos.data ?? []) as Acampamento[],
      };
    }),
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-10">
      <header className="flex items-center justify-between gap-3">
        <Logo />
        <form action={sair}>
          <Button type="submit" variant="outline">
            <LogOut aria-hidden /> Sair
          </Button>
        </form>
      </header>

      <h1 className="font-display text-2xl font-semibold tracking-tight">Olá, {conta.nome}</h1>

      <AtivarNotificacoes />

      {avisos.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Avisos{novos ? ` · ${novos} ${novos === 1 ? "novo" : "novos"}` : ""}</CardTitle>
          </CardHeader>
          <CardBody>
            <ul className="flex flex-col divide-y divide-line text-sm">
              {avisos.map((a) => (
                <li key={a.aviso_id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                  <span className={a.lido ? "text-ink-muted" : "font-semibold"}>
                    {dataCurta.format(new Date(a.criado_em))} · {a.titulo}
                  </span>
                  <p className="whitespace-pre-line text-ink-muted">{a.texto}</p>
                  {a.lido ? null : (
                    <form action={lerAviso}>
                      <input type="hidden" name="id" value={a.aviso_id} />
                      <Button type="submit" variant="outline" size="sm">
                        Li este aviso
                      </Button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      {criancas.length === 0 ? (
        <Card>
          <EstadoVazio
            icone={Users}
            titulo="Nenhum cadastro ligado à sua conta"
            descricao="Peça à coordenação para ligar o cadastro a este acesso."
          />
        </Card>
      ) : (
        criancas.map((crianca) => (
          <Card key={crianca.crianca_id}>
            <CardHeader>
              <CardHeading>
                <CardTitle>{crianca.nome_completo}</CardTitle>
                <CardDescription>Matrícula {crianca.matricula}</CardDescription>
              </CardHeading>
              <span className="text-lg font-semibold tabular-nums">{crianca.pontos} JOGAI</span>
            </CardHeader>

            <CardBody className="flex flex-col gap-4">
              {typeof crianca.moedas === "number" ? (
                <p className="text-sm">
                  <span className="font-semibold">Moedas Fé da família:</span>{" "}
                  <span className="tabular-nums">{crianca.moedas}</span>
                </p>
              ) : null}
              <section className="flex flex-col gap-2">
                <p className="text-sm">
                  <span className="font-semibold">Uso de imagem:</span>{" "}
                  <span className="text-ink-muted">
                    {SITUACOES_DE_IMAGEM[crianca.imagem ?? "sem_registro"].rotulo}
                  </span>
                </p>
                {!crianca.envio || crianca.imagem === "autorizada" ? null : crianca.envio.status === "pendente" ? (
                  <p className="text-sm text-ink-muted">Termo enviado. Aguardando a coordenação conferir.</p>
                ) : (
                  <>
                    {crianca.envio.status === "recusado" ? (
                      <p className="text-sm text-negative-strong">
                        O último envio não foi aceito{crianca.envio.motivo ? `: ${crianca.envio.motivo}` : "."}
                      </p>
                    ) : null}
                    <EnvioDeAutorizacao criancaId={crianca.crianca_id} nome={conta.nome} />
                  </>
                )}
              </section>
              <section className="flex flex-col gap-1.5">
                <h3 className="text-sm font-semibold">Atividades</h3>
                {crianca.atividades.length === 0 ? (
                  <p className="text-sm text-ink-muted">Ainda sem atividade.</p>
                ) : (
                  <ul className="flex flex-col gap-1 text-sm">
                    {crianca.atividades.map((a) => (
                      <li key={a.horario_id ?? a.atividade_id} className="flex flex-wrap gap-x-2">
                        <span className="font-semibold">{a.atividade_nome}</span>
                        <span className="text-ink-muted">
                          {a.horario_id
                            ? `${rotuloDaRecorrencia(a)}, ${a.hora_inicio.slice(0, 5)} às ${a.hora_fim.slice(0, 5)}${a.local ? ` · ${a.local}` : ""}`
                            : "horário a definir"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {crianca.inscricoes.length > 0 ? (
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-sm font-semibold">Inscrições abertas</h3>
                  <ul className="flex flex-col divide-y divide-line text-sm">
                    {crianca.inscricoes.map((i) => (
                      <li key={i.atividade_id} className="flex items-center gap-3 py-2">
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{i.atividade_nome}</span>
                          <span className="block text-ink-muted">
                            {[
                              i.area_nome,
                              ...i.horarios.map(
                                (h) => `${rotuloDaRecorrencia(h)}, ${h.hora_inicio.slice(0, 5)} às ${h.hora_fim.slice(0, 5)}`,
                              ),
                              SITUACOES_DE_INSCRICAO[i.situacao],
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        {i.situacao === "lotada" ? null : (
                          <form action={i.situacao === "pendente" ? desistirDaInscricao : pedirInscricao}>
                            <input type="hidden" name="crianca" value={crianca.crianca_id} />
                            <input type="hidden" name="atividade" value={i.atividade_id} />
                            <Button type="submit" size="sm" variant={i.situacao === "pendente" ? "outline" : "primary"}>
                              {i.situacao === "pendente" ? "Desistir" : "Pedir inscrição"}
                            </Button>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {crianca.acampamentos.length > 0 ? (
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-sm font-semibold">Acampamentos</h3>
                  <ul className="flex flex-col gap-1.5 text-sm">
                    {crianca.acampamentos.map((a) => (
                      <li key={a.acampamento_id}>
                        <span className="block font-semibold">{a.nome}</span>
                        <span className="block text-ink-muted">
                          {[
                            a.inicio === a.fim ? dia(a.inicio) : `${dia(a.inicio)} a ${dia(a.fim)}`,
                            a.local,
                            rotuloDaSaida(a.autorizacao),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {crianca.bimestres.length > 0 ? (
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-sm font-semibold">Notas da escola</h3>
                  {crianca.bimestres.map((b) => (
                    <div key={b.titulo} className="text-sm">
                      <p className="text-ink-muted">{b.titulo}</p>
                      <ul className="flex flex-wrap gap-x-4 gap-y-1">
                        {b.notas.map((n) => (
                          <li key={n.materia}>
                            {n.materia} <span className="font-semibold tabular-nums">{formatarNota(n.nota)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              ) : null}

              <section className="flex flex-col gap-1.5">
                <h3 className="text-sm font-semibold">Últimos pontos</h3>
                {crianca.extrato.length === 0 ? (
                  <p className="text-sm text-ink-muted">Nenhum lançamento ainda.</p>
                ) : (
                  <ul className="flex flex-col gap-1 text-sm">
                    {crianca.extrato.slice(0, 10).map((l, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="w-12 text-ink-muted tabular-nums">
                          {dataCurta.format(new Date(l.criado_em))}
                        </span>
                        <span className="min-w-0 flex-1">{l.rotulo ?? "Ajuste"}</span>
                        <span className="font-semibold tabular-nums">
                          {l.valor > 0 ? `+${l.valor}` : l.valor}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </CardBody>
          </Card>
        ))
      )}
    </div>
  );
}
