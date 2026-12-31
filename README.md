# SabSetu — GitHub-ready project

## Important: GitHub Pages par akela nahi chalega

Is project mein `server.js`, Express API, SQLite database, OTP login aur Razorpay payment backend hai.
**GitHub Pages sirf static HTML/CSS/JS host karta hai; woh Node.js server ya SQLite database nahi chala sakta.**

Isliye recommended setup:
1. Is ZIP ko extract karke iske andar ki saari files GitHub repository ke root mein upload karein.
2. Railway (ya kisi Node.js + persistent-volume hosting) par isi GitHub repository ko deploy karein.
3. Railway service ke liye persistent volume `/data` par mount karein.
4. Environment variables add karein (neeche list hai).
5. Deploy ke baad Railway ka HTTPS domain kholein. Server `public/` folder ko serve karta hai, isliye frontend aur API ek hi domain par chalenge.

## Required runtime

- Node.js `22.13` ya newer
- `npm install` / production mein `npm ci --omit=dev`
- Start command: `npm start`
- Port: hosting provider ke `PORT` environment variable se
- Persistent storage: `DATA_DIR=/data` (SQLite database ke liye)

## Environment variables

Hosting provider ke Variables/Secrets section mein set karein. `.env` file ya real keys GitHub par upload **mat** karein.

Required:
- `SESSION_SECRET`: kam-se-kam 32 characters ka random secret
- `ADMIN_PHONE`: admin ka phone country code ke saath, jaise `+91...`

OTP login ke liye:
- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_VERIFY_SID`

Online payments ke liye:
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- Razorpay Route feature/account setup bhi zaroori hai.

Optional / deployment:
- `NODE_ENV=production`
- `TRUST_PROXY=1` (sirf jab hosting provider reverse proxy use karta ho)
- `DATA_DIR=/data`
- `COMMISSION_PERCENT=5` (apni policy ke mutabik)

Razorpay webhook URL:
`https://YOUR-DOMAIN/api/webhook/razorpay`

Webhook event: `order.paid`

## Local test

```bash
npm install
cp .env.example .env
# .env mein apni values set karein
npm start
```

Phir `http://localhost:3000` kholein.

## Repository files

- `server.js` — backend API, OTP, session, orders, Razorpay aur SQLite
- `public/` — website frontend
- `package.json` / `package-lock.json` — Node dependencies aur scripts
- `Dockerfile` — Docker deployment
- `.dockerignore` — Docker build exclusions
- `.gitignore` — local secrets/database/dependencies ko Git se exclude karta hai
- `.env.example` — blank configuration template; ismein real credentials nahi hain
- `test/` — automated flow test

## Launch se pehle

- Twilio Verify aur Razorpay ko pehle test credentials se verify karein.
- Razorpay Route enable/approve karwayein; seller linked accounts manually verify karne honge.
- Privacy policy, terms, refund policy aur contact details publish karein.
- SQLite database ke liye persistent volume aur regular backups zaroor rakhein.
- `SESSION_SECRET` aur API credentials ko GitHub source code mein kabhi commit na karein.

## Feature limitations in this source

README ke mutabik mobile recharge/bill payment, live flight/train/movie inventory, delivery tracking, non-INR currency aur Coins spending abhi included nahi hain.
