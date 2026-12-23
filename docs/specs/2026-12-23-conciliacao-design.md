# Confere: conciliação de pagamentos

Data: 2026-12-23
Estado: desenho, antes da construção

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

Fora desta versão: login, envio de arquivo pelo visitante (evita dados bancários reais em uma demo pública), mais de um extrato por área, regras editáveis, fechamento contábil do mês, integração com bancos e tela de vendas em aberto (elas aparecem no resumo e no CSV).

## O exemplo

Uma loja fictícia, com vendas de novembro de 2026 por Pix, boleto e cartão. O servidor gera, a partir de uma semente sorteada para cada visitante:

- **As vendas** (cerca de 7.000), com número, data, cliente, valor, meio de pagamento e referência.
- **O extrato**, em OFX, o formato que os bancos brasileiros exportam, com exatamente 5.000 lançamentos.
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

Cerca de 1,5% das vendas não são pagas. Os preços saem de um catálogo pequeno, então muitos valores se repetem, como em uma loja de verdade. Também há clientes com o mesmo nome.

Nomes de clientes são combinações sorteadas de nomes comuns. Não há CPF, conta nem outro documento.

## O motor

Uma função pura: recebe lançamentos, vendas e regras, e devolve o que resolveu, por qual regra, e o que ficou em dúvida, por qual motivo. Sem banco, sem relógio e sem sorteio, o mesmo extrato dá sempre o mesmo resultado.

As regras rodam nesta ordem, e cada venda só pode ser usada uma vez:

1. **Referência.** O número do pedido ou do título está na descrição, e o valor é igual.
2. **Atraso.** Boleto com referência, e a diferença é exatamente a multa de 2% mais juros de 1% ao mês, contados por dia.
3. **Depósito de cartão.** A soma das vendas daquela operadora com liquidação naquele dia, menos as taxas, é igual ao depósito.
4. **Pagador.** Valor igual, até 3 dias depois da venda e nome parecido o bastante. Só vale se for a melhor opção dos dois lados, com folga sobre a segunda.
5. **Soma do pagador.** Duas ou três vendas em aberto do mesmo cliente somam exatamente o valor, e só há uma combinação possível.
6. **Não é venda.** Tarifa do banco, reconhecida pela descrição e pelo valor negativo, e transferência entre contas próprias.

O que sobra vai para a fila, com um motivo e até 5 vendas candidatas:

| Motivo | Quando |
|---|---|
| Valor diferente | a referência ou o nome batem, mas o valor não |
| Outro pagador | o valor bate, mas o nome não |
| Mais de uma opção | duas ou mais vendas servem igualmente |
| Pago duas vezes | a venda já foi paga por outro lançamento |
| Depósito de cartão não fecha | a soma das vendas difere do depósito |
| Sem venda | nada parecido foi encontrado |

### Três ajustes

O mesmo extrato roda com três ajustes, e uma tabela compara os resultados:

| Ajuste | Regras |
|---|---|
| Rígido | só referência, atraso, cartão e tarifas |
| Equilibrado (o que esta demo usa) | todas |
| Solto | todas, e o valor igual em até 7 dias basta, sem olhar o nome |

A tabela mostra, para cada um: resolvidos sozinhos, errados, valor em lugar errado e quantos sobram para uma pessoa. A lição é que um erro silencioso custa mais do que uma pergunta.

## Telas

Todas em inglês (padrão) e português, com o seletor no topo. Funcionam no celular e no computador.

### 1. Início

Página estática. Título: "Caíram 5.000 pagamentos. De qual venda é cada um?" e o botão "Entrar na demonstração".

### 2. Resumo

Antes de processar: os dois arquivos (extrato e vendas, com tamanho e quantidade) e o botão "Conciliar 5.000 lançamentos". Dá para abrir o OFX gerado.

Depois de processar:

