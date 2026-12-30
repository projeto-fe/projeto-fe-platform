#!/usr/bin/env node
/**
 * Baixa todos os arquivos do Storage (autorizações, boletins, fotos).
 * O dump do banco guarda só o registro, não o arquivo.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/backup/arquivos.mjs <pasta>
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: chave } = process.env;
const destino = process.argv[2];
if (!url || !chave || !destino) {
  console.error("Faltam SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY ou a pasta.");
  process.exit(1);
}

/** Mensagem nossa, sem nome de arquivo nem endereço: pode ir para o log. */
class ErroDoStorage extends Error {}

// a chave nova (sb_secret_...) não é um JWT e vai só em apikey; a antiga (service_role) vai nos dois
const autorizacao = chave.startsWith("sb_") ? { apikey: chave } : { apikey: chave, Authorization: `Bearer ${chave}` };

async function pedir(caminho, corpo) {
  const resposta = await fetch(`${url}/storage/v1/${caminho}`, {
    method: corpo ? "POST" : "GET",
    headers: { ...autorizacao, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  // o caminho pode conter nome de pessoa: não vai para o log
  if (!resposta.ok) {
    const etapa = caminho === "bucket" ? "lista de buckets" : caminho.startsWith("object/list/") ? "listagem de arquivos" : "download";
    // a lista de buckets não leva nome de arquivo, então o motivo do Storage pode aparecer
    const motivo = caminho === "bucket" ? await resposta.json().then((r) => `: ${r.message}`, () => "") : "";
    throw new ErroDoStorage(`o Storage respondeu ${resposta.status} (${etapa})${motivo}`);
  }
  return resposta;
}

async function* listar(balde, prefixo = "") {
  for (let offset = 0; ; offset += 100) {
    const itens = await (await pedir(`object/list/${balde}`, { prefix: prefixo, limit: 100, offset })).json();
    for (const item of itens) {
      const caminho = prefixo ? `${prefixo}/${item.name}` : item.name;
      // pasta vem sem id
      if (item.id) yield caminho;
      else yield* listar(balde, caminho);
    }
    if (itens.length < 100) return;
  }
}

try {
  let total = 0;
  const baldes = await (await pedir("bucket")).json();
  // uma chave sem poder de serviço enxerga zero buckets: sem isto o backup sairia vazio e "verde"
  if (baldes.length === 0) throw new ErroDoStorage("nenhum bucket visível; confira se é a chave de serviço");
  for (const { id } of baldes) {
    const raiz = resolve(destino, id);
    await mkdir(raiz, { recursive: true });
    for await (const caminho of listar(id)) {
      const arquivo = join(raiz, caminho);
      if (!arquivo.startsWith(raiz + sep)) throw new ErroDoStorage("há um caminho de arquivo inválido");
      const conteudo = await pedir(`object/${id}/${caminho.split("/").map(encodeURIComponent).join("/")}`);
      await mkdir(dirname(arquivo), { recursive: true });
      await writeFile(arquivo, Buffer.from(await conteudo.arrayBuffer()));
      total += 1;
    }
  }
  console.log(`${total} arquivo(s) copiado(s).`);
} catch (erro) {
  // o log do CI é público e o erro de disco traz o caminho, que pode ter nome de pessoa
  const motivo = erro instanceof ErroDoStorage ? erro.message : (erro.cause?.code ?? erro.code ?? erro.name);
  console.error(`Não foi possível copiar os arquivos (${motivo}).`);
  process.exit(1);
}
