"use client";

import { Bell, BellOff } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import { assinarPush, desassinarPush } from "./actions";

const CHAVE = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

type Estado = "carregando" | "ligada" | "desligada" | "bloqueada" | "instalar" | "sem-suporte";

function emBytes(base64: string) {
  const texto = atob(base64.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(texto, (c) => c.charCodeAt(0));
}

async function descobrir(): Promise<Estado> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    // no iPhone o navegador só oferece notificação para o portal instalado
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ? "instalar" : "sem-suporte";
  }
  if (Notification.permission === "denied") return "bloqueada";
  const registro = await navigator.serviceWorker.getRegistration("/");
  return (await registro?.pushManager.getSubscription()) ? "ligada" : "desligada";
}

export function AtivarNotificacoes() {
  const [estado, setEstado] = React.useState<Estado>("carregando");
  const [ocupado, iniciar] = React.useTransition();

  React.useEffect(() => {
    if (CHAVE) descobrir().then(setEstado, () => setEstado("sem-suporte"));
  }, []);

  if (!CHAVE || estado === "carregando" || estado === "sem-suporte") return null;

  const ligar = () =>
    iniciar(async () => {
      try {
        if ((await Notification.requestPermission()) !== "granted") return setEstado(await descobrir());
        await navigator.serviceWorker.register("/sw.js");
        const registro = await navigator.serviceWorker.ready;
        const assinatura = await registro.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: emBytes(CHAVE),
        });
        const { erro } = await assinarPush(assinatura.endpoint);
        if (erro) {
          await assinatura.unsubscribe();
          toast.error(erro);
          return;
        }
        setEstado("ligada");
        toast.success("Notificações ativadas neste aparelho.");
      } catch {
        toast.error("Não foi possível ativar as notificações.");
      }
    });

  const desligar = () =>
    iniciar(async () => {
      const registro = await navigator.serviceWorker.getRegistration("/");
      const assinatura = await registro?.pushManager.getSubscription();
      if (assinatura) {
        await desassinarPush(assinatura.endpoint);
        await assinatura.unsubscribe();
      }
      setEstado("desligada");
    });

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface-raised p-4">
      <p className="min-w-0 flex-1 basis-56 text-sm">
        {estado === "ligada" && "Este aparelho recebe notificação quando houver novidade."}
        {estado === "desligada" && "Receba uma notificação neste aparelho quando houver novidade."}
        {estado === "bloqueada" && "As notificações estão bloqueadas. Libere nas configurações do navegador para este site."}
        {estado === "instalar" &&
          "No iPhone, para receber notificação: toque em Compartilhar, depois em Adicionar à Tela de Início, e abra o portal pelo ícone."}
      </p>
      {estado === "desligada" ? (
        <Button size="sm" loading={ocupado} onClick={ligar}>
          <Bell aria-hidden /> Ativar notificações
        </Button>
      ) : null}
      {estado === "ligada" ? (
        <Button size="sm" variant="outline" loading={ocupado} onClick={desligar}>
          <BellOff aria-hidden /> Desativar
        </Button>
      ) : null}
    </div>
  );
}