```
Resolvidos sozinhos   4.874   97,5%     conferidos com o gabarito: 0 errados
Esperando você          126             [ Revisar ]
Esperando aprovação       0

Tempo: 1,9 s   (ler 0,1 · conciliar 0,1 · gravar 1,7)

Prova: R$ 1.234.567,89 no extrato = resolvido + não é venda + esperando   confere

Vendas sem pagamento: 103 · R$ 21.480,10

                      Rígido   Equilibrado   Solto
Resolvidos sozinhos     ...        ...        ...
Errados                 ...        ...        ...
Valor em lugar errado   ...        ...        ...
Para uma pessoa         ...        ...        ...
```

### 3. Revisão

A fila à esquerda, com filtro por motivo, e o caso aberto à direita: o lançamento, o motivo da dúvida e as vendas candidatas, cada uma com o que bate e o que não bate ("mesmo valor", "2 dias depois", "nome parecido", "faltam R$ 0,90").

Decisões possíveis:

- **É esta venda** (ou este grupo de vendas).
- **Não é venda**, com o tipo: tarifa do banco, transferência entre contas próprias, pago duas vezes ou outro.

Depois de decidir, o próximo caso abre sozinho. Tudo funciona pelo teclado, com elementos nativos de formulário.

### 4. Aprovação

As decisões que esperam uma segunda pessoa, com "Aprovar" e "Devolver", que pede um motivo.

### 5. Lançamentos

A lista completa, com busca por descrição ou valor, filtro por situação e regra, e páginas de 50. Cada lançamento abre a explicação e o próprio histórico. O gerente pode reabrir uma decisão, com motivo.

### 6. Histórico

Tudo o que aconteceu, do mais novo ao mais antigo: quem, quando, o quê e por quê.

O resultado completo pode ser baixado em CSV por qualquer papel.

## Papéis

No topo, o visitante escolhe quem é. O papel faz parte do endereço, então duas abas podem ser duas pessoas ao mesmo tempo. A tela explica que, em um sistema real, isso viria do login.

| | Ana, analista | Marta, gerente | Otávio, auditor |
|---|---|---|---|
| Ver tudo e baixar o CSV | sim | sim | sim |
| Decidir um caso da fila | sim | não | não |
| Aprovar ou devolver | não | sim | não |
| Reabrir uma decisão de pessoa ou do sistema | não | sim | não |

- Uma decisão precisa de aprovação quando o lançamento passa de R$ 1.000,00 ou quando os valores não são iguais.
- Enquanto espera aprovação, a venda já fica presa à decisão e não aparece como candidata em outro caso.
- Devolver ou reabrir solta as vendas e coloca o lançamento de volta na fila.

## Como funciona por dentro

Base: Next.js 16 (App Router), React 19, TypeScript estrito, Tailwind CSS 4, Postgres no Neon com SQL explícito, Zod, Vitest, Playwright, pnpm e Node 22. Publicação na Vercel, com função e banco em São Paulo.

As páginas são componentes de servidor que leem o banco, com filtros no endereço. As mudanças são Server Actions, que validam a entrada e chamam os serviços de `lib/`. Os formulários funcionam sem JavaScript.

### O banco garante

- **Uma venda, um pagamento.** Lançamento e venda guardam, cada um, a única conciliação a que pertencem. Não há como ligar uma venda a duas.
- **Isolamento.** Row-Level Security em todas as tabelas: cada transação informa a área e o papel, e só enxerga aquela área.
- **Permissões.** As mesmas políticas dizem que papel pode inserir ou alterar o quê. A tela esconde o que não pode, o serviço responde com uma mensagem clara, e o banco recusa se os dois falharem.
- **Quatro olhos.** Quem decidiu não pode ser quem aprovou.
- **Histórico só cresce.** O papel usado pelo aplicativo não tem permissão de alterar nem de apagar eventos.

### Importação

1. Gera o exemplo pela semente, lê o OFX com o mesmo leitor que serviria a um arquivo real, roda o motor e grava tudo em uma transação.
2. Repetir não duplica: cada lançamento tem o identificador do banco (FITID), único na área, e a área guarda que já foi conciliada. Dois cliques resultam em um processamento.
3. Se algo falhar no meio, nada fica gravado.
4. O tempo de cada fase é medido e guardado com o resultado.

### Decisões ao mesmo tempo

A decisão trava o lançamento e depois as vendas, em ordem. Se o lançamento já não está na fila, ou se uma venda acabou de ser usada, nada é gravado, e a tela explica e mostra o estado atual.

