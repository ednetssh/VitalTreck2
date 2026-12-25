# VitalTrack - Controle de Pressão Arterial

Aplicativo web em português para acompanhar pressão arterial, peso, IMC, medicamentos e lembretes de saúde, com dicas e resumos inteligentes que funcionam sem nenhuma chave de API (e com Google Gemini opcional).

> **Aviso:** o VitalTrack é uma ferramenta de organização pessoal e não substitui orientação médica. Em caso de sintomas ou dúvidas sobre tratamento, procure um profissional de saúde.

## Funcionalidades

- **Contas de usuário:** cadastro e login com senha protegida por hash e sessão com validade de 7 dias.
- **Pressão arterial:** registro de sistólica, diastólica, pulso e observações, com classificação automática, médias, gráfico de tendência e histórico.
- **Peso e IMC:** registro de peso e altura; o IMC é sempre calculado no servidor.
- **Lembretes:** horários para medir a pressão e tomar medicamentos, com notificação do navegador quando o site está aberto.
- **VitalIA:** resumo das últimas medições e cinco dicas de saúde personalizadas. Funciona sem nenhuma chave de API: o próprio servidor monta a análise com regras de saúde e os seus dados. Se você configurar uma chave do Google Gemini, as respostas passam a ser geradas por ele.
- **Tema claro e escuro**, layout adaptado para celular.

## Tecnologias

- **Interface (front-end):** React 19, Vite, Tailwind CSS, Recharts, Motion e Lucide.
- **Servidor (back-end):** Node.js com Express, TypeScript e SQLite (better-sqlite3).
- **Autenticação:** tokens JWT assinados com segredo do servidor e senhas com bcrypt.
- **VitalIA:** análise local com regras de saúde (padrão, sem chave) e Google Gemini como opção, pelo SDK oficial `@google/genai`, usado somente no servidor.

```text
Navegador (React)
   │  login + dados de saúde
   ▼
server.ts (Express) ──────► SQLite (vitaltrack.db)
   │
   ├─► Análise local da VitalIA (padrão, sem chave, roda no próprio servidor)
   └─► Google Gemini (opcional, chamado só pelo servidor, com a chave guardada)
```

## Como rodar na sua máquina

**Pré-requisitos:** Node.js 20 ou mais novo e npm.

1. Entre na pasta do projeto e instale as dependências:
   ```bash
   npm install
   ```
2. Crie o arquivo de configuração a partir do exemplo:
   ```bash
   cp .env.example .env
   ```
   No Windows PowerShell: `Copy-Item .env.example .env`.
3. Gere um segredo para o login:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
   Cole o resultado em `JWT_SECRET` no `.env`.
