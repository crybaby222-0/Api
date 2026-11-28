# Node (roda a API e serve de runtime JavaScript para o yt-dlp) + Python (yt-dlp) + ffmpeg
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg python3 python3-pip ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# yt-dlp sempre na versão mais nova no build ([default] inclui o componente de JS do YouTube)
RUN pip3 install --no-cache-dir --break-system-packages -U "yt-dlp[default]"

WORKDIR /app
COPY . .

ENV API_HOST=0.0.0.0 \
    YTDLP_JS_RUNTIME=node \
    NODE_ENV=production

EXPOSE 3000
CMD ["node", "server.js"]
