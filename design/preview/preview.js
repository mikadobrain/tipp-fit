/*
 * Nur für die Vorschau: baut die Tastatur aus einer Vorlage in jeden Platzhalter
 * und schaltet das Theme der Spiel-Entwürfe um. Gehört nicht zur App.
 */
const template = document.getElementById('tpl-keyboard');

for (const slot of document.querySelectorAll('.kb-slot')) {
  const known = new Set([...(slot.dataset.known ?? '')]);
  const fresh = new Set([...(slot.dataset.fresh ?? '')]);
  const target = slot.dataset.target ?? '';
  const keyboard = template.content.firstElementChild.cloneNode(true);
  for (const key of keyboard.querySelectorAll('.key')) {
    const char = key.dataset.char;
    key.style.flexGrow = key.dataset.w ?? '1';
    key.style.flexBasis = '0';
    const isTarget = key.dataset.code === target;
    const isKnown = char !== undefined && (known.has(char) || slot.dataset.known === '*');
    key.classList.add(isKnown || isTarget ? 'known' : 'unknown');
    if (char !== undefined && fresh.has(char)) key.classList.add('fresh');
    if (isTarget) key.classList.add('target');
  }
  slot.replaceWith(keyboard);
}

for (const group of document.querySelectorAll('[data-theme-switch]')) {
  const scope = document.getElementById(group.dataset.themeSwitch);
  for (const button of group.querySelectorAll('button')) {
    button.addEventListener('click', () => {
      scope.dataset.theme = button.value;
      for (const b of group.querySelectorAll('button'))
        b.setAttribute('aria-pressed', String(b === button));
    });
  }
}
