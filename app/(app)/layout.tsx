import { AppShell } from "@/components/shell/app-shell";
import { exigirPessoaLogada } from "@/lib/sessao";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";

export default async function LayoutAutenticado({
  children,
}: {
  children: React.ReactNode;
}) {
  const pessoa = await exigirPessoaLogada();
  const financeiro = await podeVerFinanceiro();

  return (
    <AppShell usuario={{ id: pessoa.id, nome: pessoa.nome, papel: pessoa.papel, isAdmin: pessoa.isAdmin, gestao: pessoa.isAdmin || pessoa.coordenaAlgumaArea, financeiro }}>
      {children}
    </AppShell>
  );
}
