// Horóscopo do dia gerado localmente (sem site externo). Estável por signo + data (fuso de Brasília),
// ou seja: a mesma previsão o dia todo, e muda à meia-noite.
import { ApiError } from './errors.js';

const SIGNOS = {
  aries: ['Áries', '21/03 a 19/04', 'Fogo'], touro: ['Touro', '20/04 a 20/05', 'Terra'], gemeos: ['Gêmeos', '21/05 a 20/06', 'Ar'],
  cancer: ['Câncer', '21/06 a 22/07', 'Água'], leao: ['Leão', '23/07 a 22/08', 'Fogo'], virgem: ['Virgem', '23/08 a 22/09', 'Terra'],
  libra: ['Libra', '23/09 a 22/10', 'Ar'], escorpiao: ['Escorpião', '23/10 a 21/11', 'Água'], sagitario: ['Sagitário', '22/11 a 21/12', 'Fogo'],
  capricornio: ['Capricórnio', '22/12 a 19/01', 'Terra'], aquario: ['Aquário', '20/01 a 18/02', 'Ar'], peixes: ['Peixes', '19/02 a 20/03', 'Água'],
};

const GERAL = [
  'O dia pede calma: resolva uma coisa de cada vez e tudo vai fluir melhor do que você imagina.',
  'Uma conversa inesperada pode abrir uma porta que você nem sabia que existia.',
  'Sua intuição está afiada hoje. Confie nela antes de pedir a opinião de todo mundo.',
  'Hoje é um bom dia para terminar o que ficou pela metade e sentir o peso saindo das costas.',
  'A energia está alta, mas cuidado para não gastar tudo logo cedo. Reserve fôlego para a noite.',
  'Alguém próximo precisa de um gesto simples seu. Pouco esforço, muito significado.',
  'Mudanças pequenas na rotina trazem uma sensação de renovação. Experimente algo diferente.',
  'Evite responder no impulso. Respirar fundo vai te poupar de um mal-entendido.',
  'Boas notícias podem chegar por quem você menos espera. Fique de olho nas mensagens.',
  'O momento favorece planejar. Anote as ideias, porque uma delas vale ouro.',
];
const AMOR = [
  'No amor, sinceridade vale mais que qualquer jogo. Fale o que sente.',
  'Quem está sozinho pode se surpreender com um olhar que dura mais que o normal.',
  'A dois, dediquem tempo de qualidade: menos tela, mais presença.',
  'Um velho sentimento pode voltar à tona. Avalie se faz sentido antes de agir.',
  'Carinho e bom humor resolvem qualquer tensão que apareça hoje.',
];
const TRABALHO = [
  'No trabalho, sua dedicação começa a ser notada. Mostre resultado sem alarde.',
  'Evite tomar decisões grandes sem checar os detalhes. Revisar duas vezes salva o dia.',
  'Parcerias funcionam melhor que esforço solitário. Peça ajuda sem medo.',
  'Uma oportunidade de aprender algo novo aparece. Vale a pena abraçar.',
  'Organização é a palavra-chave: lista de tarefas na mão e foco no que importa.',
];
const DINHEIRO = [
  'Com o dinheiro, segure os gastos por impulso; o que parece urgente talvez possa esperar.',
  'Um acerto financeiro pendente tende a se resolver de forma favorável.',
  'Bom momento para guardar um pouco, mesmo que seja pouco.',
  'Cuidado com promessas fáceis: se é bom demais, desconfie.',
  'Uma economia inesperada aparece se você comparar preços antes de comprar.',
];
const SAUDE = [
  'Cuide do sono e da água hoje; o corpo agradece.',
  'Uma caminhada curta vai clarear a cabeça mais do que um café extra.',
  'Atenção à postura e às pausas se você passa muito tempo sentado.',
  'Respire fundo e alongue: a tensão acumulada nos ombros vai embora.',
  'Alimentação leve ajuda a manter a disposição até o fim do dia.',
];
const CORES = ['azul', 'verde', 'vermelho', 'amarelo', 'roxo', 'laranja', 'branco', 'rosa', 'dourado', 'prata', 'turquesa', 'lilás'];

function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function horoscopo(signoRaw) {
  const key = String(signoRaw || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const s = SIGNOS[key];
  if (!s) throw new ApiError('Signo inválido', 400);
  const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
  const r = rng(hash(`${key}|${dia}`));
  const pick = (a) => a[Math.floor(r() * a.length)];
  const previsao = [pick(GERAL), pick(AMOR), pick(TRABALHO), pick(DINHEIRO), pick(SAUDE)].join('\n\n')
    + `\n\n🍀 *Número da sorte:* ${1 + Math.floor(r() * 60)}\n🎨 *Cor do dia:* ${pick(CORES)}`;
  return { signo: key, nome: s[0], periodo: s[1], elemento: s[2], dia, previsao, imagem: null, url: null };
}
