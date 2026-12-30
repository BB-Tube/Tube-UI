// Runs before the simulator's own code, only in the iPhone app. It offers the page the same "downloads" feature
// that it finds on claude.ai, done with the iPhone's share sheet, and a clipboard that works.
{
  const native = message => window.webkit.messageHandlers.native.postMessage(message);
  const base64 = blob => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });
  const downloads = { save: async ({ filename, data }) => native({ type: 'save', name: filename, data: await base64(data) }) };
  window.claude = { use: async name => (name === 'downloads' ? downloads : null) };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: text => native({ type: 'copy', text }) } });
  const mark = () => document.documentElement.classList.add('in-app'); // hides what only makes sense on claude.ai
  if (document.documentElement) mark(); else document.addEventListener('DOMContentLoaded', mark);
}
