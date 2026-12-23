# Confere

**[Abrir a demonstração](https://confere-live.vercel.app)** · [Read in English](README.md)

Confere compara o extrato bancário de uma loja com as vendas dela. Em um mês chegam 5.000 lançamentos, e cada um precisa encontrar o que pagou. O site resolve os claros e diz por quê, deixa os duvidosos para uma pessoa e mede os próprios erros.

![O resultado de um mês: 96,4% dos lançamentos resolvidos, e o total refeito a partir das vendas bate com o extrato até o último centavo.](docs/images/overview.pt-BR.png)

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Postgres no Neon, Zod, Vitest e Playwright. Roda na Vercel, em São Paulo.

## Experimente

1. Abra a demonstração e clique em "Conciliar 5.000 lançamentos". Não há cadastro, e cada visitante recebe um mês diferente de uma loja que não existe.
2. Em "Revisão", decida alguns dos lançamentos duvidosos. Depois de cada um, o site diz se o gabarito concorda.
3. No topo, vire a Marta, a gerente, para aprovar o que a Ana não pode resolver sozinha. Ou vire o Otávio, o auditor, que vê tudo e não muda nada.

## O problema

Um extrato diz quem pagou e quanto, mas nem sempre o quê. Os nomes chegam abreviados, cortados ou sem acento. Os preços se repetem. Um único depósito paga dezenas de vendas no cartão, já sem as taxas. Um boleto pago com atraso traz multa e juros.

A maioria dos lançamentos é fácil. O perigo está nos outros: uma ligação errada parece igual a uma certa, e ninguém percebe até que um cliente que já pagou seja cobrado de novo.

## Como um lançamento é resolvido

```mermaid
flowchart LR
    S[Extrato do banco] --> R{Regras}
    V[Vendas] --> R
    R -->|claro| D[Resolvido]
    R -->|duvidoso| A[Ana decide]
    A -->|exato, até R$ 1.000| D
    A -->|todo o resto| M[Marta aprova]
    M --> D
    M -->|devolve| A
```

As regras rodam nesta ordem, e cada venda só pode ser usada uma vez:

| Regra              | Resolve quando                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------- |
| Não é venda        | É uma tarifa do banco ou uma transferência entre contas da própria loja                   |
| Referência         | O número do pedido ou do boleto está na descrição, e o valor é igual                      |
| Pago com atraso    | A diferença é exatamente a multa de 2% mais os juros de 1% ao mês daqueles dias           |
| Depósito de cartão | As vendas daquela operadora para aquele dia, menos as taxas, somam o depósito             |
| Pagador            | Mesmo valor, vendido até 3 dias antes, o nome é compatível e ninguém mais poderia ser     |
| Soma do pagador    | Duas ou três vendas em aberto do mesmo cliente somam o valor, e só um grupo consegue isso |

Os nomes são comparados palavra por palavra, sem nota. Cada palavra do extrato precisa estar no nome do cliente, na mesma ordem: inteira, abreviada, cortada ou com uma letra errada. Só o primeiro nome nunca basta.

O que não cabe em nenhuma regra vai para a fila, com o motivo da dúvida.

## Com que frequência ele erra

O exemplo vem com um gabarito que as regras nunca veem. O site o usa para mostrar quantos lançamentos foram ligados à venda errada, mesmo quando o número não é zero, e compara três formas de trabalhar no mesmo extrato. Estas são as médias de 150 extratos com 5.000 lançamentos cada:

|                         | Rígido: só com referência | Equilibrado: o do site | Solto: basta o mesmo valor |
| ----------------------- | ------------------------: | ---------------------: | -------------------------: |
| Resolvidos pelo sistema |                     76,5% |                  96,8% |                      98,1% |
| Errados, por extrato    |                         0 |                   0,03 |                        639 |
| Para uma pessoa         |                     1.175 |                    159 |                         97 |

O solto parece o melhor até alguém contar os erros.

Os números também dependem do exemplo, que eu inventei. Nele, 7% dos nomes chegam reduzidos ao primeiro nome e uma inicial, o que nunca basta para ligar uma venda. Com 30%, o sistema resolve 91,9%, e continua com no máximo 1 erro em cada extrato.

## O que o banco garante

A tela esconde o que uma pessoa não pode fazer, e o servidor confere. Se os dois falharem, o Postgres ainda recusa:

- **Um pagamento para cada venda.** A venda guarda em uma única coluna o lançamento que a pagou, então não tem como ter dois.
- **O extrato não muda.** A aplicação não tem permissão de apagar um lançamento, nem de mudar a data, o valor ou a descrição.
- **Ninguém vê a área de outro visitante.** Todas as tabelas usam Row-Level Security.
- **Duas pessoas para o que importa.** O próprio Postgres soma a diferença e recusa a decisão que precisa de aprovação e não tem. A gerente pode aprovar uma decisão, mas não alterá-la.
- **O histórico só cresce.** A aplicação pode acrescentar eventos, mas não mudar, apagar nem escolher a data deles.

Toda transação que lê ou muda lançamentos, vendas ou histórico começa trocando os direitos do dono pelos de um papel limitado, e dizendo em que área está e quem está agindo. Isso vale até a transação terminar, e por isso também funciona atrás de um pool de conexões. Só abrir, encontrar e apagar áreas usa os direitos do dono.

## A página lenta que só visitante novo via

Nos testes de navegador, o resultado levava 5 segundos para abrir. A mesma consulta, feita à mão, levava 10 milissegundos.

O Postgres planeja uma consulta com estatísticas, e elas só conheciam as áreas que já existiam. Para uma área com um segundo de vida ele esperava uma única linha, e por isso comparava cada uma das 6.900 vendas com cada um dos 5.000 lançamentos. Quando alguém ia olhar, as estatísticas já tinham se atualizado, e a página estava rápida.

Sem estatísticas nessa coluna, o Postgres supõe que a tabela tem 200 áreas do mesmo tamanho, e por isso espera muitas linhas em vez de uma. A mesma página agora gasta de 13 a 33 milissegundos no banco, e um [teste](tests/integration/queries.test.ts) recria a situação.

## Medido em produção

Em 23 de dezembro de 2026, nos planos gratuitos, com a função e o banco em São Paulo, em 20 visitas de um navegador de verdade, cada uma com o próprio extrato:

| O quê                                                              | Resultado                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Ler, conciliar e gravar 5.000 lançamentos e as vendas, no servidor | 313 ms na mediana e 362 ms no pior caso                            |
| Do clique em "Conciliar" até o resultado na tela                   | 0,9 s na mediana e 1,4 s no pior caso                              |
| De uma decisão até o próximo caso                                  | 0,4 s na mediana e 0,5 s no pior caso                              |
| Lançamentos resolvidos pelo sistema                                | De 96,3% a 97,1% em cada extrato, com 2 ligações erradas em 96.734 |

## Decisões

| Escolhido                  | Em vez de                                             | O preço                                                                            |
| -------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Regras que se explicam     | Um modelo de linguagem, ou uma nota para cada ligação | Um tipo novo de pagamento precisa de uma regra nova                                |
| Regras em TypeScript puro  | Regras em SQL                                         | O mês precisa caber na memória, o que vale para dezenas de milhares de lançamentos |
| Permissões também no banco | Só no código                                          | Toda transação precisa dizer quem está agindo, e as políticas precisam de testes   |
| O papel no endereço        | Um login                                              | Qualquer um pode ser qualquer um, o que só serve para uma demonstração             |
| SQL escrito à mão          | Um ORM                                                | Mais para escrever, mas cada trava está à vista                                    |
| Uma área que dura um dia   | Contas                                                | O trabalho é apagado junto com a área                                              |

## Limites conhecidos

- Uma venda paga em dois lançamentos sempre precisa de uma pessoa.
- Não há envio de arquivo, de propósito: ninguém deveria mandar dados bancários reais para uma demonstração pública. O exemplo ainda assim é um arquivo OFX, o formato que os bancos brasileiros exportam, e passa por um leitor que também aceita as variações do formato.
- A demonstração vive em planos gratuitos. O banco dorme quando não há ninguém, então a primeira visita pode demorar um pouco mais, e cabem até 60 áreas ao mesmo tempo.

## Como rodar

Com Docker, tudo roda no seu computador e nenhuma conta é necessária:

```sh
docker compose up
```

Depois abra http://localhost:3000.

Para mexer no código, com Node 22 (22.18 ou mais novo) e pnpm:

```sh
docker compose up --detach db
cp .env.example .env.local
pnpm install
pnpm db:migrate
pnpm dev
```

## Testes

```sh
pnpm test                               # unidade e integração, em um Postgres de verdade
pnpm exec playwright install chromium   # só uma vez
pnpm build && pnpm test:e2e             # no navegador
```

Parte do que eles provam:

- Em 30 extratos diferentes, pelo menos 96% são resolvidos pelo sistema, com no máximo 1 erro a cada 1.000. Nenhuma venda é usada duas vezes, nenhum lançamento se perde e o total sempre bate, nas três formas de trabalhar.
- Cada papel tenta cada mudança direto no banco, e só passam as permitidas.
- Duas pessoas decidem o mesmo caso, ou dois casos disputam a mesma venda: um vence, e o outro fica sabendo o que aconteceu. A gerente não consegue aprovar uma decisão que a página dela não mostrou.
- No navegador: o mês nos dois idiomas e no celular, uma revisão só pelo teclado, uma decisão que passa por duas pessoas e um mês conciliado e revisado sem JavaScript. O axe não encontra nenhuma falha.

O CI roda todos a cada envio à `main` e em cada pull request. Ele também concilia um mês na versão em Docker e procura segredos no histórico inteiro.

## Onde olhar

| Caminho                                                                  | O que há                                                                |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| [`lib/engine`](lib/engine)                                               | As regras, a comparação de nomes e o que poderia explicar um lançamento |
| [`db/migrations`](db/migrations)                                         | Tabelas, restrições e as permissões de cada papel                       |
| [`lib/import.ts`](lib/import.ts), [`lib/decisions.ts`](lib/decisions.ts) | Do arquivo ao resultado, e o que as pessoas mudam depois                |
| [`lib/sample`](lib/sample)                                               | A loja inventada e o gabarito dela                                      |
| [`tests`](tests)                                                         | Testes de unidade, de integração e de navegador                         |
| [`docs/specs`](docs/specs)                                               | O desenho                                                               |

Feito por [Marcelo Augusto Fries](https://marceloaugustofries.vercel.app).
