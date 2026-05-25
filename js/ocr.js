// OCR pipeline: Tesseract.js (local) -> Groq AI parsing -> local regex fallback
// All processing happens client-side; only extracted text goes to Groq.
import { CONFIG } from './config.js';
import { callGroq, hasKey } from './api.js';
import { showToast, showLoading, hideLoading, safeJSON, todayISO, fmtINR, escHtml } from './utils.js';
import { fraudScore, statusLbl, statusCol } from './fraud.js';
import { addTxn, state } from './dashboard.js';

let ocrData = null;

// Expanded keyword -> category map for better local fallback parsing
const KEYWORD_CAT = {
  // Food
  swiggy: 'Food', zomato: 'Food', dominos: 'Food', mcdonald: 'Food', kfc: 'Food',
  pizza: 'Food', restaurant: 'Food', cafe: 'Food', biryani: 'Food', dosa: 'Food',
  // Shopping
  amazon: 'Shopping', flipkart: 'Shopping', myntra: 'Shopping', meesho: 'Shopping',
  ajio: 'Shopping', bigbasket: 'Shopping', grofers: 'Shopping', dmart: 'Shopping',
  // Travel
  uber: 'Travel', ola: 'Travel', rapido: 'Travel', irctc: 'Travel', indigo: 'Travel',
  vistara: 'Travel', train: 'Travel', flight: 'Travel', metro: 'Travel',
  // Bills
  electricity: 'Bills', broadband: 'Bills', wifi: 'Bills', recharge: 'Bills',
  jio: 'Bills', airtel: 'Bills', bsnl: 'Bills', tata: 'Bills', adani: 'Bills',
  // Health
  hospital: 'Health', clinic: 'Health', pharmacy: 'Health', medical: 'Health',
  apollo: 'Health', medplus: 'Health', netmeds: 'Health', '1mg': 'Health',
  // Entertainment
  netflix: 'Entertainment', spotify: 'Entertainment', prime: 'Entertainment',
  hotstar: 'Entertainment', cinema: 'Entertainment', pvr: 'Entertainment', inox: 'Entertainment',
  // Education
  udemy: 'Education', coursera: 'Education', byju: 'Education', school: 'Education',
  college: 'Education', tuition: 'Education', book: 'Education'
};

export async function handleOCR(file) {
  if (!file) return;

  // File validation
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
    showToast('Image too small', 'Use a clearer receipt photo');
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
      throw new Error('No text found. Try a clearer, well-lit receipt photo.');
    }

    // Try Groq AI parsing first, fall back to local regex
    let parsed = null;
    let usedAI = false;
    if (hasKey()) {
      try {
        const ai = await callGroq(
          `Extract receipt details. Return ONLY a JSON object, no prose: ` +
          `{"merchant":"business name","date":"YYYY-MM-DD","amount":number,"category":"Food|Travel|Shopping|Bills|Health|Entertainment|Education|Other"}\n\n` +
          `Receipt OCR text:\n${text.slice(0, 2000)}`,
          'You are a receipt parser. Output only valid JSON.', 400
        );
        parsed = safeJSON(ai);
        if (parsed && parsed.amount) usedAI = true;
      } catch (e) {
        console.warn('Groq parse failed, using local fallback:', e.message);
      }
    }
    if (!parsed) parsed = localParse(text);

    // Validate parsed amount
    if (!parsed.amount || isNaN(Number(parsed.amount)) || Number(parsed.amount) <= 0) {
      showToast('OCR partial', 'Amount unclear - please verify before saving');
    }

    const { score, reasons } = fraudScore(
      { ...parsed, method: 'OCR Import', id: -1 },
      state.transactions
    );
    ocrData = { ...parsed, fraudScore: score, reasons, filename: file.name, usedAI };
    renderOCRPreview(ocrData);
    showToast('OCR done', usedAI ? 'Parsed with Groq AI' : 'Parsed locally');
  } catch (e) {
    console.error('OCR error:', e);
    showToast('OCR failed', e.message);
  } finally {
    hideLoading();
  }
}

