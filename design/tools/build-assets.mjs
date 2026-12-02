#!/usr/bin/env node
/**
 * Erzeugt alle Design-SVGs (Charaktere, Tempo-Tiere, Spiel-Requisiten, Deko) aus Bauteilen.
 * Aufruf: node design/tools/build-assets.mjs
 *
 * Die SVGs sind das Ergebnis und liegen versioniert in src/ui/assets. Wer eine Figur ändern
 * will, ändert die Bauteile hier und lässt das Skript neu laufen. So bleiben alle Stimmungen
 * einer Figur gleich gebaut.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = (rel, svg) => {
  const path = fileURLToPath(new URL(`../../src/ui/assets/${rel}`, import.meta.url));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, svg.trim() + '\n');
};

const svg = (w, h, body, title) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img"><title>${title}</title>${body}</svg>`;

const stroke = (d, color, width) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Vierzackiger Funkelstern. */
const sparkle = (x, y, r, color) =>
  `<path d="M${x} ${y - r} Q${x + r * 0.22} ${y - r * 0.22} ${x + r} ${y} Q${x + r * 0.22} ${y + r * 0.22} ${x} ${y + r} Q${x - r * 0.22} ${y + r * 0.22} ${x - r} ${y} Q${x - r * 0.22} ${y - r * 0.22} ${x} ${y - r}Z" fill="${color}"/>`;

const drop = (x, y, color) =>
  `<path d="M${x} ${y} Q${x + 7} ${y + 11} ${x + 4} ${y + 15} Q${x} ${y + 18} ${x - 4} ${y + 15} Q${x - 7} ${y + 11} ${x} ${y}Z" fill="${color}"/>`;

/* ------------------------------------------------------------------ */
/* Flinn, der Fuchs (Waldlichtung)                                     */
/* ------------------------------------------------------------------ */

const FOX = {
  fur: '#e8762e',
  shade: '#c85d1d',
  cream: '#fff4e3',
  innerEar: '#ffd9bd',
  dark: '#3b2618',
  eye: '#24170e',
  blush: '#f59a78',
  scarf: '#2f6b45',
  scarfLight: '#4f8f5f',
  mouth: '#8a2f1c',
  tongue: '#f08a7a',
};

function foxHead(mood) {
  const f = FOX;
  const ears = `
    <path d="M44 84 Q44 44 58 20 Q78 32 96 54Z" fill="${f.fur}"/>
    <path d="M56 72 Q57 50 63 36 Q75 45 86 58Z" fill="${f.innerEar}"/>
    <path d="M58 20 Q52 30 50 40 Q56 33 66 28Z" fill="${f.dark}"/>
    <path d="M156 84 Q156 44 142 20 Q122 32 104 54Z" fill="${f.fur}"/>
    <path d="M144 72 Q143 50 137 36 Q125 45 114 58Z" fill="${f.innerEar}"/>
    <path d="M142 20 Q148 30 150 40 Q144 33 134 28Z" fill="${f.dark}"/>`;
  const head = `
    <path d="M40 100 L24 114 L50 116Z" fill="${f.fur}"/>
    <path d="M160 100 L176 114 L150 116Z" fill="${f.fur}"/>
    <path d="M36 96 C36 60 66 42 100 42 C134 42 164 60 164 96 C164 118 136 134 100 134 C64 134 36 118 36 96Z" fill="${f.fur}"/>
    <path d="M40 102 C58 96 86 98 100 114 C114 98 142 96 160 102 C156 122 130 134 100 134 C70 134 44 122 40 102Z" fill="${f.cream}"/>`;
  const blush = `
    <ellipse cx="60" cy="108" rx="8" ry="4.5" fill="${f.blush}" opacity="0.6"/>
    <ellipse cx="140" cy="108" rx="8" ry="4.5" fill="${f.blush}" opacity="0.6"/>`;
  const nose = `<ellipse cx="100" cy="113" rx="9" ry="6.5" fill="${f.dark}"/><ellipse cx="97" cy="111" rx="3" ry="1.8" fill="#fff" opacity="0.5"/>`;
  const openEyes = (dy = 0) => `
    <ellipse cx="75" cy="${88 + dy}" rx="7.5" ry="9.5" fill="${f.eye}"/>
    <ellipse cx="125" cy="${88 + dy}" rx="7.5" ry="9.5" fill="${f.eye}"/>
    <circle cx="77.8" cy="${84 + dy}" r="3" fill="#fff"/>
    <circle cx="127.8" cy="${84 + dy}" r="3" fill="#fff"/>`;
  let face;
  if (mood === 'cheer') {
    face =
      stroke('M66 91 Q75 79 84 91', f.eye, 4.5) +
      stroke('M116 91 Q125 79 134 91', f.eye, 4.5) +
      `<path d="M89 120 Q100 140 111 120Z" fill="${f.mouth}"/><ellipse cx="100" cy="129" rx="5" ry="3.5" fill="${f.tongue}"/>`;
  } else if (mood === 'oops') {
    face =
      openEyes(2) +
      stroke('M64 75 L84 70', f.dark, 3.5) +
      stroke('M116 70 L136 75', f.dark, 3.5) +
      `<ellipse cx="100" cy="125" rx="4.5" ry="5" fill="${f.mouth}"/>`;
  } else {
    face = openEyes() + stroke('M91 120 Q95.5 125 100 120 Q104.5 125 109 120', f.dark, 2.6);
  }
  return ears + head + blush + nose + face;
}

