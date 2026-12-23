import type { NotSale } from "@/lib/engine/types";
import type { Problem } from "@/lib/filters";
import { type Lang, LOCALES } from "@/lib/lang";
import type { Role } from "@/lib/permissions";
import type { AppliedRule, QueueReason } from "@/lib/queries";

type Explained = { label: string; why: string };

/** A card deposit pays dozens of orders, and nobody reads that many numbers. */
const MAX_LISTED = 3;

const list = (lang: Lang, items: string[]) =>
  new Intl.ListFormat(LOCALES[lang]).format(items);

const en = {
  site: {
    title: "Confere: which sale does each payment pay?",
    description:
      "A bank reconciliation demo. It matches 5,000 entries of a bank statement with the sales of a shop, explains each match, counts its own mistakes and leaves the doubts to a person.",
  },
  header: { language: "Language", code: "Code on GitHub" },
  footer: {
    fiction: "The shop, the bank and the customers are made up.",
    by: "Built by",
  },
  home: {
    title: ["5,000 payments came in.", "Which sale does each one pay?"],
    lead: "The bank shows cut names, repeated amounts and deposits that pay dozens of sales at once. Confere matches what is certain, says why, and leaves the doubts to a person.",
    enter: "Open the demo",
    entering: "Opening…",
    note: "No sign-up. It takes one minute.",
    examples: {
      title: "Four lines of the statement",
      note: "Pix is the instant transfer of Brazil, a boleto is a payment slip, and “confere” is what people stamp on a paper when its numbers add up.",
      rows: [
        {
          what: "João Pedro Almeida",
          why: "The name was cut, but only one customer fits.",
        },
        {
          what: "Order 40112",
          why: "Paid 10 days late. The extra is the exact fine and interest.",
        },
        {
          what: "31 card sales",
          why: "Their total, minus the fees, is the deposit.",
        },
        {
          what: "Two customers fit",
          why: "The system does not guess. A person decides.",
        },
      ],
    },
    points: [
      {
        title: "It says when it is not sure",
        text: "Names repeat, and so do prices. When more than one sale fits, the entry goes to a queue, with the reason and the likely sales side by side.",
      },
      {
        title: "It counts its own mistakes",
        text: "The sample has an answer key that the matching never sees. The result shows how many entries went wrong, even when it is not zero.",
      },
      {
        title: "The database keeps the rules",
        text: "Whoever decides cannot approve, the statement cannot be edited and the history cannot be erased. Postgres refuses it, whatever the screen allows.",
      },
    ],
  },
  area: {
    youAre: "You are",
    people: {
      analyst: { name: "Ana", job: "analyst" },
      manager: { name: "Marta", job: "manager" },
      auditor: { name: "Otávio", job: "auditor" },
    } satisfies Record<Role, object>,
    peopleNote:
      "In a real system, the login would say who you are. Open a second tab to be two people at once.",
    pages: "Pages",
    nav: {
      overview: "Overview",
      review: "Review",
      approvals: "Approvals",
      entries: "Entries",
      history: "History",
    },
    closes: (hours: number) =>
      `This area closes in ${hours} h, with everything in it.`,
    only: (name: string, you: string) =>
      `Only ${name} can do this, and you are ${you}.`,
    become: (name: string) => `Be ${name}`,
  },
  start: {
    title: "The month is over. Time to check the money.",
    lead: "On one side, what came into the bank account in November. On the other, the sales that should explain it.",
    statement: "Bank statement",
    sales: "Sales of the shop",
    entriesOf: (count: string, size: string) =>
      `${count} entries, in a file of ${size}`,
    salesOf: (count: string) => `${count} sales`,
    more: (count: string) => `and ${count} more`,
    run: (count: string) => `Reconcile ${count} entries`,
    running: "Reconciling…",
    download: "Download the OFX file",
  },
  overview: {
    title: "November 2026",
    settled: (count: string, total: string) =>
      `${count} of ${total} entries were settled by the system.`,
    allRight: "The answer key agrees with every one of them.",
    wrong: (count: number) => `The answer key disagrees with ${count} of them.`,
    seeWrong: "See the mistakes",
    review: (count: number) =>
      count === 1 ? "1 entry waits for Ana" : `${count} entries wait for Ana`,
    toReview: "Review",
    approvals: (count: number) =>
      count === 1
        ? "1 decision waits for Marta"
        : `${count} decisions wait for Marta`,
    toApprovals: "See them",
    people: (count: number, wrong: number) =>
      `People settled ${count}. ${wrong === 0 ? "The answer key agrees with all of them." : `The answer key disagrees with ${wrong}.`}`,
    time: (read: string, match: string, write: string) =>
      `The file was read in ${read} ms, matched in ${match} ms and saved in ${write} ms.`,
    open: (count: number, amount: string) =>
      count === 1
        ? `1 sale has no payment yet: ${amount}.`
        : `${count} sales have no payment yet: ${amount}.`,
    proof: {
      title: "The proof",
      lead: "This total comes from the sales and the decisions. It has to match the statement to the cent.",
      item: "Item",
      amount: "Amount in R$",
      sales: "Sales paid",
      cardFees: "Card fees",
      charges: "Fines and interest",
      differences: "Differences accepted",
      notSales: "What is not a sale",
      doubts: "Waiting for a person",
      total: "Total",
      statement: "Bank statement",
      closes: "It adds up.",
      fails: (amount: string) => `It does not add up: ${amount} is missing.`,
    },
    presets: {
      title: "How careful should it be?",
      lead: "The same statement with three settings. A silent mistake costs more than a question, so this demo uses the one in the middle.",
      setting: "Setting",
      names: { strict: "Strict", balanced: "Balanced", loose: "Loose" },
      how: {
        strict: "Only what cites an order",
        balanced: "Also name and amount, if only one sale fits",
        loose: "Any recent sale of the same amount",
      },
      settled: "Settled alone",
      wrong: "Wrong",
      wrongMoney: "In the wrong place",
      doubts: "Left to a person",
    },
    files: {
      title: "Files",
      statement: "Bank statement, OFX",
      entries: "Entries and their results, CSV",
      sales: "Sales and what paid them, CSV",
    },
  },
  review: {
    title: "Review",
    lead: "What the system did not settle alone.",
    reasons: "Reasons",
    all: "All",
    queue: "Queue",
    empty: "The queue is empty. Every entry has an answer.",
    emptyReason: "No entry is left with this reason.",
    seeAll: "See the others",
    entry: (line: string) => `Entry ${line}`,
    note: "Note",
    candidates: "Open sales that could explain it",
    noCandidates: "No open sale looks like this entry.",
    twin: (line: string, day: string) =>
      `Entry ${line}, of ${day}, has the same payment.`,
    search: "Search the other open sales",
    searchHint: "Customer, order or amount",
    toSearch: "Search",
    found: (total: number, shown: number, text: string) =>
      total === 0
        ? `No open sale for “${text}”.`
        : total === 1
          ? `1 open sale for “${text}”.`
          : `${total} open sales for “${text}”.${total > shown ? ` These are the ${shown} closest.` : ""}`,
    choose: "This is the sale",
    chooseGroup: (count: number) => `These ${count} are the sales`,
    needsApproval: "Marta will have to approve it.",
    notSale: "It is not a sale",
    notSaleHint: "Money that came in and is not a sale needs approval.",
    later: "I cannot tell yet",
    laterHint: "What did you find out, or who has to answer?",
    toLater: "Leave a note",
    saving: "Saving…",
  },
  evidence: {
    sameAmount: "Same amount",
    missing: (amount: string) => `${amount} missing`,
    extra: (amount: string) => `${amount} too much`,
    name: {
      same: "Name fits",
      weak: "Only the first name is certain",
      other: "Another name",
    },
    days: (days: number) =>
      days === 0
        ? "Sold on the same day"
        : days === 1
          ? "Sold the day before"
          : days > 0
            ? `Sold ${days} days before`
            : `Sold after the payment`,
    due: (day: string) => `Due on ${day}`,
  },
  sale: {
    order: (number: number) => `Order ${number}`,
    orders: (numbers: string[]) =>
      numbers.length > MAX_LISTED
        ? `${numbers.length} sales`
        : `${numbers.length === 1 ? "order" : "orders"} ${list("en", numbers)}`,
    group: (count: number) => `${count} sales`,
    cards: (acquirer: string) => `Card sales through ${acquirer}`,
    fees: (amount: string) => `minus ${amount} in fees`,
    methods: { pix: "Pix", boleto: "Boleto", card: "Card" },
  },
  done: {
    matched: (line: string, orders: string) =>
      `Entry ${line} was matched with ${orders}.`,
    notSale: (line: string, kind: string) =>
      `Entry ${line} was marked as “${kind}”.`,
    noted: (line: string) =>
      `The note is saved. Entry ${line} went to the end of the queue.`,
    waits: "It needs Marta’s approval.",
    right: "The answer key agrees.",
    wrong: "The answer key disagrees.",
    approved: (line: string) => `Entry ${line} was approved.`,
    returned: (line: string) => `Entry ${line} is back in the queue.`,
  },
  problems: {
    already_decided:
      "Someone was faster: this entry is no longer as you saw it, so nothing was changed.",
    sale_taken:
      "Another entry has just used one of these sales, so nothing was changed.",
    invalid_request: "This answer is not possible, so nothing was changed.",
    not_found: "This entry does not exist, so nothing was changed.",
    forbidden: "This person cannot do that, so nothing was changed.",
  } satisfies Record<Problem, string>,
  approvals: {
    title: "Approvals",
    lead: "Some decisions of Ana need a second person: when the amounts differ, when the entry is above R$ 1,000 and when money that came in is not a sale.",
    empty: "Nothing waits for approval.",
    decided: "Ana’s decision",
    why: {
      difference: (amount: string) => `The amounts differ by ${amount}.`,
      large: "The entry is above R$ 1,000.",
      notSale: "Money came in, but it is not a sale.",
    },
    approve: "Approve",
    sendBack: "Send back",
    reason: "Why does it go back?",
  },
  entries: {
    title: "Entries",
    search: "Description or amount",
    show: "Show",
    all: "Everything",
    bySituation: "Situation",
    byRule: "How the system settled it",
    situations: {
      review: "Waiting for Ana",
      waiting: "Waiting for Marta",
      people: "Decided by a person",
      wrong: "The answer key disagrees",
    } satisfies Record<string, string>,
    apply: "Filter",
    count: (count: string, total: number) =>
      total === 1 ? "1 entry" : `${count} entries`,
    none: "No entry fits these filters.",
    clear: "Clear the filters",
    columns: {
      line: "Entry",
      date: "Day",
      memo: "Description",
      cents: "Amount in R$",
      result: "Result",
    },
    wrong: "Wrong",
  },
  pagination: {
    label: "Pages of the list",
    of: (page: string, pages: string) => `Page ${page} of ${pages}`,
    previous: "Previous",
    next: "Next",
  },
  entry: {
    title: (line: string) => `Entry ${line}`,
    back: "All entries",
    result: "What happened",
    bySystem: "Settled by the system",
    byPerson: "Decided by Ana",
    approvedBy: "Approved by Marta",
    waiting: "Waiting for Marta",
    review: "Waiting for Ana",
    toReview: "Open in the review",
    isWrong: "The answer key disagrees with this result.",
    isRight: "The answer key agrees with this result.",
    difference: (amount: string) => `Difference accepted: ${amount}.`,
    sales: (count: number) =>
      count === 1 ? "The sale it pays" : `The ${count} sales it pays`,
    history: "History of this entry",
    noHistory: "Nobody touched it after the system.",
    reopen: "Put it back in the queue",
    reopenHint: "Why does it have to be seen again?",
    toReopen: "Reopen",
    columns: {
      order: "Order",
      date: "Day",
      customer: "Customer",
      cents: "Amount in R$",
      fee: "Fee in R$",
    },
  },
  history: {
    title: "History",
    lead: "Everything that happened, from the newest to the oldest. It cannot be edited or erased. The times are those of Brasília.",
    entry: (line: string) => `Entry ${line}`,
    system: "System",
    reconciled: (settled: string, doubts: string) =>
      `settled ${settled} entries and left ${doubts} for a person`,
    matched: (orders: string) => `matched it with ${orders}`,
    notSale: (kind: string) => `marked it as “${kind}”`,
    noted: "left a note",
    approved: "approved it",
    sent_back: "sent it back",
    reopened: "put it back in the queue",
  },
  reasons: {
    name_unsure: {
      label: "The name is not enough",
      why: "The amount fits, but the name is too short or belongs to someone else.",
    },
    different_amount: {
      label: "Different amount",
      why: "The order or the name fits, but the amount does not.",
    },
    paid_twice: {
      label: "Paid twice?",
      why: "An equal payment has already paid this sale.",
    },
    several_options: {
      label: "More than one fits",
      why: "Two customers fit equally well, or two payers fit the same sale.",
    },
    card_mismatch: {
      label: "The card deposit does not add up",
      why: "The sales of that day do not add up to the deposit.",
    },
    no_sale: {
      label: "No sale found",
      why: "No open sale has this amount and this name.",
    },
    reopened: {
      label: "Reopened",
      why: "Marta put it back in the queue.",
    },
  } satisfies Record<QueueReason, Explained>,
  rules: {
    reference: {
      label: "Order cited",
      why: "The description cites the order, and the amount is the same.",
    },
    payer: {
      label: "Name and amount",
      why: "Only one customer with this name had an open sale of this amount in those days.",
    },
    payer_sum: {
      label: "Several purchases",
      why: "The purchases of one customer add up to this amount, in only one way.",
    },
    late: {
      label: "Late boleto",
      why: "The extra is exactly the fine of 2% and the interest of the days late.",
    },
    card: {
      label: "Card deposit",
      why: "The card sales of that day, minus the fees, add up to the deposit.",
    },
    not_sale: {
      label: "Not a sale",
      why: "The description is a bank fee or a transfer between accounts of the shop.",
    },
  } satisfies Record<AppliedRule, Explained>,
  notSales: {
    bank_fee: "Bank fee",
    own_transfer: "Between own accounts",
    paid_twice: "Paid twice",
    other: "Something else",
  } satisfies Record<NotSale, string>,
  csv: {
    entries: [
      "entry",
      "date",
      "description",
      "amount",
      "situation",
      "result",
      "difference",
      "decided by",
      "approved by",
      "answer key",
      "note",
    ],
    sales: [
      "order",
      "date",
      "customer",
      "method",
      "amount",
      "fee",
      "due",
      "deposit",
      "paid by entry",
    ],
    situations: {
      review: "in review",
      waiting: "waiting for approval",
      settled: "settled",
    },
    sale: "sale",
    system: "system",
    right: "agrees",
    wrong: "disagrees",
  },
  closed: {
    title: "This area is over",
    text: "Each area lasts 24 hours, or less when it is idle and others need the space. A new one starts with another statement.",
  },
  full: {
    title: "All the areas are in use",
    text: "The demo runs on a free database, with room for 60 visitors at a time. Try again in a few minutes.",
  },
  missing: {
    title: "There is nothing here",
    text: "The address may be incomplete, or the page is gone.",
  },
  failure: {
    title: "Something went wrong",
    text: "If you were saving something, it may have been saved. Try again to see.",
    retry: "Try again",
  },
};

