import { describe, expect, it } from "vitest";
import { compareNames } from "@/lib/engine/names";

describe("compareNames", () => {
  it.each([
    ["the whole name", "JOSE ANTONIO DE ARAUJO", "José Antônio de Araújo"],
    ["without the link", "MARIA SILVA", "Maria da Silva"],
    ["words left out", "MARIA SANTOS", "Maria Fernanda da Silva Santos"],
    [
      "initials in the middle",
      "MARIA F S SANTOS",
      "Maria Fernanda Silva Santos",
    ],
    ["cut by the bank", "FRANCISCO DAS CAVAL", "Francisco Cavalcanti"],
    ["cut in the middle of a link", "JOAO EDUARDO DA", "João Eduardo da Costa"],
    ["one letter changed", "ANA SOUSA", "Ana de Souza"],
    ["one letter missing", "ANA CAVALCANT LIMA", "Ana Cavalcanti Lima"],
  ])("accepts %s", (_, payer, customer) => {
    expect(compareNames(payer, customer)).toBe("same");
  });

  it.each([
    ["only the first name", "MARIA", "Maria Silva"],
    ["only an initial", "MARIA S", "Maria Silva"],
    ["only initials", "MARIA F S", "Maria Fernanda Silva"],
    ["a cut that leaves two letters", "MARIA SI", "Maria Silva"],
  ])("is not sure with %s", (_, payer, customer) => {
    expect(compareNames(payer, customer)).toBe("weak");
  });

  it.each([
    ["another first name", "MARIO SILVA", "Maria Silva"],
    ["another surname", "MARIA COSTA", "Maria Silva"],
    [
      "a surname that the customer does not have",
      "MARIA SILVA LIMA",
      "Maria Silva",
    ],
    ["the words in another order", "MARIA SANTOS SILVA", "Maria Silva Santos"],
    ["two letters changed", "ANA CASTRO", "Ana Costa"],
    ["a short name with one letter changed", "ANA LIZ", "Ana Luz"],
    ["an initial of something else", "MARIA X SANTOS", "Maria Silva Santos"],
    [
      "a cut word that is not the last",
      "MARIA SIL SANTOS",
      "Maria Silva Santos",
    ],
    ["nothing", "", "Maria Silva"],
  ])("refuses %s", (_, payer, customer) => {
    expect(compareNames(payer, customer)).toBe("other");
  });
});