function foxBody(mood) {
  const f = FOX;
  const tail = `
    <path d="M124 182 C160 192 192 170 188 132 C186 112 172 98 160 106 C150 113 164 126 160 146 C155 164 138 170 122 166Z" fill="${f.fur}"/>
    <path d="M188 132 C186 112 172 98 160 106 C155 110 156 117 161 122 C171 117 183 121 188 132Z" fill="${f.cream}"/>`;
  const body = `
    <ellipse cx="100" cy="160" rx="39" ry="34" fill="${f.fur}"/>
    <ellipse cx="100" cy="166" rx="24" ry="24" fill="${f.cream}"/>
    <ellipse cx="81" cy="192" rx="14" ry="7" fill="${f.dark}"/>
    <ellipse cx="119" cy="192" rx="14" ry="7" fill="${f.dark}"/>`;
  const scarf = `
    <path d="M64 126 Q100 144 136 126 L138 140 Q100 158 62 140Z" fill="${f.scarf}"/>
    <path d="M114 142 L128 174 L113 172 L104 147Z" fill="${f.scarf}"/>
    ${stroke('M80 137 L78 145', f.scarfLight, 3)}${stroke('M100 141 L100 149', f.scarfLight, 3)}${stroke('M120 137 L122 145', f.scarfLight, 3)}`;
  const arm = (x1, y1, x2, y2) =>
    stroke(`M${x1} ${y1} L${x2} ${y2}`, f.fur, 18) +
    `<circle cx="${x2}" cy="${y2 + (y2 > y1 ? 3 : -3)}" r="9.5" fill="${f.dark}"/>`;
  let arms;
  let armsFront = '';
  if (mood === 'cheer') arms = arm(72, 140, 42, 104) + arm(128, 140, 158, 104);
  else if (mood === 'oops') {
    arms = arm(72, 142, 64, 170);
    armsFront = arm(132, 140, 156, 100);
  } else arms = arm(72, 142, 64, 170) + arm(128, 142, 136, 170);
  return { back: tail, body: body + arms + scarf, front: armsFront };
}

function fox(mood) {
  const b = foxBody(mood);
  let extra = '';
  if (mood === 'cheer')
    extra =
      sparkle(30, 44, 9, '#f0b323') +
      sparkle(172, 52, 7, '#f0b323') +
      sparkle(20, 92, 5, '#f0b323');
  if (mood === 'oops') extra = drop(168, 64, '#8fd3f5');
  const names = { neutral: 'Flinn, der Fuchs', cheer: 'Flinn jubelt', oops: 'Flinn sagt hoppla' };
  return svg(200, 200, b.back + b.body + foxHead(mood) + b.front + extra, names[mood]);
}

/** Flinn schaut über eine Kante (oben auf der Tastatur). */
function foxPeek() {
  const paw = (x) =>
    `<ellipse cx="${x}" cy="132" rx="15" ry="10" fill="${FOX.fur}"/><ellipse cx="${x}" cy="136" rx="13" ry="7" fill="${FOX.dark}"/>`;
  return svg(
    200,
    140,
    `<g transform="translate(0 4)">${foxHead('neutral')}</g>${paw(62)}${paw(138)}`,
    'Flinn schaut über die Tastatur',
  );
}

/* ------------------------------------------------------------------ */
/* Okti, die Krake (Korallenriff)                                      */
/* ------------------------------------------------------------------ */

const OCTO = {
  body: '#8c6bd8',
  shade: '#7254c2',
  spot: '#b49bf0',
  cup: '#f6d3ee',
  pupil: '#1f1640',
  blush: '#ff9cb8',
  mouth: '#4a2a7a',
  tongue: '#ff8aa8',
  star: '#ff7f6e',
};

