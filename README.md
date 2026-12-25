# PDV Janaina

PDV de celular para venda itinerante em fazendas. Vende, controla fiado e estoque sem internet e sincroniza com o Postgres quando há sinal.

Next.js 16, shadcn/ui, Tailwind 4, Postgres com Drizzle, Dexie (IndexedDB) no aparelho.

## Rodar

```bash
cp .env.exemplo .env      # preencha APP_SENHA e SESSION_SECRET
docker compose up -d
pnpm install
pnpm dev
```

As migrações rodam sozinhas quando o servidor sobe. O modo offline só existe no build de produção: `pnpm build && pnpm start`.

| Comando | O que faz |
| --- | --- |
| `pnpm test` | Testes. Com `TEST_DATABASE_URL`, inclui os do Postgres (o banco indicado é apagado) |
| `pnpm tipos` | Checagem de tipos |
| `pnpm db:gerar` | Gera a migração depois de mudar `src/server/schema.ts` |

## Publicar no Dokploy

1. Crie um Postgres e um Application apontando para este repositório, com build por Dockerfile.
2. Defina `DATABASE_URL`, `APP_SENHA` e `SESSION_SECRET`.
3. Aponte o domínio para a porta 3000, **com HTTPS**. Sem HTTPS não há modo offline nem login.
4. No celular, abra o site, entre com a senha e use "Adicionar à tela inicial". Instalado, o sistema não apaga os dados locais por falta de uso.

O banco não tem backup próprio: agende um no Dokploy.

## Como funciona

- **O celular é a fonte das telas.** Tudo lê e grava no IndexedDB (`src/lib/db-local.ts`). Cada gravação entra na fila `pendentes`.
- **Sincronização** (`src/lib/sync.ts`, `src/server/sincronizar.ts`): `POST /api/sync` envia a fila e recebe o que mudou depois do `cursor`. Entre duas versões da mesma linha vale a de `atualizadoEm` maior, nos dois lados. Reenviar não duplica.
- **Estoque e fiado são somas**, nunca um número gravado: estoque é a soma de `movimentos`; fiado é vendas menos pagamentos. Por isso dois aparelhos não se sobrescrevem.
- **Fotos** ficam na tabela `imagens` do Postgres, então entram no mesmo backup. O aparelho as reduz para JPEG de até 800 px, guarda uma cópia para uso offline e envia por `/api/imagens/:id` depois dos dados.
- **Configurações** (nome, logo, Pix, prazo do fiado, formas aceitas) são uma linha só em `configuracoes`, sincronizada como as outras tabelas. A senha não fica nelas: é a variável `APP_SENHA`.
- **Pix** (`src/lib/pix.ts`) é um código estático montado no aparelho, sem integração com banco. O pagamento não dá baixa sozinho no fiado.
- **Parcelas** ficam em `vendas.parcelas`; sem elas vale `vendas.vencimento`. O que cada parcela ainda deve é calculado em `contaDoCliente`, nunca gravado.
- **Lembretes**: `src/server/avisos.ts` confere a cada 5 minutos quais aparelhos já passaram da hora escolhida e manda uma notificação por dia (Web Push). As chaves são criadas sozinhas e guardadas na tabela `segredos`. O servidor precisa alcançar a internet e ficar ligado.
- **Encomendas** guardam os itens em JSON e não mexem no estoque. A entrega passa pela tela do pedido e `registrarVenda` fecha a encomenda na mesma transação da venda.
- **Página pública** (`/loja`): desligada até ativar nas Configurações. `POST /api/loja/pedidos` recalcula os preços no servidor e limita envios por endereço. O pedido vira linha em `pedidos` e só o app o transforma em venda ou encomenda.
- **Nada é apagado.** Venda é cancelada, recebimento é anulado, produto e cliente são desativados.
- **Dinheiro em centavos, quantidade em milésimos**, sempre inteiros.
- **Uma página só.** A tela fica no endereço (`/?tela=clientes`), então o service worker guarda um HTML e nenhuma navegação depende da rede.

Para mudar um campo: `src/lib/dominio.ts` (validação), `src/server/schema.ts` (Postgres) e `pnpm db:gerar`.

## Limites conhecidos

- Não emite nota fiscal; o recibo não tem valor fiscal.
- O número da venda é gerado no aparelho. Com dois celulares offline ao mesmo tempo, pode repetir; o identificador real é o `id`.
