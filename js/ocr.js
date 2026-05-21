// OCR pipeline: Tesseract.js for image text extraction (local) -> Groq for parsing -> local fallback
import { CONFIG } from './config.js';
import { callGroq, hasValidApiKey } from './api.js';
import { showToast, showLoading, hideLoading, safeJsonParse, todayISO, formatINR } from './utils.js';
import { fraudScore, getStatusLabel } from './fraud.js';
import { addTransaction, state } from './dashboard.js';

let lastOcrState = null;

const KEYWORD_CATEGORY = {
  swiggy: 'Food', zomato: 'Food', dominos: 'Food', mcdonald: 'Food', kfc: 'Food', restaurant: 'Food', cafe: 'Food', pizza: 'Food',
  amazon: 'Shopping', flipkart: 'Shopping', myntra: 'Shopping', meesho: 'Shopping', store: 'Shopping', mart: 'Shopping',
  uber: 'Travel', ola: 'Travel', rapido: 'Travel', irctc: 'Travel', indigo: 'Travel', train: 'Travel', flight: 'Travel',
  electricity: 'Bills', broadband: 'Bills', wifi: 'Bills', recharge: 'Bills', jio: 'Bills', airtel: 'Bills', vi: 'Bills',
  hospital: 'Health', clinic: 'Health', pharmacy: 'Health', medical: 'Health', apollo: 'Health',
  netflix: 'Entertainment', spotify: 'Entertainment', prime: 'Entertainment', hotstar: 'Entertainment', cinema: 'Entertainment',
  udemy: 'Education', coursera: 'Education', school: 'Education', college: 'Education', tuition: 'Education'
};

async function extractTextFromImage(file) {
  if (typeof Tesseract === 'undefined') {
    throw new Error('Tesseract.js not loaded. Check your internet connection and refresh.');
  }
  const result = await Tesseract.recognize(file, CONFIG.TESSERACT_LANG, {
    logger: m => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        const pct = Math.round(m.progress * 100);
        const txt = document.getElementById('loading-text');
        if (txt) txt.textContent = `OCR: ${pct}%`;
      }
    }
  });
  return result?.data?.text || '';
}

async function parseTextWithGroq(text) {
  const prompt = `You will be given OCR text from a receipt or transaction. Extract structured data.

Return ONLY a JSON object (no prose, no code fences) with these keys:
- merchant (string, the business name)
- date (string, prefer YYYY-MM-DD; if you find DD-MM-YYYY or DD/MM/YYYY convert to YYYY-MM-DD; if missing, use ${todayISO()})
- amount (number, the total amount in rupees - extract the largest "total" or "grand total" value)
- category (one of: Food, Travel, Shopping, Bills, Health, Entertainment, Education, Other)

OCR Text:
${text.slice(0, 2500)}`;

  const response = await callGroq(prompt, 'You extract receipt data and return only valid JSON.', 400);
  const parsed = safeJsonParse(response, null);
  if (!parsed || typeof parsed.amount === 'undefined') {
    throw new Error('Groq returned invalid JSON');
  }
  return parsed;
}

