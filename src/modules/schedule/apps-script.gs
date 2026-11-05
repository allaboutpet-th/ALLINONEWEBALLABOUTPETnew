/**
 * All About Pet: lets the website write the work schedule into this Google Sheet.
 *
 * Setup (once, by the sheet owner):
 * 1. In the sheet: Extensions > Apps Script. Paste this whole file, save.
 * 2. Project Settings > Script properties: add
 *      SUPABASE_URL  = https://<your-project>.supabase.co
 *      SUPABASE_KEY  = <the publishable / anon key>   (the public one, never the secret key)
 * 3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Deploy, allow access.
 * 4. Copy the Web app URL into the website: ตารางงาน > ตั้งค่าการเชื่อมชีต.
 *
 * Every request must carry the caller's website login; only owner, super_admin and admin may write.
 */
var EDIT_ROLES = ['owner', 'super_admin', 'admin'];

function doGet() {
  return out({ ok: true, sheet: SpreadsheetApp.getActive().getName() });
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    var url = props.getProperty('SUPABASE_URL');
    var key = props.getProperty('SUPABASE_KEY');
    if (!url || !key) return out({ ok: false, error: 'ยังไม่ได้ตั้ง SUPABASE_URL / SUPABASE_KEY ใน Script properties' });

    var headers = { apikey: key, Authorization: 'Bearer ' + body.token };
    var who = UrlFetchApp.fetch(url + '/auth/v1/user', { headers: headers, muteHttpExceptions: true });
    if (who.getResponseCode() !== 200) return out({ ok: false, error: 'กรุณาเข้าสู่ระบบใหม่' });
    var uid = JSON.parse(who.getContentText()).id;

    var links = JSON.parse(UrlFetchApp.fetch(url + '/rest/v1/user_roles?select=role_id&user_id=eq.' + uid, { headers: headers }).getContentText());
    var ids = links.map(function (l) { return l.role_id; });
    if (!ids.length) return out({ ok: false, error: 'ไม่มีสิทธิ์แก้ตารางงาน' });
    var roles = JSON.parse(UrlFetchApp.fetch(url + '/rest/v1/roles?select=key&id=in.(' + ids.join(',') + ')', { headers: headers }).getContentText());
    var allowed = roles.some(function (r) { return EDIT_ROLES.indexOf(r.key) >= 0; });
    if (!allowed) return out({ ok: false, error: 'แก้ได้เฉพาะ Owner, Super admin และ Admin' });

    var sheet = SpreadsheetApp.getActive().getSheetByName(body.tab);
    if (!sheet) return out({ ok: false, error: 'ไม่พบแท็บ ' + body.tab });
    (body.cells || []).forEach(function (c) {
      if (c.row > 0 && c.col > 0) sheet.getRange(c.row, c.col).setValue(String(c.value || ''));
    });
    return out({ ok: true, saved: (body.cells || []).length });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
