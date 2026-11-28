// Um estilo próprio para cada comando do menu de logos (cores, tipo de fundo e profundidade 3D).
// [fundoA, fundoB, preenchimento, contorno, brilho, tipoFundo, profundidade, corDaProfundidade, maiusculas]
// tipoFundo: diag | radial | burst | stripes | checker | wave | flat
const T = {
  // ---- 1 texto
  amongus:        ['0b1230', '1c2a6b', 'ff3b3b', '1a1a1a', 'ff3b3b', 'radial', 6, '7a0f0f', 1],
  royal:          ['1a0836', '4b1d8f', 'ffd75e', '6b4a00', 'ffb800', 'radial', 5, '8a6a00', 0],
  mascotemetal:   ['0d0f12', '4b5663', 'e6ecf2', '2a3138', 'aab8c8', 'burst10', 7, '1a1f24', 1],
  firework:       ['05061a', '1a1f5a', 'fff1a8', 'ff5a00', 'ffb300', 'burst16', 0, '000000', 0],
  summerbeach:    ['2ec4ff', 'ffe9a8', 'ffffff', '0a7fb3', 'ffffff', 'diag', 4, 'ff9a3d', 0],
  cloudsky:       ['4aa8ff', 'e8f5ff', 'ffffff', '4a86c5', 'ffffff', 'diag', 3, '9cc7f0', 0],
  techstyle:      ['02121a', '053747', '7df9ff', '00a2c7', '00e5ff', 'checker', 0, '000000', 1],
  watercolor:     ['ffd1e8', 'c9e4ff', '5a2d82', 'ffffff', 'ffffff', 'wave', 0, '000000', 0],
  ligatures:      ['1b1b2f', '3d2c5e', 'ffffff', 'ff7ad9', 'ff7ad9', 'diag', 2, 'b0328f', 0],
  graffitistyle:  ['2b2b2b', '555555', 'ffe14a', 'ff2d75', 'ff2d75', 'stripes', 6, '111111', 1],
  frozen:         ['021b3a', '2e8bd6', 'eaffff', '7fd8ff', '4fc3ff', 'radial', 0, '000000', 0],
  colorful:       ['ff3d81', '3dc7ff', 'ffffff', 'ffd23d', 'ffd23d', 'wave', 4, '5a1a8a', 0],
  balloon:        ['ff9ec7', 'ffe0ee', 'ff3b6b', 'ffffff', 'ff3b6b', 'radial', 6, 'b0143c', 0],
  multicolor:     ['7b2ff7', '00e0b0', 'ffffff', 'ff2bd6', 'ffffff', 'wave', 0, '000000', 0],
  metal:          ['1a1d21', '6a7480', 'f2f5f8', '394149', 'ffffff', 'diag', 6, '20252a', 0],
  doubleexposure: ['1f3b5c', 'e29a6b', 'ffffff', '142238', 'ffffff', 'wave', 0, '000000', 0],
  mascoteneon:    ['0b0221', '2a0a5e', 'ffffff', 'ff2bd6', 'ff2bd6', 'stripes', 0, '000000', 1],
  eraser:         ['f4f4f4', 'dcdcdc', '333333', 'ffffff', 'ffffff', 'checker', 0, '000000', 0],
  america:        ['1d2f6f', 'b3202a', 'ffffff', '0f1a45', 'ffffff', 'stripes', 4, '0f1a45', 1],
  snow:           ['0b1f3a', '6aa6e8', 'ffffff', 'bfe6ff', 'ffffff', 'radial', 0, '000000', 0],
  sunset:         ['2b0a4a', 'ff7b3d', 'fff3d6', 'b23a48', 'ff9a5a', 'diag', 0, '000000', 0],
  halloween:      ['1a0a00', 'e85d04', 'ffa31a', '1a0a00', 'ff7a00', 'radial', 5, '2a1000', 1],
  blood:          ['050000', '4a0000', 'ff2a2a', '300000', 'ff0000', 'radial', 0, '000000', 0],
  hallobat:       ['0a0214', '3b0a5e', 'c77dff', '14041f', '9a4dff', 'diag', 4, '1c0733', 0],
  cemiterio:      ['0a0f0a', '2f3f34', 'cdd6cf', '101510', '7a8a7e', 'radial', 5, '0a0d0a', 0],
  ffavatar:       ['1a0f00', 'ff8a00', 'ffffff', 'ff6a00', 'ff8a00', 'burst12', 6, '7a2f00', 1],
  vintage3d:      ['f2e3c2', 'e3cd9c', 'c0392b', '3b1d0c', 'ffffff', 'stripes', 8, '7a2a1d', 1],
  hollywood:      ['000000', '3a3a3a', 'ffd75e', '4a3b00', 'ffd75e', 'radial', 3, '6b5200', 1],
  glitch:         ['050a1a', '0b1f4a', 'ffffff', '00e5ff', '00e5ff', 'stripes', 4, 'ff2bd6', 1],
  galaxy:         ['02010d', '2b1a6b', 'e6e0ff', '7b5cff', '9a7bff', 'radial', 0, '000000', 0],
  glossy:         ['0f2a5a', '2e7bff', 'ffffff', '0a1a3a', 'ffffff', 'diag', 4, '0a3a8a', 0],
  dragonfire:     ['1a0500', '7a1a00', 'ffd24a', 'ff5a00', 'ff3c00', 'burst14', 5, '3a0a00', 1],
  pubgavatar:     ['1f2a1a', '6b7a4a', 'f2e6b8', '1a2010', 'f2e6b8', 'diag', 5, '0f140a', 1],
  comics:         ['ffe14a', 'ffb300', 'ffffff', '111111', 'ffffff', 'burst24', 7, '111111', 1],
  // ---- 2 textos
  pornhub:        ['000000', '141414', 'ffffff', '000000', 'ff9900', 'flat', 0, '000000', 0],
  avengers:       ['0a1a3a', '1f4fa0', 'e6f0ff', 'c01020', '4f8bff', 'radial', 5, '5a0a12', 1],
  marvel:         ['b3000f', 'e5202d', 'ffffff', '600008', 'ffffff', 'burst18', 4, '600008', 1],
  deadpool:       ['1a0000', '8b0000', 'ffffff', '000000', 'ff1a1a', 'burst12', 5, '000000', 1],
};