4. (Opcional) A VitalIA já funciona sem nenhuma chave, com a análise local. Se quiser respostas geradas pelo Google Gemini, cole sua chave em `GEMINI_API_KEY`. Você consegue uma em https://aistudio.google.com/apikey. Se a chave falhar, o app volta sozinho para a análise local.
5. Inicie o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```
6. Abra http://localhost:3000 no navegador.

## Como publicar (produção)

1. Gere a versão otimizada da interface:
   ```bash
   npm run build
   ```
2. Defina `NODE_ENV=production` e as variáveis do `.env` (`JWT_SECRET` e, se quiser o Gemini, `GEMINI_API_KEY`). Em produção o servidor se recusa a iniciar sem um `JWT_SECRET` forte.
3. Inicie com `npm start`.

Em Linux/macOS: `NODE_ENV=production npm start`. No Windows PowerShell: `$env:NODE_ENV="production"; npm start`.

### Variáveis de ambiente

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `JWT_SECRET` | Sim em produção | Segredo que assina os logins. Mínimo de 32 caracteres. Sem ele em produção, o servidor não sobe. Em desenvolvimento, um segredo temporário é gerado a cada reinício. |
| `GEMINI_API_KEY` | Não | Chave da API do Google Gemini, só necessária se você quiser respostas geradas pelo Gemini. Fica apenas no servidor, nunca é enviada ao navegador. Sem ela, a VitalIA usa a análise local, que não precisa de chave nem de internet. |
| `GEMINI_MODEL` | Não | Modelo do Gemini usado quando há chave. Padrão: `gemini-3.8-flash` (estável). |
| `PORT` | Não | Porta do servidor. Padrão: `3000`. |
| `HOST` | Não | Endereço de escuta. Padrão: `0.0.0.0` (aceita conexões da rede local). Use `127.0.0.1` para restringir a este computador. |
| `DATABASE_PATH` | Não | Caminho do arquivo SQLite. Padrão: `vitaltrack.db` na pasta do projeto. |

## API

Todas as rotas de dados exigem o cabeçalho `Authorization: Bearer <token>` e só enxergam os registros do usuário logado.

| Método | Rota | Para que serve |
| --- | --- | --- |
| POST | `/api/register` | Criar conta (nome, e-mail e senha com mínimo de 8 caracteres). |
| POST | `/api/login` | Entrar e receber o token. |
| GET / POST | `/api/readings` | Listar ou salvar medições de pressão. |
| DELETE | `/api/readings/:id` | Excluir uma medição. |
| GET / POST | `/api/medications` | Listar ou salvar medicamentos. |
| PUT / DELETE | `/api/medications/:id` | Atualizar (inclusive marcar como tomado) ou excluir. |
| GET / POST | `/api/bp-reminders` | Listar ou salvar lembretes de medição. |
| PUT / DELETE | `/api/bp-reminders/:id` | Atualizar ou excluir lembretes. |
| GET / POST | `/api/weight` | Listar ou salvar registros de peso e IMC. |
| DELETE | `/api/weight/:id` | Excluir um registro de peso. |
| POST | `/api/ai/insight` | Gerar resumo das últimas 10 medições (análise local; usa o Gemini se houver chave). |
| POST | `/api/ai/tips` | Gerar 5 dicas de saúde personalizadas (análise local; usa o Gemini se houver chave). |

## Segurança e privacidade

- **IA sem chave por padrão:** a VitalIA funciona no modo local, que não usa nenhuma chave nem envia dados de saúde para fora. Se o Google Gemini for ativado, a chave fica só no servidor e nunca vai para o navegador; se a chamada falhar, o app volta para a análise local.
- **Login com validade:** os tokens expiram em 7 dias e as senhas são guardadas apenas como hash.
- **Validação no servidor:** pressão, pulso, peso, altura, horários e textos são conferidos antes de salvar, com limites plausíveis.
- **Dados separados por conta:** cada usuário só acessa, altera ou exclui os próprios registros.
- **Sessão limpa ao sair:** ao clicar em sair, todas as listas carregadas na tela são apagadas.
- **Dados de saúde:** o banco `vitaltrack.db` guarda informações sensíveis sem criptografia. Proteja o arquivo e faça cópias de segurança com cuidado. Para uso com pacientes reais, avalie as exigências da LGPD.
- **Senhas de exemplo:** nunca envie o arquivo `.env` para o GitHub; ele já está no `.gitignore`.

## Limitações conhecidas e próximos passos

- Os lembretes só disparam com a aba do site aberta e com permissão de notificação liberada. Para avisos no celular com o site fechado, o próximo passo é transformar o app em PWA com service worker ou enviar avisos por WhatsApp/e-mail.
- Não há confirmação por e-mail nem recuperação de senha.
- Não há testes automatizados nem rotina de cópia de segurança do banco.
- No modo local, as dicas não são geradas por um modelo de linguagem: seguem regras gerais de saúde e os seus registros. Para respostas mais variadas e personalizadas, ative o Google Gemini com uma chave.
- A VitalIA pode errar e é apenas informativa; o app reforça o aviso de não substituir um médico.

## Testes e compilação automática

Cada envio para o branch `main` dispara o fluxo **CI** no GitHub Actions (`.github/workflows/ci.yml`), que:

1. Instala as dependências com `npm ci` no Node.js 22.
2. Confere os tipos com `npm run lint`.
3. Compila a interface com `npm run build`.
4. Confirma que o servidor se recusa a iniciar em produção sem `JWT_SECRET`.
5. Roda `npm test`, que sobe o servidor com um banco temporário e testa cadastro, login, validações, cálculo do IMC, isolamento entre usuários, bloqueio de token forjado e a análise local da VitalIA sem chave (resumo, média, tendência, dicas e leitura em faixa de crise).

Para rodar os testes na sua máquina: `npm run build` e depois `npm test`.

## Estrutura do projeto

```text
server.ts              Servidor Express, API, banco SQLite, autenticação e IA
localAi.ts             Resumo e dicas do modo local, gerados sem chave de API
src/App.tsx            Interface principal (abas, formulários e gráficos)
src/services/api.ts    Comunicação com o servidor e controle da sessão
src/types.ts           Tipos compartilhados
src/utils.ts           Classificação da pressão e formatação
src/index.css          Estilos e tema
tests/smoke.mjs        Testes automáticos da API e do servidor
.github/workflows/     Compilação e testes automáticos no GitHub Actions
index.html             Página base
vite.config.ts         Configuração do Vite
.env.example           Modelo de configuração
```
