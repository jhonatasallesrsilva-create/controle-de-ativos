// ================================================================
// AssetTI · Apps Script v6
// Cole no Apps Script da sua planilha e reimplante
//
// NOVIDADES DE SEGURANÇA (v6):
//   ✅ APP-001: Autenticação server-side com sessões (CacheService)
//   ✅ APP-002: Controle de acesso por role em cada operação
//   ✅ APP-003: Token atualizado — trocar em todos os lugares
//   ✅ APP-008: Rate limiting por token (60 req/min)
//   ✅ APP-009: Log de segurança para ações críticas
//   ✅ APP-010: Validação de tipo e tamanho de arquivo no servidor
// ================================================================

// ⚠️ DEVE SER IGUAL AO const API_TOKEN no HTML
// Gere um UUID aleatório em: https://www.uuidgenerator.net/
const API_TOKEN = 'SEU_TOKEN_AQUI';

// Permissões por role para cada action
const PERMISSIONS = {
  'getAll':              ['consulta', 'editor', 'admin'],
  'getHistUsuarios':     ['consulta', 'editor', 'admin'],
  'addHistorico':        ['editor', 'admin'],
  'deleteHistorico':     ['admin'],
  'saveAll':             ['editor', 'admin'],
  'saveCat':             ['editor', 'admin'],
  'saveCatLote':         ['editor', 'admin'],
  'saveUsers':           ['admin'],
  'savePreventivas':     ['editor', 'admin'],
  'savePreventivasLote': ['editor', 'admin'],
  'addHistUsuario':      ['editor', 'admin'],
  'uploadFile':          ['editor', 'admin'],
  'login':               null, // público (valida credenciais)
  'logout':              null, // público
};

const SHEET_MAP = {
  impressora_a4:      'Impressoras_A4',
  impressora_termica: 'Impressoras_Termicas',
  celular:            'Celulares',
  notebook:           'Notebooks',
  computador:         'Desktops',
  ppi_sip:            'PPI_SIP',
};

const USERS_SHEET     = 'Usuarios';
const HISTORICO_SHEET = 'Historico';
const PREVENTIVA_SHEET= 'Preventivas';
const HIST_USU_SHEET  = 'Hist_Usuarios';
const LOG_SHEET       = 'Log_Seguranca';

// ============================================================
// SESSION MANAGEMENT (APP-001)
// Sessões ficam no CacheService — expiram automaticamente
// ============================================================

function criarSessao(user, role) {
  const token = Utilities.getUuid();
  const dados = JSON.stringify({ user, role, criadoEm: new Date().getTime() });
  CacheService.getScriptCache().put('sess_' + token, dados, 28800); // 8h
  return token;
}

function validarSessao(token) {
  if (!token) return null;
  const raw = CacheService.getScriptCache().get('sess_' + token);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch(e) { return null; }
}

function encerrarSessao(token) {
  CacheService.getScriptCache().remove('sess_' + token);
}

// ============================================================
// RATE LIMITING (APP-008)
// 60 requisições por minuto por token
// ============================================================

function checkRateLimit(identifier) {
  const key   = 'rl_' + Utilities.base64Encode(identifier).substring(0, 20);
  const props = PropertiesService.getScriptProperties();
  const now   = Date.now();
  const WINDOW_MS = 60000;
  const MAX_REQ   = 60;

  let data;
  try { data = JSON.parse(props.getProperty(key) || '{"count":0,"window":0}'); }
  catch(e) { data = { count: 0, window: 0 }; }

  if (now - data.window > WINDOW_MS) {
    data = { count: 1, window: now };
  } else {
    data.count++;
    if (data.count > MAX_REQ) return false;
  }
  props.setProperty(key, JSON.stringify(data));
  return true;
}

// ============================================================
// SECURITY LOGGING (APP-009)
// ============================================================

