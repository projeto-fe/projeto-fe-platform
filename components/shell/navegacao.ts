import {
  Bell,
  Home,
  Star,
  Users,
  Network,
  ShieldCheck,
  CalendarDays,
  UserCheck,
  Tent,
  Wallet,
  House,
  ShoppingBasket,
  type LucideIcon,
} from "lucide-react";

export type ItemDeNavegacao = {
  href: string;
  rotulo: string;
  /** Nome curto para a barra inferior no celular. */
  rotuloCurto: string;
  icone: LucideIcon;
  grupo: "operacao" | "administracao";
  /** Só administrador enxerga. */
  somenteAdmin?: boolean;
  /** Só administração e coordenação enxergam. */
  somenteGestao?: boolean;
  /** Só quem tem o financeiro liberado enxerga. */
  somenteFinanceiro?: boolean;
  /** Fixo na barra inferior do celular (cabem quatro); o resto fica em "Mais". */
  noCelular?: boolean;
  /** Só na barra do celular: no desktop o item vive no menu da conta. */
  somenteCelular?: boolean;
};

export const NAVEGACAO: ItemDeNavegacao[] = [
  { href: "/", rotulo: "Início", rotuloCurto: "Início", icone: Home, grupo: "operacao", noCelular: true },
  { href: "/criancas", rotulo: "Crianças", rotuloCurto: "Crianças", icone: Users, grupo: "operacao", noCelular: true },
  { href: "/jogai", rotulo: "IDE JOGAI", rotuloCurto: "JOGAI", icone: Star, grupo: "operacao", noCelular: true },
  { href: "/calendario", rotulo: "Calendário", rotuloCurto: "Calendário", icone: CalendarDays, grupo: "operacao", noCelular: true },
  { href: "/avisos", rotulo: "Avisos", rotuloCurto: "Avisos", icone: Bell, grupo: "operacao" },
  { href: "/acampamentos", rotulo: "Acampamentos", rotuloCurto: "Acampar", icone: Tent, grupo: "operacao" },
  { href: "/familias", rotulo: "Famílias", rotuloCurto: "Famílias", icone: House, grupo: "operacao", somenteGestao: true },
  { href: "/mercadinho", rotulo: "Mercadinho", rotuloCurto: "Mercadinho", icone: ShoppingBasket, grupo: "operacao", somenteGestao: true },
  { href: "/financeiro", rotulo: "Financeiro", rotuloCurto: "Financeiro", icone: Wallet, grupo: "administracao", somenteFinanceiro: true },
  { href: "/estrutura", rotulo: "Estrutura", rotuloCurto: "Estrutura", icone: Network, grupo: "administracao" },
  { href: "/acessos", rotulo: "Acessos das famílias", rotuloCurto: "Acessos", icone: UserCheck, grupo: "administracao", somenteGestao: true },
  { href: "/pessoas", rotulo: "Pessoas e acessos", rotuloCurto: "Pessoas", icone: ShieldCheck, grupo: "administracao", somenteAdmin: true },
  // Conta saiu da barra do celular para abrir vaga ao calendário. No
  // celular, conta e saída agora vivem no avatar do topo (ver AppShell);
  // no desktop continuam no menu do rodapé da barra lateral.
];

export const ROTULO_DO_GRUPO: Record<ItemDeNavegacao["grupo"], string> = {
  operacao: "Operação",
  administracao: "Administração",
};
