import { Badge } from "@/components/ui/badge";
import { Iniciais } from "@/components/ui/iniciais";
import { Linha, LinhaTexto, Lista } from "@/components/ui/lista";
import type { NoDaEstrutura } from "@/lib/estrutura";

/** Equipe só para leitura: quem não é administrador não altera vínculo. */
export function EquipeSomenteLeitura({ membros }: { membros: NoDaEstrutura["membros"] }) {
  if (membros.length === 0) {
    return <p className="px-5 pb-5 text-sm text-ink-muted">Ninguém vinculado ainda.</p>;
  }
  return (
    <Lista className="border-t border-line">
      {membros.map((m) => (
        <Linha key={m.usuario_id}>
          <Iniciais nome={m.nome} tamanho="sm" tom={m.papel === "coordenador" ? "marca" : "neutro"} />
          <LinhaTexto principal={m.nome} />
          <Badge variant={m.papel === "coordenador" ? "positive" : "neutral"}>
            {m.papel === "coordenador" ? "Coordenação" : "Voluntário"}
          </Badge>
        </Linha>
      ))}
    </Lista>
  );
}
