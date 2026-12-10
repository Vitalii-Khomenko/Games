// Hub page: theme, and a "Saved game" chip on cards whose game has a game in progress.
import { createNode, initPage, storageGet } from '../shared/game.js';

for (const card of document.querySelectorAll('.card[data-game]')) {
  const save = storageGet('games.' + card.dataset.game + '.save', null);
  if (save && save.active) {
    const chip = createNode('span', 'chip resume', 'Saved game');
    card.querySelector('.card-tags').prepend(chip);
    card.querySelector('.card-play').firstChild.textContent = 'Resume ';
  }
}

initPage();
