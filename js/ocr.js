// OCR pipeline: Tesseract.js (local) -> Statement parser -> optional Groq enrichment
//
// Handles BOTH:
//   - Single receipts: extracts merchant + total amount
//   - Bank statements / transaction tables: extracts MULTIPLE rows
//     in DATE | DESCRIPTION | AMOUNT format
//
// All processing happens client-side. Only extracted text optionally goes to Groq.
import { CONFIG } from './config.js';
import { callGroq, hasKey } from './api.js';
import { showToast, showLoading, hideLoading, safeJSON, todayISO, fmtINR, escHtml } from './utils.js';
import { fraudScore, statusLbl, statusCol, statusTxt } from './fraud.js';
import { addTxn, state } from './dashboard.js';

// Holds the latest OCR result (raw text, cleaned text, parsed transactions, debug)
let ocrData = null;
let debugVisible = false;

// =================================================================
// FRAUD KEYWORDS - patterns that indicate suspicious transactions
// =================================================================
const FRAUD_KEYWORDS = [
  'fraud', 'fraudulent', 'suspicious', 'unauthorized', 'unauthorised',
  'unknown merchant', 'unverified', 'high risk', 'high-risk',
  'crypto', 'cryptocurrency', 'bitcoin', 'forex',
  'international transaction', 'foreign tx', 'overseas',
  'gambling', 'betting', 'casino',
  'chargeback', 'dispute', 'reversal'
];

// =================================================================
// CATEGORY INFERENCE - pattern matching, NOT hardcoded merchant list
// =================================================================
const CATEGORY_PATTERNS = [
  { cat: 'Food',          re: /\b(food|restaurant|pizza|cafe|kitchen|swiggy|zomato|dining|burger|biryani|dosa|dominos|mcdonald|kfc|hotel|eat)\b/i },
  { cat: 'Travel',        re: /\b(uber|ola|rapido|fuel|petrol|diesel|metro|cab|taxi|train|flight|airline|irctc|indigo|vistara|spicejet|airfare)\b/i },
  { cat: 'Shopping',      re: /\b(amazon|flipkart|myntra|meesho|ajio|shopping|store|mart|retail|bazaar|big basket|dmart|reliance)\b/i },
  { cat: 'Bills',         re: /\b(electricity|water|gas|bill|recharge|telecom|internet|broadband|jio|airtel|bsnl|vi |postpaid|wifi|dth)\b/i },
  { cat: 'Health',        re: /\b(hospital|clinic|medical|pharmacy|doctor|chemist|apollo|medplus|netmeds|1mg|lab|diagnostic|insurance)\b/i },
  { cat: 'Entertainment', re: /\b(netflix|prime|spotify|hotstar|cinema|game|movie|pvr|inox|book\s*my|theatre|youtube\s*premium)\b/i },
  { cat: 'Education',     re: /\b(school|college|university|tuition|course|udemy|coursera|byju|book(?!ing)|library|exam fee)\b/i }
];

// =================================================================
// TEXT CLEANING - normalize OCR output for reliable parsing
// =================================================================
export function cleanOCRText(raw) {
  if (!raw) return '';
  return raw
    .replace(/[ \t]+/g, ' ')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/(?:Rs|RS|rs|INR|inr)\.?\s*/g, 'Rs ')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 0)
    .join('\n');
}

// =================================================================
// AMOUNT EXTRACTION - handles Rs 45,680.00 / 45680 / INR 25000
// =================================================================
function parseAmount(s) {
  if (!s) return 0;
  const cleaned = String(s).replace(/[Rs₹,]/g, '').replace(/\s/g, '');
  const m = cleaned.match(/(\d+(?:\.\d{1,2})?)/);
  return m ? parseFloat(m[1]) : 0;
}