const OCTO_LEGS = [
  'M62 124 C48 148 30 158 36 176 C40 188 54 184 51 174',
  'M78 130 C72 154 66 170 74 188',
  'M93 132 C92 158 94 174 88 190',
  'M107 132 C108 158 106 174 112 190',
  'M122 130 C128 154 134 170 126 188',
  'M138 124 C152 148 170 158 164 176 C160 188 146 184 149 174',
];

function octoArms(mood) {
  const o = OCTO;
  const restL = 'M54 110 C34 116 22 132 30 146 C36 156 48 150 43 141';
  const restR = 'M146 110 C166 116 178 132 170 146 C164 156 152 150 157 141';
  const upL = 'M54 104 C34 92 24 70 32 52 C38 42 50 48 45 57';
  const upR = 'M146 104 C166 92 176 70 168 52 C162 42 150 48 155 57';
  const scratch = 'M148 108 C170 98 176 70 160 52 C154 46 146 50 148 56';
  const arms = mood === 'cheer' ? [upL, upR] : mood === 'oops' ? [restL] : [restL, restR];
  const front = mood === 'oops' ? stroke(scratch, o.body, 15) : '';
  return { back: arms.map((d) => stroke(d, o.body, 15)).join(''), front };
}

function octoHead(mood) {
  const o = OCTO;
  const head = `
    <path d="M44 100 C44 44 156 44 156 100 C156 124 140 136 100 136 C60 136 44 124 44 100Z" fill="${o.body}"/>
    <path d="M58 64 C70 50 88 46 100 46 C82 52 68 62 62 76Z" fill="#fff" opacity="0.18"/>
    <circle cx="66" cy="78" r="6" fill="${o.spot}"/><circle cx="132" cy="64" r="4.5" fill="${o.spot}"/>
    <circle cx="144" cy="88" r="5.5" fill="${o.spot}"/><circle cx="54" cy="100" r="3.5" fill="${o.spot}"/>
    <path d="M118 50 l4.5 9 10 1.2 -7.4 6.8 2 9.8 -9.1 -5 -9 5 2 -9.8 -7.4 -6.8 10 -1.2Z" fill="${o.star}" stroke="#e8604f" stroke-width="1.5" stroke-linejoin="round"/>`;
  const eyes = (px, py) => `
    <ellipse cx="80" cy="98" rx="15" ry="17" fill="#fff"/><ellipse cx="120" cy="98" rx="15" ry="17" fill="#fff"/>
    <circle cx="${80 + px}" cy="${100 + py}" r="9" fill="${o.pupil}"/><circle cx="${120 + px}" cy="${100 + py}" r="9" fill="${o.pupil}"/>
    <circle cx="${83.5 + px}" cy="${96 + py}" r="3.2" fill="#fff"/><circle cx="${123.5 + px}" cy="${96 + py}" r="3.2" fill="#fff"/>`;
  const blush = `<ellipse cx="62" cy="116" rx="7" ry="4" fill="${o.blush}" opacity="0.7"/><ellipse cx="138" cy="116" rx="7" ry="4" fill="${o.blush}" opacity="0.7"/>`;
  let face;
  if (mood === 'cheer') {
    face =
      stroke('M68 102 Q80 88 92 102', o.pupil, 5) +
      stroke('M108 102 Q120 88 132 102', o.pupil, 5) +
      `<path d="M90 119 Q100 136 110 119Z" fill="${o.mouth}"/><ellipse cx="100" cy="127" rx="4.5" ry="3" fill="${o.tongue}"/>`;
  } else if (mood === 'oops') {
    face =
      eyes(-2, -4) +
      stroke('M66 76 L88 72', o.mouth, 3.5) +
      stroke('M112 72 L134 76', o.mouth, 3.5) +
      stroke('M93 125 Q97 121 100 125 Q103 129 107 125', o.mouth, 2.8);
  } else {
    face = eyes(0, 0) + stroke('M91 122 Q100 130 109 122', o.mouth, 3);
  }
  return head + blush + face;
}

