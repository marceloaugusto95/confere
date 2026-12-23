# Confere: conciliação de pagamentos

Data: 2026-12-23
Estado: desenho, já com as correções de duas revisões independentes: a do desenho, que simulou as regras em 30 extratos, e a do código

## Objetivo

Confere é uma demonstração de conciliação bancária que qualquer pessoa abre e usa sem cadastro. O extrato do mês tem 5.000 lançamentos, e o sistema precisa descobrir qual venda cada um pagou. Ele resolve sozinho os casos claros, explica o motivo de cada um e deixa os duvidosos para uma pessoa decidir.

Quem usa:

- **Recrutadores**, que precisam entender a ideia em um minuto, sem ler instruções.
- **Engenheiros**, que vão abrir o código, os testes e as decisões.

Metas:

- Do link ao extrato conciliado em menos de um minuto, com o processamento em poucos segundos.
- Mostrar o acerto real do sistema, medido na hora contra um gabarito que o motor não conhece.
- Permissões e histórico garantidos pelo banco, e não só pela tela.
- Ficar no ar o ano todo em planos gratuitos.
- Rodar inteira no computador de quem clonar o repositório, com um comando e sem criar contas.

Seria um fracasso se uma venda fosse dada como paga duas vezes, se um centavo sumisse entre o extrato e o resultado, se o sistema escondesse os próprios erros ou se alguém alterasse o histórico.

Fora desta versão: login, envio de arquivo pelo visitante (evita dados bancários reais em uma demo pública), mais de um extrato por área, regras editáveis, venda paga em mais de um lançamento, fechamento contábil do mês e integração com bancos.

## O exemplo

Uma loja fictícia, com um extrato de novembro de 2026 e as vendas por Pix, boleto e cartão que ele deveria pagar. O servidor gera tudo a partir de uma semente sorteada para cada visitante:

- **As vendas** (cerca de 7.000): número, data, cliente, valor e meio de pagamento. As de boleto têm vencimento. As de cartão têm operadora, dia do depósito e taxa, como nos relatórios das operadoras.
- **O extrato**, em OFX, o formato que os bancos brasileiros exportam, com exatamente 5.000 lançamentos. Banco e conta são números obviamente falsos.
- **O gabarito**, que diz a que venda cada lançamento pertence. O motor nunca o recebe; ele só serve para medir o acerto.

O extrato reproduz os problemas de um extrato real:

| Caso | Parte dos lançamentos |
|---|---|
| Pix com o número do pedido na descrição | cerca de 55% |
| Boleto com o número do título | cerca de 18% |
| Pix só com o nome do pagador, muitas vezes abreviado, cortado ou sem acento | cerca de 21% |
| Boleto pago com atraso, com multa e juros | cerca de 1,5% |
| Depósito de cartão: um lançamento paga dezenas de vendas, já sem a taxa | cerca de 1% |
| Um Pix que paga duas ou três vendas do mesmo cliente | cerca de 1% |
| Tarifas do banco e transferências entre contas próprias | cerca de 1% |
| Pago por outra pessoa, valor digitado errado, pago duas vezes, depósito sem venda, depósito de cartão com desconto inesperado | cerca de 1,5% |

Cerca de 1,5% das vendas por Pix e boleto não são pagas. Os preços saem de um catálogo pequeno, então muitos valores se repetem, como em uma loja de verdade. Também há clientes diferentes com o mesmo nome.

Nomes de clientes são combinações sorteadas de nomes comuns. Não há CPF nem outro documento.

## O motor

Uma função pura: recebe lançamentos, vendas e regras, e devolve o que resolveu, por qual regra, e o que ficou em dúvida, por qual motivo. Sem banco, sem relógio e sem sorteio, o mesmo extrato dá sempre o mesmo resultado.

As regras rodam nesta ordem. Cada lançamento paga uma venda ou um grupo de vendas, e cada venda só pode ser usada uma vez.

1. **Não é venda.** Tarifa do banco, reconhecida pela descrição e pelo valor negativo, e transferência entre contas próprias.
2. **Referência.** O número do pedido ou do título está na descrição, e o valor é igual.
3. **Atraso.** Boleto com referência, e a diferença é a multa de 2% mais juros de 1% ao mês, proporcionais aos dias. Multa e juros são arredondados separadamente. O dia do pagamento pode ser até 4 dias antes do lançamento, porque o banco credita no dia útil seguinte e novembro tem feriados ao lado do fim de semana.
4. **Depósito de cartão.** A soma das vendas daquela operadora com depósito naquele dia, menos as taxas, é igual ao lançamento.
5. **Pagador.** Só para Pix sem referência e vendas por Pix: valor igual, até 3 dias depois da venda e nome compatível. Só vale se nenhum outro cliente servir para o lançamento e nenhum outro pagador servir para a venda.
6. **Soma do pagador.** Só para o que a regra 5 não encontrou: duas ou três vendas em aberto do mesmo cliente somam exatamente o valor, e só há uma combinação possível.

