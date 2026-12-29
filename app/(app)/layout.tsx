import { AppShell } from "@/components/shell/app-shell";
import { exigirPessoaLogada } from "@/lib/sessao";
import { podeVerFinanceiro } from "@/lib/sessao-do-financeiro";
import { criarClienteDoServidor } from "@/lib/supabase/server";

export default async function LayoutAutenticado({
  children,
}: {
  children: React.ReactNode;
}) {
  const pessoa = await exigirPessoaLogada();
  const financeiro = await podeVerFinanceiro();
  // sem a migração dos avisos a chamada falha e o sino fica sem número
  const supabase = await criarClienteDoServidor();
  const { data: avisos } = await supabase.rpc("avisos_nao_lidos");

  return (
    <AppShell usuario={{ id: pessoa.id, nome: pessoa.nome, papel: pessoa.papel, isAdmin: pessoa.isAdmin, gestao: pessoa.isAdmin || pessoa.coordenaAlgumaArea, financeiro, avisos: (avisos as number | null) ?? 0 }}>
      {children}
    </AppShell>
  );
}
