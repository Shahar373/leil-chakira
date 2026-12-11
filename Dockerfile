# ליל חקירה: שרת בלבד (אופציונלי). לערב ביתי פשוט יותר להפעיל מהמחשב הנייד; ראו README.
FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    PUBLIC_URL=""
WORKDIR /app
# תלויות ריצה בלבד (ws, qrcode-generator), בלי Playwright
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server ./server
COPY client ./client
COPY cases ./cases
# המצב השמור נכתב ל-/data, בבעלות המשתמש הלא-מורשה שמריץ את השרת
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO /dev/null "http://127.0.0.1:${PORT}/?role=tv" || exit 1
# node כ-PID 1 מקבל SIGTERM מ-docker stop, שומר את המצב ויוצא
CMD ["node", "server/index.js"]