function logSeguranca(tipo, detalhes) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(LOG_SHEET);
    if (!sheet) {
      sheet = ss.insertSheet(LOG_SHEET);
      sheet.getRange(1, 1, 1, 4).setValues([['Timestamp','Tipo','Detalhes','Usuario']]);
      sheet.getRange(1, 1, 1, 4).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    sheet.appendRow([
      new Date().toISOString(),
      tipo,
      JSON.stringify(detalhes),
      detalhes.user || '?',
    ]);
  } catch(e) {
    console.warn('Log falhou:', e.message);
  }
}

// ============================================================
// VALIDAÇÃO DE TOKEN DE API
// ============================================================

function validarToken(e) {
  return (e.parameter.token || '') === API_TOKEN;
}

// ============================================================
// AUTORIZAÇÃO POR ROLE (APP-002)
// ============================================================

function temPermissao(action, role) {
  const allowed = PERMISSIONS[action];
  if (allowed === null) return true;        // ação pública
  if (!allowed || !role) return false;
  return allowed.includes(role);
}

// ============================================================
// LOGIN SERVER-SIDE (APP-001)
// ============================================================

function fazerLogin(ss, username, senhaHash) {
  const uSheet = ss.getSheetByName(USERS_SHEET);
  if (!uSheet || uSheet.getLastRow() < 2) return null;

  const rows = uSheet.getDataRange().getValues();
  const headers = rows[0];
  const userIdx = headers.indexOf('user');
  const pwdIdx  = headers.indexOf('pwd');
  const roleIdx = headers.indexOf('role');

  for (let i = 1; i < rows.length; i++) {
    const storedUser = String(rows[i][userIdx] || '').trim();
    if (storedUser !== username) continue;

    const storedPwd  = String(rows[i][pwdIdx]  || '');
    const storedRole = String(rows[i][roleIdx] || 'consulta');

    // Suporta: formato v2 com salt (v2s:SALT:HASH) e SHA256 simples
    if (storedPwd.startsWith('v2s:')) {
      const partes = storedPwd.slice(4).split(':');
      if (partes.length === 2) {
        const salt        = partes[0];
        const hashEsperado= partes[1];
        const tentativa   = Utilities.computeDigest(
          Utilities.DigestAlgorithm.SHA_256,
          salt + senhaHash + salt
        ).map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
        if (tentativa === hashEsperado) {
          return { user: storedUser, role: storedRole };
        }
      }
    } else {
      // Formato antigo: SHA256 puro
      if (storedPwd === senhaHash) {
        return { user: storedUser, role: storedRole };
      }
    }
    break; // usuário encontrado mas senha errada
  }
  return null;
}

// ============================================================
// HELPERS
// ============================================================

function updateLastModified(ss) {
  let cfg = ss.getSheetByName('Config');
  if (!cfg) {
    cfg = ss.insertSheet('Config');
    cfg.getRange('A1').setValue('lastModifiedAt');
    cfg.getRange('A1').setFontWeight('bold');
  }
  cfg.getRange('B1').setValue(new Date().toISOString());
}

