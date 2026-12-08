// Configure com o ID da planilha que armazenará as fichas.
const SPREADSHEET_ID = "1SNeMaA7RgE8YfuCyXuejoNVxTbFthqvQfW0TqgD1i_w";
const TAB_NAME = "Fichas";
const MAX_DATA_CHARS = 45000;
const MAX_CHANGE_CHARS = 500000;

function doGet(e) {
  const params = e && e.parameter ? e.parameter : {};
  const callback = String(params.callback || "");
  if (!/^__sheet_cb_[a-f0-9]+$/.test(callback)) {
    return ContentService.createTextOutput("callback inválido");
  }
  try {
    if (params.action !== "load") throw new Error("Ação inválida.");
    const roomCode = validRoomCode_(params.room);
    // Leituras são somente consultas e não precisam disputar o bloqueio global
    // usado pelas gravações. Isso evita que o polling de todos os jogadores
    // bloqueie uma gravação ou outra leitura.
    const sheet = getSheet_();
    const data = loadRoomData_(sheet, roomCode);
    return jsonp_(callback, { ok: true, version: 2, data: data });
  } catch (error) {
    return jsonp_(callback, { ok: false, error: String(error.message || error) });
  }
}

function doPost(e) {
  const params = e && e.parameter ? e.parameter : {};
  const requestId = String(params.requestId || "");
  let result;
  try {
    if (!/^[a-f0-9-]{36}$/i.test(requestId)) throw new Error("Identificador de gravação inválido.");
    const roomCode = validRoomCode_(params.room);
    if (params.action === "clear") {
      const lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        const sheet = getSheet_(true);
        deleteRoomRows_(sheet, roomCode);
      } finally {
        lock.releaseLock();
      }
      result = { source: "cultivation-sheets", requestId: requestId, ok: true };
      return htmlResponse_(result);
    }
    if (params.action !== "save") throw new Error("Ação inválida.");
    const raw = String(params.data || "");
    if (raw.length > MAX_CHANGE_CHARS) throw new Error("As alterações desta gravação excederam o limite de 500 mil caracteres.");
    const parsed = JSON.parse(raw || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Os dados da sala são inválidos.");

    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const sheet = getSheet_(true);
      saveChangedRecords_(sheet, roomCode, parsed);
    } finally {
      lock.releaseLock();
    }
    result = { source: "cultivation-sheets", requestId: requestId, ok: true };
  } catch (error) {
    result = { source: "cultivation-sheets", requestId: requestId, ok: false, error: String(error.message || error) };
  }
  return htmlResponse_(result);
}