const col = (h) => '0x' + h;
export const STYLE_TABLE = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, {
  bgA: col(v[0]), bgB: col(v[1]), fill: col(v[2]), edge: col(v[3]), glow: col(v[4]),
  bg: v[5], depth: v[6], depthColor: col(v[7]), upper: !!v[8], key: k,
}]));

const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Expressão geq (fator 0..1 de mistura entre as duas cores) para cada tipo de fundo. */
function factor(kind, W, H) {
  const n = Number((/\d+$/.exec(kind) || [12])[0]);
  const k = kind.replace(/\d+$/, '');
  switch (k) {
    case 'radial': return `min(1,hypot(X-${W / 2},Y-${H / 2})/${Math.hypot(W / 2, H / 2).toFixed(0)})`;
    case 'burst': return `(0.5+0.5*sin(atan2(Y-${H / 2},X-${W / 2})*${n}))`;
    case 'stripes': return `gt(sin((X+Y)/16),0)`;
    case 'checker': return `mod(floor(X/64)+floor(Y/64),2)`;
    case 'wave': return `(0.5+0.5*sin(X/110+sin(Y/70)*2.2))`;
    case 'flat': return `0`;
    default: return `((X/${W}+Y/${H})/2)`;           // diag
  }
}

/** Filtro de fundo (fonte lavfi + geq) para o estilo. */
export function backgroundFilter(st, W, H) {
  const a = rgb(st.bgA.slice(2)), b = rgb(st.bgB.slice(2));
  const f = factor(st.bg, W, H);
  const ch = (i) => `${a[i]}+(${b[i] - a[i]})*(${f})`;
  return `color=c=black:s=${W}x${H}:d=1,format=rgb24,geq=r='${ch(0)}':g='${ch(1)}':b='${ch(2)}',format=rgba`;
}
