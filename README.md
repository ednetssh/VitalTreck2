# VitalTrack - Controle de Pressão Arterial

Aplicativo web e Android (APK) em português para acompanhar pressão arterial, peso, IMC, medicamentos e lembretes de saúde, com dicas e resumos inteligentes que funcionam sem nenhuma chave de API (e com Google Gemini opcional).

> **Aviso:** o VitalTrack é uma ferramenta de organização pessoal e não substitui orientação médica. Em caso de sintomas ou dúvidas sobre tratamento, procure um profissional de saúde.

## Telas do aplicativo

Capturas reais do app em modo demonstração, com dados de exemplo da Maria (118/76 na última medição, 73,4 kg e IMC 24,8).

![Visão geral do VitalTrack com as funções e as telas de painel de pressão, gráfico de tendência, peso e IMC e dicas da VitalIA](docs/imagens/vitaltrack-apresentacao.png)

![Quatro telas do app: painel de pressão, gráfico de tendência, peso e IMC e dicas da VitalIA](docs/imagens/vitaltrack-telas-celular.png)

- **Painel de pressão:** mostra a última medição com classificação automática, a média geral e o pulso médio. No exemplo, a última leitura está normal (118/76), a média do período ficou em 139/88 e o pulso médio em 79 BPM.
- **Gráfico de tendência:** a linha vermelha é a pressão sistólica e a azul é a diastólica. No exemplo, as duas caem ao longo dos dias.
- **Peso e IMC:** mostra o peso atual, quanto mudou desde o último registro, o IMC com faixa colorida e o histórico de peso.
- **Dicas da VitalIA:** cinco dicas personalizadas com base nos registros, nas categorias Alimentação, Exercícios, Sono, Estresse e Geral, geradas no próprio aparelho sem chave de API.

As imagens ficam na pasta [`docs/imagens/`](docs/imagens/) do repositório.

## Funcionalidades

- **Contas de usuário:** cadastro e login com senha protegida por hash e sessão com validade de 7 dias.
- **Pressão arterial:** registro de sistólica, diastólica, pulso e observações, com classificação automática, médias, gráfico de tendência e histórico.
- **Peso e IMC:** registro de peso e altura; o IMC é sempre calculado pelo app (no servidor ou no próprio aparelho, no modo Android).
- **Lembretes:** horários para medir a pressão e tomar medicamentos, com notificação do navegador quando o site está aberto.
- **VitalIA:** resumo das últimas medições e cinco dicas de saúde personalizadas. Funciona sem nenhuma chave de API: o app monta a análise com regras de saúde e os seus dados (no servidor ou no próprio aparelho, no modo Android). Se você configurar uma chave do Google Gemini, as respostas do site passam a ser geradas por ele.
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

## Aplicativo Android (APK)

O projeto gera um app Android de testes com **Capacitor** (`.github/workflows/android.yml`). Nesse modo o VitalTrack funciona **offline no próprio aparelho**: as contas, as medições, o peso, os medicamentos e os lembretes ficam salvos localmente, e a VitalIA usa a análise local, sem servidor e sem chave de API.

- **Baixar o APK:** https://github.com/ednetssh/VitalTreck2/releases/download/android-latest/vitaltrack-android.apk
- **Página da versão de testes:** https://github.com/ednetssh/VitalTreck2/releases/tag/android-latest
- **Como instalar:** baixe o arquivo no celular Android, abra-o e permita a instalação de apps de fontes desconhecidas quando o sistema pedir. É um APK de testes assinado com a chave de depuração do Android, não uma versão de loja.
- **Para gerar de novo:** faça um envio para o `main` ou rode o workflow **Android APK** manualmente na aba Actions. O APK fica disponível como artefato do workflow e é publicado na release `android-latest`.
- **Para compilar na sua máquina:** é preciso ter Java 21 e o Android SDK; depois rode `npm ci`, `npm run android:sync` e `./gradlew assembleDebug` dentro da pasta `android`.

O **iOS** ainda não é gerado: compilar para iPhone exige um Mac com Xcode e, para instalar em aparelhos de outras pessoas ou publicar na App Store, uma conta do Apple Developer Program. O mesmo projeto Capacitor pode receber a plataforma iOS (`npx cap add ios`) numa máquina assim.

## Limitações conhecidas e próximos passos

- Os lembretes só disparam com a aba do site aberta e com permissão de notificação liberada; no app Android offline os avisos com o aplicativo fechado ainda não foram implementados. Para avisos no celular com o app fechado, o próximo passo é usar notificações locais ou enviar avisos por WhatsApp/e-mail.
- Não há confirmação por e-mail nem recuperação de senha.
- No modo Android offline não há sincronização entre aparelhos nem cópia de segurança automática: quem perder o celular ou limpar os dados do app perde os registros. O site com servidor continua tendo banco SQLite no servidor.
- No modo local, as dicas não são geradas por um modelo de linguagem: seguem regras gerais de saúde e os seus registros. Para respostas mais variadas e personalizadas, ative o Google Gemini com uma chave (somente no modo site/servidor).
- A VitalIA pode errar e é apenas informativa; o app reforça o aviso de não substituir um médico.

## Testes e compilação automática

Cada envio para o branch `main` dispara dois fluxos no GitHub Actions:

- **CI** (`.github/workflows/ci.yml`): instala as dependências com `npm ci` no Node.js 22, confere os tipos com `npm run lint`, compila a interface com `npm run build`, confirma que o servidor se recusa a iniciar em produção sem `JWT_SECRET` e roda `npm test`.
- **Android APK** (`.github/workflows/android.yml`): instala as dependências no Node.js 24, confere os tipos, compila a interface no modo celular offline (`npm run build:mobile`), sincroniza o projeto Android e compila o APK de testes com Java 21. O arquivo é salvo como artefato do workflow e publicado na release `android-latest`.

O `npm test` roda duas suítes: `tests/smoke.mjs`, que sobe o servidor com um banco temporário e testa cadastro, login, validações, cálculo do IMC, isolamento entre usuários, bloqueio de token forjado e a análise local da VitalIA sem chave (resumo, média, tendência, dicas e leitura em faixa de crise); e `tests/mobile-local.ts`, que testa o modo celular offline sem precisar de Android (cadastro, login, validações, IMC, isolamento entre contas, persistência dos dados e VitalIA local).

Para rodar os testes na sua máquina: `npm run build` e depois `npm test`.

## Estrutura do projeto

```text
server.ts              Servidor Express, API, banco SQLite, autenticação e IA
localAi.ts             Resumo e dicas do modo local, gerados sem chave de API
src/App.tsx            Interface principal (abas, formulários e gráficos)
src/services/api.ts    Comunicação com o servidor, controle da sessão e escolha do modo
src/services/mobileApi.ts  Modo celular offline: dados e contas no próprio aparelho
src/types.ts           Tipos compartilhados
src/utils.ts           Classificação da pressão e formatação
src/index.css          Estilos e tema
capacitor.config.ts    Configuração do app Android (Capacitor)
android/               Projeto Android gerado pelo Capacitor
docs/imagens/          Capturas reais das telas usadas no README
tests/smoke.mjs        Testes automáticos da API e do servidor
tests/mobile-local.ts  Testes automáticos do modo celular offline
.github/workflows/     Compilação, testes e APK automáticos no GitHub Actions
index.html             Página base
vite.config.ts         Configuração do Vite
.env.example           Modelo de configuração
```
