// Encurtador de links próprio (substitui o spoo.me). Guarda em api/data/links.json (ou DATA_DIR).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ApiError } from './errors.js';
import { assertPublicUrl } from './http.js';

const DIR = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const FILE = path.join(DIR, 'links.json');
const MAX = 20000;
let db = null;

function load() {
  if (db) return db;
  try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { db = {}; }
  return db;
}
function save() {
  try { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(db)); }
  catch (e) { console.warn('[encurtar] não consegui salvar:', e.message); }
}
const ALPHA = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rnd = (n) => Array.from({ length: n }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');

export function shorten(longUrl, alias) {
  assertPublicUrl(longUrl);
  const links = load();
  let id = alias ? String(alias).trim() : '';
  if (id) {
    if (!/^[A-Za-z0-9_-]{3,32}$/.test(id)) throw new ApiError('Alias inválido (3-32 letras, números, _ ou -)', 400);
    if (links[id] && links[id] !== longUrl) throw new ApiError('Esse alias já existe', 409);
  } else {
    const same = Object.entries(links).find(([, v]) => v === longUrl);
    if (same) return same[0];
    do { id = rnd(6); } while (links[id]);
  }
  if (Object.keys(links).length >= MAX) delete links[Object.keys(links)[0]];
  links[id] = longUrl;
  save();
  return id;
}
export const resolve = (id) => load()[id] || null;
