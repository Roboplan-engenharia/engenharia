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

Programa independente, sem vínculo com o Sienge. Foi feito com a [documentação pública das APIs](https://api.sienge.com.br/v1/docs/).
