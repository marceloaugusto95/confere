import { addDays, isBusinessDay, nextBusinessDay } from "@/lib/dates";
import { lateCents } from "@/lib/engine/charges";
import type { NotSale, Sale } from "@/lib/engine/types";
import { writeOfx } from "@/lib/ofx";
import { drawName, drawRelative, shownByBank } from "@/lib/sample/people";
import { Luck, popular } from "@/lib/sample/random";

/** What an entry really is. The engine never sees this. */
export type Answer = { sales: number[] } | { notSale: NotSale };

export type Sample = {
  sales: Sale[];
  /** The bank statement, as an OFX file. */
  statement: string;
  /** By the identifier that the bank gave to each entry. */
  answers: Map<string, Answer>;
};

/** How many entries of each kind there are: 5,000 in all. */
const MIX = {
  pixWithOrder: 2750,
  pixWithName: 1050,
  pixForSeveral: 50,
  boletoOnTime: 900,
  boletoLate: 75,
  cardDeposit: 50,
  bankFee: 38,
  ownTransfer: 12,
  // The cases that take a person.
  paidBySomeoneElse: 18,
  wrongAmount: 18,
  paidTwice: 15,
  withoutSale: 14,
  cardWithDiscount: 10,
};

const CUSTOMERS = 4000;
const UNPAID_SALES = 75;
const PRODUCTS = 40;

const DAYS = Array.from({ length: 30 }, (_, day) => addDays("2026-11-01", day));
const BUSINESS_DAYS = DAYS.filter(isBusinessDay);

/** Card processors that do not exist, and what they charge, in hundredths of a percent. */
const ACQUIRERS = [
  { name: "DUNA", fee: 189 },
  { name: "SERRA", fee: 239 },
  { name: "MARE", fee: 279 },
  { name: "AROEIRA", fee: 319 },
];

const BANK_FEES = [
  { memo: "TARIFA REGISTRO DE BOLETO", cents: 190 },
  { memo: "TARIFA REGISTRO DE BOLETO", cents: 350 },
  { memo: "TARIFA PIX COBRANCA", cents: 890 },
  { memo: "TARIFA EXTRATO", cents: 1290 },
];

type Payment = {
  date: string;
  /** Decides the order within the day. */
  turn: number;
  cents: number;
  // Both are written at the end, when the orders have their numbers.
  memo: () => string;
  answer: () => Answer;
};