// Local fallback parser - regex + keyword matching
function localParse(text) {
  const lower = text.toLowerCase();
  // Amount: prefer "total" / "grand total" / "amount" patterns
  let amount = 0;
  const totalMatch = text.match(/(?:grand\s*total|total|amount(?:\s*due)?|net\s*payable)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (totalMatch) {
    amount = parseFloat(totalMatch[1].replace(/,/g, '')) || 0;
  } else {
    // Largest currency-style number as fallback
    const all = text.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi) || [];
    const vals = all.map(s => parseFloat(s.replace(/[^\d.]/g, '')) || 0);
    if (vals.length) amount = Math.max(...vals);
  }

  // Date: ISO format preferred, then DD/MM/YYYY
  let date = todayISO();
  const isoMatch = text.match(/\b(\d{4}[-/]\d{1,2}[-/]\d{1,2})\b/);
  const dmyMatch = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (isoMatch) {
    date = isoMatch[1].replace(/\//g, '-');
  } else if (dmyMatch) {
    let yr = dmyMatch[3]; if (yr.length === 2) yr = '20' + yr;
    date = `${yr}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }

  // Merchant + category by keyword
  let merchant = 'Unknown', category = 'Other';
  for (const [kw, cat] of Object.entries(KEYWORD_CAT)) {
    if (lower.includes(kw)) {
      merchant = kw.charAt(0).toUpperCase() + kw.slice(1);
      category = cat;
      break;
    }
  }
  // If still unknown, take first short readable line as merchant
  if (merchant === 'Unknown') {
    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length >= 3 && l.length <= 40 && /[a-zA-Z]/.test(l));
    if (lines.length) merchant = lines[0].slice(0, 40);
  }

  return { merchant, date, amount, category };
}

function renderOCRPreview(d) {
  const rows = document.getElementById('o-rows');
  if (!rows) return;
  rows.innerHTML =
    `<div class="or"><span class="ol2">Merchant</span><span class="ov">${escHtml(d.merchant)}</span></div>` +
    `<div class="or"><span class="ol2">Date</span><span class="ov">${d.date}</span></div>` +
    `<div class="or"><span class="ol2">Amount</span><span class="ov">₹${fmtINR(d.amount)}</span></div>` +
    `<div class="or"><span class="ol2">Category</span><span class="ov">${d.category}</span></div>` +
    `<div class="or"><span class="ol2">Fraud Score</span><span class="ov" style="color:${statusCol(d.fraudScore)}">${d.fraudScore}/100</span></div>` +
    `<div class="or"><span class="ol2">Parser</span><span class="ov" style="font-size:.74rem">${d.usedAI ? 'Groq AI' : 'Local fallback'}</span></div>`;
  document.getElementById('obox').classList.add('on');
}

export function saveOCR() {
  if (!ocrData) { showToast('Nothing to save', 'Upload a receipt first'); return; }
  if (!ocrData.amount || ocrData.amount <= 0) {
    showToast('Invalid amount', 'OCR could not detect a valid total');
    return;
  }
  const t = {
    id: Date.now(),
    merchant: ocrData.merchant,
    amount: ocrData.amount,
    category: ocrData.category,
    date: ocrData.date || todayISO(),
    method: 'OCR Import',
    notes: 'From: ' + ocrData.filename,
    fraudScore: ocrData.fraudScore,
    reasons: ocrData.reasons,
    status: statusLbl(ocrData.fraudScore)
  };
  if (addTxn(t)) {
    showToast('Saved', 'Transaction added');
    clearOCR();
  }
}

export function clearOCR() {
  document.getElementById('obox').classList.remove('on');
  const f = document.getElementById('ocr-f');
  if (f) f.value = '';
  ocrData = null;
}
