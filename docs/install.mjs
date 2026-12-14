const button = document.getElementById('install');
const hint = document.getElementById('installHelp');
let promptEvent;
function status() {
  button.hidden = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}
status();
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event;
  status();
});
window.addEventListener('appinstalled', () => { promptEvent = null; button.hidden = true; hint.hidden = true; });
button.addEventListener('click', async () => {
  if (promptEvent) {
    const pending = promptEvent;
    promptEvent = null;
    try {
      await pending.prompt();
      const choice = await pending.userChoice;
      hint.hidden = true;
      if (choice.outcome === 'accepted') button.hidden = true;
    } catch { hint.hidden = false; }
  } else { hint.hidden = !hint.hidden; }
});
document.getElementById('hideInstall').onclick=()=>{hint.hidden=true;button.focus()};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).catch(()=>{});
