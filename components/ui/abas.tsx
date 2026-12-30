"use client";

import Link from "next/link";
import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Abas por endereço: cada uma é um link, então voltar do navegador funciona
 * e dá para mandar a aba certa para alguém. No celular a faixa rola de lado.
 */
export function Abas({
  rotulo,
  abas,
  atual,
}: {
  rotulo: string;
  abas: { id: string; rotulo: string; href: string; total?: number }[];
  atual: string;
}) {
  const faixa = React.useRef<HTMLElement>(null);

  // a aba aberta pode nascer fora da parte visível da faixa; rola só a faixa,
  // nunca a página (scrollIntoView mexeria nas duas)
  React.useEffect(() => {
    const nav = faixa.current;
    const aberta = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !aberta) return;
    const moldura = nav.getBoundingClientRect();
    const alvo = aberta.getBoundingClientRect();
    if (alvo.left < moldura.left) nav.scrollLeft -= moldura.left - alvo.left;
    else if (alvo.right > moldura.right) nav.scrollLeft += alvo.right - moldura.right;
  }, [atual]);

  return (
    <nav ref={faixa} aria-label={rotulo} className="flex gap-1 overflow-x-auto border-b border-line">
      {abas.map((aba) => (
        <Link
          key={aba.id}
          href={aba.href}
          scroll={false}
          aria-current={aba.id === atual ? "page" : undefined}
          className={cn(
            "flex shrink-0 items-center gap-1.5 border-b-2 border-transparent px-3 py-2.5 text-sm font-semibold text-ink-muted outline-none transition-colors hover:text-ink focus-visible:bg-brand-soft",
            aba.id === atual && "border-brand text-ink",
          )}
        >
          {aba.rotulo}
          {aba.total !== undefined ? <span className="font-normal text-ink-muted">{aba.total}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