Um lançamento que cita uma referência e não passa nas regras 2 e 3 vai direto para a fila. Ele nunca é usado para pagar outra venda.

Os nomes são comparados palavra por palavra, sem nota nem porcentagem. O nome do extrato é compatível quando o primeiro nome é o mesmo e cada palavra seguinte aparece no nome do cliente, na mesma ordem: inteira, abreviada, cortada ou com uma letra de diferença. Só um primeiro nome com iniciais não basta.

O que sobra vai para a fila, com o primeiro motivo que se aplicar:

| Motivo | Quando |
|---|---|
| Pago duas vezes | a venda já foi paga por outro lançamento igual |
| Valor diferente | a referência ou o nome batem, mas o valor não |
| Depósito de cartão não fecha | a soma das vendas difere do depósito |
| Mais de uma opção | vendas de clientes diferentes servem igualmente, ou dois pagadores disputam a mesma venda |
| Nome não garante | o valor bate, mas o nome é de outra pessoa ou curto demais |
| Sem venda | nada parecido foi encontrado |

### Três ajustes

O mesmo extrato roda com três ajustes, e uma tabela compara os resultados:

| Ajuste | Regras |
|---|---|
| Rígido | 1 a 4: só o que tem referência |
| Equilibrado (o que esta demo usa) | todas |
| Solto | 1 a 4, e para o resto o valor igual em até 7 dias basta, sem olhar o nome |

A tabela mostra, para cada um: resolvidos sozinhos, errados, valor em lugar errado e quantos sobram para uma pessoa. A lição é que um erro silencioso custa mais do que uma pergunta.

### Como o acerto é medido

O gabarito aceita trocas que não mudam nada: duas vendas iguais do mesmo cliente podem trocar de pagamento entre si. O resto é erro. O número aparece como foi medido, mesmo quando não é zero, e leva à lista dos lançamentos errados.

## Telas

Todas em inglês (padrão) e português, com o seletor no topo. Funcionam no celular e no computador.

### 1. Início

Página estática. Título: "Caíram 5.000 pagamentos. De qual venda é cada um?" e o botão "Entrar na demonstração".

### 2. Resumo

Antes de processar: os dois arquivos, com tamanho e quantidade, e o botão "Conciliar 5.000 lançamentos". Dá para abrir o OFX gerado.

Depois de processar:

```
Resolvidos sozinhos   4.874   97,5%     conferidos com o gabarito: 0 errados
Esperando você          126             [ Revisar ]
Esperando aprovação       0

Tempo: 1,9 s   (ler 0,1 · conciliar 0,1 · gravar 1,7)

A prova
  Vendas pagas              1.210.000,00
  Taxas de cartão              -9.100,00
  Multas e juros                 +812,40
  Diferenças aceitas                0,00
  O que não é venda            -1.230,00
  Esperando uma pessoa         24.000,00
  Total                     1.224.482,40   = extrato   CONFERE

Vendas sem pagamento encontrado: 412 · R$ 41.480,10

                      Rígido   Equilibrado   Solto
Resolvidos sozinhos     ...        ...        ...
Errados                 ...        ...        ...
Valor em lugar errado   ...        ...        ...
Para uma pessoa         ...        ...        ...
```

A prova pode falhar: o lado de cima vem das vendas e das decisões, e o total é comparado com a soma do extrato.

### 3. Revisão

A fila à esquerda, com filtro por motivo, e o caso aberto à direita: o lançamento, o motivo da dúvida e até 5 candidatas, calculadas na hora com as vendas ainda em aberto. Cada candidata é uma venda ou um grupo de vendas e mostra o que bate e o que não bate ("mesmo valor", "2 dias depois", "nome compatível", "faltam R$ 0,90"). Uma busca encontra qualquer outra venda em aberto por número, cliente ou valor. Ela mostra as 10 mais próximas e diz quantas são ao todo.

Decisões possíveis:

- **É esta venda** (ou este grupo).
- **Não é venda**, com o tipo: tarifa do banco, transferência entre contas próprias, pago duas vezes ou outro.
- **Deixar anotado**, para quando nada na tela resolve e é preciso perguntar ao cliente. O caso vai para o fim da fila com a anotação.