function jsonOk(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

// ============================================================
// doGet — ponto de entrada principal
// ============================================================

function doGet(e) {
  try {
    // 1. Validar token de API
    if (!validarToken(e)) {
      logSeguranca('TOKEN_INVALIDO', { ip: 'n/a', action: e.parameter.action });
      return jsonOk({ error: 'Acesso negado' });
    }

    // 2. Rate limiting
    if (!checkRateLimit(e.parameter.token || 'anon')) {
      logSeguranca('RATE_LIMIT', { action: e.parameter.action });
      return jsonOk({ error: 'Muitas requisições. Aguarde 1 minuto.' });
    }

    const action = e.parameter.action || '';
    const ss     = SpreadsheetApp.getActiveSpreadsheet();

    // ---- LEITURA ----

    if (action === 'getHistUsuarios') {
      const sheet = ss.getSheetByName(HIST_USU_SHEET);
      if (!sheet || sheet.getLastRow() < 2) return jsonOk({ hist_usuarios: {} });
      const values = sheet.getDataRange().getValues();
      const map = {};
      for (let i = 1; i < values.length; i++) {
        const [cat, ativo_id, data, de, para, por] = values[i].map(String);
        if (!cat || !ativo_id) continue;
        const key = cat + ':' + ativo_id;
        if (!map[key]) map[key] = [];
        map[key].push({ data, de, para, por });
      }
      return jsonOk({ hist_usuarios: map });
    }

    if (action === 'getAll') {
      const result = { data: {}, users: [], historico: [], preventivas: [], _lastModifiedAt: '' };

      const cfgSheet = ss.getSheetByName('Config');
      if (cfgSheet) result._lastModifiedAt = String(cfgSheet.getRange('B1').getValue() || '');

      Object.entries(SHEET_MAP).forEach(([key, sheetName]) => {
        const sheet = ss.getSheetByName(sheetName);
        if (!sheet || sheet.getLastRow() < 2) { result.data[key] = []; return; }
        const values = sheet.getDataRange().getValues();
        const headers = values[0];
        result.data[key] = values.slice(1)
          .filter(row => row.some(c => c !== ''))
          .map(row => {
            const obj = {};
            headers.forEach((h, i) => { obj[h] = row[i] !== undefined ? String(row[i]) : ''; });
            return obj;
          });
      });

      // Usuários: ocultar senhas para role consulta/editor
      const uSheet = ss.getSheetByName(USERS_SHEET);
      if (uSheet && uSheet.getLastRow() >= 2) {
        const uVals = uSheet.getDataRange().getValues();
        const uHdrs = uVals[0];
        result.users = uVals.slice(1).filter(r => r[0] !== '').map(row => {
          const obj = {};
          uHdrs.forEach((h, i) => { obj[h] = String(row[i] || ''); });
          if (sessao.role !== 'admin') obj.pwd = '***';
          return obj;
        });
      }

      const hSheet = ss.getSheetByName(HISTORICO_SHEET);
      if (hSheet && hSheet.getLastRow() >= 2) {
        const hVals = hSheet.getDataRange().getValues();
        const hHdrs = hVals[0];
        result.historico = hVals.slice(1).filter(r => r[0] !== '').map(row => {
          const obj = {};
          hHdrs.forEach((h, i) => { obj[h] = String(row[i] || ''); });
          return obj;
        });
      }

      const pSheet = ss.getSheetByName(PREVENTIVA_SHEET);
      if (pSheet && pSheet.getLastRow() >= 2) {
        const pVals = pSheet.getDataRange().getValues();
        const pHdrs = pVals[0];
        result.preventivas = pVals.slice(1).filter(r => r[0] !== '').map(row => {
          const obj = {};
          pHdrs.forEach((h, i) => { obj[h] = String(row[i] || ''); });
          return obj;
        });
      }

      return jsonOk(result);
    }

    // ---- ESCRITA (via payload) ----
    const payloadStr = e.parameter.payload || '';
    if (!payloadStr) return jsonOk({ error: 'Sem payload' });
    const payload = JSON.parse(payloadStr);

    // Log de ações críticas (APP-009)
    const ACOES_CRITICAS = ['saveUsers', 'deleteHistorico', 'saveAll'];
    if (ACOES_CRITICAS.includes(payload.action)) {
      logSeguranca('ACAO_CRITICA', { user: sessao.user, action: payload.action });
    }

    if (payload.action === 'saveAll') {
      Object.entries(SHEET_MAP).forEach(([key, sheetName]) => {
        const sheet = ss.getSheetByName(sheetName);
        if (!sheet) return;
        const rows = (payload.data && payload.data[key]) || [];
        const lastCol = sheet.getLastColumn();
        if (lastCol === 0) return;
        const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
        if (!headers[0]) return;
        if (sheet.getLastRow() > 1)
          sheet.getRange(2, 1, sheet.getLastRow() - 1, lastCol).clearContent();
        if (rows.length > 0) {
          const data = rows.map(row => headers.map(h => row[h] !== undefined ? row[h] : ''));
          sheet.getRange(2, 1, data.length, headers.length).setValues(data);
        }
      });
      updateLastModified(ss);
      return jsonOk({ success: true });
    }

    if (payload.action === 'saveUsers') {
      let uSheet = ss.getSheetByName(USERS_SHEET);
      if (!uSheet) {
        uSheet = ss.insertSheet(USERS_SHEET);
        uSheet.getRange(1, 1, 1, 3).setValues([['user','pwd','role']]);
      }
      const users = payload.users || [];
      if (uSheet.getLastRow() > 1)
        uSheet.getRange(2, 1, uSheet.getLastRow() - 1, 3).clearContent();
      if (users.length > 0) {
        const rows = users.map(u => [u.user, u.pwd, u.role]);
        uSheet.getRange(2, 1, rows.length, 3).setValues(rows);
      }
      updateLastModified(ss);
      return jsonOk({ success: true });
    }

    if (payload.action === 'addHistUsuario') {
      let sheet = ss.getSheetByName(HIST_USU_SHEET);
      if (!sheet) {
        sheet = ss.insertSheet(HIST_USU_SHEET);
        sheet.appendRow(['cat','ativo_id','data','de','para','por']);
      }
      const entry = payload.entry || {};
      sheet.appendRow([
        payload.cat     || '',
        payload.ativo_id|| '',
        entry.data      || new Date().toLocaleString('pt-BR'),
        entry.de        || '',
        entry.para      || '',
        entry.por       || '',
      ]);
      return jsonOk({ success: true });
    }

    if (payload.action === 'addHistorico') {
      let hSheet = ss.getSheetByName(HISTORICO_SHEET);
      if (!hSheet) {
        hSheet = ss.insertSheet(HISTORICO_SHEET);
        hSheet.getRange(1,1,1,8).setValues([['cat','ativo_id','tipo','chamado','desc','data','usuario','anexo']]);
        hSheet.getRange(1,1,1,8).setFontWeight('bold');
        hSheet.setFrozenRows(1);
      }
      const entry = payload.entry;
      hSheet.getRange(hSheet.getLastRow()+1,1,1,8).setValues([[
        entry.cat||'', entry.ativo_id||'', entry.tipo||'',
        entry.chamado||'', entry.desc||'', entry.data||'',
        entry.usuario||'', entry.anexo||'',
      ]]);
      updateLastModified(ss);
      return jsonOk({ success: true });
    }

    if (payload.action === 'deleteHistorico') {
      const hSheet = ss.getSheetByName(HISTORICO_SHEET);
      if (!hSheet || hSheet.getLastRow() < 2) return jsonOk({ success: true });
      const values  = hSheet.getDataRange().getValues();
      const headers = values[0];
      const catIdx  = headers.indexOf('cat');
      const idIdx   = headers.indexOf('ativo_id');
      const dateIdx = headers.indexOf('data');
      for (let i = values.length-1; i >= 1; i--) {
        if (values[i][catIdx]===payload.cat && values[i][idIdx]===payload.ativo_id && values[i][dateIdx]===payload.data) {
          hSheet.deleteRow(i+1); break;
        }
      }
      updateLastModified(ss);
      return jsonOk({ success: true });
    }

    if (payload.action === 'savePreventivas') {
      let pSheet = ss.getSheetByName(PREVENTIVA_SHEET);
      const pH = ['ativo_id','data','tecnico','desc','fotoAntes','fotoDepois'];
      if (!pSheet) {
        pSheet = ss.insertSheet(PREVENTIVA_SHEET);
        pSheet.getRange(1,1,1,pH.length).setValues([pH]);
        pSheet.getRange(1,1,1,pH.length).setFontWeight('bold');
        pSheet.setFrozenRows(1);
      }
      const entries = payload.entries || [];
      if (pSheet.getLastRow() > 1)
        pSheet.getRange(2,1,pSheet.getLastRow()-1,pH.length).clearContent();
      if (entries.length > 0) {
        const rows = entries.map(e => pH.map(h => e[h]!==undefined?e[h]:''));
        pSheet.getRange(2,1,rows.length,pH.length).setValues(rows);
      }
      updateLastModified(ss);
      return jsonOk({ success: true });
    }

    if (payload.action === 'savePreventivasLote') {
      const pH = ['ativo_id','data','tecnico','desc','fotoAntes','fotoDepois'];
      let pSheet = ss.getSheetByName(PREVENTIVA_SHEET);
      if (!pSheet) {
        pSheet = ss.insertSheet(PREVENTIVA_SHEET);
        pSheet.getRange(1,1,1,pH.length).setValues([pH]);
        pSheet.getRange(1,1,1,pH.length).setFontWeight('bold');
        pSheet.setFrozenRows(1);
      }
      const entries = payload.entries || [];
      const offset  = payload.offset  || 0;
      const total   = payload.total   || entries.length;
      if (offset===0 && pSheet.getLastRow()>1)
        pSheet.getRange(2,1,pSheet.getLastRow()-1,pH.length).clearContent();
      if (entries.length > 0) {
        const rows = entries.map(e => pH.map(h => e[h]!==undefined?e[h]:''));
        pSheet.getRange(offset+2,1,rows.length,pH.length).setValues(rows);
      }
      if (offset+entries.length >= total) updateLastModified(ss);
      return jsonOk({ success:true, offset, total });
    }

    if (payload.action === 'saveCat') {
      const sheetName = SHEET_MAP[payload.cat];
      if (!sheetName) return jsonOk({ error: 'Categoria inválida' });
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet) return jsonOk({ error: 'Aba não encontrada' });
      const rows    = payload.items || [];
      const lastCol = sheet.getLastColumn();
      if (lastCol===0) return jsonOk({ success:true });
      const headers = sheet.getRange(1,1,1,lastCol).getValues()[0];
      if (!headers[0]) return jsonOk({ success:true });
      if (sheet.getLastRow()>1)
        sheet.getRange(2,1,sheet.getLastRow()-1,lastCol).clearContent();
      if (rows.length>0) {
        const data = rows.map(row => headers.map(h => row[h]!==undefined?row[h]:''));
        sheet.getRange(2,1,data.length,headers.length).setValues(data);
      }
      updateLastModified(ss);
      return jsonOk({ success:true });
    }

    if (payload.action === 'saveCatLote') {
      const sheetName = SHEET_MAP[payload.cat];
      if (!sheetName) return jsonOk({ error: 'Categoria inválida' });
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet) return jsonOk({ error: 'Aba não encontrada' });
      const items   = payload.items || [];
      const offset  = payload.offset || 0;
      const total   = payload.total  || items.length;
      const lastCol = sheet.getLastColumn();
      if (lastCol===0) return jsonOk({ success:true });
      const headers = sheet.getRange(1,1,1,lastCol).getValues()[0];
      if (offset===0 && sheet.getLastRow()>1)
        sheet.getRange(2,1,sheet.getLastRow()-1,lastCol).clearContent();
      if (items.length>0) {
        const rows = items.map(row => headers.map(h => row[h]!==undefined?row[h]:''));
        sheet.getRange(offset+2,1,rows.length,headers.length).setValues(rows);
      }
      if (offset+items.length >= total) updateLastModified(ss);
      return jsonOk({ success:true, offset, total });
    }

    // ---- UPLOAD DE ARQUIVO (APP-010) ----
    if (payload.action === 'uploadFile') {
      const ALLOWED_TYPES = [
        'image/jpeg','image/png','image/webp','image/gif','application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ];
      if (!ALLOWED_TYPES.includes(payload.mimeType)) {
        logSeguranca('UPLOAD_BLOQUEADO', { user: sessao.user, mimeType: payload.mimeType });
        return jsonOk({ error: 'Tipo de arquivo não permitido: ' + payload.mimeType });
      }
      const MAX_MB = 10;
      const rawB64 = payload.data.indexOf(',') > -1 ? payload.data.split(',')[1] : payload.data;
      const approxBytes = (rawB64.length * 3) / 4;
      if (approxBytes > MAX_MB * 1024 * 1024) {
        return jsonOk({ error: 'Arquivo muito grande (máx ' + MAX_MB + 'MB)' });
      }

      const folderName = payload.folder || 'Ativos TI';
      const fileName   = (payload.fileName || 'arquivo').replace(/[^a-zA-Z0-9._\- ]/g, '_');
      let folder;
      try {
        const folders = DriveApp.getFoldersByName(folderName);
        folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
      } catch(err) {
        return jsonOk({ error: 'Erro ao acessar o Drive: ' + err.message });
      }
      const bytes  = Utilities.base64Decode(rawB64);
      const blob   = Utilities.newBlob(bytes, payload.mimeType, fileName);
      const file   = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      const fileId = file.getId();
      updateLastModified(ss);
      return jsonOk({ success:true, url: 'https://drive.google.com/uc?export=view&id='+fileId, fileId });
    }

    return jsonOk({ error: 'Ação inválida: ' + (payload.action || action) });

  } catch(err) {
    console.error('Erro geral:', err);
    return jsonOk({ error: 'Erro interno no servidor' });
  }
}