function octo(mood) {
  const o = OCTO;
  const legs = OCTO_LEGS.map((d) => stroke(d, o.body, 16)).join('');
  const cups = [
    [40, 174],
    [50, 168],
    [74, 182],
    [89, 184],
    [111, 184],
    [126, 182],
    [150, 168],
    [160, 174],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="${o.cup}"/>`)
    .join('');
  const arms = octoArms(mood);
  let extra = '';
  if (mood === 'cheer')
    extra = `<circle cx="24" cy="36" r="6" fill="none" stroke="#7fd1e0" stroke-width="2.5"/><circle cx="178" cy="30" r="8" fill="none" stroke="#7fd1e0" stroke-width="2.5"/><circle cx="186" cy="56" r="4" fill="none" stroke="#7fd1e0" stroke-width="2"/>`;
  if (mood === 'oops') extra = drop(36, 58, '#7fd1e0');
  const names = { neutral: 'Okti, die Krake', cheer: 'Okti jubelt', oops: 'Okti sagt hoppla' };
  return svg(200, 200, arms.back + legs + cups + octoHead(mood) + arms.front + extra, names[mood]);
}

/** Ein Krakenarm, der sich an der Tastaturseite hochrollt. Rechts per CSS gespiegelt. */
function octoArm() {
  const o = OCTO;
  const d = 'M44 196 C44 150 18 132 20 96 C22 64 46 56 50 36 C53 22 40 14 32 22 C26 28 32 36 38 32';
  const cups = [
    [30, 150],
    [25, 128],
    [26, 106],
    [32, 84],
    [42, 66],
  ]
    .map(([x, y]) => `<circle cx="${x + 10}" cy="${y}" r="3.2" fill="${o.cup}"/>`)
    .join('');
  return svg(
    60,
    200,
    stroke(d, o.body, 18) +
      stroke(d, o.shade, 4).replace(
        'stroke-width="4"',
        'stroke-width="4" stroke-dasharray="1 16" opacity="0.5"',
      ) +
      cups,
    'Krakenarm',
  );
}

/* ------------------------------------------------------------------ */
/* Uli, die Eule (Sternennacht)                                         */
/* ------------------------------------------------------------------ */

const OWL = {
  body: '#a7744b',
  shade: '#845733',
  belly: '#f3dfbd',
  mark: '#d4ad82',
  disk: '#f8ead0',
  ring: '#ffcf4d',
  pupil: '#1d1530',
  beak: '#f39c34',
  beakDark: '#d97e1c',
  blush: '#f3a08c',
};

function owlBody(mood) {
  const w = OWL;
  const wingL = {
    neutral: 'M46 110 C30 134 32 166 56 180 C62 152 60 128 46 110Z',
    cheer: 'M48 112 C28 100 14 74 18 52 C36 62 52 86 58 110Z',
    oops: 'M46 110 C30 134 32 166 56 180 C62 152 60 128 46 110Z',
  }[mood];
  const wingR = {
    neutral: 'M154 110 C170 134 168 166 144 180 C138 152 140 128 154 110Z',
    cheer: 'M152 112 C172 100 186 74 182 52 C164 62 148 86 142 110Z',
    oops: '',
  }[mood];
  const marks = [
    'M84 142 Q88 147 92 142',
    'M100 142 Q104 147 108 142',
    'M92 156 Q96 161 100 156',
    'M108 156 Q112 161 116 156',
    'M76 156 Q80 161 84 156',
    'M86 170 Q90 175 94 170',
    'M104 170 Q108 175 112 170',
  ]
    .map((d) => stroke(d, w.mark, 3))
    .join('');
  const toes = [80, 86, 92, 108, 114, 120]
    .map((x) => `<ellipse cx="${x}" cy="194" rx="3.6" ry="5" fill="${w.beak}"/>`)
    .join('');
  const body = `
    <path d="M60 64 L50 26 L84 50Z" fill="${w.body}"/><path d="M140 64 L150 26 L116 50Z" fill="${w.body}"/>
    <path d="M100 40 C150 40 164 90 162 130 C160 168 134 192 100 192 C66 192 40 168 38 130 C36 90 50 40 100 40Z" fill="${w.body}"/>
    <ellipse cx="100" cy="154" rx="36" ry="34" fill="${w.belly}"/>${marks}${toes}`;
  return {
    back:
      mood === 'cheer'
        ? `<path d="${wingL}" fill="${w.shade}"/><path d="${wingR}" fill="${w.shade}"/>`
        : '',
    body,
    front:
      mood === 'cheer'
        ? ''
        : `<path d="${wingL}" fill="${w.shade}"/>${wingR ? `<path d="${wingR}" fill="${w.shade}"/>` : ''}`,
  };
}

function owlFace(mood) {
  const w = OWL;
  const disk = `<circle cx="77" cy="92" r="29" fill="${w.disk}"/><circle cx="123" cy="92" r="29" fill="${w.disk}"/>`;
  const beak = `<path d="M91 108 Q100 104 109 108 L101.5 123 Q100 126 98.5 123Z" fill="${w.beak}"/>`;
  const blush = `<ellipse cx="62" cy="114" rx="7" ry="4" fill="${w.blush}" opacity="0.7"/><ellipse cx="138" cy="114" rx="7" ry="4" fill="${w.blush}" opacity="0.7"/>`;
  const eyes = (px, py) => `
    <circle cx="77" cy="92" r="19" fill="${w.ring}"/><circle cx="123" cy="92" r="19" fill="${w.ring}"/>
    <circle cx="${77 + px}" cy="${94 + py}" r="11.5" fill="${w.pupil}"/><circle cx="${123 + px}" cy="${94 + py}" r="11.5" fill="${w.pupil}"/>
    <circle cx="${81.5 + px}" cy="${89 + py}" r="4.2" fill="#fff"/><circle cx="${127.5 + px}" cy="${89 + py}" r="4.2" fill="#fff"/>`;
  if (mood === 'cheer')
    return (
      disk +
      stroke('M64 96 Q77 80 90 96', w.pupil, 5.5) +
      stroke('M110 96 Q123 80 136 96', w.pupil, 5.5) +
      blush +
      `<path d="M91 108 Q100 104 109 108 L104 116 Q100 112 96 116Z" fill="${w.beak}"/><path d="M95 117 Q100 113 105 117 L101 125 Q100 127 99 125Z" fill="${w.beakDark}"/>`
    );
  if (mood === 'oops')
    return (
      disk +
      eyes(3, -4) +
      stroke('M58 66 L84 64', w.shade, 4) +
      stroke('M116 64 L142 66', w.shade, 4) +
      blush +
      beak
    );
  return disk + eyes(0, 0) + blush + beak;
}

function owl(mood) {
  const b = owlBody(mood);
  let extra = '';
  if (mood === 'cheer')
    extra =
      sparkle(28, 32, 9, '#ffd36b') +
      sparkle(176, 36, 7, '#ffd36b') +
      sparkle(186, 92, 5, '#ffd36b');
  if (mood === 'oops') extra = drop(168, 50, '#9fd4f2');
  const scratch =
    mood === 'oops'
      ? `<path d="M154 112 C172 100 176 74 160 58 C152 76 146 96 144 112Z" fill="${OWL.shade}"/>`
      : '';
  const names = { neutral: 'Uli, die Eule', cheer: 'Uli jubelt', oops: 'Uli sagt hoppla' };
  return svg(200, 200, b.back + b.body + owlFace(mood) + b.front + scratch + extra, names[mood]);
}

/** Uli sitzt auf einem Ast (über der Übungskarte). */
function owlPerch() {
  const branch = `
    <path d="M0 190 C60 182 120 186 180 178 C206 175 226 170 240 166 L240 178 C222 184 200 190 180 192 C120 198 60 200 0 202Z" fill="#5b3f2e"/>
    <path d="M196 176 C206 160 222 152 236 154 C226 164 212 172 196 176Z" fill="#4f8a62"/>
    <path d="M30 192 C22 176 8 170 -4 172 C6 182 18 190 30 192Z" fill="#4f8a62"/>`;
  return svg(
    240,
    210,
    `<g transform="translate(20 0)">${owl('neutral').replace(/^<svg[^>]*>|<\/svg>$|<title>[^<]*<\/title>/g, '')}</g>${branch}`,
    'Uli sitzt auf einem Ast',
  );
}

/* ------------------------------------------------------------------ */
/* Tempo-Tiere (gleich in allen Themes, IDs wie in scoring.ts)          */
/* ------------------------------------------------------------------ */

const eyePair = (y, dx = 9, r = 3.2) =>
  `<circle cx="${32 - dx}" cy="${y}" r="${r}" fill="#1f1a2e"/><circle cx="${32 + dx}" cy="${y}" r="${r}" fill="#1f1a2e"/><circle cx="${33 - dx}" cy="${y - 1}" r="1.1" fill="#fff"/><circle cx="${33 + dx}" cy="${y - 1}" r="1.1" fill="#fff"/>`;
const smile = (y) => stroke(`M27 ${y} Q32 ${y + 4} 37 ${y}`, '#1f1a2e', 2);

const TEMPO = {
  snail:
    `<circle cx="40" cy="30" r="20" fill="#e0a868"/>` +
    stroke(
      'M40 30 m-3 0 a3 3 0 1 1 6 0 a7 7 0 1 1 -14 0 a11 11 0 1 1 22 0 a15 15 0 0 1 -12 14.7',
      '#a8743f',
      3,
    ) +
    `<path d="M6 54 C6 40 14 34 24 34 C34 34 38 42 38 54Z" fill="#b8d98a"/>` +
    stroke('M18 36 L14 22', '#b8d98a', 3.5) +
    stroke('M26 35 L28 21', '#b8d98a', 3.5) +
    `<circle cx="14" cy="21" r="3.4" fill="#1f1a2e"/><circle cx="28" cy="20" r="3.4" fill="#1f1a2e"/>` +
    stroke('M17 46 Q22 50 27 46', '#1f1a2e', 2),
  turtle:
    `<ellipse cx="14" cy="50" rx="7" ry="5" fill="#9ccb72"/><ellipse cx="50" cy="50" rx="7" ry="5" fill="#9ccb72"/>` +
    `<path d="M4 44 C4 12 60 12 60 44 C60 50 4 50 4 44Z" fill="#4f8a3e"/>` +
    stroke('M14 30 L22 22 L32 26 L42 22 L50 30', '#3a6b2d', 2.2) +
    stroke('M22 22 L24 14 M42 22 L40 14 M32 26 L32 38', '#3a6b2d', 2.2) +
    `<path d="M6 44 C20 48 44 48 58 44" fill="none" stroke="#e3c27a" stroke-width="3"/>` +
    `<ellipse cx="32" cy="48" rx="13" ry="11" fill="#9ccb72"/>` +
    eyePair(46, 6, 2.6) +
    smile(51),
  rabbit:
    `<ellipse cx="22" cy="18" rx="6" ry="16" fill="#ebe6f0"/><ellipse cx="42" cy="18" rx="6" ry="16" fill="#ebe6f0"/>` +
    `<ellipse cx="22" cy="18" rx="3" ry="11" fill="#f6b8c8"/><ellipse cx="42" cy="18" rx="3" ry="11" fill="#f6b8c8"/>` +
    `<ellipse cx="32" cy="42" rx="20" ry="17" fill="#ebe6f0"/>` +
    eyePair(39, 8, 3) +
    `<ellipse cx="32" cy="46" rx="3" ry="2.2" fill="#f08aa6"/>` +
    stroke('M29 50 Q32 53 35 50', '#1f1a2e', 1.8),
  horse:
    `<path d="M14 22 L20 6 L28 18Z" fill="#a86a3d"/><path d="M50 22 L44 6 L36 18Z" fill="#a86a3d"/>` +
    `<path d="M14 26 C14 12 50 12 50 26 L48 48 C48 58 16 58 16 48Z" fill="#a86a3d"/>` +
    `<path d="M22 12 C26 4 38 4 42 12 C38 10 34 16 32 20 C30 16 26 10 22 12Z" fill="#5a3422"/>` +
    `<ellipse cx="32" cy="48" rx="15" ry="10" fill="#d8a77d"/>` +
    `<ellipse cx="26" cy="48" rx="2" ry="2.6" fill="#5a3422"/><ellipse cx="38" cy="48" rx="2" ry="2.6" fill="#5a3422"/>` +
    eyePair(30, 9, 3),
  cheetah:
    `<circle cx="16" cy="18" r="7" fill="#f2c14e"/><circle cx="48" cy="18" r="7" fill="#f2c14e"/>` +
    `<circle cx="16" cy="18" r="3.5" fill="#6b4a1f"/><circle cx="48" cy="18" r="3.5" fill="#6b4a1f"/>` +
    `<ellipse cx="32" cy="36" rx="22" ry="20" fill="#f2c14e"/>` +
    [
      [18, 26],
      [46, 26],
      [32, 20],
      [14, 38],
      [50, 38],
      [24, 20],
      [40, 20],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#6b4a1f"/>`)
      .join('') +
    `<ellipse cx="32" cy="45" rx="11" ry="8" fill="#fff6e0"/>` +
    eyePair(33, 8, 3) +
    stroke('M23 36 L24 46', '#6b4a1f', 2) +
    stroke('M41 36 L40 46', '#6b4a1f', 2) +
    `<path d="M29 42 L35 42 L32 45Z" fill="#3b2618"/>` +
    smile(47),
};
const TEMPO_NAMES = {
  snail: 'Schnecke',
  turtle: 'Schildkröte',
  rabbit: 'Hase',
  horse: 'Pferd',
  cheetah: 'Gepard',
};

