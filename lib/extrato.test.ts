import { describe, expect, it } from "vitest";

import { conferir, decodificar, lerExtrato } from "./extrato";

const OFX = `OFXHEADER:100
<OFX><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261105120000[-3:BRT]<TRNAMT>-1234.56<FITID>A1<MEMO>Conta de luz &amp; água
</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261110</DTPOSTED><TRNAMT>500,00</TRNAMT><FITID>A2</FITID><NAME>Doação</NAME></STMTTRN>
</BANKTRANLIST></OFX>`;

describe("lerExtrato", () => {
  it("lê OFX com e sem marcas fechadas", () => {
    expect(lerExtrato(OFX)).toEqual([
      { chave: "2026-11-05|-123456|A1|1", data: "2026-11-05", valor: -123456, descricao: "Conta de luz & água" },
      { chave: "2026-11-10|50000|A2|1", data: "2026-11-10", valor: 50000, descricao: "Doação" },
    ]);
  });

  it("lê CSV com título antes do cabeçalho e valor em reais", () => {
    const csv = 'Extrato da conta\n\nData;Histórico;Valor\n05/11/2026;"Tarifa; pacote";-1.234,50\n05/11/2026;SALDO DO DIA;10,00\n';
    expect(lerExtrato(csv)).toMatchObject([{ data: "2026-11-05", valor: -123450, descricao: "Tarifa; pacote" }]);
  });

  it("lê CSV com ponto decimal", () => {
    const csv = "Data,Valor,Identificador,Descrição\n10/11/2026,-12.34,abc,Padaria";
    expect(lerExtrato(csv)).toMatchObject([{ valor: -1234, chave: "2026-11-10|-1234|abc|1" }]);
  });

  it("duas movimentações iguais no dia continuam sendo duas", () => {
    const csv = "Data;Descrição;Valor\n05/11/2026;Tarifa;-2,00\n05/11/2026;Tarifa;-2,00";
    expect(new Set(lerExtrato(csv).map((m) => m.chave)).size).toBe(2);
  });

  it("devolve vazio para o que não é extrato", () => {
    expect(lerExtrato("qualquer coisa")).toEqual([]);
  });

  it("entende arquivo em Windows-1252", () => {
    expect(decodificar(new Uint8Array([0x44, 0x6f, 0x61, 0xe7, 0xe3, 0x6f]).buffer)).toBe("Doação");
  });
});

describe("conferir", () => {
  const movimento = (chave: string, valor: number) => ({ chave, valor, data: "2026-11-10", descricao: chave });

  it("não deixa lançar duas vezes", () => {
    const situacoes = conferir(
      [movimento("a", -100), movimento("b", -200), movimento("c", -300), movimento("d", -300)],
      new Set(["a"]),
      [{ id: "x", valor: -200, data: "2026-11-05", descricao: "Aluguel" }],
      [{ valor: -300, data: "2026-11-09", descricao: "Já pago" }],
    );
    expect(situacoes.map((s) => s.tipo)).toEqual(["importado", "baixa", "registrado", "novo"]);
  });
});
