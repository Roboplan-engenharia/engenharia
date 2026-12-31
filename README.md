# Roboplan Engenharia

Páginas simples para o dia a dia da obra e do escritório. Abrem no navegador, sem instalar nada e sem cadastro.

## Como usar

**Pelo link, no computador ou no celular:** https://roboplan-engenharia.github.io/engenharia/

**Sem internet:** clique em **Code** e depois em **Download ZIP**, extraia o arquivo numa pasta e abra o `index.html` com dois cliques.

O que você digita fica no seu aparelho.

| Página | Para que serve |
| --- | --- |
| [Preencher o diário de obra](paginas/diario-de-obra.html) | Tempo, equipe, serviços e ocorrências, prontos para o grupo ou em PDF. |
| [Fazer a medição do empreiteiro](paginas/medicao-de-empreiteiro.html) | Valor a pagar e saldo, com PDF para assinar. Guarda o contrato para o mês seguinte. |
| [Ver se o serviço termina no prazo](paginas/ritmo-do-servico.html) | Ritmo atual, ritmo necessário e data prevista. |
| [Calcular o volume de concreto](paginas/volume-de-concreto.html) | Volume com perda e número de caminhões. |
| [Calcular caixas de piso e revestimento](paginas/piso-e-revestimento.html) | Quantas caixas comprar, com sobra para recortes. |
| [Escrever a ata de reunião](paginas/ata-de-reuniao.html) | Decisões e pendências com responsável e prazo. |

### Para quem usa o Sienge

Exporte o relatório do Sienge em Excel ou CSV e abra na página. Não precisa de senha nem de API, e o arquivo não sai do seu aparelho.

| Automação | Para que serve |
| --- | --- |
| [Cobrar entregas de material](paginas/sienge-cobrar-entregas.html) | Entregas atrasadas e próximas, com a mensagem pronta para cada fornecedor. |
| [Ver as contas a pagar da semana](paginas/sienge-contas-a-pagar.html) | Total por dia, credor e obra, com o que já venceu. |
| [Ver o que mudou entre dois relatórios](paginas/sienge-comparar-relatorios.html) | O que entrou, o que saiu e o que mudou de valor ou data. |
| [Receber um resumo do Sienge todo dia](sienge-api/LEIA-ME.md) | Programa em Python que usa a API do Sienge, só para consulta. |
| [Conferir as medições antes de lançar](sienge-api/LEIA-ME.md#conferir-as-medições-antes-de-lançar) | Compara a sua planilha com o saldo de cada contrato no Sienge. Não grava nada. |

A pasta `exemplos-sienge` tem relatórios inventados para testar. Projeto independente, sem vínculo com o Sienge.

Confira os resultados antes de usar em contrato, compra ou concretagem.

Veja também os códigos de uso geral no repositório [dia-a-dia](https://github.com/Roboplan-engenharia/dia-a-dia).

## Para quem programa

As contas ficam em `comum/calculos.js`, `comum/medicao.js`, `comum/inicio.js` e `comum/sienge.js`, separadas da tela. Para rodar os testes, use `node --test testes/calculos.test.js testes/medicao.test.js testes/inicio.test.js testes/sienge.test.js`, `python testes/test_sienge_api.py` e `python testes/test_conferir_medicoes.py`.

## Licença

Você pode usar, copiar, mudar e distribuir estes códigos de graça, desde que mantenha o aviso da [licença MIT](LICENSE).

As fontes Gabarito, Atkinson Hyperlegible Next e Libre Caslon Condensed seguem a licença OFL, que está em `comum/marca`. O nome e o logo da Roboplan não entram na licença MIT.