/* ------------------------------------------------------------------ */
/* Spiel-Requisiten                                                    */
/* ------------------------------------------------------------------ */

function racket() {
  const strings = [];
  for (let x = 22; x <= 58; x += 6) strings.push(`M${x} 10 L${x} 86`);
  for (let y = 16; y <= 84; y += 6) strings.push(`M12 ${y} L68 ${y}`);
  return svg(
    80,
    170,
    `<defs><clipPath id="h"><ellipse cx="40" cy="48" rx="25" ry="34"/></clipPath></defs>
     <ellipse cx="40" cy="48" rx="25" ry="34" fill="#ffffff" opacity="0.35"/>
     <g clip-path="url(#h)">${strings.map((d) => stroke(d, '#f4f1e8', 1.6)).join('')}</g>
     <ellipse cx="40" cy="48" rx="27" ry="36" fill="none" stroke="#ef5a48" stroke-width="7"/>
     <path d="M32 82 L40 100 L48 82" fill="none" stroke="#ef5a48" stroke-width="6" stroke-linejoin="round"/>
     <rect x="35" y="98" width="10" height="20" rx="3" fill="#d9b27c"/>
     <rect x="33.5" y="116" width="13" height="46" rx="6" fill="#33425c"/>
     ${stroke('M34 124 L46 130 M34 136 L46 142 M34 148 L46 154', '#4c5d7a', 2)}`,
    'Tennisschläger',
  );
}

