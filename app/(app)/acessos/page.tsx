import { redirect } from "next/navigation";

// As famílias viraram uma aba de Pessoas e acessos; o endereço antigo continua valendo.
export default function Acessos() {
  redirect("/pessoas?aba=familias");
}