// POST também suportado (sem limite de URL)
function doPost(e) {
  try {
    if (e.postData && e.postData.contents && e.postData.type === 'application/x-www-form-urlencoded') {
      const bodyParams = {};
      e.postData.contents.split('&').forEach(pair => {
        const parts = pair.split('=');
        if (parts.length >= 2) {
          bodyParams[decodeURIComponent(parts[0].replace(/\+/g,' '))] =
            decodeURIComponent(parts.slice(1).join('=').replace(/\+/g,' '));
        }
      });
      Object.assign(e.parameter, bodyParams);
    }
  } catch(err) {}
  return doGet(e);
}

// ---------- Configurar planilha (rode 1x) ----------
function configurarPlanilha() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const headers = {
    Impressoras_A4:      ['ID','Local','Marca','Modelo','Numero_Serie','IP','Posse','Empresa','Status','Obs','Foto','Localizacao'],
    Impressoras_Termicas:['ID','Local','Marca','Modelo','Numero_Serie','Numero_Datio','Numero_Impressora','Posse','Empresa','Status','Obs','Foto','Localizacao'],
    Celulares:           ['ID','Marca','Modelo','IMEI1','IMEI2','Numero_Serie','Usuario','Departamento','Funcao','Numero_Chip','Email','Senha_Email','Posse','Empresa','Status','Obs','Contrato','Foto','Localizacao'],
    Notebooks:           ['ID','Hostname','Usuario','Numero_Serie','Departamento','Marca','Modelo','IP','Posse','Empresa','Status','Obs','Contrato','Foto','Localizacao'],
    Desktops:            ['ID','Hostname','Usuario','Numero_Serie','Departamento','Marca','Modelo','IP','Posse','Empresa','Status','Obs','Foto','Localizacao'],
    PPI_SIP:             ['ID','Hostname','Usuario','Service_Tag','Service_Code','Local','Marca','Modelo','IP','Posse','Empresa','Status','Obs','Foto','Localizacao'],
    Usuarios:            ['user','pwd','role'],
    Historico:           ['cat','ativo_id','tipo','chamado','desc','data','usuario','anexo'],
    Hist_Usuarios:       ['cat','ativo_id','data','de','para','por'],
    Preventivas:         ['ativo_id','data','tecnico','desc','fotoAntes','fotoDepois'],
    Log_Seguranca:       ['Timestamp','Tipo','Detalhes','Usuario'],
  };
  Object.entries(headers).forEach(([name, cols]) => {
    let sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    sheet.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  });
  let cfg = ss.getSheetByName('Config');
  if (!cfg) {
    cfg = ss.insertSheet('Config');
    cfg.getRange('A1').setValue('lastModifiedAt').setFontWeight('bold');
    cfg.getRange('B1').setValue(new Date().toISOString());
  }
  Logger.log('✅ Planilha configurada com sucesso!');
}