function localParseText(text) {
  const lower = text.toLowerCase();

  // amount: prefer total/grand total
  let amount = 0;
  const totalMatch = text.match(/(?:grand\s*total|total|amount(?:\s*due)?|sub[\s-]?total|net\s*payable)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (totalMatch) {
    amount = parseFloat(totalMatch[1].replace(/,/g, '')) || 0;
  } else {
    // largest currency-looking number
    const nums = text.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi) || [];
    const vals = nums.map(s => parseFloat(s.replace(/[^\d.]/g, '')) || 0);
    if (vals.length) amount = Math.max(...vals);
  }

  // date: YYYY-MM-DD or DD-MM-YYYY
  let date = todayISO();
  const isoMatch = text.match(/\b(\d{4}[-/]\d{1,2}[-/]\d{1,2})\b/);
  const dmyMatch = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (isoMatch) {
    date = isoMatch[1].replace(/\//g, '-');
  } else if (dmyMatch) {
    let yr = dmyMatch[3]; if (yr.length === 2) yr = '20' + yr;
    date = `${yr}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }

  // merchant + category by keyword
  let merchant = 'Unknown';
  let category = 'Other';
  for (const [kw, cat] of Object.entries(KEYWORD_CATEGORY)) {
    if (lower.includes(kw)) {
      merchant = kw.charAt(0).toUpperCase() + kw.slice(1);
      category = cat;
      break;
    }
  }
  // if still unknown, take first non-empty short line as merchant
  if (merchant === 'Unknown') {
    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length >= 3 && l.length <= 40);
    if (lines.length) merchant = lines[0].slice(0, 40);
  }

  return { merchant, date, amount, category };
}

export async function handleOCRFile(file) {
  if (!file) return;
  // Size validation
  const maxBytes = CONFIG.MAX_IMAGE_SIZE_MB * 1024 * 1024;
  if (file.size > maxBytes) {
    showToast('error', 'File too large', `Max ${CONFIG.MAX_IMAGE_SIZE_MB} MB`);
    return;
  }

  const isImage = file.type.startsWith('image/');
  if (isImage && !CONFIG.SUPPORTED_IMAGE_TYPES.includes(file.type)) {
    showToast('warn', 'Unsupported image type', file.type);
    return;
  }

  showLoading(`Processing ${file.name}...`);
  try {
    let extractedText = '';
    if (isImage) {
      extractedText = await extractTextFromImage(file);
      if (!extractedText.trim()) throw new Error('No text could be extracted from this image. Try a clearer photo.');
    } else {
      extractedText = await file.text();
    }

    let parsed = null;
    let usedAI = false;

    if (hasValidApiKey()) {
      try {
        parsed = await parseTextWithGroq(extractedText);
        usedAI = true;
      } catch (err) {
        console.warn('Groq parse failed, falling back to local parser:', err.message);
        showToast('warn', 'Groq parse failed', 'Using local fallback');
      }
    }

    if (!parsed) parsed = localParseText(extractedText);

    const finalData = {
      merchant: String(parsed.merchant || 'Unknown').trim(),
      date: parsed.date || todayISO(),
      amount: Number(parsed.amount) || 0,
      category: parsed.category || 'Other'
    };

    if (finalData.amount <= 0) {
      showToast('warn', 'No amount detected', 'You can edit before saving');
    }

    const { score, reasons } = fraudScore({ ...finalData, method: 'OCR Import', id: -1 }, state.transactions);
    lastOcrState = { ...finalData, filename: file.name, fraudScore: score, reasons, usedAI };

    renderOcrPreview(lastOcrState);
    showToast('success', 'OCR Complete', usedAI ? 'Parsed with Groq AI' : 'Parsed locally');
  } catch (err) {
    console.error(err);
    showToast('error', 'OCR Failed', err.message);
  } finally {
    hideLoading();
  }
}

function renderOcrPreview(data) {
  const rows = document.getElementById('o-rows');
  const box = document.getElementById('obox');
  if (!rows || !box) return;
  rows.innerHTML = `
    <div class="or"><span class="ol2">Merchant</span><span class="ov">${escapeHtml(data.merchant)}</span></div>
    <div class="or"><span class="ol2">Date</span><span class="ov">${data.date}</span></div>
    <div class="or"><span class="ol2">Amount</span><span class="ov">Rs ${formatINR(data.amount)}</span></div>
    <div class="or"><span class="ol2">Category</span><span class="ov">${data.category}</span></div>
    <div class="or"><span class="ol2">Fraud Score</span><span class="ov" style="color:${data.fraudScore >= 70 ? 'var(--red)' : data.fraudScore >= 35 ? 'var(--amber)' : 'var(--green)'}">${data.fraudScore}/100</span></div>
    <div class="or"><span class="ol2">Reason</span><span class="ov" style="font-size:.74rem;color:var(--muted);">${escapeHtml((data.reasons || [])[0] || '-')}</span></div>
    <div class="or"><span class="ol2">Parser</span><span class="ov" style="font-size:.74rem;">${data.usedAI ? 'Groq AI' : 'Local fallback'}</span></div>
  `;
  box.classList.add('on');
}

export function saveOcrTransaction() {
  if (!lastOcrState) {
    showToast('warn', 'Nothing to save', 'Upload a file first');
    return;
  }
  if (!lastOcrState.amount || lastOcrState.amount <= 0) {
    showToast('warn', 'Invalid amount', 'OCR could not detect a valid total');
    return;
  }
  const txn = {
    id: Date.now(),
    merchant: lastOcrState.merchant,
    amount: lastOcrState.amount,
    category: lastOcrState.category,
    date: lastOcrState.date,
    method: 'OCR Import',
    notes: `From: ${lastOcrState.filename}`,
    fraudScore: lastOcrState.fraudScore,
    reasons: lastOcrState.reasons,
    status: getStatusLabel(lastOcrState.fraudScore)
  };
  const ok = addTransaction(txn);
  if (ok) {
    showToast('success', 'Saved', 'Transaction added');
    clearOcrPreview();
  }
}

export function clearOcrPreview() {
  const box = document.getElementById('obox');
  if (box) box.classList.remove('on');
  const f = document.getElementById('ocr-f');
  if (f) f.value = '';
  lastOcrState = null;
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
