# Roboplan Engenharia

Páginas simples para o dia a dia da obra e do escritório. Abrem no navegador, sem instalar nada e sem cadastro.

## Como usar

**Pelo link, no computador ou no celular:** https://roboplan-engenharia.github.io/engenharia/

**Sem internet:** clique em **Code** e depois em **Download ZIP**, extraia o arquivo numa pasta e abra o `index.html` com dois cliques.

O que você digita fica no seu aparelho.

| Página | Para que serve |
| --- | --- |
| [Preencher o diário de obra](paginas/diario-de-obra.html) | Tempo, equipe, serviços e ocorrências, prontos para o grupo ou em PDF. |
| [Fazer a medição do empreiteiro](paginas/medicao-de-empreiteiro.html) | Valor a pagar, retenção e saldo do contrato. |
| [Ver se o serviço termina no prazo](paginas/ritmo-do-servico.html) | Ritmo atual, ritmo necessário e data prevista. |
| [Calcular o volume de concreto](paginas/volume-de-concreto.html) | Volume com perda e número de caminhões. |
| [Calcular caixas de piso e revestimento](paginas/piso-e-revestimento.html) | Quantas caixas comprar, com sobra para recortes. |
| [Escrever a ata de reunião](paginas/ata-de-reuniao.html) | Decisões e pendências com responsável e prazo. |

Confira os resultados antes de usar em contrato, compra ou concretagem.

Veja também os códigos de uso geral no repositório [dia-a-dia](https://github.com/Roboplan-engenharia/dia-a-dia).

## Para quem programa

As contas ficam em `comum/calculos.js`, separadas da tela. Para rodar os testes, use `node --test testes/calculos.test.js`.

## Licença

Você pode usar, copiar, mudar e distribuir estes códigos de graça, desde que mantenha o aviso da [licença MIT](LICENSE).

As fontes Gabarito e Atkinson Hyperlegible Next seguem a licença OFL, que está em `comum/marca`. O nome e o logo da Roboplan não entram na licença MIT.