function drum() {
  return svg(
    160,
    130,
    `<ellipse cx="80" cy="104" rx="62" ry="16" fill="#b8323a"/>
     <rect x="18" y="52" width="124" height="52" fill="#e04a4f"/>
     ${stroke('M18 58 L50 98 L80 58 L110 98 L142 58', '#ffd36b', 4)}
     <rect x="14" y="48" width="132" height="10" rx="5" fill="#f2c14e"/>
     <rect x="14" y="98" width="132" height="10" rx="5" fill="#f2c14e"/>
     <ellipse cx="80" cy="50" rx="62" ry="16" fill="#fff7e6" stroke="#f2c14e" stroke-width="5"/>
     ${stroke('M40 6 L70 40', '#8a5a34', 7)}<circle cx="70" cy="40" r="6" fill="#e9d2b0"/>
     ${stroke('M126 10 L96 42', '#8a5a34', 7)}<circle cx="96" cy="42" r="6" fill="#e9d2b0"/>`,
    'Trommel',
  );
}

function note() {
  return svg(
    40,
    48,
    `<path d="M14 8 L36 2 L36 34" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>
     <path d="M14 8 L14 40" fill="none" stroke="currentColor" stroke-width="5"/>
     <ellipse cx="9" cy="40" rx="8" ry="6" fill="currentColor"/><ellipse cx="31" cy="34" rx="8" ry="6" fill="currentColor"/>`,
    'Note',
  ).replace('<svg ', '<svg fill="#2b2a1f" color="#2b2a1f" ');
}

