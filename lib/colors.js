// Aceita nomes (purple), #hex, hex sem # (FF0000) ou %23FF0000. Retorna cor segura p/ SVG.
const NAMED = /^[a-z]{3,20}$/i;
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function parseColor(value, fallback) {
  if (!value) return fallback;
  let v = decodeURIComponent(String(value)).trim();
  if (HEX.test(v)) return v.startsWith('#') ? v : `#${v}`;
  if (NAMED.test(v)) return v.toLowerCase();
  return fallback;
}

export function clamp(n, min, max, fallback) {
  n = Number(n);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
