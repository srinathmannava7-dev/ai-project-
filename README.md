# AI-Powered Personal Finance & Fraud Monitoring System

A browser-only personal finance app with **heuristic fraud detection**, **local OCR for receipts** (Tesseract.js), an **AI chatbot** (Groq LLaMA 3.3), **speech-to-text input**, and an **investment advice engine**. Everything runs in the browser - no backend, no database, no tracking.

## Why this project

Most personal finance apps either require linking a bank account (privacy concerns) or are pure trackers with no fraud awareness. This project shows how a small, **local-first** app can:

1. Catch suspicious spending the moment it happens, with **explainable** rule-based scoring.
2. Digitize paper receipts **without sending images to a third party** - Tesseract.js runs in your browser.
3. Provide personalized financial guidance using an LLM (optional), while still working offline with rule-based fallbacks.

## Features

- **Authentication**: salted SHA-256 password hashing with per-user random salt; session tokens in `sessionStorage` with 24-hour expiry.
- **Dashboard**: KPI cards, 7-day spending trend, category distribution, recent transactions, fraud alerts.
- **Fraud detection**: 4-layer heuristic scoring (amount-vs-history, velocity, category-aware thresholds, contextual signals) with false-positive reduction for trusted merchants. Heuristic anomaly analysis inspired by fraud detection systems - **not** machine learning.
- **OCR scanner**: Tesseract.js extracts text from receipt images locally; Groq AI parses it; local regex parser as fallback.
- **Add expense**: manual entry with full schema validation and instant fraud analysis.
- **Budget planner**: per-category budget vs spent tracking with progress bars and chart.
- **Investment advice**: personalized SIP, FD, ELSS, PPF, and Gold ETF suggestions based on your savings rate.
- **AI chatbot**: Groq-powered finance assistant with rich data context. Local rule-based fallback when no key.
- **Speech-to-text**: browser SpeechRecognition for hands-free chatbot input.
- **CSV export**, duplicate detection, mark-safe override, dark glassmorphism UI.

## Tech stack

- **HTML5 / CSS3 / Vanilla JavaScript (ES6 modules)** - no React, no build step.
- **Tesseract.js** - in-browser OCR (https://tesseract.projectnaptha.com/)
- **Chart.js 4** - dashboard charts (https://www.chartjs.org/)
- **Groq Cloud API** - LLaMA 3.3 70B for chat and receipt parsing (optional, https://console.groq.com/)
- **Web Crypto API** - SHA-256 + secure random salts.
- **SpeechRecognition API** - browser-native voice input.

## Project structure

```
finance-ai/
├── standalone.html          Single-file version (works on double-click)
├── index.html               Modular version (needs local server)
├── css/
│   └── styles.css           Full styling, dark fintech theme
├── js/
│   ├── app.js               Entry point, event wiring, button guards
│   ├── api.js               Groq integration with timeout + retry
│   ├── auth.js              Salted SHA-256, session expiry
│   ├── chatbot.js           AI chat with rich context + typing animation
│   ├── config.js            Constants (no secrets)
│   ├── dashboard.js         State, KPIs, charts, transactions
│   ├── fraud.js             Category-aware heuristic scoring
│   ├── investments.js       SIP, FD, ELSS, PPF advice
│   ├── ocr.js               Tesseract -> Groq -> local fallback
│   ├── speech.js            Voice input
│   ├── storage.js           localStorage / sessionStorage wrappers
│   └── utils.js             Toast queue, validation, schema check
├── assets/                  (empty placeholder)
├── README.md
└── .gitignore
```

## Quick start

### Option 1 - Standalone (easiest)

1. Download or clone this repository.
2. **Double-click `standalone.html`** - it opens in your browser.
3. Register an account (password: 8+ chars, 1 uppercase, 1 number, 1 special character).
4. Open **Settings** -> paste your free Groq API key from console.groq.com -> click **Test Key**.
5. Try **OCR Scanner** with a receipt photo, or **Add Expense** manually.

### Option 2 - Modular (for development)

The modular version uses ES modules which require an HTTP server (browsers block `file://` modules for security):

```
python3 -m http.server 8080
```

then open `http://localhost:8080` in your browser.

## Screenshots

| Page | What you'll see |
|------|-----------------|
| Login | Brand panel with feature list + Sign In / Register tabs |
| Dashboard | 4 KPI cards, spending trend line chart, category doughnut, recent table, alerts |
| Fraud Center | Critical / Warnings / Safe counters + alert list with reasons |
| OCR Scanner | Drag-drop upload zone + extracted data preview |
| Chatbot | Message thread + microphone button + quick chips |

*(Add your own screenshots to `assets/` and link them here.)*

## Security notes

- **API keys** are stored only in `sessionStorage` and clear when you close the tab. Never hardcoded.
- **Passwords** are salted (16 random bytes per user) and hashed with SHA-256 in the browser. The hash and salt are stored in `localStorage`; the plaintext password is never persisted.
- **Sessions** expire after 24 hours. Tokens are stored in `sessionStorage` so they also clear when the tab closes.
- **OCR images** never leave your device. Only the extracted text is optionally sent to Groq for parsing.
- This is a frontend demo. For production you would add a real backend, OAuth, and a database; bcrypt or Argon2 server-side instead of SHA-256 client-side.

## Fraud detection details

Four explainable layers:

1. **Amount anomaly** - compares new transaction to your personal average (1.5x / 2.5x / 4x thresholds).
2. **Velocity** - flags multiple transactions on the same date (4+ warning, 6+ critical).
3. **Category-aware thresholds** - Rs 8,000 on groceries is normal; Rs 8,000 on entertainment is suspicious. Per-category limits avoid false positives.
4. **Contextual signals** - unrecognized merchant, "Other" category, large cash payment.

Trusted merchants (Amazon, Swiggy, etc.) get a -10 score adjustment to further reduce false positives.

## What's NOT in this project (honest disclaimers)

- No real machine learning. The fraud engine is heuristic, inspired by anomaly detection concepts.
- No real Google OAuth - Sign In is local-only.
- No backend, no database - everything is in browser storage.
- Image OCR quality depends on photo clarity. Use bright, in-focus, upright receipts for best results.

## Roadmap ideas

- Real backend (Node.js / Firebase / Supabase) with OAuth and a database.
- Trained ML model for fraud detection (Isolation Forest, Autoencoder).
- PWA with offline support.
- Bank statement CSV / PDF import.
- Multi-currency support.

## License

MIT - free to use, modify, and learn from.
