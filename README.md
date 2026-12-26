# Google Drive Migrator: Meu Drive para Drives Compartilhados

Automação em **Google Apps Script + Google Sheets** para migrar estruturas completas de pastas do **Meu Drive** (incluindo contas `@gmail` externas) para **Drives Compartilhados** do Google Workspace, mantendo:

- A mesma árvore de pastas e subpastas;
- As mesmas URLs, IDs e histórico de versões/comentários para todos os arquivos de propriedade da conta de origem (`moveTo` server-side, sem download/upload);
- Criação automática de **atalhos** e registro em log para arquivos de terceiros, evitando que a migração trave por erro de permissão;
- Controle de fila em planilha com parada preventiva (4m30s) e retomada automática via acionadores (triggers).

---

## Pré-requisitos

1. No **Google Workspace Admin Console**, libere temporariamente a adição de usuários externos em Drives Compartilhados (caso a origem seja uma conta `@gmail` ou de outro domínio).
2. Adicione a conta de origem (dona dos arquivos) como **Gerente de conteúdo** ou **Administrador** no Drive Compartilhado de destino.
3. Crie dentro do Drive Compartilhado as pastas raiz que receberão cada pasta de origem.

---

## 1. Como mapear a planilha

Crie uma nova planilha no Google Sheets e renomeie a primeira aba/página exatamente para **`Migracao`** (sem acento e sem cedilha).

Configure os cabeçalhos na **Linha 1**:

| A | B | C | D | E | F | G |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Nome da Pasta** | **ID Origem (Gmail)** | **ID Destino (Shared Drive)** | **Status** | **Movidos** | **Atalhos** | **Erros** |

- Preencha apenas as colunas **A, B e C** com o nome de referência e os IDs das pastas (o trecho após `/folders/` na URL do Google Drive).
- Deixe as colunas **D, E, F e G** em branco; o script atualiza tudo automaticamente.
- A aba **`Logs_Terceiros`** é criada sozinha na primeira execução.

---

## 2. Como configurar o script

1. Na planilha, acesse **Extensões > Apps Script**.
2. Apague o código inicial e cole todo o conteúdo do arquivo [`Code.gs`](./Code.gs).
3. Salve o projeto (`Ctrl + S`).
4. Clique em **Executar** na função `executarFilaDeMigracao` e conceda as permissões solicitadas.

---

## 3. Como automatizar com acionador (Trigger)

Como o Google Apps Script tem limite de 6 minutos por execução, o script pausa sozinho aos 4m30s e salva o progresso na planilha. Para rodar continuamente sem precisar clicar:

1. No menu lateral esquerdo do Apps Script, clique em **Acionadores** (ícone de relógio).
2. Clique em **+ Adicionar acionador**.
3. Configure:
   - **Função:** `executarFilaDeMigracao`
   - **Origem do evento:** `Baseado no tempo`
   - **Tipo de acionador:** `Temporizador por minutos`
   - **Intervalo:** `A cada 10 minutos`
4. Salve.

O processo roda 100% na nuvem do Google (mesmo com seu computador desligado). Quando todas as linhas da aba **`Migracao`** estiverem marcadas como `CONCLUÍDO`, exclua o acionador no menu do relógio.

---

## 4. Tratamento de arquivos de terceiros

Todos os arquivos que não pertencem à conta executora não podem ser movidos diretamente para um Drive Compartilhado. Para eles, o script:

1. Cria um **atalho** na pasta correspondente no Drive Compartilhado (preservando a estrutura e o link enquanto a conta dona existir).
2. Registra o nome, o e-mail do **Dono** e o **ID do arquivo** na aba **`Logs_Terceiros`**.

Com essa lista em mãos, você pode identificar rapidamente os proprietários e solicitar que movam os arquivos deles para dentro do Drive Compartilhado, tornando-os 100% propriedade da organização com o mesmo link e histórico.

---

## Licença

MIT
