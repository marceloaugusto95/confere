import { describe, expect, it } from "vitest";
import { dictionaryOf } from "@/lib/i18n";

/** Every text of a dictionary, with its place in it. Functions are called with sample values. */
function textsOf(value: unknown, place = ""): [string, string][] {
  if (typeof value === "string") return [[place, value]];
  if (typeof value === "function") {
    const samples = [
      [1, 1],
      [2, 0],
      [["7"], 1],
      [["7", "8"], 2],
    ];
    return samples.flatMap((sample) => {
      try {
        return textsOf(
          (value as (...all: unknown[]) => string)(...sample),
          place,
        );
      } catch {
        return [];
      }
    });
  }
  return Object.entries(value as object).flatMap(([name, inner]) =>
    textsOf(inner, `${place}.${name}`),
  );
}

const placesOf = (value: unknown) => [
  ...new Set(textsOf(value).map(([place]) => place)),
];

describe("the texts", () => {
  const en = dictionaryOf("en");
  const pt = dictionaryOf("pt");

  it("exist in both languages", () => {
    expect(placesOf(pt)).toEqual(placesOf(en));
    // Portuguese readers know what a boleto is.
    const allowed = [".home.examples.note"];
    const empty = [...textsOf(en), ...textsOf(pt)]
      .filter(([, text]) => text.trim() === "")
      .map(([place]) => place);
    expect(empty).toEqual(allowed);
  });

  it("have as many columns as the files", () => {
    expect(pt.csv.entries).toHaveLength(en.csv.entries.length);
    expect(pt.csv.sales).toHaveLength(en.csv.sales.length);
  });

  it("say how many sales a search left out", () => {
    expect(en.review.found(0, 0, "rui")).toBe("No open sale for “rui”.");
    expect(en.review.found(2, 2, "rui")).toBe("2 open sales for “rui”.");
    expect(en.review.found(22, 10, "rui")).toBe(
      "22 open sales for “rui”. These are the 10 closest.",
    );
    expect(pt.review.found(22, 10, "rui")).toBe(
      "22 vendas em aberto para “rui”. Estas são as 10 mais próximas.",
    );
  });

  it("name the orders that an entry pays", () => {
    expect(en.sale.orders(["7"])).toBe("order 7");
    expect(en.sale.orders(["7", "8", "9"])).toBe("orders 7, 8, and 9");
    expect(en.sale.orders(["1", "2", "3", "4"])).toBe("4 sales");
    expect(pt.sale.orders(["7"])).toBe("o pedido 7");
    expect(pt.sale.orders(["7", "8"])).toBe("os pedidos 7 e 8");
    expect(pt.sale.orders(["1", "2", "3", "4"])).toBe("4 vendas");
  });
});
