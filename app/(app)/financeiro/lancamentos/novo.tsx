"use client";

import { FileUp, PencilLine, Plus, Sheet } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Menu, MenuConteudo, MenuItem } from "@/components/ui/menu";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";

import { DialogoDeLancamento, type OpcoesDoLancamento } from "../dialogos";

export function NovoLancamento({ opcoes }: { opcoes: OpcoesDoLancamento }) {
  const [aberto, setAberto] = React.useState(false);

  return (
    <>
      <Menu>
        <DropdownMenu.Trigger asChild>
          <Button>
            <Plus aria-hidden /> Novo lançamento
          </Button>
        </DropdownMenu.Trigger>
        <MenuConteudo>
          <MenuItem onSelect={() => setAberto(true)}>
            <PencilLine aria-hidden /> Um lançamento
          </MenuItem>
          <MenuItem asChild>
            <Link href="/financeiro/lancamentos/importar">
              <FileUp aria-hidden /> Via extrato bancário
            </Link>
          </MenuItem>
          <MenuItem asChild>
            <Link href="/financeiro/lancamentos/planilha">
              <Sheet aria-hidden /> Planilha de outro sistema
            </Link>
          </MenuItem>
        </MenuConteudo>
      </Menu>
      <DialogoDeLancamento opcoes={opcoes} aberto={aberto} aoMudar={setAberto} />
    </>
  );
}
