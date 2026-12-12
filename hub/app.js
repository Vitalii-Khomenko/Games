// Hub page: theme, a "Saved game" chip on cards whose game has a game in progress, and installing the app.
import { createNode, initPage, isAppleMobile, isServed, isStandalone, promptInstall, setStatus, storageGet } from '../shared/game.js';

for (const card of document.querySelectorAll('.card[data-game]')) {
  const save = storageGet('games.' + card.dataset.game + '.save', null);
  if (save && save.active) {
    const chip = createNode('span', 'chip resume', 'Saved game');
    card.querySelector('.card-tags').prepend(chip);
    card.querySelector('.card-play').firstChild.textContent = 'Resume ';
  }
}

/* ---------- install on the home screen (only when served over https, and not already installed) ---------- */

const installPanel = document.getElementById('install');
const installButton = document.getElementById('installBtn');
const installHelp = document.getElementById('installHelp');
function offerInstall(text, withButton) {
  installHelp.textContent = text;
  installButton.hidden = !withButton;
  installPanel.hidden = false;
}
if (isServed() && !isStandalone()) {
  if (isAppleMobile()) offerInstall('In Safari, tap Share (the square with an arrow), then “Add to Home Screen”. Games then opens full screen and plays offline.', false);
  document.addEventListener('installable', () => offerInstall('One tap adds Games to your home screen: full screen, every game, and it plays offline.', true));
  // Browsers that never offer the button (Firefox, Samsung Internet…) have it in their menu.
  setTimeout(() => {
    if (installPanel.hidden && /android/i.test(navigator.userAgent)) {
      offerInstall('Open the browser menu (⋮) and choose “Install app” or “Add to Home screen”. Games then opens full screen and plays offline.', false);
    }
  }, 2500);
  installButton.addEventListener('click', async () => {
    if (await promptInstall()) {
      installPanel.hidden = true;
      setStatus('Installed — Games is on your home screen.', 'success');
    } else installButton.hidden = true;
  });
  document.addEventListener('installed', () => {
    installPanel.hidden = true;
    setStatus('Installed — Games is on your home screen.', 'success');
  });
}

initPage();
