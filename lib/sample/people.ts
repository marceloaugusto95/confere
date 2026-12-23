import { nameWords, plain } from "@/lib/engine/names";
import { type Luck, popular } from "@/lib/sample/random";

// Common Brazilian names, the most common first. Any likeness is a coincidence.
const list = (names: string) => popular(names.split(/\s+/));

const drawWoman = list(
  `Maria Ana Francisca Antônia Adriana Juliana Márcia Fernanda Patrícia Aline
   Sandra Camila Amanda Bruna Jéssica Letícia Júlia Luciana Vanessa Mariana
   Gabriela Vera Larissa Cláudia Beatriz Renata Simone Cristiane Débora Rafaela`,
);
const drawMan = list(
  `José João Antônio Francisco Carlos Paulo Pedro Lucas Luiz Marcos Luís
   Gabriel Rafael Daniel Marcelo Bruno Eduardo Felipe Raimundo Rodrigo Manoel
   Mateus André Fernando Fábio Leonardo Gustavo Guilherme Leandro Tiago`,
);
const drawSurname = list(
  `Silva Santos Oliveira Souza Rodrigues Ferreira Alves Pereira Lima Gomes
   Costa Ribeiro Martins Carvalho Almeida Lopes Soares Fernandes Vieira Barbosa
   Rocha Dias Nascimento Andrade Moreira Nunes Marques Machado Mendes Freitas
   Cardoso Ramos Gonçalves Santana Teixeira Araújo Pinto Correia Cavalcanti
   Monteiro Moura Batista Campos Castro Azevedo Barros Melo Rezende Farias
   Duarte Pires Peixoto Fonseca Coelho Tavares Siqueira Borges Macedo`,
);

/** Some families write a link before the surname, and some do not. */
const LINKS: Record<string, string> = {
  Silva: "da",
  Santos: "dos",
  Oliveira: "de",
  Souza: "de",
  Lima: "de",
  Costa: "da",
  Carvalho: "de",
  Almeida: "de",
  Rocha: "da",
  Nascimento: "do",
  Andrade: "de",
  Araújo: "de",
  Moura: "de",
  Azevedo: "de",
  Melo: "de",
};

export function drawName(luck: Luck): string {
  const drawFirst = luck.chance(52) ? drawWoman : drawMan;
  const first = new Set([drawFirst(luck)]);
  if (luck.chance(25)) first.add(drawFirst(luck));
  const surnames = new Set([drawSurname(luck)]);
  if (luck.chance(55)) surnames.add(drawSurname(luck));
  const linked = [...surnames].map((surname) => {
    const link = LINKS[surname];
    return link && luck.chance(35) ? `${link} ${surname}` : surname;
  });
  return [...first, ...linked].join(" ");
}

/** Someone else from the same family. */
export function drawRelative(name: string, luck: Luck): string {
  const [first] = drawName(luck).split(" ");
  return `${first} ${name.split(" ").at(-1)}`;
}

/** The same name as the bank shows it: whole, abbreviated, cut or with a slip. */
export function shownByBank(name: string, luck: Luck): string {
  const words = nameWords(name);
  const [first = "", ...rest] = words;
  const last = rest.at(-1) ?? "";
  const style = luck.below(100);
  if (style < 32) return plain(name);
  if (style < 35) return [first, ...rest.slice(0, -1), slip(last)].join(" ");
  if (style < 65) {
    const middle = rest
      .slice(0, -1)
      .filter(() => luck.chance(80))
      .map((word) => word.charAt(0));
    return [first, ...middle, last].join(" ");
  }
  if (style < 93) return plain(name).slice(0, luck.between(14, 22)).trim();
  return `${first} ${last.charAt(0)}`;
}

/** One letter wrong, near the end. */
function slip(word: string): string {
  const at = word.length - 2;
  const other = word.charAt(at) === "S" ? "Z" : "S";
  return word.slice(0, at) + other + word.slice(at + 1);
}
