# Maestro RAG

Assistente de perguntas e respostas sobre teoria musical. Ele indexa PDFs da pasta `kb/` e responde com base nos trechos mais relevantes, citando arquivo e página de origem. Funciona pelo terminal e por uma interface web.

## Como funciona

1. **Indexação**: os PDFs de `kb/` são lidos página por página e divididos em chunks. Cada chunk vira um embedding (Amazon Titan Text Embeddings V2, via AWS Bedrock) e é salvo no LanceDB.
2. **Atualização incremental**: a cada inicialização, o hash (SHA-256) de cada PDF é comparado com o índice. Só os PDFs novos ou alterados são reindexados, e os removidos são apagados. O índice é recriado por completo se o modelo de embedding mudar ou se você pedir.
3. **Busca**: a pergunta vira um embedding e os `TOP_K` chunks mais próximos (distância de cosseno) são recuperados.
4. **Resposta**: os chunks entram como contexto num modelo de chat do Bedrock (Claude Sonnet 4.5 por padrão), que responde só com base neles e cita as fontes no formato `(arquivo, p. N)`. Se não houver informação suficiente, o agente diz que não encontrou na base.
5. **Memória de conversa**: o histórico fica em memória, por sessão. Perguntas de seguimento ("e no modo menor?") são reescritas como perguntas independentes antes da busca.

## Requisitos

- Node.js 20 ou superior
- Conta AWS com acesso aos modelos do Bedrock usados (chat e embedding) na região configurada
- Credenciais AWS na cadeia padrão do SDK (variáveis de ambiente, `~/.aws/credentials`, SSO etc.)

## Instalação

```bash
npm install
```

Coloque os PDFs na pasta `kb/` (subpastas também são lidas). Crie um arquivo `.env` na raiz, se quiser mudar algum padrão (veja a seção de configuração).

## Uso

```bash
npm run dev
```

Na inicialização, a aplicação atualiza o índice, abre a interface web em `http://localhost:3001` e inicia o chat no terminal.

Comandos do terminal:

| Comando | Efeito |
| --- | --- |
| `limpar` ou `nova` | Reinicia a conversa |
| `sair`, `exit` ou Ctrl+D | Encerra a aplicação |

Para forçar a reindexação completa:

```bash
npm run dev -- --reindex
# ou
REINDEX=true npm run dev
```

Build e execução em produção:

```bash
npm run build
npm start
```

Verificação de tipos: `npm run typecheck`.

## Configuração

Todas as variáveis são opcionais.

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `AWS_REGION` | `us-east-1` | Região do Bedrock |
| `BEDROCK_MODEL_ID` | `us.anthropic.claude-sonnet-4-5-20250929-v1:0` | Modelo de chat |
| `BEDROCK_EMBEDDING_MODEL_ID` | `amazon.titan-embed-text-v2:0` | Modelo de embedding |
| `KB_DIR` | `kb` | Pasta com os PDFs |
| `LANCEDB_PATH` | `ex_lancedb` | Pasta do banco vetorial |
| `LANCEDB_TABLE` | `teoria_musical` | Nome da tabela |
| `CHUNK_SIZE` | `1200` | Tamanho dos chunks, em caracteres |
| `CHUNK_OVERLAP` | `200` | Sobreposição entre chunks (menor que `CHUNK_SIZE`) |
| `TOP_K` | `4` | Quantidade de chunks recuperados por pergunta |
| `PORT` | `3001` | Porta da interface web |
| `HISTORY_MAX_TURNS` | `6` | Trocas de pergunta e resposta mantidas por sessão |
| `HISTORY_TTL_MINUTES` | `60` | Minutos sem uso até a sessão ser apagada |
| `REINDEX` | `false` | `true` força a reindexação completa |

## API HTTP

`POST /api/chat`

```json
{ "question": "O que é uma escala maior?", "sessionId": "opcional" }
```

Resposta:

```json
{
  "answer": "...",
  "sources": [{ "source": "file.pdf", "page": 12, "distance": 0.31 }],
  "sessionId": "..."
}
```

Sem `sessionId`, uma conversa nova é criada. Reenvie o `sessionId` recebido para manter o histórico.

`POST /api/chat/reset`

```json
{ "sessionId": "..." }
```

Apaga o histórico da sessão e responde `{ "ok": true }`.

## Estrutura

```
src/
  index.ts          Ponto de entrada e montagem das dependências
  config/           Leitura e validação das variáveis de ambiente
  infra/            Clientes do Bedrock e do LanceDB
  services/         Indexação, busca, RAG, histórico e leitura de PDF
  prompts/          Prompts do agente
  http/             Servidor e rotas
  cli/              Chat no terminal
  lib/              Logger
public/index.html   Interface web
kb/                 PDFs da base de conhecimento
ex_lancedb/         Índice vetorial (gerado, fora do Git)
```

## Limitações

- PDFs escaneados (só imagem) não têm texto extraível e não são indexados.
- O histórico de conversa fica em memória e some quando o processo reinicia.
- O prompt e o nome da tabela são específicos de teoria musical.
