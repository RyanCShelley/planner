/** The Apps Script that sends Gmail emails labelled "Helm" to the Helm Inbox. One copy per Gmail account. */
export function gmailScript(captureUrl: string, token = "PASTE_YOUR_HELM_CAPTURE_TOKEN") {
  return `// Helm Gmail capture: label an email "Helm" and it lands in your Helm Inbox within 5 minutes.
// After it's sent, the email moves from the "Helm" label to "Helm/Added".
const HELM_URL = '${captureUrl}';
const HELM_TOKEN = '${token}';
const LABEL = 'Helm';
const DONE = 'Helm/Added';

// Run this once (Run > setup). It makes the labels and checks every 5 minutes from then on.
function setup() {
  if (!GmailApp.getUserLabelByName(LABEL)) GmailApp.createLabel(LABEL);
  if (!GmailApp.getUserLabelByName(DONE)) GmailApp.createLabel(DONE);
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendToHelm').timeBased().everyMinutes(5).create();
  sendToHelm();
}

function sendToHelm() {
  const label = GmailApp.getUserLabelByName(LABEL);
  const done = GmailApp.getUserLabelByName(DONE);
  if (!label || !done) return;
  const account = Session.getActiveUser().getEmail();
  for (const thread of label.getThreads(0, 20)) {
    const messages = thread.getMessages();
    const msg = messages[messages.length - 1];
    const res = UrlFetchApp.fetch(HELM_URL, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + HELM_TOKEN },
      payload: JSON.stringify({
        message_id: msg.getId(),
        subject: msg.getSubject(),
        from: msg.getFrom(),
        account: account,
        text: msg.getPlainBody().slice(0, 3000),
        link: 'https://mail.google.com/mail/?authuser=' + encodeURIComponent(account) + '#all/' + msg.getId(),
      }),
    });
    const code = res.getResponseCode();
    if (code === 200) {
      thread.removeLabel(label);
      thread.addLabel(done);
    } else if (code === 401) {
      throw new Error('Helm did not accept the capture token. Make a new one in Helm: Settings > Capture.');
    } else {
      return; // Helm is busy or over the hourly limit: the next run tries again.
    }
  }
}
`;
}