export type Dictionary = typeof en;

const pt: Dictionary = {
  site: {
    title: "Confere: de qual venda é cada pagamento?",
    description:
      "Uma demonstração de conciliação bancária. Casa 5.000 lançamentos de um extrato com as vendas de uma loja, explica cada resultado, conta os próprios erros e deixa as dúvidas para uma pessoa.",
  },
  header: { language: "Idioma", code: "Código no GitHub" },
  footer: {
    fiction: "A loja, o banco e os clientes são fictícios.",
    by: "Feito por",
  },
  home: {
    title: ["Caíram 5.000 pagamentos.", "De qual venda é cada um?"],
    lead: "O banco mostra nomes cortados, valores repetidos e depósitos que pagam dezenas de vendas de uma vez. O Confere casa o que é certo, diz por quê e deixa as dúvidas para uma pessoa.",
    enter: "Abrir a demonstração",
    entering: "Abrindo…",
    note: "Sem cadastro. Leva um minuto.",
    examples: {
      title: "Quatro linhas do extrato",
      note: "",
      rows: [
        {
          what: "João Pedro Almeida",
          why: "O nome veio cortado, mas só um cliente serve.",
        },
        {
          what: "Pedido 40112",
          why: "Pago com 10 dias de atraso. A diferença é a multa e os juros exatos.",
        },
        {
          what: "31 vendas no cartão",
          why: "A soma, menos as taxas, é o depósito.",
        },
        {
          what: "Dois clientes servem",
          why: "O sistema não chuta. Uma pessoa decide.",
        },
      ],
    },
    points: [
      {
        title: "Avisa quando não tem certeza",
        text: "Nomes se repetem, e preços também. Quando mais de uma venda serve, o lançamento vai para uma fila, com o motivo e as vendas prováveis lado a lado.",
      },
      {
        title: "Conta os próprios erros",
        text: "O exemplo tem um gabarito que o sistema nunca vê. O resultado mostra quantos lançamentos saíram errados, mesmo quando não é zero.",
      },
      {
        title: "O banco de dados guarda as regras",
        text: "Quem decide não aprova, o extrato não pode ser editado e o histórico não pode ser apagado. O Postgres recusa, mesmo que a tela deixe.",
      },
    ],
  },
  area: {
    youAre: "Você é",
    people: {
      analyst: { name: "Ana", job: "analista" },
      manager: { name: "Marta", job: "gerente" },
      auditor: { name: "Otávio", job: "auditor" },
    },
    peopleNote:
      "Em um sistema real, o login diria quem é você. Abra outra aba para ser duas pessoas ao mesmo tempo.",
    pages: "Páginas",
    nav: {
      overview: "Resumo",
      review: "Revisão",
      approvals: "Aprovação",
      entries: "Lançamentos",
      history: "Histórico",
    },
    closes: (hours) => `Esta área fecha em ${hours} h, com tudo o que há nela.`,
    only: (name, you) => `Só ${name} pode fazer isto, e você é ${you}.`,
    become: (name) => `Ser ${name}`,
  },
  start: {
    title: "O mês fechou. Hora de conferir o dinheiro.",
    lead: "De um lado, o que entrou na conta do banco em novembro. Do outro, as vendas que deveriam explicar isso.",
    statement: "Extrato do banco",
    sales: "Vendas da loja",
    entriesOf: (count, size) =>
      `${count} lançamentos, em um arquivo de ${size}`,
    salesOf: (count) => `${count} vendas`,
    more: (count) => `e mais ${count}`,
    run: (count) => `Conciliar ${count} lançamentos`,
    running: "Conciliando…",
    download: "Baixar o arquivo OFX",
  },
  overview: {
    title: "Novembro de 2026",
    settled: (count, total) =>
      `${count} dos ${total} lançamentos foram resolvidos pelo sistema.`,
    allRight: "O gabarito concorda com todos eles.",
    wrong: (count) => `O gabarito discorda de ${count}.`,
    seeWrong: "Ver os erros",
    review: (count) =>
      count === 1
        ? "1 lançamento espera a Ana"
        : `${count} lançamentos esperam a Ana`,
    toReview: "Revisar",
    approvals: (count) =>
      count === 1
        ? "1 decisão espera a Marta"
        : `${count} decisões esperam a Marta`,
    toApprovals: "Ver",
    people: (count, wrong) =>
      `Pessoas resolveram ${count}. ${wrong === 0 ? "O gabarito concorda com todos." : `O gabarito discorda de ${wrong}.`}`,
    time: (read, match, write) =>
      `O arquivo foi lido em ${read} ms, conciliado em ${match} ms e gravado em ${write} ms.`,
    open: (count, amount) =>
      count === 1
        ? `1 venda ainda não tem pagamento: ${amount}.`
        : `${count} vendas ainda não têm pagamento: ${amount}.`,
    proof: {
      title: "A prova",
      lead: "Este total vem das vendas e das decisões. Ele precisa bater com o extrato até o último centavo.",
      item: "Item",
      amount: "Valor em R$",
      sales: "Vendas pagas",
      cardFees: "Taxas de cartão",
      charges: "Multas e juros",
      differences: "Diferenças aceitas",
      notSales: "O que não é venda",
      doubts: "Esperando uma pessoa",
      total: "Total",
      statement: "Extrato do banco",
      closes: "Os valores batem.",
      fails: (amount) => `Os valores não batem: faltam ${amount}.`,
    },
    presets: {
      title: "Quanto cuidado é preciso?",
      lead: "O mesmo extrato com três ajustes. Um erro silencioso custa mais do que uma pergunta, por isso esta demonstração usa o do meio.",
      setting: "Ajuste",
      names: { strict: "Rígido", balanced: "Equilibrado", loose: "Solto" },
      how: {
        strict: "Só o que cita um pedido",
        balanced: "Também nome e valor, se só uma venda serve",
        loose: "Qualquer venda recente do mesmo valor",
      },
      settled: "Resolvidos sozinhos",
      wrong: "Errados",
      wrongMoney: "Em lugar errado",
      doubts: "Para uma pessoa",
    },
    files: {
      title: "Arquivos",
      statement: "Extrato do banco, OFX",
      entries: "Lançamentos e seus resultados, CSV",
      sales: "Vendas e quem as pagou, CSV",
    },
  },
  review: {
    title: "Revisão",
    lead: "O que o sistema não resolveu sozinho.",
    reasons: "Motivos",
    all: "Todos",
    queue: "Fila",
    empty: "A fila está vazia. Todo lançamento tem uma resposta.",
    emptyReason: "Não sobrou nenhum lançamento com este motivo.",
    seeAll: "Ver os outros",
    entry: (line) => `Lançamento ${line}`,
    note: "Anotação",
    candidates: "Vendas em aberto que podem explicar",
    noCandidates: "Nenhuma venda em aberto se parece com este lançamento.",
    twin: (line, day) =>
      `O lançamento ${line}, de ${day}, tem o mesmo pagamento.`,
    search: "Buscar nas outras vendas em aberto",
    searchHint: "Cliente, pedido ou valor",
    toSearch: "Buscar",
    found: (total, shown, text) =>
      total === 0
        ? `Nenhuma venda em aberto para “${text}”.`
        : total === 1
          ? `1 venda em aberto para “${text}”.`
          : `${total} vendas em aberto para “${text}”.${total > shown ? ` Estas são as ${shown} mais próximas.` : ""}`,
    choose: "É esta venda",
    chooseGroup: (count) => `São estas ${count} vendas`,
    needsApproval: "A Marta terá de aprovar.",
    notSale: "Não é uma venda",
    notSaleHint: "Dinheiro que entrou e não é venda precisa de aprovação.",
    later: "Ainda não dá para saber",
    laterHint: "O que você descobriu, ou quem precisa responder?",
    toLater: "Deixar anotado",
    saving: "Gravando…",
  },
  evidence: {
    sameAmount: "Mesmo valor",
    missing: (amount) => `Faltam ${amount}`,
    extra: (amount) => `Sobram ${amount}`,
    name: {
      same: "Nome compatível",
      weak: "Só o primeiro nome é certo",
      other: "Outro nome",
    },
    days: (days) =>
      days === 0
        ? "Vendida no mesmo dia"
        : days === 1
          ? "Vendida um dia antes"
          : days > 0
            ? `Vendida ${days} dias antes`
            : "Vendida depois do pagamento",
    due: (day) => `Vence em ${day}`,
  },
  sale: {
    order: (number) => `Pedido ${number}`,
    orders: (numbers) =>
      numbers.length > MAX_LISTED
        ? `${numbers.length} vendas`
        : `${numbers.length === 1 ? "o pedido" : "os pedidos"} ${list("pt", numbers)}`,
    group: (count) => `${count} vendas`,
    cards: (acquirer) => `Vendas no cartão pela ${acquirer}`,
    fees: (amount) => `menos ${amount} de taxas`,
    methods: { pix: "Pix", boleto: "Boleto", card: "Cartão" },
  },
  done: {
    matched: (line, orders) => `O lançamento ${line} foi casado com ${orders}.`,
    notSale: (line, kind) => `O lançamento ${line} foi marcado como “${kind}”.`,
    noted: (line) => `Anotado. O lançamento ${line} foi para o fim da fila.`,
    waits: "Precisa da aprovação da Marta.",
    right: "O gabarito concorda.",
    wrong: "O gabarito discorda.",
    approved: (line) => `O lançamento ${line} foi aprovado.`,
    returned: (line) => `O lançamento ${line} voltou para a fila.`,
  },
  problems: {
    already_decided:
      "Alguém foi mais rápido: este lançamento já não está como você viu, então nada foi alterado.",
    sale_taken:
      "Outro lançamento acabou de usar uma destas vendas, então nada foi alterado.",
    invalid_request: "Esta resposta não é possível, então nada foi alterado.",
    not_found: "Este lançamento não existe, então nada foi alterado.",
    forbidden: "Esta pessoa não pode fazer isso, então nada foi alterado.",
  },
  approvals: {
    title: "Aprovação",
    lead: "Algumas decisões da Ana precisam de uma segunda pessoa: quando os valores são diferentes, quando o lançamento passa de R$ 1.000 e quando o dinheiro que entrou não é venda.",
    empty: "Nada espera aprovação.",
    decided: "Decisão da Ana",
    why: {
      difference: (amount) => `Os valores diferem em ${amount}.`,
      large: "O lançamento passa de R$ 1.000.",
      notSale: "O dinheiro entrou, mas não é venda.",
    },
    approve: "Aprovar",
    sendBack: "Devolver",
    reason: "Por que volta?",
  },
  entries: {
    title: "Lançamentos",
    search: "Descrição ou valor",
    show: "Mostrar",
    all: "Tudo",
    bySituation: "Situação",
    byRule: "Como o sistema resolveu",
    situations: {
      review: "Esperando a Ana",
      waiting: "Esperando a Marta",
      people: "Decidido por uma pessoa",
      wrong: "O gabarito discorda",
    },
    apply: "Filtrar",
    count: (count, total) =>
      total === 1 ? "1 lançamento" : `${count} lançamentos`,
    none: "Nenhum lançamento atende a estes filtros.",
    clear: "Limpar os filtros",
    columns: {
      line: "Lançamento",
      date: "Dia",
      memo: "Descrição",
      cents: "Valor em R$",
      result: "Resultado",
    },
    wrong: "Errado",
  },
  pagination: {
    label: "Páginas da lista",
    of: (page, pages) => `Página ${page} de ${pages}`,
    previous: "Anterior",
    next: "Próxima",
  },
  entry: {
    title: (line) => `Lançamento ${line}`,
    back: "Todos os lançamentos",
    result: "O que aconteceu",
    bySystem: "Resolvido pelo sistema",
    byPerson: "Decidido pela Ana",
    approvedBy: "Aprovado pela Marta",
    waiting: "Esperando a Marta",
    review: "Esperando a Ana",
    toReview: "Abrir na revisão",
    isWrong: "O gabarito discorda deste resultado.",
    isRight: "O gabarito concorda com este resultado.",
    difference: (amount) => `Diferença aceita: ${amount}.`,
    sales: (count) =>
      count === 1 ? "A venda que ele paga" : `As ${count} vendas que ele paga`,
    history: "Histórico deste lançamento",
    noHistory: "Ninguém mexeu nele depois do sistema.",
    reopen: "Colocar de volta na fila",
    reopenHint: "Por que precisa ser visto de novo?",
    toReopen: "Reabrir",
    columns: {
      order: "Pedido",
      date: "Dia",
      customer: "Cliente",
      cents: "Valor em R$",
      fee: "Taxa em R$",
    },
  },
  history: {
    title: "Histórico",
    lead: "Tudo o que aconteceu, do mais novo ao mais antigo. Não pode ser editado nem apagado. Os horários são de Brasília.",
    entry: (line) => `Lançamento ${line}`,
    system: "Sistema",
    reconciled: (settled, doubts) =>
      `resolveu ${settled} lançamentos e deixou ${doubts} para uma pessoa`,
    matched: (orders) => `casou com ${orders}`,
    notSale: (kind) => `marcou como “${kind}”`,
    noted: "deixou uma anotação",
    approved: "aprovou",
    sent_back: "devolveu",
    reopened: "colocou de volta na fila",
  },
  reasons: {
    name_unsure: {
      label: "O nome não garante",
      why: "O valor bate, mas o nome é curto demais ou é de outra pessoa.",
    },
    different_amount: {
      label: "Valor diferente",
      why: "O pedido ou o nome batem, mas o valor não.",
    },
    paid_twice: {
      label: "Pago duas vezes?",
      why: "Um pagamento igual já pagou esta venda.",
    },
    several_options: {
      label: "Mais de uma opção",
      why: "Dois clientes servem igualmente, ou dois pagadores servem para a mesma venda.",
    },
    card_mismatch: {
      label: "O depósito de cartão não fecha",
      why: "As vendas daquele dia não somam o valor do depósito.",
    },
    no_sale: {
      label: "Sem venda",
      why: "Nenhuma venda em aberto tem este valor e este nome.",
    },
    reopened: {
      label: "Reaberto",
      why: "A Marta colocou de volta na fila.",
    },
  },
  rules: {
    reference: {
      label: "Pedido citado",
      why: "A descrição cita o pedido, e o valor é o mesmo.",
    },
    payer: {
      label: "Nome e valor",
      why: "Só um cliente com este nome tinha uma venda em aberto deste valor naqueles dias.",
    },
    payer_sum: {
      label: "Várias compras",
      why: "As compras de um cliente somam este valor, e de um jeito só.",
    },
    late: {
      label: "Boleto em atraso",
      why: "A diferença é exatamente a multa de 2% e os juros dos dias de atraso.",
    },
    card: {
      label: "Depósito de cartão",
      why: "As vendas no cartão daquele dia, menos as taxas, somam o depósito.",
    },
    not_sale: {
      label: "Não é venda",
      why: "A descrição é de uma tarifa do banco ou de uma transferência entre contas da loja.",
    },
  },
  notSales: {
    bank_fee: "Tarifa do banco",
    own_transfer: "Entre contas próprias",
    paid_twice: "Pago duas vezes",
    other: "Outra coisa",
  },
  csv: {
    entries: [
      "lançamento",
      "data",
      "descrição",
      "valor",
      "situação",
      "resultado",
      "diferença",
      "decidido por",
      "aprovado por",
      "gabarito",
      "anotação",
    ],
    sales: [
      "pedido",
      "data",
      "cliente",
      "meio",
      "valor",
      "taxa",
      "vencimento",
      "depósito",
      "pago pelo lançamento",
    ],
    situations: {
      review: "em revisão",
      waiting: "esperando aprovação",
      settled: "resolvido",
    },
    sale: "venda",
    system: "sistema",
    right: "concorda",
    wrong: "discorda",
  },
  closed: {
    title: "Esta área acabou",
    text: "Cada área dura 24 horas, ou menos quando está parada e outros precisam do espaço. Uma nova começa com outro extrato.",
  },
  full: {
    title: "Todas as áreas estão em uso",
    text: "A demonstração roda em um banco de dados gratuito, com lugar para 60 visitantes por vez. Tente de novo em alguns minutos.",
  },
  missing: {
    title: "Não há nada aqui",
    text: "O endereço pode estar incompleto, ou a página não existe mais.",
  },
  failure: {
    title: "Algo deu errado",
    text: "Se você estava gravando algo, pode ter sido gravado. Tente de novo para ver.",
    retry: "Tentar de novo",
  },
};

const DICTIONARIES: Record<Lang, Dictionary> = { en, pt };

export function dictionaryOf(lang: Lang): Dictionary {
  return DICTIONARIES[lang];
}

/** Where the home page of each language lives. */
export const HOME: Record<Lang, string> = { en: "/", pt: "/pt" };