// =================================================================
// DATE NORMALIZATION - converts various formats to YYYY-MM-DD
// =================================================================
function normalizeDate(s) {
  if (!s) return todayISO();
  s = String(s).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    let yr = m[3];
    if (yr.length === 2) yr = (parseInt(yr, 10) > 50 ? '19' : '20') + yr;
    return `${yr}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return todayISO();
}

// =================================================================
// MERCHANT EXTRACTION - cleans transaction codes from description
// =================================================================
function extractMerchant(desc) {
  if (!desc) return 'Unknown';
  let m = String(desc).trim();
  m = m.replace(/^(UPI|NEFT|RTGS|IMPS|ATM|POS|DEBIT\s*CARD|CREDIT\s*CARD|TXN|PURCHASE|TRANSFER|PAYMENT|DR|CR)[/:\s\-]+/i, '');
  m = m.replace(/@\w+/g, '');
  m = m.replace(/\b\d{6,}\b/g, '');
  m = m.replace(/\b(REF|TXN|TRANSACTION|TRN)[/:\s\-]?\w*/gi, '');
  m = m.replace(/[|│/\\]+/g, ' ').replace(/\s+/g, ' ').trim();
  m = m.replace(/\([^)]*\)\s*$/, '').trim();
  return m.slice(0, 50) || 'Unknown';
}

// =================================================================
// CATEGORY INFERENCE from description text
// =================================================================
function inferCategory(desc) {
  if (!desc) return 'Other';
  for (const { cat, re } of CATEGORY_PATTERNS) {
    if (re.test(desc)) return cat;
  }
  return 'Other';
}

// =================================================================
// FRAUD KEYWORD DETECTION
// =================================================================
function detectFraudFlags(text) {
  if (!text) return [];
  const lower = text.toLowerCase();
  return FRAUD_KEYWORDS.filter(kw => lower.includes(kw));
}

// =================================================================
// TRANSACTION ROW EXTRACTION from cleaned multi-line text
// Patterns recognised:
//   "11-05-2025 UPI/9998887776/Unknown Merchant 19999"
//   "15-05-2025 DEBIT CARD FRAUD TRANSACTION 45,680.00"
//   "2025-05-11 | Description | Rs 19,999"
// =================================================================
export function extractTransactionRows(cleanedText) {
  if (!cleanedText) return [];
  const rows = [];
  const datePat = /^(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{4}[-/]\d{1,2}[-/]\d{1,2})\b/;
  const amountPat = /(?:Rs\s*|INR\s*|₹)?([\d]{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?:CR|DR)?\s*$/i;

  for (const rawLine of cleanedText.split('\n')) {
    const line = rawLine.trim();
    if (line.length < 8) continue;

    const dateMatch = line.match(datePat);
    if (!dateMatch) continue;

    const amountMatch = line.match(amountPat);
    if (!amountMatch) continue;

    const amount = parseAmount(amountMatch[1]);
    if (!amount || amount <= 0) continue;

    const dateEnd = dateMatch[0].length;
    const amountStart = line.length - amountMatch[0].length;
    if (amountStart <= dateEnd) continue;

    const description = line.slice(dateEnd, amountStart)
      .replace(/[|│]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!description || description.length < 2) continue;

    rows.push({
      date: normalizeDate(dateMatch[0]),
      description,
      amount,
      raw: line
    });
  }
  return rows;
}

// =================================================================
// STATEMENT PARSER - turns OCR text into structured transactions
// =================================================================
export function parseStatement(rawText) {
  const cleaned = cleanOCRText(rawText);
  const rows = extractTransactionRows(cleaned);
  const transactions = rows.map(r => {
    const merchant = extractMerchant(r.description);
    const category = inferCategory(r.description);
    const fraudFlags = detectFraudFlags(r.description + ' ' + merchant);
    return {
      date: r.date,
      merchant,
      amount: r.amount,
      category,
      fraudFlags,
      rawDescription: r.description
    };
  });
  return { rawText, cleanedText: cleaned, transactions };
}

// =================================================================
// SINGLE-RECEIPT FALLBACK - extracts one txn (largest "total")
// =================================================================
function singleReceiptFallback(cleanedText) {
  const text = cleanedText;
  let amount = 0;
  const totalMatch = text.match(
    /(?:grand\s*total|total|amount(?:\s*due)?|net\s*payable|sub[\s-]?total)\s*[:\-]?\s*(?:Rs\s*|INR\s*|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  if (totalMatch) {
    amount = parseAmount(totalMatch[1]);
  } else {
    const all = text.match(/(?:Rs\s*|INR\s*|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi) || [];
    const vals = all.map(s => parseAmount(s));
    if (vals.length) amount = Math.max(...vals);
  }

  const isoMatch = text.match(/\b(\d{4}[-/]\d{1,2}[-/]\d{1,2})\b/);
  const dmyMatch = text.match(/\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/);
  const date = isoMatch ? normalizeDate(isoMatch[1]) :
               dmyMatch ? normalizeDate(dmyMatch[1]) : todayISO();

  let merchant = 'Unknown';
  const lines = text.split('\n').filter(l => /[a-zA-Z]/.test(l) && l.length >= 3 && l.length <= 50);
  if (lines.length) {
    const candidate = lines.find(l => !/^(date|amount|total|invoice|bill|receipt)/i.test(l)) || lines[0];
    merchant = extractMerchant(candidate);
  }

  const category = inferCategory(text);
  const fraudFlags = detectFraudFlags(text);
  return { date, merchant, amount, category, fraudFlags, rawDescription: '(receipt total)' };
}

// =================================================================
// SCORE A SINGLE PARSED TRANSACTION (with fraud-keyword bump)
// =================================================================
function scoreParsedTxn(parsed, allTxns) {
  const candidate = {
    merchant: parsed.merchant,
    amount: parsed.amount,
    category: parsed.category,
    date: parsed.date,
    method: 'OCR Import',
    id: -1
  };
  const result = fraudScore(candidate, allTxns);
  let score = result.score;
  let reasons = [...result.reasons];
  if (parsed.fraudFlags && parsed.fraudFlags.length) {
    const bump = Math.min(60, parsed.fraudFlags.length * 25);
    score = Math.min(100, score + bump);
    reasons = reasons.filter(r => r !== 'Within normal parameters');
    reasons.push(`Fraud keywords: ${parsed.fraudFlags.join(', ')}`);
  }
  return { score, reasons };
}

// =================================================================
// MAIN ENTRY POINT
// =================================================================
export async function handleOCR(file) {
  if (!file) return;

  const sizeMB = file.size / 1024 / 1024;
  if (sizeMB > CONFIG.MAX_IMAGE_SIZE_MB) {
    showToast('File too large', `${sizeMB.toFixed(1)}MB. Max ${CONFIG.MAX_IMAGE_SIZE_MB}MB`);
    return;
  }
  if (!CONFIG.SUPPORTED_IMAGES.includes(file.type)) {
    showToast('Unsupported type', 'Please use JPG, PNG, or WEBP');
    return;
  }
  if (sizeMB < 0.005) {
    showToast('Image too small', 'Use a clearer photo');
    return;
  }

  showLoading('Running OCR...');
  try {
    if (typeof Tesseract === 'undefined') {
      throw new Error('Tesseract.js not loaded - check internet connection');
    }
    const { data: { text } } = await Tesseract.recognize(file, CONFIG.TESSERACT_LANG, {
      logger: m => {
        if (m.status === 'recognizing text') {
          const pct = Math.round((m.progress || 0) * 100);
          const el = document.getElementById('loading-text');
          if (el) el.textContent = `OCR: ${pct}%`;
        }
      }
    });

    if (!text || !text.trim()) {
      throw new Error('No text found. Try a clearer, well-lit photo.');
    }

    const parsed = parseStatement(text);
    let transactions = parsed.transactions;
    let mode = 'statement';
    if (transactions.length === 0) {
      mode = 'receipt';
      const fallback = singleReceiptFallback(parsed.cleanedText);
      if (fallback.amount > 0) transactions = [fallback];
    }

    let usedAI = false;
    if (mode === 'receipt' && transactions.length > 0 && hasKey()) {
      try {
        const ai = await callGroq(
          'Extract receipt details. Return ONLY a JSON object: ' +
          '{"merchant":"name","date":"YYYY-MM-DD","amount":number,' +
          '"category":"Food|Travel|Shopping|Bills|Health|Entertainment|Education|Other"}\n\n' +
          'Receipt text:\n' + parsed.cleanedText.slice(0, 2000),
          'You are a receipt parser. Output only valid JSON.', 400
        );
        const aiParsed = safeJSON(ai);
        if (aiParsed && aiParsed.amount && Number(aiParsed.amount) > 0) {
          const t = transactions[0];
          transactions[0] = {
            date: aiParsed.date || t.date,
            merchant: aiParsed.merchant || t.merchant,
            amount: Number(aiParsed.amount) || t.amount,
            category: aiParsed.category || t.category,
            fraudFlags: t.fraudFlags,
            rawDescription: t.rawDescription
          };
          usedAI = true;
        }
      } catch (e) {
        console.warn('Groq enrichment failed:', e.message);
      }
    }

    if (transactions.length === 0) {
      throw new Error('Could not detect any transactions. Try a clearer image.');
    }

    const scored = transactions.map(t => {
      const { score, reasons } = scoreParsedTxn(t, state.transactions);
      return { ...t, fraudScore: score, reasons, status: statusLbl(score) };
    });

    ocrData = {
      mode,
      transactions: scored,
      filename: file.name,
      rawText: parsed.rawText,
      cleanedText: parsed.cleanedText,
      usedAI
    };
    debugVisible = false;
    renderOCRPreview(ocrData);

    const flagged = scored.filter(t => t.status !== 'safe').length;
    if (mode === 'statement') {
      const msg = flagged > 1 ? 'Potential fraudulent activity detected' :
                  flagged === 1 ? 'One suspicious row found' :
                  'All rows look normal';
      showToast(`Detected ${scored.length} transactions`, msg);
    } else {
      showToast('Receipt parsed', usedAI ? 'with Groq AI assist' : 'locally');
    }
  } catch (e) {
    console.error('OCR error:', e);
    showToast('OCR failed', e.message);
  } finally {
    hideLoading();
  }
}

// =================================================================
// RENDER PREVIEW + DEBUG SECTION
// =================================================================
function renderOCRPreview(d) {
  const rows = document.getElementById('o-rows');
  if (!rows) return;
  const txns = d.transactions || [];
  const flaggedCount = txns.filter(t => t.status !== 'safe').length;
  let html = '';

  if (d.mode === 'statement' && txns.length > 1) {
    html += `<div class="or"><span class="ol2">Mode</span><span class="ov">Bank statement (${txns.length} rows)</span></div>`;
    if (flaggedCount > 1) {
      html += `<div class="al crit" style="margin:.5rem 0"><div><div class="al-title">Potential fraudulent activity detected</div><div class="al-desc">${flaggedCount} suspicious rows out of ${txns.length}</div></div></div>`;
    } else if (flaggedCount === 1) {
      html += `<div class="al warn" style="margin:.5rem 0"><div><div class="al-title">1 suspicious row</div><div class="al-desc">Review before saving</div></div></div>`;
    }
    html += '<div class="tw" style="margin-top:.5rem"><table class="dt"><thead><tr>' +
      '<th>Date</th><th>Merchant</th><th>Amount</th><th>Cat</th><th>Score</th>' +
      '</tr></thead><tbody>';
    for (const t of txns) {
      html += `<tr>` +
        `<td style="font-size:.72rem">${t.date}</td>` +
        `<td>${escHtml(t.merchant)}</td>` +
        `<td>Rs ${fmtINR(t.amount)}</td>` +
        `<td>${t.category}</td>` +
        `<td><span class="chip ${t.status}" title="${escHtml((t.reasons || []).join('; '))}">${t.fraudScore}</span></td>` +
        `</tr>`;
    }
    html += '</tbody></table></div>';
  } else if (txns.length === 1) {
    const t = txns[0];
    html +=
      `<div class="or"><span class="ol2">Merchant</span><span class="ov">${escHtml(t.merchant)}</span></div>` +
      `<div class="or"><span class="ol2">Date</span><span class="ov">${t.date}</span></div>` +
      `<div class="or"><span class="ol2">Amount</span><span class="ov">Rs ${fmtINR(t.amount)}</span></div>` +
      `<div class="or"><span class="ol2">Category</span><span class="ov">${t.category}</span></div>` +
      `<div class="or"><span class="ol2">Fraud Score</span><span class="ov" style="color:${statusCol(t.fraudScore)}">${t.fraudScore}/100 (${statusTxt(t.fraudScore)})</span></div>` +
      `<div class="or"><span class="ol2">Reason</span><span class="ov" style="font-size:.72rem;color:var(--muted)">${escHtml((t.reasons || [])[0] || '-')}</span></div>` +
      `<div class="or"><span class="ol2">Parser</span><span class="ov" style="font-size:.72rem">${d.usedAI ? 'Groq AI assist' : 'Local'}</span></div>`;
  }

  html += `<div style="margin-top:.6rem;text-align:right">` +
    `<button id="ocr-debug-btn" class="bsec" style="padding:.25rem .6rem;font-size:.7rem">${debugVisible ? 'Hide' : 'Show'} OCR debug</button>` +
    `</div>`;

  if (debugVisible) html += renderDebug(d);

  rows.innerHTML = html;
  document.getElementById('obox').classList.add('on');

  const dbg = document.getElementById('ocr-debug-btn');
  if (dbg) dbg.onclick = () => { debugVisible = !debugVisible; renderOCRPreview(ocrData); };
}

function renderDebug(d) {
  const rowsHtml = (d.transactions || [])
    .map(t => `${t.date} | ${escHtml(t.merchant)} | Rs ${fmtINR(t.amount)} | ${t.category}` +
              (t.fraudFlags && t.fraudFlags.length ? ` | flags: ${t.fraudFlags.join(',')}` : ''))
    .join('\n') || '(none)';
  return `
    <div style="background:var(--bg3);border:1px solid var(--w1);border-radius:8px;padding:.7rem;margin-top:.6rem;font-size:.7rem">
      <div style="font-weight:700;margin-bottom:.3rem;color:var(--green)">Parsed rows (${(d.transactions || []).length})</div>
      <pre style="white-space:pre-wrap;color:var(--muted);font-family:'JetBrains Mono',monospace;font-size:.68rem;max-height:120px;overflow:auto">${escHtml(rowsHtml)}</pre>
      <div style="font-weight:700;margin:.5rem 0 .3rem;color:var(--blue)">Cleaned OCR text</div>
      <pre style="white-space:pre-wrap;color:var(--muted);font-family:'JetBrains Mono',monospace;font-size:.66rem;max-height:120px;overflow:auto">${escHtml(d.cleanedText || '')}</pre>
      <div style="font-weight:700;margin:.5rem 0 .3rem;color:var(--amber)">Raw OCR text</div>
      <pre style="white-space:pre-wrap;color:var(--muted);font-family:'JetBrains Mono',monospace;font-size:.66rem;max-height:120px;overflow:auto">${escHtml(d.rawText || '')}</pre>
    </div>`;
}

// =================================================================
// SAVE - inserts ALL detected transactions (with duplicate check)
// =================================================================
export function saveOCR() {
  if (!ocrData || !ocrData.transactions || !ocrData.transactions.length) {
    showToast('Nothing to save', 'Upload a receipt or statement first');
    return;
  }
  let saved = 0, skipped = 0;
  for (const t of ocrData.transactions) {
    if (!t.amount || t.amount <= 0) { skipped++; continue; }
    const txn = {
      id: Date.now() + Math.random(),
      merchant: t.merchant,
      amount: t.amount,
      category: t.category,
      date: t.date || todayISO(),
      method: 'OCR Import',
      notes: 'From: ' + ocrData.filename + (t.rawDescription ? ' (' + t.rawDescription.slice(0, 50) + ')' : ''),
      fraudScore: t.fraudScore,
      reasons: t.reasons,
      status: t.status
    };
    if (addTxn(txn)) saved++;
    else skipped++;
  }
  showToast(`Saved ${saved}`, skipped ? `${skipped} skipped (duplicate or invalid)` : 'All added');
  if (saved > 0) clearOCR();
}

export function clearOCR() {
  document.getElementById('obox').classList.remove('on');
  const f = document.getElementById('ocr-f');
  if (f) f.value = '';
  ocrData = null;
  debugVisible = false;
}