Depois de decidir, a tela diz se o gabarito concorda, e o próximo caso abre sozinho. O aviso é lido do histórico, pelo número do evento no endereço, então ele diz o mesmo quando a página é recarregada. Tudo funciona pelo teclado, com elementos nativos de formulário.

### 4. Aprovação

As decisões que esperam uma segunda pessoa, com "Aprovar" e "Devolver", que pede um motivo.

### 5. Lançamentos

A lista completa, com busca por descrição ou valor, filtro por situação e regra, e páginas de 50. Cada lançamento abre a explicação e o próprio histórico. A gerente pode reabrir uma decisão, com motivo.

### 6. Histórico

Tudo o que aconteceu, do mais novo ao mais antigo: quem, quando, o quê e por quê. A conciliação automática é um único registro.

O resultado completo pode ser baixado em CSV por qualquer papel, inclusive as vendas em aberto.

## Papéis

No topo, o visitante escolhe quem é. O papel faz parte do endereço, então duas abas podem ser duas pessoas ao mesmo tempo. A tela explica que, em um sistema real, isso viria do login.

| | Ana, analista | Marta, gerente | Otávio, auditor |
|---|---|---|---|
| Ver tudo e baixar o CSV | sim | sim | sim |
| Decidir um caso da fila | sim | não | não |
| Aprovar ou devolver | não | sim | não |
| Reabrir uma decisão de pessoa ou do sistema | não | sim | não |

Uma decisão da analista precisa de aprovação quando:

- os valores não são iguais;
- o lançamento passa de R$ 1.000,00;
- dinheiro que entrou é marcado como "não é venda", em qualquer valor.

Enquanto espera aprovação, as vendas já ficam presas à decisão. Devolver ou reabrir solta as vendas e coloca o lançamento de volta na fila, com o motivo à vista.

## Como funciona por dentro

Base: Next.js 16 (App Router), React 19, TypeScript estrito, Tailwind CSS 4, Postgres no Neon com SQL explícito, Zod, Vitest, Playwright, pnpm e Node 22. Publicação na Vercel, com função e banco em São Paulo.

As páginas são componentes de servidor que leem o banco, com filtros no endereço. As mudanças são Server Actions, que validam a entrada e chamam os serviços de `lib/`. Os formulários funcionam sem JavaScript.

### O banco garante

- **Uma venda, um pagamento.** Cada venda guarda o único lançamento que a pagou, e cada lançamento tem uma única situação. Não há como ligar uma venda a dois pagamentos.
- **O extrato não muda.** O papel do aplicativo só tem permissão de alterar as colunas da decisão. Data, valor e descrição de um lançamento não podem ser alterados nem apagados. Nas vendas, só a coluna "paga por" pode mudar.
- **Isolamento.** Row-Level Security em todas as tabelas: cada transação informa a área e o papel, e só enxerga aquela área.
- **Permissões.** As mesmas políticas dizem que papel pode mudar o quê. A tela esconde o que não pode, o serviço responde com uma mensagem clara, e o banco recusa se os dois falharem.
- **Quatro olhos.** O próprio banco soma a diferença entre o lançamento e as vendas presas a ele, e recusa uma decisão da analista que precise de aprovação e não tenha. Ela não pode assinar como o sistema. A gerente só aprova o que está esperando, e sem mudar mais nada.
- **O que foi aprovado é o que fica.** Uma venda só é presa ou solta enquanto o lançamento está na fila.
- **Histórico só cresce.** O papel do aplicativo não tem permissão de alterar nem de apagar eventos, nem de informar a data deles.

Cada transação troca para o papel `confere_app` com `set_config('role', …, true)`, que vale só até o fim dela. Por isso funciona com o pool do Neon, e as políticas valem mesmo que o usuário da conexão possa ignorá-las. Só abrir, encontrar e apagar áreas roda como dona das tabelas. (Comprovado em 2026-12-23 no PostgreSQL 18.)

### Importação

1. Gera o exemplo pela semente, lê o OFX com o mesmo leitor que serviria a um arquivo real, roda o motor e grava tudo em uma transação.
2. Repetir não duplica: cada lançamento tem o identificador do banco (FITID), único na área, e a área guarda que já foi conciliada. Dois cliques resultam em um processamento.
3. Se algo falhar no meio, nada fica gravado.
4. O tempo de cada fase é medido e guardado com o resultado.

### Decisões ao mesmo tempo

A decisão trava o lançamento e depois as vendas, em ordem de número. Se o lançamento já não está na fila, ou se uma venda acabou de ser usada, nada é gravado, e a tela explica e mostra o estado atual.

