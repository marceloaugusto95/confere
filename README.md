# Confere

**[Open the demo](https://confere-live.vercel.app)** · [Leia em português](README.pt-BR.md)

Confere checks a shop's bank statement against its sales. In one month 5,000 entries arrive, and each one has to find what it paid. The site settles the clear ones and says why, leaves the doubtful ones to a person, and measures its own mistakes. The name is Portuguese for "it checks out".

![The result of a month: 96.8% of the entries were settled, and the total rebuilt from the sales matches the statement to the cent.](docs/images/overview.png)

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Postgres on Neon, Zod, Vitest and Playwright. It runs on Vercel, in São Paulo.

## Try it

1. Open the demo and press "Reconcile 5,000 entries". There is no sign-up, and every visitor gets a different month of a shop that does not exist.
2. In "Review", decide a few of the doubtful entries. After each one, the site says whether the answer key agrees.
3. At the top, become Marta, the manager, to approve what Ana cannot settle on her own. Or become Otávio, the auditor, who sees everything and changes nothing.

## The problem

A bank statement says who paid and how much, but not always what for. Names come shortened, cut or without accents. Prices repeat. One deposit pays dozens of card sales, already without the fees. A boleto, the Brazilian payment slip, brings a fine and interest when it is paid late.

Most entries are easy. The danger is in the others: a wrong match looks just like a right one, and nobody notices until a customer who has paid is charged again.

## How an entry is settled

```mermaid
flowchart LR
    S[Bank statement] --> R{Rules}
    V[Sales] --> R
    R -->|clear| D[Settled]
    R -->|doubtful| A[Ana decides]
    A -->|exact, up to R$1,000| D
    A -->|anything else| M[Marta approves]
    M --> D
    M -->|sends back| A
```

The rules run in this order, and each sale can only be used once:

| Rule            | It settles when                                                                            |
| --------------- | ------------------------------------------------------------------------------------------ |
| Not a sale      | It is a bank fee, or a transfer between the shop's own accounts                            |
| Reference       | The number of the order or boleto is in the description, and the amount is the same        |
| Paid late       | The difference is exactly the fine of 2%, plus interest of 1% a month for those days       |
| Card deposit    | The sales of that card processor for that day, minus the fees, add up to the deposit       |
| Payer           | Same amount, sold up to 3 days before, the name fits, and nobody else could be the one     |
| Payer, added up | Two or three open sales of the same customer add up to the amount, and only one group does |

Names are compared word by word, without a score. Every word on the statement has to be in the customer's name, in the same order: whole, shortened, cut or with one letter wrong. A first name alone is never enough.

Whatever fits no rule goes to the queue, with the reason for the doubt.

## How often it is wrong

The sample comes with an answer key that the rules never see. The site uses it to show how many entries were matched with the wrong sale, even when the number is not zero, and compares three ways of working on the same statement. These are the averages of 150 statements with 5,000 entries each:

|                       | Strict: only references | Balanced: used by the site | Loose: the same amount is enough |
| --------------------- | ----------------------: | -------------------------: | -------------------------------: |
| Settled by the system |                   76.5% |                      96.8% |                            98.1% |
| Wrong, per statement  |                       0 |                       0.03 |                              639 |
| Left for a person     |                   1,175 |                        159 |                               97 |

The loose one looks like the best until somebody counts the mistakes.

The numbers also depend on the sample, which I made up. In it, 7% of the names are cut down to a first name and an initial, which is never enough for a match. With 30%, the system settles 91.9%, and still makes at most 1 mistake in each statement.

## What the database guarantees

The screen hides what a person may not do, and the server checks it. If both fail, Postgres still refuses:

- **One payment for each sale.** A sale keeps the entry that paid it in a single column, so it cannot have two.
- **The statement does not change.** The application has no permission to delete an entry, or to change its date, amount or description.
- **Nobody sees another visitor's area.** Row-Level Security is on for every table.
- **Two people for what matters.** Postgres adds up the difference itself and refuses a decision that needs approval and does not have it. The manager can approve a decision, but not change it.
- **The history only grows.** The application can add events, but not change, delete or backdate them.

Every transaction that reads or changes entries, sales or history starts by trading the owner's rights for those of a limited role, and by saying which area it is in and who is acting. That lasts until the transaction ends, so it also works behind a connection pooler. Only opening, finding and deleting areas keeps the owner's rights.

## A slow page that only new visitors saw

In the browser tests, the result took 5 seconds to open. The same query, run by hand, took 10 milliseconds.

Postgres plans a query with statistics, and those only knew the areas that already existed. For an area that was one second old it expected a single row, and so it compared each of 6,900 sales with each of 5,000 entries. By the time anybody looked, the statistics had caught up and the page was fast.

Without statistics on that column, Postgres takes for granted that the table has 200 areas of the same size, and so it expects many rows instead of one. The same page now spends 13 to 33 milliseconds in the database, and a [test](tests/integration/queries.test.ts) recreates the situation.

## Measured in production

On December 23, 2026, on free plans, with the function and the database in São Paulo, in 20 visits of a real browser, each one with its own statement:

| What                                                                      | Result                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Reading, matching and saving 5,000 entries and their sales, on the server | 313 ms at the median and 362 ms at worst                            |
| From the click on "Reconcile" to the result on the screen                 | 0.9 s at the median and 1.4 s at worst                              |
| From a decision to the next case                                          | 0.4 s at the median and 0.5 s at worst                              |
| Entries settled by the system                                             | 96.3% to 97.1% in each statement, with 2 wrong matches among 96,734 |

## Decisions

| Chosen                              | Instead of                                  | The price                                                                    |
| ----------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------- |
| Rules that explain themselves       | A language model, or a score for each match | A new kind of payment needs a new rule                                       |
| Rules in plain TypeScript           | Rules in SQL                                | The month has to fit in memory, which holds for tens of thousands of entries |
| Permissions in the database as well | Only in the code                            | Every transaction has to say who is acting, and the policies need tests      |
| The role in the address             | A login                                     | Anyone can be anyone, which only suits a demo                                |
| SQL written by hand                 | An ORM                                      | More to write, but every lock is in plain sight                              |
| An area that lasts a day            | Accounts                                    | The work is deleted along with the area                                      |

## Known limits

- A sale that was paid in two entries always needs a person.
- There is no upload, on purpose: nobody should send real bank data to a public demo. The sample is still an OFX file, the format that Brazilian banks export, and goes through a parser that also reads the variations of the format.
- The demo lives on free plans. The database sleeps when nobody is around, so the first visit can take a moment longer, and it takes up to 60 areas at a time.

## Run it

With Docker, everything runs on your computer and no account is needed:

```sh
docker compose up
```

Then open http://localhost:3000.

To work on the code, with Node 22 (22.18 or later) and pnpm:

```sh
docker compose up --detach db
cp .env.example .env.local
pnpm install
pnpm db:migrate
pnpm dev
```

## Tests

```sh
pnpm test                               # unit and integration, on a real Postgres
pnpm exec playwright install chromium   # only once
pnpm build && pnpm test:e2e             # in the browser
```

Some of what they prove:

- In 30 different statements, at least 96% is settled by the system, with at most 1 mistake in 1,000. No sale is used twice, no entry is lost and the total always matches, in all three ways of working.
- Each role tries every change straight on the database, and only the allowed ones pass.
- Two people decide the same case, or two cases dispute the same sale: one wins, and the other is told what happened. The manager cannot approve a decision that her page did not show.
- In the browser: the month in both languages and on a phone, a review with the keyboard alone, a decision that goes through two people, and a month reconciled and reviewed without JavaScript. Axe finds no violations.

CI runs all of them on every push to `main` and on every pull request. It also reconciles a month in the Docker version and looks for secrets in the whole history.

## Where to look

| Path                                                                     | What is there                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| [`lib/engine`](lib/engine)                                               | The rules, the comparison of names and what could explain an entry |
| [`db/migrations`](db/migrations)                                         | Tables, constraints and the permissions of each role               |
| [`lib/import.ts`](lib/import.ts), [`lib/decisions.ts`](lib/decisions.ts) | From the file to the result, and what people change afterwards     |
| [`lib/sample`](lib/sample)                                               | The made-up shop and its answer key                                |
| [`tests`](tests)                                                         | Unit, integration and browser tests                                |
| [`docs/specs`](docs/specs)                                               | The design, in Portuguese                                          |

Built by [Marcelo Augusto Fries](https://marceloaugustofries.vercel.app).
