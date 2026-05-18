# Content Radar — Setup Guide
## Deploy su Vercel in 10 minuti

### STEP 1: Crea un Telegram Bot
1. Apri Telegram, cerca `@BotFather`
2. Invia `/newbot`
3. Segui le istruzioni (nome, username)
4. **Copia il TOKEN** che ricevi (es: `123456789:ABCDefGHIj...`)
5. Invia un messaggio al tuo bot nuovo
6. Vai a `https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates`
7. **Copia il `chat_id`** dal JSON (cercalo nei risultati)

### STEP 2: Crea i Secrets su Vercel
1. Vai su https://vercel.com
2. Seleziona il tuo progetto (o crea uno nuovo)
3. Settings → Environment Variables
4. Aggiungi questi:

| Nome | Valore |
|------|--------|
| `CRON_SECRET` | Stringa casuale di 32+ caratteri (usare `openssl rand -hex 16`) |
| `ANTHROPIC_API_KEY` | La tua API key di Anthropic (da https://console.anthropic.com) |
| `TELEGRAM_BOT_TOKEN` | Token da @BotFather (es: `123456789:ABCDef...`) |
| `TELEGRAM_CHAT_ID` | Chat ID da getUpdates (numero come `987654321`) |

### STEP 3: Deploy il Repo
```bash
# Clona o copia i file nel tuo repo
git clone <your-repo>
cd content-radar

# Installa dependencies localmente (opzionale, Vercel fa da sé)
npm install

# Deploy
vercel deploy --prod
```

Vercel leggerà automaticamente `vercel.json` e configurerà i Cron jobs.

### STEP 4: Verifica Cron Jobs
1. Vai a https://vercel.com/your-project/logs/cron
2. Dovresti vedere due job:
   - `/api/cron/scrape` — 0 7 * * * (07:00 Rome time)
   - `/api/cron/digest` — 5 7 * * * (07:05 Rome time)

### STEP 5: Test Manuale (Prima della Produzione)

**Test lo scraper:**
```bash
# Via curl (con CRON_SECRET nel header)
curl -X POST https://your-project.vercel.app/api/cron/scrape \
  -H "Authorization: Bearer YOUR_CRON_SECRET" \
  -H "Content-Type: application/json"
```

**Test il digest:**
```bash
curl -X POST https://your-project.vercel.app/api/cron/digest \
  -H "Authorization: Bearer YOUR_CRON_SECRET" \
  -H "Content-Type: application/json"
```

Se vedi `"success": true`, tutto funziona. Telegram dovresti ricevere il messaggio tra qualche secondo.

### STEP 6: Monitoring
- Controlla `/api/cron/scrape` logs → `/tmp/raw_articles.json` dovrebbe essere creato
- Controlla `/api/cron/digest` logs → Telegram message dovrebbe arrivare
- File di log: `/tmp/digest_log.json` (JSON con ultimi 30 giorni di digest)

---

## TROUBLESHOOTING

### "Unauthorized" error
- Verifica che CRON_SECRET sia impostato correttamente
- Verifica il header: `Authorization: Bearer {CRON_SECRET}`

### "Articles file not found"
- Scraper non ha completato. Controlla i log dello scraper prima.
- Raw articles dovrebbe essere salvato in `/tmp/raw_articles.json`

### "Telegram error: 401 Unauthorized"
- TELEGRAM_BOT_TOKEN non è corretto
- Oppure il chat_id non corrisponde al bot

### "Claude API error"
- ANTHROPIC_API_KEY non è valida
- Controlla quota API su https://console.anthropic.com

### Cron jobs non girano alle 7 AM
- Timezone: Vercel usa UTC di default. Abbiamo impostato `Europe/Rome` in `vercel.json`
- Se non funziona, controlla che il timezone sia supportato (dovrebbe essere)

---

## OPTIMIZZAZIONI FUTURE

1. **Database** — Salva digest storici in PostgreSQL/MongoDB per ricerche future
2. **Filter migliorato** — Implementa ML classification instead of keyword rules
3. **Multi-channel** — Aggiungi Discord, Slack, email come destinazioni
4. **Analytics** — Track click-through rates da Telegram → content creation
5. **Feedback loop** — Impara da ciò che clicchi (thumbs up/down in Telegram)
6. **Fallimenti.it scraping** — Attualmente template, implementa CSS selectors veri

---

## COST BREAKDOWN (Monthly)

| Servizio | Costo |
|----------|-------|
| Vercel (Cron Pro) | €20/month |
| Anthropic API (Claude) | ~€3-5/month (~$0.10/day × 30) |
| Telegram | Gratis |
| **TOTAL** | **~€25/month** |

---

## QUICK REFERENCE

| File | Cosa fa |
|------|---------|
| `sources.json` | Lista 50+ feed RSS da monitorare |
| `scraper.js` | Scarica articoli, salva in `/tmp/raw_articles.json` |
| `digest-prompt.md` | Prompt specializzato per Claude |
| `digest-generator.js` | Chiama Claude, formatta, invia Telegram |
| `vercel.json` | Configura Cron schedule |
| `api/cron/scrape.js` | Endpoint Vercel per scraper |
| `api/cron/digest.js` | Endpoint Vercel per digest |
| `package.json` | Dependencies (axios, cheerio, rss-parser) |
| `.env.example` | Template variabili d'ambiente |

---

## PRONTO?

Domande? Controlla i log in Vercel Dashboard > Deployments > Logs > Cron.

Il tuo digest dovrebbe arrivare su Telegram **domani mattina alle 7:05**.

---

**Content Radar v1.0** — Built for entrepreneurs who value their time.
