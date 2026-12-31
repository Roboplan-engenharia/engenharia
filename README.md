# Roboplan Engenharia

Páginas simples para o dia a dia da obra e do escritório. Abrem no navegador, sem instalar nada e sem cadastro.

## Como usar

1. Nesta página do GitHub, clique em **Code** e depois em **Download ZIP**.
2. Extraia o arquivo ZIP numa pasta.
3. Abra o arquivo `index.html` com dois cliques.

As páginas funcionam sem internet. O que você digita fica no seu aparelho.

| Página | Para que serve |
| --- | --- |
| [Preencher o diário de obra](paginas/diario-de-obra.html) | Tempo, equipe, serviços e ocorrências, prontos para o grupo ou em PDF. |
| [Fazer a medição do empreiteiro](paginas/medicao-de-empreiteiro.html) | Valor a pagar, retenção e saldo do contrato. |
| [Ver se o serviço termina no prazo](paginas/ritmo-do-servico.html) | Ritmo atual, ritmo necessário e data prevista. |
| [Calcular o volume de concreto](paginas/volume-de-concreto.html) | Volume com perda e número de caminhões. |
| [Calcular caixas de piso e revestimento](paginas/piso-e-revestimento.html) | Quantas caixas comprar, com sobra para recortes. |
| [Escrever a ata de reunião](paginas/ata-de-reuniao.html) | Decisões e pendências com responsável e prazo. |

Confira os resultados antes de usar em contrato, compra ou concretagem.

## Para quem programa

As contas ficam em `comum/calculos.js`, separadas da tela. Para rodar os testes, use `node --test testes/calculos.test.js`.

## Licença

Você pode usar, copiar, mudar e distribuir estes códigos de graça, desde que mantenha o aviso da [licença MIT](LICENSE).