A resposta da gerente leva junto o último evento que a página dela mostrou. Se o lançamento mudou desde então, nada é gravado, mesmo que ele esteja outra vez na mesma situação. Sem isso, uma aba antiga aprovaria uma decisão que ela nunca viu.

### Dinheiro

Centavos inteiros em tudo. O leitor de OFX converte o texto sem passar por número com vírgula. Percentuais são arredondados para o centavo mais próximo.

## Dados

| Tabela | Guarda |
|---|---|
| `workspaces` | área, semente, último uso, vencimento, resultado e tempos da importação |
| `entries` | cada lançamento do extrato e a sua situação: em dúvida, esperando aprovação ou resolvido, com regra ou motivo, diferença, quem decidiu e quem aprovou |
| `sales` | vendas, com o lançamento que as pagou |
| `events` | histórico |

- A área pertence a quem tem o endereço dela, que é sorteado e não pode ser adivinhado. Um cookie lembra o visitante da sua área.
- A área vence em 24 horas. Uma área conciliada ocupa cerca de 2 MB, e há um limite de 60 abertas. Acima dele, a que está parada há mais tempo é apagada, desde que esteja sem uso há pelo menos 1 hora. Se não houver nenhuma assim, a tela pede para tentar mais tarde.
- Quando uma área acaba, qualquer endereço dela leva a uma página que explica isso e oferece outra. Um endereço errado responde "Não há nada aqui", com o código 404. Só essa resposta depende de JavaScript: o Next.js a entrega vazia.
- Não há tarefa agendada: criar uma área apaga até 3 vencidas, depois de responder ao visitante, e em seguida devolve o espaço com `vacuum`.

## Limites e proteção

- O firewall da Vercel limita a criação de áreas a 10 por IP a cada 10 minutos.
- Processar é permitido uma vez por área.
- O CSV protege contra fórmulas: um texto que começa com `=`, `+`, `-` ou `@` recebe um apóstrofo.
- Entrada validada com Zod em todas as ações. Segredos só em variáveis de ambiente, com varredura no CI.

## Testes

- **Motor:** cada regra e cada motivo, com casos pequenos escritos à mão.
- **Acerto:** 30 sementes no ajuste equilibrado, com pelo menos 96% resolvidos sozinhos e no máximo 1 erro a cada 1.000. Nenhuma venda usada duas vezes, nenhum lançamento perdido e a prova sempre fechando, nos três ajustes.
- **Leitor de OFX:** ida e volta do exemplo, variações reais do formato e arquivos quebrados.
- **Banco:** isolamento entre áreas, tabela de permissões por papel, extrato e histórico que não podem ser alterados, aprovação que não pode ser pulada, dois cliques em conciliar, duas pessoas decidindo o mesmo caso, dois casos disputando a mesma venda e a prova depois de cada operação.
- **Navegador:** do início ao resultado nos dois idiomas, revisão só pelo teclado, revisão sem JavaScript, aprovação pela gerente em outra aba, recusa a partir de uma página desatualizada, auditor sem botões de mudança, CSV e nenhuma falha no axe.

O CI roda tipos, lint, formatação, testes, build, varredura de segredos e a subida por Docker em cada pull request e em cada envio à `main`.

## Aparência

Papel zebrado de formulário contínuo, aquele verde e branco das impressoras matriciais, com as furações nas laterais: a zebra que ajuda o olho a seguir a linha é a própria identidade. Números em fonte de largura fixa. Um carimbo "CONFERE" marca o que foi resolvido. Tema claro único.

## Caminhos considerados

| Caminho | Vantagem | Custo |
|---|---|---|
| **Motor puro em TypeScript (escolhido)** | Cada regra é testável sozinha, e o acerto pode ser medido em dezenas de extratos sem banco. | Os dados do mês precisam caber na memória, o que vale para dezenas de milhares de lançamentos. |
| Motor em SQL | Aguenta volumes maiores sem tirar os dados do banco. | Nomes parecidos e somas de vendas ficam difíceis de ler e de testar. |
| Modelo de linguagem decidindo as dúvidas | Entende descrições livres. | Custa por uso, varia entre execuções e não explica o motivo de forma verificável. |

## Pronto quando

- O site está no ar, e o caminho completo funciona nele: conciliar, revisar, aprovar e baixar o CSV.
- O tempo e o acerto medidos em produção estão no README, com data e método.
- Todos os testes passam no CI.
- O README, em inglês com versão em português, explica o problema, as decisões, os limites conhecidos e como rodar.
- O cartão do projeto está no portfólio, com imagens, nos dois idiomas.
