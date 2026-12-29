"use client";

import { Check } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import { marcarItem } from "./actions";

/** Um toque marca, outro desmarca: é usado em pé, com a fila andando. */
export function Marca({
  itemId,
  criancaId,
  rotulo,
  marcado,
}: {
  itemId: string;
  criancaId: string;
  rotulo: string;
  marcado: boolean;
}) {
  const [enviando, iniciar] = React.useTransition();

  function alternar() {
    const dados = new FormData();
    dados.set("item_id", itemId);
    dados.set("crianca_id", criancaId);
    dados.set("marcar", marcado ? "nao" : "sim");
    iniciar(async () => {
      try {
        await marcarItem(dados);
      } catch {
        toast.error("Não foi possível marcar. Tente de novo.");
      }
    });
  }

  return (
    <Button
      type="button"
      size="sm"
      variant={marcado ? "subtle" : "outline"}
      aria-pressed={marcado}
      loading={enviando}
      onClick={alternar}
    >
      {marcado ? <Check aria-hidden /> : null}
      {rotulo}
    </Button>
  );
}