function flag() {
  const cells = [];
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 5; c++)
      if ((r + c) % 2 === 0)
        cells.push(
          `<rect x="${12 + c * 9}" y="${8 + r * 8}" width="9" height="8" fill="#1f2433"/>`,
        );
  return svg(
    64,
    96,
    `<rect x="6" y="4" width="5" height="90" rx="2.5" fill="#8a5a34"/>
     <rect x="12" y="8" width="45" height="32" fill="#ffffff"/>${cells.join('')}
     <rect x="12" y="8" width="45" height="32" fill="none" stroke="#1f2433" stroke-width="1.5"/>`,
    'Zielflagge',
  );
}

/* ------------------------------------------------------------------ */
/* Deko                                                                */
/* ------------------------------------------------------------------ */

function forestTrees() {
  const tree = (x, h, color) => {
    const w = h * 0.55;
    const y = 200 - h;
    return `<path d="M${x} ${y} L${x + w / 2} ${y + h * 0.4} L${x + w * 0.3} ${y + h * 0.4} L${x + w * 0.6} ${y + h * 0.72} L${x + w * 0.36} ${y + h * 0.72} L${x + w * 0.68} ${200} L${x - w * 0.68} ${200} L${x - w * 0.36} ${y + h * 0.72} L${x - w * 0.6} ${y + h * 0.72} L${x - w * 0.3} ${y + h * 0.4} L${x - w / 2} ${y + h * 0.4}Z" fill="${color}"/>`;
  };
  const back = [40, 150, 250, 380, 470, 590, 700, 820, 910, 1030, 1140]
    .map((x, i) => tree(x, 120 + ((i * 37) % 50), '#c9dbb3'))
    .join('');
  const front = [90, 210, 330, 520, 640, 760, 870, 980, 1100]
    .map((x, i) => tree(x, 80 + ((i * 29) % 40), '#a9c58e'))
    .join('');
  return svg(
    1200,
    200,
    back + front + `<rect x="0" y="192" width="1200" height="8" fill="#a9c58e"/>`,
    'Waldrand',
  );
}

