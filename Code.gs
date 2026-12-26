/**
 * Migrador My Drive -> Shared Drive via Google Sheets + Apps Script
 * - Preserva estrutura de pastas, IDs/URLs e histórico dos arquivos do próprio usuário (moveTo server-side).
 * - Cria atalhos automaticamente para arquivos de terceiros sem travar o lote.
 * - Controla fila e progresso em Google Sheets com parada preventiva (4m30s) para respeitar o limite de 6m.
 */

const NOME_ABA_FILA = 'Migracao';
const NOME_ABA_LOGS = 'Logs_Terceiros';
const TEMPO_MAXIMO_MS = 4.5 * 60 * 1000; // 4m30s (margem segura abaixo do limite de 6m)

function executarFilaDeMigracao() {
  const inicioExecucao = new Date().getTime();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const abaFila = ss.getSheetByName(NOME_ABA_FILA);

  if (!abaFila) {
    throw new Error('Aba "' + NOME_ABA_FILA + '" não encontrada.');
  }

  let abaLogs = ss.getSheetByName(NOME_ABA_LOGS);
  if (!abaLogs) {
    abaLogs = ss.insertSheet(NOME_ABA_LOGS);
    abaLogs.appendRow([
      'Data/Hora',
      'Pasta Raiz',
      'Tipo',
      'Nome do Arquivo',
      'Dono',
      'ID do Arquivo',
      'Observação'
    ]);
  }

  const emailDono = Session.getActiveUser().getEmail().toLowerCase();
  const ultimaLinha = abaFila.getLastRow();
  if (ultimaLinha < 2) return;

  const dados = abaFila.getRange(2, 1, ultimaLinha - 1, 7).getValues();
  let atingiuTempoLimite = false;

  for (let i = 0; i < dados.length; i++) {
    const linhaPlanilha = i + 2;
    const nomePasta = dados[i][0] || ('Pasta Linha ' + linhaPlanilha);
    const idOrigem = String(dados[i][1]).trim();
    const idDestino = String(dados[i][2]).trim();
    const statusAtual = String(dados[i][3]).trim().toUpperCase();

    if (!idOrigem || !idDestino || statusAtual === 'CONCLUÍDO') {
      continue;
    }

    let movidos = Number(dados[i][4]) || 0;
    let atalhos = Number(dados[i][5]) || 0;
    let erros = Number(dados[i][6]) || 0;

    abaFila.getRange(linhaPlanilha, 4).setValue('EM ANDAMENTO');
    SpreadsheetApp.flush();

    try {
      const pastaOrigem = DriveApp.getFolderById(idOrigem);
      const pastaDestino = DriveApp.getFolderById(idDestino);

      const contadores = { movidos: movidos, atalhos: atalhos, erros: erros };
      const terminouPasta = processarPastaRecursivo(
        pastaOrigem,
        pastaDestino,
        emailDono,
        inicioExecucao,
        abaLogs,
        nomePasta,
        contadores
      );

      abaFila.getRange(linhaPlanilha, 5, 1, 3).setValues([[
        contadores.movidos,
        contadores.atalhos,
        contadores.erros
      ]]);

      if (terminouPasta) {
        abaFila.getRange(linhaPlanilha, 4).setValue('CONCLUÍDO');
      } else {
        abaFila.getRange(linhaPlanilha, 4).setValue('PAUSADO (TEMPO)');
        atingiuTempoLimite = true;
        break;
      }
      SpreadsheetApp.flush();

    } catch (e) {
      abaFila.getRange(linhaPlanilha, 4).setValue('ERRO: ' + e.message);
      abaLogs.appendRow([new Date(), nomePasta, 'ERRO_PASTA', nomePasta, '-', idOrigem, e.message]);
    }

    if (new Date().getTime() - inicioExecucao >= TEMPO_MAXIMO_MS) {
      atingiuTempoLimite = true;
      break;
    }
  }

  Logger.log(atingiuTempoLimite
    ? 'Execução pausada por limite de tempo. Aguarde o próximo acionador ou execute novamente.'
    : 'Todas as pastas da fila foram processadas!');
}

function processarPastaRecursivo(pastaOrigem, pastaDestino, emailDono, inicioExecucao, abaLogs, nomePastaRaiz, contadores) {
  // 1. Processa arquivos da pasta atual
  const arquivos = pastaOrigem.getFiles();
  while (arquivos.hasNext()) {
    if (new Date().getTime() - inicioExecucao >= TEMPO_MAXIMO_MS) {
      return false;
    }

    const arquivo = arquivos.next();
    const nome = arquivo.getName();
    const idArquivo = arquivo.getId();
    let dono = '';

    try {
      const ownerObj = arquivo.getOwner();
      dono = ownerObj ? ownerObj.getEmail().toLowerCase() : '';
    } catch (e) {
      dono = 'externo';
    }

    if (dono === emailDono) {
      try {
        arquivo.moveTo(pastaDestino);
        contadores.movidos++;
      } catch (e) {
        contadores.erros++;
        abaLogs.appendRow([new Date(), nomePastaRaiz, 'ERRO_MOVER', nome, dono, idArquivo, e.message]);
      }
    } else {
      try {
        const existentes = pastaDestino.getFilesByName(nome);
        if (!existentes.hasNext()) {
          pastaDestino.createShortcut(idArquivo);
          contadores.atalhos++;
          abaLogs.appendRow([new Date(), nomePastaRaiz, 'ATALHO', nome, dono, idArquivo, 'Arquivo de terceiro']);
        }
      } catch (e) {
        contadores.erros++;
        abaLogs.appendRow([new Date(), nomePastaRaiz, 'ERRO_ATALHO', nome, dono, idArquivo, e.message]);
      }
    }
  }

  // 2. Percorre subpastas recursivamente
  const subpastas = pastaOrigem.getFolders();
  while (subpastas.hasNext()) {
    if (new Date().getTime() - inicioExecucao >= TEMPO_MAXIMO_MS) {
      return false;
    }

    const subOrigem = subpastas.next();
    const nomeSub = subOrigem.getName();

    let subDestino;
    const existentes = pastaDestino.getFoldersByName(nomeSub);
    if (existentes.hasNext()) {
      subDestino = existentes.next();
    } else {
      subDestino = pastaDestino.createFolder(nomeSub);
    }

    const terminouSub = processarPastaRecursivo(
      subOrigem,
      subDestino,
      emailDono,
      inicioExecucao,
      abaLogs,
      nomePastaRaiz,
      contadores
    );

    if (!terminouSub) {
      return false;
    }
  }

  return true;
}
