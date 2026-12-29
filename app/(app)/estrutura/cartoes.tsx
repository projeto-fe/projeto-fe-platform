import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Iniciais } from "@/components/ui/iniciais";
import { resumirRamo, type NoDaEstrutura } from "@/lib/estrutura";
import { rotuloDaRecorrencia } from "@/lib/recorrencia";
import { cn } from "@/lib/utils";

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

export function GradeDeCartoes({ nos }: { nos: NoDaEstrutura[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {nos.map((no) => (
        <li key={no.id} className="flex">
          <CartaoDoNo no={no} />
        </li>
      ))}
    </ul>
  );
}

/** O cartão inteiro é o link: editar, desativar e excluir ficam na página do nó. */
function CartaoDoNo({ no }: { no: NoDaEstrutura }) {
  const resumo = resumirRamo(no);
  const coordenacao = no.membros.filter((m) => m.papel === "coordenador").map((m) => m.nome);

  const contexto =
    no.tipo === "area"
      ? coordenacao.length > 0
        ? `Coordenação: ${coordenacao.join(", ")}`
        : "Sem coordenação"
      : no.horarios.length > 0
        ? no.horarios.map((h) => `${rotuloDaRecorrencia(h)}, ${h.hora_inicio.slice(0, 5)}`).join(" · ")
        : (no.descricao_horario ?? "Sem horário fixo");

  const numeros = [
    no.tipo === "area" ? plural(resumo.atividades, "atividade", "atividades") : null,
    resumo.subareas > 0 ? plural(resumo.subareas, "subárea", "subáreas") : null,
    plural(resumo.criancas, "criança", "crianças"),
    plural(resumo.pessoas, "pessoa na equipe", "pessoas na equipe"),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Link
      href={`/estrutura/${no.id}`}
      className={cn(
        "group flex w-full min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface-raised p-5 shadow-card outline-none transition-colors hover:border-line-strong focus-visible:ring-3 focus-visible:ring-brand-soft",
        !no.ativo && "opacity-60",
      )}
    >
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-md font-semibold tracking-tight">{no.nome}</span>
        {!no.ativo ? <Badge variant="neutral">Desativada</Badge> : null}
        <ArrowUpRight className="size-4 shrink-0 text-ink-subtle group-hover:text-brand" aria-hidden />
      </span>
      <span className="text-sm text-ink-muted">{contexto}</span>
      <span className="mt-auto flex flex-col gap-3 border-t border-line pt-3">
        <span className="text-xs text-ink-muted">{numeros}</span>
        {no.membros.length > 0 ? (
          <span className="flex flex-wrap gap-1" aria-hidden>
            {no.membros.slice(0, 6).map((m) => (
              <Iniciais
                key={m.usuario_id}
                nome={m.nome}
                tamanho="sm"
                tom={m.papel === "coordenador" ? "marca" : "neutro"}
              />
            ))}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