export function buildSample(seed: number): Sample {
  const luck = new Luck(seed);
  const customers = Array.from({ length: CUSTOMERS }, () => drawName(luck));
  // The bank always shows the same person in the same way.
  const shown = customers.map((name) => shownByBank(name, luck));
  const drawPrice = popular(drawPrices(luck));
  const sales: Sale[] = [];
  const payments: Payment[] = [];

  function sell(
    method: Sale["method"],
    date: string,
    more: Partial<Sale> = {},
  ): Sale {
    const customerId = more.customerId ?? luck.between(1, CUSTOMERS);
    const sale: Sale = {
      number: 0,
      date,
      customerId,
      customer: customers[customerId - 1]!,
      method,
      cents: drawPrice(luck),
      feeCents: 0,
      dueDate: null,
      acquirer: null,
      depositDate: null,
      ...more,
    };
    sales.push(sale);
    return sale;
  }

  function receive(
    date: string,
    cents: number,
    memo: () => string,
    answer: Sale[] | NotSale,
  ): Payment {
    const payment: Payment = {
      date,
      turn: luck.below(1000),
      cents,
      memo,
      answer: () =>
        Array.isArray(answer)
          ? { sales: answer.map(({ number }) => number) }
          : { notSale: answer },
    };
    payments.push(payment);
    return payment;
  }

  function receivePix(
    date: string,
    cents: number,
    payer: string,
    answer: Sale[] | NotSale,
    cited?: Sale,
  ): Payment {
    const memo = () =>
      `PIX RECEBIDO ${payer}${cited ? ` PEDIDO ${cited.number}` : ""}`;
    return receive(date, cents, memo, answer);
  }

  const buyerOf = ({ customerId }: Sale) => shown[customerId - 1]!;

  /** Most people pay on the same day. */
  const drawPixSale = (paidOn: string, more?: Partial<Sale>) =>
    sell("pix", addDays(paidOn, -luck.pick(PIX_DELAYS)), more);

  const withOrder = times(MIX.pixWithOrder, () => {
    const day = luck.pick(DAYS);
    const sale = drawPixSale(day);
    return receivePix(day, sale.cents, buyerOf(sale), [sale], sale);
  });

  const withName = times(MIX.pixWithName, () => {
    const day = luck.pick(DAYS);
    const sale = drawPixSale(day);
    return receivePix(day, sale.cents, buyerOf(sale), [sale]);
  });

  times(MIX.pixForSeveral, () => {
    const day = luck.pick(DAYS);
    const first = drawPixSale(day);
    const { customerId } = first;
    const others = times(luck.pick([1, 1, 2]), () =>
      drawPixSale(day, { customerId }),
    );
    const all = [first, ...others];
    receivePix(day, sumOf(all), buyerOf(first), all);
  });

  times(MIX.boletoOnTime, () => {
    const day = luck.pick(BUSINESS_DAYS);
    const soldOn = addDays(luck.pick(daysCreditedOn(day)), -luck.between(0, 5));
    const sale = sell("boleto", soldOn, { dueDate: addDays(soldOn, 7) });
    receive(day, sale.cents, () => boletoMemo(sale), [sale]);
  });

  times(MIX.boletoLate, () => {
    const day = luck.pick(BUSINESS_DAYS);
    const paidOn = luck.pick(daysCreditedOn(day));
    // A boleto that is due when banks are closed can be paid on the next day they open.
    const late = luck.pick(
      range(1, 12).filter((days) => isBusinessDay(addDays(paidOn, -days))),
    );
    const dueDate = addDays(paidOn, -late);
    const sale = sell("boleto", addDays(dueDate, -7), { dueDate });
    const cents = sale.cents + lateCents(sale.cents, late);
    receive(day, cents, () => boletoMemo(sale), [sale]);
  });

  const deposits = ACQUIRERS.flatMap((acquirer) =>
    BUSINESS_DAYS.map((day) => ({ acquirer, day })),
  );
  luck
    .shuffle(deposits)
    .slice(0, MIX.cardDeposit + MIX.cardWithDiscount)
    .forEach(({ acquirer: { name, fee }, day }, index) => {
      const group = times(luck.between(20, 44), () => {
        const cents = drawPrice(luck);
        return sell("card", luck.pick(daysCreditedOn(day)), {
          cents,
          feeCents: Math.round((cents * fee) / 10_000),
          acquirer: name,
          depositDate: day,
        });
      });
      const discount =
        index < MIX.cardDeposit ? 0 : luck.pick([990, 1990, 4990, 8990]);
      const cents = sumOf(group) - discount;
      receive(day, cents, () => `DEPOSITO CARTOES ${name}`, group);
    });

  times(MIX.bankFee, () => {
    const { memo, cents } = luck.pick(BANK_FEES);
    receive(luck.pick(BUSINESS_DAYS), -cents, () => memo, "bank_fee");
  });

  times(MIX.ownTransfer, () => {
    const cents = luck.pick([1, -1]) * luck.pick([500, 1000, 2000, 5000]) * 100;
    const memo = () => "TRANSF ENTRE CONTAS PROPRIAS";
    receive(luck.pick(BUSINESS_DAYS), cents, memo, "own_transfer");
  });

  times(MIX.paidBySomeoneElse, () => {
    const day = luck.pick(DAYS);
    const sale = drawPixSale(day);
    const payer = luck.chance(50)
      ? drawRelative(sale.customer, luck)
      : drawName(luck);
    receivePix(day, sale.cents, shownByBank(payer, luck), [sale]);
  });

  times(MIX.wrongAmount, () => {
    const day = luck.pick(DAYS);
    const sale = drawPixSale(day);
    const cents = luck.pick([
      Math.floor(sale.cents / 100) * 100,
      Math.ceil(sale.cents / 100) * 100,
      sale.cents + luck.pick([-1000, 1000]),
      sale.cents - 10,
      sale.cents + 1000 * luck.between(2, 9),
    ]);
    const cited = luck.chance(60) ? sale : undefined;
    receivePix(day, cents, buyerOf(sale), [sale], cited);
  });

  const canRepeat = ({ date }: Payment) => date <= DAYS.at(-3)!;
  times(MIX.paidTwice, () => {
    const list = luck.chance(40) ? withName : withOrder;
    const original = luck.pick(list.filter(canRepeat));
    const again = receive(
      addDays(original.date, luck.between(0, 2)),
      original.cents,
      original.memo,
      "paid_twice",
    );
    // Always after the original, also on the same day.
    again.turn += 1000;
  });

  times(MIX.withoutSale, () => {
    const cents = luck.chance(70) ? drawPrice(luck) : luck.between(1000, 90000);
    const payer = shownByBank(drawName(luck), luck);
    receivePix(luck.pick(DAYS), cents, payer, "other");
  });

  times(UNPAID_SALES, () => {
    const day = luck.pick(DAYS);
    if (luck.chance(75)) sell("pix", day);
    else sell("boleto", day, { dueDate: addDays(day, 7) });
  });

  return finish(luck, sales, payments);
}

/** Numbers the orders by day, and only then writes the statement that cites them. */
function finish(luck: Luck, drafts: Sale[], payments: Payment[]): Sample {
  const sales = luck.shuffle(drafts).sort((a, b) => compare(a.date, b.date));
  const first = luck.between(20_000, 60_000);
  sales.forEach((sale, index) => {
    sale.number = first + index;
  });

  payments.sort((a, b) => compare(a.date, b.date) || a.turn - b.turn);
  const answers = new Map<string, Answer>();
  const entries = payments.map(({ date, cents, memo, answer }, index) => {
    const order = String(index + 1).padStart(5, "0");
    const fitId = `${date.replaceAll("-", "")}${order}`;
    answers.set(fitId, answer());
    return { fitId, date, cents, memo: memo() };
  });
  return { sales, statement: writeOfx(entries), answers };
}

const PIX_DELAYS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 3];

/** From R$ 19.90 to R$ 699.90. */
function drawPrices(luck: Luck): number[] {
  const all = range(19, 699).map((units) => units * 100 + 90);
  return luck.shuffle(all).slice(0, PRODUCTS);
}

/** The days whose boletos and cards the bank only credits on this one. */
function daysCreditedOn(day: string): string[] {
  return range(1, 5)
    .map((back) => addDays(day, -back))
    .filter((earlier) => nextBusinessDay(earlier) === day);
}

function boletoMemo({ number }: Sale): string {
  return `LIQUIDACAO BOLETO TITULO ${number}`;
}

function sumOf(sales: Sale[]): number {
  return sales.reduce((sum, { cents, feeCents }) => sum + cents - feeCents, 0);
}

function times<T>(count: number, work: () => T): T[] {
  return Array.from({ length: count }, work);
}

function range(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, step) => first + step);
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
