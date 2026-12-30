import {
  CalendarDays,
  UserRoundGroup,
  LayoutDashboard,
  Network,
  ShieldCheck,
  Store,
  Tent,
  Trophy,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type ItemDeNavegacao = {
  href: string;
  rotulo: string;
  /** Nome curto para a barra inferior no celular. */
  rotuloCurto: string;
  icone: LucideIcon;
  grupo: "geral" | "operacao" | "administracao";
  /** Só administrador enxerga. */
  somenteAdmin?: boolean;
  /** Só administração e coordenação enxergam. */
  somenteGestao?: boolean;
  /** Só quem tem o financeiro liberado enxerga. */
  somenteFinanceiro?: boolean;
  /** Fixo na barra inferior do celular (cabem quatro); o resto fica em "Mais". */
  noCelular?: boolean;
  /** Ainda não está pronto: continua clicável, com a etiqueta "Em breve". */
  emBreve?: boolean;
};

// Avisos e a conta não entram aqui: são do usuário, não uma área do sistema.
// Vivem no rodapé da barra lateral (desktop) e no topo (celular).
export const NAVEGACAO: ItemDeNavegacao[] = [
  { href: "/", rotulo: "Início", rotuloCurto: "Início", icone: LayoutDashboard, grupo: "geral", noCelular: true },
  { href: "/criancas", rotulo: "Crianças", rotuloCurto: "Crianças", icone: UsersRound, grupo: "operacao", noCelular: true },
  { href: "/jogai", rotulo: "IDE JOGAI", rotuloCurto: "JOGAI", icone: Trophy, grupo: "operacao", noCelular: true },
  { href: "/calendario", rotulo: "Calendário", rotuloCurto: "Calendário", icone: CalendarDays, grupo: "operacao", noCelular: true },
  { href: "/acampamentos", rotulo: "Acampamentos", rotuloCurto: "Acampar", icone: Tent, grupo: "operacao" },
  { href: "/familias", rotulo: "Famílias", rotuloCurto: "Famílias", icone: UserRoundGroup, grupo: "operacao", somenteGestao: true },
  { href: "/financeiro", rotulo: "Financeiro", rotuloCurto: "Financeiro", icone: Wallet, grupo: "administracao", somenteFinanceiro: true },
  { href: "/mercadinho", rotulo: "Mercadinho", rotuloCurto: "Mercadinho", icone: Store, grupo: "administracao", somenteGestao: true, emBreve: true },
  { href: "/estrutura", rotulo: "Estrutura", rotuloCurto: "Estrutura", icone: Network, grupo: "administracao" },
  // Gestão entra: coordenação vê só a aba das famílias, a da equipe é do admin.
  { href: "/pessoas", rotulo: "Pessoas e acessos", rotuloCurto: "Pessoas", icone: ShieldCheck, grupo: "administracao", somenteGestao: true },
];

export const GRUPOS: { id: ItemDeNavegacao["grupo"]; rotulo: string | null }[] = [
  { id: "geral", rotulo: null },
  { id: "operacao", rotulo: "Operação" },
  { id: "administracao", rotulo: "Administração" },
];