function forestWood() {
  const lines = [];
  for (let i = 0; i < 9; i++) {
    const y = 8 + i * 11;
    lines.push(
      `M0 ${y} C80 ${y + 3} 160 ${y - 3} 240 ${y + 2} C320 ${y + 6} 360 ${y - 2} 400 ${y}`,
    );
  }
  return svg(
    400,
    100,
    lines
      .map((d, i) => stroke(d, i % 3 === 0 ? '#8f5f33' : '#b07c48', i % 3 === 0 ? 2 : 1.2))
      .join('') +
      `<ellipse cx="120" cy="52" rx="14" ry="5" fill="none" stroke="#8f5f33" stroke-width="1.6"/><ellipse cx="310" cy="26" rx="9" ry="3.5" fill="none" stroke="#8f5f33" stroke-width="1.4"/>`,
    'Holzmaserung',
  ).replace('<svg ', '<svg opacity="0.55" ');
}

function oceanReef() {
  const weed = (x, h, color) =>
    stroke(
      `M${x} 200 C${x - 14} ${200 - h * 0.3} ${x + 14} ${200 - h * 0.6} ${x} ${200 - h}`,
      color,
      9,
    );
  const coral = (x, color) =>
    stroke(
      `M${x} 200 L${x} 160 M${x} 178 L${x - 16} 158 L${x - 18} 144 M${x} 170 L${x + 14} 150 L${x + 12} 136 M${x - 16} 158 L${x - 28} 150`,
      color,
      7,
    );
  const bubbles = [
    [180, 90, 6],
    [196, 70, 4],
    [640, 110, 7],
    [656, 86, 4],
    [1010, 60, 5],
  ]
    .map(
      ([x, y, r]) =>
        `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#9fd8e0" stroke-width="2"/>`,
    )
    .join('');
  return svg(
    1200,
    200,
    bubbles +
      [60, 260, 480, 700, 880, 1080].map((x, i) => weed(x, 90 + (i % 3) * 30, '#9fd0b4')).join('') +
      [150, 560, 980].map((x) => coral(x, '#ffb3a6')).join('') +
      `<path d="M0 190 C200 180 400 196 600 186 C800 178 1000 194 1200 186 L1200 200 L0 200Z" fill="#f0ddb6"/>`,
    'Riff',
  );
}

function oceanBubbles() {
  const b = [
    [20, 24, 5],
    [64, 70, 3],
    [110, 30, 4],
    [150, 82, 6],
    [190, 16, 3],
  ]
    .map(
      ([x, y, r]) =>
        `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#ffffff" stroke-width="1.6" opacity="0.7"/>`,
    )
    .join('');
  return svg(200, 100, b, 'Luftblasen');
}

function nightSky() {
  const dots = [
    [14, 20, 1.2],
    [70, 46, 1],
    [120, 12, 1.4],
    [168, 64, 1],
    [40, 90, 1.3],
    [100, 110, 1],
    [190, 130, 1.4],
    [20, 160, 1],
    [140, 170, 1.2],
    [80, 190, 1],
  ]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#dfe2ff" opacity="0.8"/>`)
    .join('');
  return svg(
    200,
    200,
    dots + sparkle(150, 30, 5, '#ffe9a8') + sparkle(50, 130, 4, '#ffe9a8'),
    'Sternenhimmel',
  );
}

function nightMoon() {
  return svg(
    120,
    120,
    `<circle cx="60" cy="60" r="56" fill="#ffd36b" opacity="0.12"/>
     <path d="M74 14 A46 46 0 1 0 106 76 A36 36 0 1 1 74 14Z" fill="#ffe29a"/>
     <circle cx="44" cy="66" r="5" fill="#f2c96a"/><circle cx="58" cy="90" r="3.5" fill="#f2c96a"/>`,
    'Mond',
  );
}

/* ------------------------------------------------------------------ */

for (const mood of ['neutral', 'cheer', 'oops']) {
  out(`characters/forest/fox-${mood}.svg`, fox(mood));
  out(`characters/ocean/octopus-${mood}.svg`, octo(mood));
  out(`characters/night/owl-${mood}.svg`, owl(mood));
}
out('characters/forest/fox-peek.svg', foxPeek());
out('characters/ocean/octopus-arm.svg', octoArm());
out('characters/night/owl-perch.svg', owlPerch());

for (const [id, body] of Object.entries(TEMPO))
  out(`tempo/${id}.svg`, svg(64, 64, body, TEMPO_NAMES[id]));

out('games/racket.svg', racket());
out('games/drum.svg', drum());
out('games/note.svg', note());
out('games/flag.svg', flag());

out('decor/forest-trees.svg', forestTrees());
out('decor/forest-wood.svg', forestWood());
out('decor/ocean-reef.svg', oceanReef());
out('decor/ocean-bubbles.svg', oceanBubbles());
out('decor/night-sky.svg', nightSky());
out('decor/night-moon.svg', nightMoon());

console.log('SVGs erzeugt in src/ui/assets');