function htmlResponse_(result) {
  const script = "<script>(function(){var message=" + safeJson_(result) + ";var current=window;for(var i=0;i<10&&current;i++){try{current.parent.postMessage(message,'*');}catch(error){}if(current===current.parent)break;current=current.parent;}})();</script>";
  return HtmlService.createHtmlOutput(script)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function jsonp_(callback, value) {
  return ContentService.createTextOutput(callback + "(" + safeJson_(value) + ");")
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function safeJson_(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function validRoomCode_(value) {
  const code = String(value || "");
  if (!/^[a-f0-9-]{36}$/i.test(code)) throw new Error("Código de sala inválido.");
  return code;
}

function getSheet_(lockAlreadyHeld) {
  if (SPREADSHEET_ID === "COLE_AQUI_O_ID_DA_PLANILHA") {
    throw new Error("Configure SPREADSHEET_ID no Apps Script.");
  }
  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = spreadsheet.getSheetByName(TAB_NAME);
  const headers = ["Código da sala", "ID da ficha", "Dados JSON", "Atualizado em"];
  if (sheet && sheet.getLastRow() > 0) {
    const current = sheet.getRange(1, 1, 1, Math.max(3, sheet.getLastColumn())).getDisplayValues()[0];
    if (current[1] === "ID da ficha") return sheet;
  }

  // Só bloqueia quando for preciso criar a aba/cabeçalho ou migrar o formato
  // antigo. Nas leituras normais, o bloqueio global fica livre para gravações.
  const lock = LockService.getScriptLock();
  if (!lockAlreadyHeld) lock.waitLock(30000);
  try {
    sheet = spreadsheet.getSheetByName(TAB_NAME);
    if (!sheet) sheet = spreadsheet.insertSheet(TAB_NAME);
    if (sheet.getLastRow() === 0) sheet.appendRow(headers);
    else {
      const current = sheet.getRange(1, 1, 1, Math.max(3, sheet.getLastColumn())).getDisplayValues()[0];
      if (current[1] === "Dados JSON") migrateLegacyRows_(sheet, headers);
      else if (current[1] !== "ID da ficha") throw new Error("Cabeçalho inesperado na aba Fichas. Preserve uma cópia antes de alterar as colunas.");
    }
    return sheet;
  } finally {
    if (!lockAlreadyHeld) lock.releaseLock();
  }
}

function migrateLegacyRows_(sheet, headers) {
  const lastRow = sheet.getLastRow();
  const legacyRows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, 3).getValues() : [];
  const migrated = [];
  legacyRows.forEach(row => {
    const roomCode = String(row[0] || "");
    if (!roomCode) return;
    const data = JSON.parse(String(row[1] || "{}"));
    const records = splitRoomData_(data);
    Object.keys(records).forEach(id => migrated.push([roomCode, id, JSON.stringify(records[id]), row[2] || new Date().toISOString()]));
  });
  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (migrated.length) sheet.getRange(2, 1, migrated.length, headers.length).setValues(migrated);
}

function splitRoomData_(data) {
  const records = Object.assign({}, data || {});
  const master = records.__master_data__;
  if (master && typeof master === "object") {
    const independent = Array.isArray(master.independent) ? master.independent : [];
    delete master.independent;
    records.__master_data__ = master;
    independent.forEach(record => { if (record && record.id) records["independent:" + record.id] = record; });
  }
  return records;
}

function joinRoomData_(records) {
  const data = {};
  Object.keys(records || {}).forEach(id => { if (id.indexOf("independent:") !== 0) data[id] = records[id]; });
  const master = data.__master_data__ && typeof data.__master_data__ === "object" ? data.__master_data__ : { catalog: {}, recipeTypes: ["Forja", "Alquimia", "Talismãs", "Formações"] };
  master.independent = Object.keys(records || {}).filter(id => id.indexOf("independent:") === 0).map(id => records[id]);
  data.__master_data__ = master;
  return data;
}

function loadRoomData_(sheet, roomCode) {
  const lastRow = sheet.getLastRow();
  const records = {};
  if (lastRow > 1) {
    const rows = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
    rows.forEach(row => {
      if (String(row[0]) !== roomCode || !row[1]) return;
      records[String(row[1])] = JSON.parse(String(row[2] || "{}"));
    });
  }
  return Object.keys(records).length ? joinRoomData_(records) : null;
}

function saveChangedRecords_(sheet, roomCode, changes) {
  // Read the row index once per save. Looking up each ficha with a separate
  // getRange call kept the script lock occupied for a long time when several
  // players saved together.
  const lastRow = sheet.getLastRow();
  const rows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, 2).getDisplayValues() : [];
  const rowById = new Map();
  rows.forEach((row, index) => {
    if (row[0] === roomCode && row[1]) rowById.set(row[1], index + 2);
  });
  const deletions = [];
  const appends = [];
  Object.keys(changes).forEach(id => {
    const rowNumber = rowById.get(id) || 0;
    if (changes[id] === null) {
      if (rowNumber) deletions.push(rowNumber);
      return;
    }
    const raw = JSON.stringify(changes[id]);
    if (raw.length > MAX_DATA_CHARS) throw new Error("Uma ficha ou o catálogo excedeu o limite de 45 mil caracteres por linha.");
    const values = [[roomCode, id, raw, new Date().toISOString()]];
    if (rowNumber) sheet.getRange(rowNumber, 1, 1, 4).setValues(values);
    else appends.push(values[0]);
  });
  // Delete bottom-up so earlier row numbers remain valid. Group contiguous
  // rows to keep the critical section short.
  deletions.sort((a, b) => b - a);
  for (let i = 0; i < deletions.length;) {
    let end = deletions[i], start = end;
    i++;
    while (i < deletions.length && deletions[i] === start - 1) start = deletions[i++];
    sheet.deleteRows(start, end - start + 1);
  }
  if (appends.length) sheet.getRange(sheet.getLastRow() + 1, 1, appends.length, 4).setValues(appends);
}

function findRecordRowNumber_(sheet, roomCode, recordId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const keys = sheet.getRange(2, 1, lastRow - 1, 2).getDisplayValues();
  const index = keys.findIndex(row => row[0] === roomCode && row[1] === recordId);
  return index < 0 ? 0 : index + 2;
}

function deleteRoomRows_(sheet, roomCode) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const codes = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
  for (let i = codes.length - 1; i >= 0; i--) if (codes[i][0] === roomCode) sheet.deleteRow(i + 2);
}
