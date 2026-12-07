// WOHNEN IM WANDEL – Empfänger für die Befragung (Google Apps Script, kostenlos).
//
// Einrichtung (einmalig):
// 1. script.google.com → Neues Projekt (oder im Google Sheet: Erweiterungen → Apps Script) → diesen Code einfügen → Speichern.
// 2. Bereitstellen → Neue Bereitstellung → Typ „Web-App“ → Ausführen als: „Ich“, Zugriff: „Jeder“ → Bereitstellen.
// 3. Die angezeigte Web-App-URL (endet auf /exec) in js/config.js bei ENDPOINT eintragen.
//
// Pro Antwort entsteht eine Zeile im Tabellenblatt „Antworten“. Im Drive-Ordner „Wohnen im Wandel – Antworten“
// liegen je Interview die Import-Datei (.txt) und die Fotos (.jpg) sowie die Sammeldatei
// „ALLE_ANTWORTEN_import.txt“ mit allen Antworten. Diese Datei in der Verwaltung unter Import → „Datei wählen“
// einlesen; bereits importierte Interviews werden dort automatisch übersprungen.

const ORDNER = 'Wohnen im Wandel – Antworten';
const TABELLE = 'Wohnen im Wandel – Antworten';
const SAMMEL = 'ALLE_ANTWORTEN_import.txt';
const MAX_BYTES = 3 * 1024 * 1024;

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const body = e && e.postData && e.postData.contents || '';
    if (body.length > MAX_BYTES) return antwort({ ok: false, error: 'zu groß' });
    const d = JSON.parse(body);
    if (!/^WIW-[A-Z0-9]{6}$/.test(d.id || '')) return antwort({ ok: false, error: 'ungültige ID' });
    if (typeof d.text !== 'string' || d.text.indexOf('WIW1.A.' + d.id + '.') < 0) return antwort({ ok: false, error: 'ungültige Daten' });

    lock.waitLock(30000);
    const ordner = ordnerHolen(ORDNER, DriveApp.getRootFolder());
    const name = d.id + (d.test ? '_TEST' : '');
    const unter = ordnerHolen(name, ordner);
    // Bei erneutem Senden derselben Befragung die alten Dateien ersetzen
    const alt = unter.getFiles(); while (alt.hasNext()) alt.next().setTrashed(true);

    const importDatei = unter.createFile(name + '_import.txt', d.text, MimeType.PLAIN_TEXT);
    (d.photos || []).slice(0, 20).forEach(function (p) {
      const slot = String(p.slot).replace(/[^a-z0-9]/gi, '');
      const bytes = Utilities.base64Decode(String(p.b64));
      unter.createFile(Utilities.newBlob(bytes, 'image/jpeg', name + '_' + (slot === 'skizze' ? 'skizze' : 'foto_' + slot) + '.jpg'));
    });

    const sammel = ordner.getFilesByName(SAMMEL);
    if (sammel.hasNext()) { const f = sammel.next(); f.setContent(f.getBlob().getDataAsString() + '\n\n' + d.text); }
    else ordner.createFile(SAMMEL, d.text, MimeType.PLAIN_TEXT);

    const blatt = blattHolen();
    const zeile = [new Date(), d.id, d.test ? 'TEST' : '', d.submitted || '', (d.photos || []).length, unter.getUrl(), importDatei.getUrl()];
    const ids = blatt.getLastRow() > 1 ? blatt.getRange(2, 2, blatt.getLastRow() - 1, 1).getValues().map(function (r) { return r[0]; }) : [];
    const i = ids.indexOf(d.id);
    if (i >= 0) blatt.getRange(i + 2, 1, 1, zeile.length).setValues([zeile]); else blatt.appendRow(zeile);

    return antwort({ ok: true, id: d.id });
  } catch (err) {
    return antwort({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

// Aufruf der URL im Browser: zeigt nur, dass der Empfänger läuft (keine Daten).
function doGet() { return antwort({ ok: true, dienst: 'Wohnen im Wandel – Empfänger' }); }

// Einmal im Editor ausführen (▷ Ausführen): fragt die Google-Berechtigungen ab und legt Tabelle und Ordner an.
function einrichten() { blattHolen(); ordnerHolen(ORDNER, DriveApp.getRootFolder()); }

function blattHolen() {
  // Im Sheet angelegt: diese Tabelle. Als eigenes Projekt: Tabelle gleichen Namens in Drive suchen oder anlegen.
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    const id = PropertiesService.getScriptProperties().getProperty('TABELLE_ID');
    if (id) { try { ss = SpreadsheetApp.openById(id); } catch (x) { ss = null; } }
    if (!ss) {
      const it = DriveApp.getFilesByName(TABELLE);
      ss = it.hasNext() ? SpreadsheetApp.open(it.next()) : SpreadsheetApp.create(TABELLE);
      PropertiesService.getScriptProperties().setProperty('TABELLE_ID', ss.getId());
    }
  }
  let b = ss.getSheetByName('Antworten');
  if (!b) {
    b = ss.insertSheet('Antworten', 0);
    b.appendRow(['Eingang', 'Interview-ID', 'Test', 'Abgeschickt (Gerät)', 'Fotos', 'Ordner', 'Import-Datei']);
    b.setFrozenRows(1); b.getRange(1, 1, 1, 7).setFontWeight('bold');
  }
  return b;
}
function ordnerHolen(name, eltern) { const it = eltern.getFoldersByName(name); return it.hasNext() ? it.next() : eltern.createFolder(name); }
function antwort(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
