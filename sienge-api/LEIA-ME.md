# Resumo do dia pelo Sienge

**Em teste: confira com o Sienge.** O programa ainda não foi validado com um acesso real nem testado no Windows.

Todo dia, uma página com o que precisa de atenção no Sienge:

- pedidos com entrega atrasada;
- pedidos, medições e solicitações esperando autorização;
- contas que vencem nos próximos dias e contas vencidas.

O programa só consulta. Ele não grava, não autoriza e não apaga nada no Sienge.

## Ver um exemplo

Instale o [Python](https://www.python.org/downloads/) e, na pasta `sienge-api`, rode:

```
python resumo_diario.py --demo
```

## Usar com o seu Sienge

Precisa do Sienge em nuvem e de um administrador, porque só ele cria o usuário de API.

1. O administrador ativa o [pacote de API gratuito](https://ajuda.sienge.com.br/support/solutions/articles/153000200927), se a empresa ainda não tiver um pacote. São 100 consultas por dia. O resumo costuma usar cerca de 10, e mais algumas nos primeiros dias, para buscar o nome dos fornecedores.
2. O administrador [cria um usuário de API](https://ajuda.sienge.com.br/support/solutions/articles/153000200929) e [libera só estes recursos](https://ajuda.sienge.com.br/support/solutions/articles/153000200930):

   | Recurso | O que liberar |
   | --- | --- |
   | Pedidos de Compra | `GET /purchase-orders` |
   | Medições de Contratos de Suprimentos | `GET /supply-contracts/measurements/all` |
   | Solicitações de Compra | `GET /purchase-requests/all/items` |
   | Bulk-data Parcelas a Pagar | `GET /outcome` |
   | Credores | `GET /creditors/{creditorId}` |
   | Empreendimentos (Obras) | `GET /enterprises` |

   Para o resumo mostrar só algumas obras, vincule o usuário de API a um usuário do Sienge que só veja essas obras. O mesmo artigo explica como.
3. Copie `config.exemplo.ini` com o nome `config.ini` e preencha o subdomínio, o usuário e a senha.
4. Rode `python resumo_diario.py`. O resumo abre no navegador e fica em `resumo-sienge.html`.

Se um recurso não estiver liberado, o resumo mostra o resto e diz o que falta.

**Cuidado:** a senha fica escrita no `config.ini`, e o resumo tem valores e nomes da sua empresa. Deixe a pasta num lugar que só você acessa e não envie esses arquivos para ninguém.

## Rodar sozinho todo dia

No Windows, abra o Prompt de Comando e troque o caminho pelo da sua pasta:

```
schtasks /Create /TN "Resumo do Sienge" /SC WEEKLY /D MON,TUE,WED,THU,FRI /ST 07:30 /TR "python \"C:\caminho\sienge-api\resumo_diario.py\""
```

O computador precisa estar ligado e com a sua sessão aberta nesse horário.

## O que conferir

- Pedido atrasado é o que o próprio Sienge marca como entrega em atraso.
- Pedido com um item cancelado aparece como "Com item cancelado", porque os outros itens podem estar pendentes. Confira no Sienge.
- As contas mostram o saldo da parcela, sem correção. Previsões lançadas no contas a pagar também entram. A coluna Documento mostra o tipo.
- Pedidos, medições e solicitações com mais de 180 dias, ou com cadastro incompleto, ficam de fora. Mude em `periodo`, no `config.ini`.

# Conferir as medições antes de lançar

**Em teste: confira com o Sienge.** Também ainda não foi validado com um acesso real.

Você preenche uma planilha só com a quantidade medida no mês. O programa busca cada contrato no Sienge e mostra quanto já foi medido, quanto vai faltar e o valor de cada medição. Ele avisa quando:

- a quantidade passa do contrato;
- já existe uma medição com a mesma data, ou uma mais nova;
- a data é anterior a hoje, o que o Sienge [pode recusar](https://ajuda.sienge.com.br/support/solutions/articles/153000199318) conforme o parâmetro 249;
- o contrato está encerrado, sem autorização ou com cadastro incompleto;
- há medições anteriores ainda não finalizadas.

Em obra com apropriação no nível da obra, o Sienge não informa ao programa quanto já foi medido. Nesse caso, o saldo não é conferido: aparece um aviso, e você confere na tela do Sienge.

Ele não grava nada. Depois de conferir, lance as medições pela tela do Sienge.

Para ver um exemplo com dados inventados: `python conferir_medicoes.py demo`

Para usar com o seu Sienge, prepare o usuário de API e o `config.ini` como no resumo do dia, e peça ao administrador para liberar também:

| Recurso | O que liberar |
| --- | --- |
| Contratos de Suprimentos | `GET /supply-contracts/all`, `GET /supply-contracts/buildings` e `GET /supply-contracts/items` |
| Medições de Contratos de Suprimentos | `GET /supply-contracts/measurements/all` |

1. Rode `python conferir_medicoes.py planilha --obra 100`, com o código da obra. Para escolher contratos, acrescente `--contrato CT/45`.
2. Abra a planilha no Excel. Preencha **Medido agora** nos itens medidos e, em uma linha de cada contrato, **Data da medição** e **Vencimento**. Use vírgula para decimal e salve como CSV.
3. Rode `python conferir_medicoes.py conferir medicoes-obra-100-2027-01-31.csv`, com o nome da sua planilha. A conferência abre no navegador.

A planilha gasta pelo menos 2 consultas por contrato, e a conferência também. O valor não inclui impostos, retenções e descontos. A planilha e a conferência têm dados da sua empresa: não envie para ninguém de fora.

Programa independente, sem vínculo com o Sienge. Foi feito com a [documentação pública das APIs](https://api.sienge.com.br/v1/docs/).