### Dinheiro

Centavos inteiros em tudo. O leitor de OFX converte o texto sem passar por número com vírgula. A prova do resumo é uma soma feita no banco: extrato = resolvido + não é venda + esperando.

## Dados

| Tabela | Guarda |
|---|---|
| `workspaces` | área, semente, último uso, vencimento, resultado e tempos da importação |
| `entries` | lançamentos do extrato, com situação e conciliação |
| `sales` | vendas, com a conciliação que as pagou |
| `matches` | conciliações: regra ou decisão, diferença explicada, quem decidiu, quem aprovou |
| `reviews` | motivo e candidatas de cada caso da fila |
| `events` | histórico |

- A área pertence a quem tem o endereço dela, que é sorteado e não pode ser adivinhado. Um cookie lembra o visitante da sua área.
- A área vence em 24 horas. Uma área conciliada ocupa cerca de 4 MB, então há um limite de 80 abertas. Acima dele, a que está parada há mais tempo é apagada, desde que esteja sem uso há pelo menos 1 hora. Se não houver nenhuma assim, a tela pede para tentar mais tarde.
- Não há tarefa agendada: criar uma área apaga as vencidas.

## Limites e proteção

- O firewall da Vercel limita a criação de áreas a 10 por IP a cada 10 minutos.
- Processar é permitido uma vez por área.
- O CSV protege contra fórmulas: um texto que começa com `=`, `+`, `-` ou `@` recebe um apóstrofo.
- Entrada validada com Zod em todas as ações. Segredos só em variáveis de ambiente, com varredura no CI.

## Testes

- **Motor:** cada regra e cada motivo, com casos pequenos escritos à mão.
- **Acerto:** 30 sementes no ajuste equilibrado, com pelo menos 96% resolvidos sozinhos e no máximo 1 erro a cada 1.000. Nenhuma venda usada duas vezes, nenhum lançamento perdido e a soma sempre fechando, nos três ajustes.
- **Leitor de OFX:** ida e volta do exemplo, variações reais do formato e arquivos quebrados.
- **Banco:** isolamento entre áreas, tabela de permissões por papel, histórico que não pode ser alterado, dois cliques em conciliar, duas pessoas decidindo o mesmo caso, dois casos disputando a mesma venda e a prova dos valores depois de cada operação.
- **Navegador:** do início ao resultado nos dois idiomas, revisão só pelo teclado, aprovação pela gerente em outra aba, auditor sem botões de mudança, CSV e nenhuma falha no axe.

O CI roda tipos, lint, formatação, testes, build, varredura de segredos e a subida por Docker em cada pull request e em cada envio à `main`.

## Aparência

Papel zebrado de formulário contínuo, aquele verde e branco das impressoras matriciais, com as furações nas laterais: a zebra que ajuda o olho a seguir a linha é a própria identidade. Números em fonte de largura fixa. Um carimbo "CONFERE" marca o que foi resolvido. Tema claro único, para contrastar com um portfólio escuro.

## Caminhos considerados

| Caminho | Vantagem | Custo |
|---|---|---|
| **Motor puro em TypeScript (escolhido)** | Cada regra é testável sozinha, e o acerto pode ser medido em dezenas de sementes sem banco. | Os dados do mês precisam caber na memória, o que vale para dezenas de milhares de lançamentos. |
| Motor em SQL | Aguenta volumes maiores sem tirar os dados do banco. | Nomes parecidos e somas de vendas ficam difíceis de ler e de testar. |
| Modelo de linguagem decidindo as dúvidas | Entende descrições livres. | Custa por uso, varia entre execuções e não explica o motivo de forma verificável. |

## Pronto quando

- O site está no ar, e o caminho completo funciona nele: conciliar, revisar, aprovar e baixar o CSV.
- O tempo e o acerto medidos em produção estão no README, com data e método.
- Todos os testes passam no CI.
- O README, em inglês com versão em português, explica o problema, as decisões, os limites conhecidos e como rodar.
- O cartão do projeto está no portfólio, com imagens, nos dois idiomas.
