"use client";

import { Bell, Ellipsis, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";

import { Logo } from "@/components/marca/logo";
import { MenuDaConta } from "@/components/shell/menu-da-conta";
import { GRUPOS, NAVEGACAO, type ItemDeNavegacao } from "@/components/shell/navegacao";
import {
  Dialogo,
  DialogoCabecalho,
  DialogoConteudo,
  DialogoCorpo,
  DialogoGatilho,
  DialogoTitulo,
} from "@/components/ui/dialogo";
import { cn } from "@/lib/utils";

type Props = {
  usuario: { id: string; nome: string; papel: string; isAdmin: boolean; gestao?: boolean; financeiro?: boolean; avisos?: number };
  children: React.ReactNode;
};

function estaAtivo(href: string, caminho: string) {
  return href === "/" ? caminho === "/" : caminho.startsWith(href);
}

// O respiro pro indicador de início do iPhone já vem do
// `pb-[env(safe-area-inset-bottom)]` do <nav>. Um `pb` maior aqui somaria aos
// dois, e o rótulo acaba parecendo flutuar longe demais da borda.
const classeDoAlvo = (ativo: boolean) =>
  cn("flex flex-col items-center gap-1 px-1 pt-2 pb-1.5 text-2xs font-semibold", ativo ? "text-ink" : "text-ink-muted");

function ConteudoDoAlvo({ icone: Icone, rotulo, ativo }: { icone: LucideIcon; rotulo: string; ativo: boolean }) {
  return (
    <>
      <span className={cn("grid h-7 w-12 place-items-center rounded-full transition-colors", ativo && "bg-brand-soft")}>
        <Icone className={cn("size-5", ativo ? "text-brand" : "text-ink-subtle")} aria-hidden />
      </span>
      {rotulo}
    </>
  );
}

function EmBreve() {
  return (
    <span className="ml-auto text-2xs text-ink-muted">
      Em breve
    </span>
  );
}

function ItemDaBarra({ item, ativo }: { item: ItemDeNavegacao; ativo: boolean }) {
  const Icone = item.icone;
  return (
    <Link
      href={item.href}
      aria-current={ativo ? "page" : undefined}
      className={cn(
        "flex h-8 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-brand",
        ativo
          ? "bg-surface-sunken font-semibold text-ink"
          : "text-ink-muted hover:bg-surface-sunken/60 hover:text-ink",
      )}
    >
      <Icone className={cn("size-[17px] shrink-0", ativo && "text-ink")} strokeWidth={1.75} aria-hidden />
      <span className="truncate">{item.rotulo}</span>
      {item.emBreve ? <EmBreve /> : null}
    </Link>
  );
}

/** Sino ao lado da conta: aviso é notificação, não área do sistema. */
function Sino({ avisos, ativo, className }: { avisos?: number; ativo: boolean; className?: string }) {
  return (
    <Link
      href="/avisos"
      aria-current={ativo ? "page" : undefined}
      aria-label={avisos ? `Avisos, ${avisos} não lidos` : "Avisos"}
      className={cn(
        "relative grid shrink-0 place-items-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand",
        ativo ? "bg-surface-sunken text-ink" : "text-ink-muted hover:bg-surface-sunken/60 hover:text-ink",
        className,
      )}
    >
      <Bell className="size-[18px]" strokeWidth={1.75} aria-hidden />
      {avisos ? (
        <span
          className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-brand px-1 text-center text-2xs leading-4 font-semibold text-action-ink tabular-nums"
          aria-hidden
        >
          {avisos > 9 ? "9+" : avisos}
        </span>
      ) : null}
    </Link>
  );
}

/**
 * Casca do sistema: barra lateral num plano abaixo do conteúdo no desktop,
 * no celular, barra inferior com quatro destinos e "Mais". O conteúdo tem largura
 * máxima própria para não esticar tabela e formulário em tela larga.
 */
export function AppShell({ usuario, children }: Props) {
  const caminho = usePathname();
  const permitidos = NAVEGACAO.filter(
    (i) => (!i.somenteAdmin || usuario.isAdmin) && (!i.somenteGestao || usuario.gestao) && (!i.somenteFinanceiro || usuario.financeiro),
  );
  const noCelular = permitidos.filter((i) => i.noCelular).slice(0, 4);
  const emMais = permitidos.filter((i) => !noCelular.includes(i));
  const [maisAberto, setMaisAberto] = React.useState(false);
  const maisAtivo = emMais.some((i) => estaAtivo(i.href, caminho));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[var(--sidebar-w)_minmax(0,1fr)]">
      {/* Barra lateral: só no desktop. No celular, a barra inferior assume. */}
      <aside className="sticky top-0 hidden h-dvh border-r border-line bg-surface-raised md:flex md:flex-col">
        <div className="px-5 pt-5 pb-5">
          <Link href="/" className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-brand">
            <Logo />
          </Link>
        </div>

        <nav aria-label="Principal" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-1">
          {GRUPOS.map((grupo) => {
            const doGrupo = permitidos.filter((i) => i.grupo === grupo.id);
            if (doGrupo.length === 0) return null;

            return (
              <div key={grupo.id} className="flex flex-col gap-0.5">
                {grupo.rotulo ? (
                  <span className="px-2.5 pb-1 text-2xs text-ink-muted">{grupo.rotulo}</span>
                ) : null}
                {doGrupo.map((item) => (
                  <ItemDaBarra key={item.href} item={item} ativo={estaAtivo(item.href, caminho)} />
                ))}
              </div>
            );
          })}
        </nav>

        <div className="flex items-center gap-1 border-t border-line p-3">
          <div className="min-w-0 flex-1">
            <MenuDaConta usuarioId={usuario.id} nome={usuario.nome} papel={usuario.papel} />
          </div>
          <Sino avisos={usuario.avisos} ativo={estaAtivo("/avisos", caminho)} className="size-9 rounded-md" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Barra do topo: só no celular. Logo e conta na mesma linha, uma
            vez só — cada page.tsx não repete mais o logo aqui dentro.
            `black-translucent` (app/layout.tsx) põe o conteúdo por trás da
            barra de status/Dynamic Island de propósito, então esta barra
            precisa reservar esse espaço, senão a logo fica espremida ao
            lado do relógio do aparelho. */}
        <div className="flex items-center justify-between border-b border-line bg-surface-raised px-4 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2 md:hidden">
          <Link href="/" className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-brand">
            <Logo compacto />
          </Link>
          <div className="flex items-center gap-2">
            <Sino avisos={usuario.avisos} ativo={estaAtivo("/avisos", caminho)} className="size-11 rounded-full" />
            <MenuDaConta usuarioId={usuario.id} nome={usuario.nome} papel={usuario.papel} compacto />
          </div>
        </div>

        <div className="flex flex-1 flex-col pb-20 md:pb-0">{children}</div>

        {/* Barra inferior: só no celular. Cinco alvos alcançáveis com o polegar. */}
        <nav
          aria-label="Principal"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface-raised/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        >
          {noCelular.map((item) => {
            const ativo = estaAtivo(item.href, caminho);
            return (
              <Link key={item.href} href={item.href} aria-current={ativo ? "page" : undefined} className={classeDoAlvo(ativo)}>
                <ConteudoDoAlvo icone={item.icone} rotulo={item.rotuloCurto} ativo={ativo} />
              </Link>
            );
          })}

          <Dialogo open={maisAberto} onOpenChange={setMaisAberto}>
            <DialogoGatilho className={classeDoAlvo(maisAtivo)}>
              <ConteudoDoAlvo icone={Ellipsis} rotulo="Mais" ativo={maisAtivo} />
            </DialogoGatilho>
            <DialogoConteudo aria-describedby={undefined}>
              <DialogoCabecalho>
                <DialogoTitulo>Mais</DialogoTitulo>
              </DialogoCabecalho>
              <DialogoCorpo className="flex flex-col gap-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                {emMais.map((item) => {
                  const ativo = estaAtivo(item.href, caminho);
                  const Icone = item.icone;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={ativo ? "page" : undefined}
                      onClick={() => setMaisAberto(false)}
                      className={cn(
                        "flex min-h-11 items-center gap-3 rounded-md px-3 text-base font-semibold",
                        ativo ? "bg-brand-soft text-ink" : "text-ink-muted hover:bg-surface-sunken",
                      )}
                    >
                      <Icone className={cn("size-5", ativo ? "text-brand" : "text-ink-subtle")} aria-hidden />
                      {item.rotulo}
                      {item.emBreve ? <EmBreve /> : null}
                    </Link>
                  );
                })}
              </DialogoCorpo>
            </DialogoConteudo>
          </Dialogo>
        </nav>
      </div>
    </div>
  );
}
