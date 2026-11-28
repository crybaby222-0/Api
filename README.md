# Nazuna API

API própria do bot (substitui a Vex API). Sem api-key, sem plano pago.
Sobe sozinha com `npm start`; para rodar separado: `npm run api`.

## Requisitos
- Node 20+. Nenhuma dependência npm extra (nada de módulos nativos — funciona no Termux).
- **ffmpeg** no sistema, com `libwebp` e `libfreetype` (desenha brat/welcome, converte mp3 e junta áudio+vídeo do mp4). A API avisa no início se faltar algo.
- **yt-dlp**: se não estiver instalado, a API baixa o binário do GitHub sozinha para `api/bin/`.
  No Termux use `pkg install python ffmpeg yt-dlp`.

## Variáveis de ambiente (opcionais)
| Variável | Padrão | Para quê |
|---|---|---|
| `API_PORT` | `3000` | Porta (se mudar, ajuste `api_url` no `config.json`) |
| `API_HOST` | `127.0.0.1` | Use `0.0.0.0` só se o bot estiver em outra máquina — e então defina `API_KEY` |
| `API_KEY` | vazio | Se definida, exige `?apikey=` nas rotas |
| `YTDLP_PATH` | — | Caminho do yt-dlp |
| `YTDLP_COOKIES` | — | Arquivo de cookies (em IP de servidor o YouTube costuma pedir login/"não sou robô") |
| `YTDLP_PROXY` | — | Proxy para o yt-dlp |

## Rotas
| Rota | Parâmetros | Retorno |
|---|---|---|
| `GET /api/canvas/brat` | `query`, `bg`, `text_color`, `blur` | webp 512x512 |
| `GET /api/canvas/bratvideo` | `query`, `bg`, `text_color`, `bpm`, `blur` | webp animado |
| `GET /api/pesquisa/youtube` | `query` | JSON com resultados |
| `GET /api/downloads/youtubemp3` | `query` (link), `quality` (kbps, 128) | JSON com `resposta.dlurl` |
| `GET /api/downloads/youtubemp4` | `query` (link), `quality` (altura, 360) | JSON com `resposta.dlurl` |
| `GET /api/pesquisa/tiktok`, `/api/downloads/tiktok` | `query` | JSON |
| `GET /api/pesquisa/letra` | `query` | JSON |
| `GET /api/canvas/welcome2` | `avatar`, `nome`, `texto`, `fundo`, `corMoldura`, `corLinhas`, `glow` | png |
| `GET /api/ferramentas/upscale` | `query` (URL), `scale` | png |
| `GET /health` | — | `{status:true}` |

Cores aceitam nome (`purple`), `#FF0000` ou `FF0000`. Arquivos do YouTube ficam em `/files/<nome>` por 30 min.

Não disponíveis (retornam erro 501 claro): Instagram, Pinterest, remover fundo, transcrição, logos e edits.

Se a API ficar em outro servidor, defina `API_KEY` e, no bot, `api_url` + `api_key` no `config.json` (veja também a versão Python, `nazuna-api-python`).

## Novas rotas (Pinterest, Instagram, logos, edits, remover fundo, transcrição)

| Rota | Observação |
|---|---|
| `/api/pesquisa/pinterest?query=` | busca de imagens (scraping — pode ser bloqueado pelo Pinterest) |
| `/api/pesquisas/pinterest?query=<link do pin>` | baixa imagem/vídeo de um pin |
| `/api/downloads/instagram?query=<link>` | posts/reels públicos (frágil; depende do Instagram) |
| `/api/logos/<tipo>`, `/api/duallogos/<tipo>`, `/api/edits/<tipo>` | gerados localmente com ffmpeg |
| `/api/ferramentas/removebg?query=<url da imagem>` | exige `REMOVEBG_API_KEY` (remove.bg) |
| `/api/ias/transcrever?query=<url do áudio>` | exige `GROQ_API_KEY` (ou `OPENAI_API_KEY`) |

Variáveis novas: `REMOVEBG_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`.
Sem a chave, essas duas rotas respondem 501 com uma mensagem clara.

## Sem yt-dlp (ex.: Katabump Node.js): provedores externos
| Variável | Para quê |
|---|---|
| `COBALT_URLS` | instâncias Cobalt separadas por vírgula (a sua, ou uma com chave) |
| `COBALT_API_KEY` | chave da instância, se exigir |
| `EXTRA_API_URL` | outra API qualquer; use `{url}`, `{kind}` (mp3/mp4), `{quality}` |

YouTube mp3/mp4 e Instagram tentam: Cobalt → EXTRA_API_URL → yt-dlp. A busca do YouTube cai para leitura direta da página se o yt-dlp não existir.

## IA (chat)
`/api/ias/chat?query=<pergunta>&context=<texto citado>` — usa `GROQ_API_KEY` (grátis, modelo `llama-3.3-70b-versatile`) ou `OPENAI_API_KEY`. Troque o modelo com `AI_MODEL`. No bot: `!ia <pergunta>`.

## Rotas que substituem sites externos do bot

| Rota | O que faz | Precisa de |
|---|---|---|
| `/api/pesquisa/spotify?query=` | busca músicas (resultado vem do YouTube) | yt-dlp ou raspagem do YouTube |
| `/api/downloads/spotify?query=<link do Spotify>` | lê nome/artista do link e baixa o áudio equivalente em MP3 | yt-dlp (ou Cobalt/`EXTRA_API_URL`) |
| `/api/downloads/social?query=<link>&tipo=video\|mp3` | Facebook, SoundCloud, Twitter/X, Kwai e outros | yt-dlp (ou Cobalt/`EXTRA_API_URL`) |
| `/api/pesquisa/soundcloud?query=` | busca no SoundCloud | yt-dlp |
| `/api/pesquisas/horoscopo?query=<signo>` | horóscopo do dia (gerado localmente, muda todo dia) | nada |
| `/api/image/classify?url=` | anti-porn: devolve `[{className, probability}]` | `OPENAI_API_KEY` **ou** `HF_TOKEN` **ou** `NSFW_API_URL` |
| `/api/encurtar?query=<url>&alias=` | encurtador próprio; os links ficam em `/s/<id>` (guarda em `api/data/links.json`, ou `DATA_DIR`) | `PUBLIC_URL` se a API estiver atrás de proxy |
| `/api/canvas/quote?nome=&texto=&avatar=` | figurinha de citação do `/qc` (PNG) | ffmpeg |

Variáveis novas: `OPENAI_API_KEY`/`HF_TOKEN`/`NSFW_API_URL` (anti-porn), `HF_NSFW_URL` (opcional), `DATA_DIR` (onde guardar os links encurtados).
No bot, se a API não responder, Spotify/Facebook/SoundCloud/Twitter/`/qc`/encurtar usam o caminho antigo como reserva.
