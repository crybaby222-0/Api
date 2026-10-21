# Nazuna API — pacote para deploy (Docker: Node + Python + ffmpeg + yt-dlp)

Roda a API (Node) num container que também tem Python (yt-dlp) e ffmpeg. O Node serve de
runtime JavaScript para o yt-dlp, que o YouTube exige hoje — isso evita boa parte dos erros de "cookie/robô".

## 1. Colocar no GitHub
Crie um repositório (pode ser privado) e envie **o conteúdo desta pasta** (Dockerfile, package.json, server.js, lib/, fonts/...).
Não envie o `cookies.txt` (use as variáveis abaixo).

## 2. No painel de deploy
- Build: **Dockerfile** (na raiz). Porta: **3000** (se o painel definir `PORT`, a API usa ela).
- Variáveis de ambiente:

| Variável | Valor |
|---|---|
| `API_KEY` | uma senha sua (o bot usa a mesma) |
| `PUBLIC_URL` | endereço público da app, ex.: `https://minha-api.exemplo.app` (sem `/` no final) |
| `YTDLP_COOKIES_B64` | conteúdo do cookies.txt em base64 (veja abaixo) |
| `YTDLP_PROXY` | (opcional) proxy, se o IP do servidor for bloqueado |

Gerar o base64 do cookies.txt:
- Linux/Termux/Mac: `base64 -w0 cookies.txt`
- Windows (PowerShell): `[Convert]::ToBase64String([IO.File]::ReadAllBytes("cookies.txt"))`

Alternativa: colar o texto do cookies.txt inteiro em `YTDLP_COOKIES_TEXT`.

## 3. No bot (config.json)
```json
"api_url": "https://minha-api.exemplo.app",
"api_key": "a mesma API_KEY"
```

## Testar
Abra `https://SEU-ENDERECO/health` — deve responder `{"status":true,...}`.
Nos logs do container, linhas `[yt-dlp] ...` mostram o que o YouTube respondeu.
