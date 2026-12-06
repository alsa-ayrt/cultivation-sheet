// Configure com o ID da planilha que armazenará as fichas.
const SPREADSHEET_ID = "1SNeMaA7RgE8YfuCyXuejoNVxTbFthqvQfW0TqgD1i_w";
const TAB_NAME = "Fichas";
const MAX_DATA_CHARS = 45000;

function doGet(e) {
  const params = e && e.parameter ? e.parameter : {};
  const callback = String(params.callback || "");
  if (!/^__sheet_cb_[a-f0-9]+$/.test(callback)) {
    return ContentService.createTextOutput("callback inválido");
  }
  try {
    if (params.action !== "load") throw new Error("Ação inválida.");
    const roomCode = validRoomCode_(params.room);
    const row = findRoomRow_(roomCode);
    const data = row ? JSON.parse(row[1] || "{}") : null;
    return jsonp_(callback, { ok: true, data: data });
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
      lock.waitLock(10000);
      try {
        const sheet = getSheet_();
        const rowNumber = findRoomRowNumber_(sheet, roomCode);
        if (rowNumber) sheet.deleteRow(rowNumber);
      } finally {
        lock.releaseLock();
      }
      result = { source: "cultivation-sheets", requestId: requestId, ok: true };
      return htmlResponse_(result);
    }
    if (params.action !== "save") throw new Error("Ação inválida.");
    const raw = String(params.data || "");
    if (raw.length > MAX_DATA_CHARS) throw new Error("A ficha excedeu o limite de 45 mil caracteres por sala.");
    const parsed = JSON.parse(raw || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Os dados da sala são inválidos.");

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const sheet = getSheet_();
      const rowNumber = findRoomRowNumber_(sheet, roomCode);
      const values = [[roomCode, JSON.stringify(parsed), new Date().toISOString()]];
      if (rowNumber) sheet.getRange(rowNumber, 1, 1, 3).setValues(values);
      else sheet.appendRow(values[0]);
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

function getSheet_() {
  if (SPREADSHEET_ID === "COLE_AQUI_O_ID_DA_PLANILHA") {
    throw new Error("Configure SPREADSHEET_ID no Apps Script.");
  }
  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = spreadsheet.getSheetByName(TAB_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(TAB_NAME);
  if (sheet.getLastRow() === 0) sheet.appendRow(["Código da sala", "Dados JSON", "Atualizado em"]);
  return sheet;
}

function findRoomRow_(roomCode) {
  const sheet = getSheet_();
  const rowNumber = findRoomRowNumber_(sheet, roomCode);
  return rowNumber ? sheet.getRange(rowNumber, 1, 1, 3).getValues()[0] : null;
}

function findRoomRowNumber_(sheet, roomCode) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const codes = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
  const index = codes.findIndex(row => row[0] === roomCode);
  return index < 0 ? 0 : index + 2;
}
