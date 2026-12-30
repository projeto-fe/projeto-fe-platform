"use client";

import { X } from "lucide-react";
import * as React from "react";

import { estiloDeControle } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";

export type Crianca = { id: string; nome_completo: string; apelido?: string | null };

const semAcento = (texto: string) =>
  texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Várias crianças de uma vez: as escolhidas ficam em cima, para conferir e
 * tirar com um toque; a lista abre para quem ainda vai procurar.
 */
export function EscolherCriancas({
  id,
  criancas,
  escolhidas,
  aoMudar,
}: {
  id: string;
  criancas: Crianca[];
  escolhidas: string[];
  aoMudar: (ids: string[]) => void;
}) {
  const [busca, setBusca] = React.useState("");
  const [procurando, setProcurando] = React.useState(false);

  const marcadas = new Set(escolhidas);
  const nomes = new Map(criancas.map((c) => [c.id, c.nome_completo]));
  const achadas = criancas.filter((c) => semAcento(`${c.nome_completo} ${c.apelido ?? ""}`).includes(semAcento(busca)));
  const listaAberta = procurando || busca !== "" || escolhidas.length === 0;

  function alternar(criancaId: string) {
    aoMudar(
      marcadas.has(criancaId)
        ? escolhidas.filter((outra) => outra !== criancaId)
        : [...escolhidas, criancaId],
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        Crianças
      </label>

      {escolhidas.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {escolhidas.map((criancaId) => (
            <li key={criancaId}>
              <button
                type="button"
                onClick={() => alternar(criancaId)}
                aria-label={`Tirar ${nomes.get(criancaId)}`}
                className="flex items-center gap-1.5 rounded-md border border-brand bg-brand-soft px-2.5 py-1.5 text-sm font-semibold"
              >
                {nomes.get(criancaId)}
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <input
        id={id}
        type="search"
        value={busca}
        placeholder="Procurar pelo nome"
        autoComplete="off"
        onFocus={() => setProcurando(true)}
        onChange={(evento) => setBusca(evento.target.value)}
        onKeyDown={(evento) => {
          // Enter na busca não pode lançar o ponto.
          if (evento.key === "Enter") evento.preventDefault();
        }}
        className={estiloDeControle}
      />

      {listaAberta ? (
        <ul className="max-h-48 overflow-y-auto rounded-md border border-line bg-surface-raised">
          {achadas.map((crianca) => (
            <li key={crianca.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3.5 py-2.5 text-sm hover:bg-surface-sunken">
                <Checkbox
                  checked={marcadas.has(crianca.id)}
                  onCheckedChange={() => alternar(crianca.id)}
                />
                {crianca.nome_completo}
                {crianca.apelido ? <span className="text-ink-muted">{crianca.apelido}</span> : null}
              </label>
            </li>
          ))}
          {achadas.length === 0 ? (
            <li className="px-3.5 py-2.5 text-sm text-ink-muted">Ninguém com esse nome.</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
