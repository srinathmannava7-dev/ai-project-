# AI Finance & Fraud Monitor

A browser-based personal finance tracker with **rule-based fraud detection**, **local OCR** for receipts (Tesseract.js), and an **AI chatbot** powered by Groq (LLaMA 3.3).

This is a frontend-only mini project: nothing is sent to any backend except the OCR-extracted text that goes to Groq when you opt in. Your transactions, budget, and account credentials stay in your browser.

## Real-world problem it solves

Most personal finance apps either require you to link a bank account (privacy concerns) or are pure trackers with no fraud awareness. This project shows how a small, local-first app can:

1. Help users **catch suspicious spending** the moment it happens, using transparent rules.
2. **Digitize paper receipts** without sending images to a third-party vision API.
3. Provide **personalized financial guidance** using an LLM, while still working offline.

## Features

- **Authentication**: salted SHA-256 password hashing, session tokens in `sessionStorage`.
- **Dashboard**: KPI cards, 7-day spending trend, category distribution.
- **Fraud detection**: 4-layer heuristic (amount-vs-history, velocity, absolute-threshold, contextual signals).
- **OCR scanner**: Tesseract.js extracts text from receipt images locally; Groq parses it into a transaction; local fallback parser if the API is unavailable.
- **Add expense**: manual entry with instant fraud analysis.
- **Budget planner**: per-category budget vs spent, recommendations.
- **Investment ideas**: contextual suggestions based on your savings rate.
- **AI chatbot**: Groq-powered finance assistant with local fallback.
- **CSV export**, duplicate detection, mark-safe override.

## Project structure

```
ai-project-/
├── index.html              Single page, all sections
├── css/
│   └── styles.css          Full styling
├── js/
│   ├── config.js           Constants, no secrets
│   ├── utils.js            Toast, loading, JSON parsing, validation
│   ├── storage.js          localStorage / sessionStorage wrappers
│   ├── api.js              Groq integration (key from sessionStorage)
│   ├── auth.js             Salted SHA-256 + session token
│   ├── fraud.js            Pure heuristic scoring
│   ├── dashboard.js        State + rendering for all data views
│   ├── ocr.js              Tesseract -> Groq -> local fallback
│   ├── chatbot.js          Groq chat with local fallback
│   └── app.js              Wiring + event listeners
└── README.md
```

## Getting started

1. **Clone or download** the repository.
2. Open `index.html` in a modern browser. The simplest options:
   - Double-click the file (works for most features).
   - Or run a tiny local server for best results:
     ```
     python3 -m http.server 8080
     ```
     then visit `http://localhost:8080`.
3. **Register** an account. Password must be at least 8 characters with one uppercase letter, one number, and one special character.
4. Open **Settings** -> **Groq API Key** and paste your key from [console.groq.com](https://console.groq.com). Click **Test Key** to verify.
5. Try the **OCR Scanner** with a receipt image, or use **Add Expense** to log transactions manually.

## Security notes

- API keys are stored in `sessionStorage` only and clear when the tab closes.
- Passwords are hashed with a per-user random salt using SHA-256 before being saved.
- Tesseract.js OCR runs entirely in your browser - **no images leave your device**.
- This is a frontend demo; for production you would add a backend, real OAuth, and a database.

## Tech stack

- HTML / CSS / vanilla ES modules (no build step)
- [Tesseract.js](https://github.com/naptha/tesseract.js) for in-browser OCR
- [Chart.js](https://www.chartjs.org/) for dashboards
- [Groq API](https://groq.com/) (LLaMA 3.3 70B Versatile) for transaction parsing and chat

## Roadmap

- Real OAuth (Google/GitHub) via a small backend
- Persistent database (Firebase / Supabase / MongoDB)
- ML-based anomaly detection (Isolation Forest)
- PWA / offline cache
- Export to PDF report
