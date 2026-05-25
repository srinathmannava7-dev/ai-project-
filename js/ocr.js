// OCR module: Tesseract.js local OCR + Groq AI parsing + local fallback
import { CONFIG } from './config.js';
import { callGroq, hasKey } from './api.js';
import { showToast, showLoading, hideLoading, safeJSON, todayISO, fmtINR, escHtml } from './utils.js';
import { fraudScore, statusLbl, statusCol } from './fraud.js';
import { addTxn, state } from './dashboard.js';

let ocrData = null;

const KEYWORD_CAT = {
  swiggy: 'Food', zomato: 'Food', amazon: 'Shopping', flipkart: 'Shopping',
  uber: 'Travel', ola: 'Travel', netflix: 'Entertainment', electricity: 'Bills', hospital: 'Health'
};

export async function handleOCR(file) {
  if (!file) return;
  if (file.size > CONFIG.MAX_IMAGE_SIZE_MB * 1024 * 1024) { showToast('File too large', 'Max ' + CONFIG.MAX_IMAGE_SIZE_MB + 'MB'); return; }
  if (!CONFIG.SUPPORTED_IMAGES.includes(file.type)) { showToast('Unsupported type', 'JPG, PNG, WEBP only'); return; }

  showLoading('Running OCR...');
  try {
    if (typeof Tesseract === 'undefined') throw new Error('Tesseract.js not loaded');
    const { data: { text } } = await Tesseract.recognize(file, CONFIG.TESSERACT_LANG, {
      logger: m => { if (m.status === 'recognizing text') document.getElementById('loading-text').textContent = `OCR: ${Math.round((m.progress || 0) * 100)}%`; }
    });
    if (!text.trim()) throw new Error('No text found in image');

    let parsed = null;
    if (hasKey()) {
      try {
        const ai = await callGroq(
          `Extract from receipt. Return ONLY JSON: {"merchant":"","date":"YYYY-MM-DD","amount":0,"category":"Food|Travel|Shopping|Bills|Health|Entertainment|Education|Other"}\n\nText: ${text.slice(0, 2000)}`,
          'You parse receipts. Return only JSON.', 400
        );
        parsed = safeJSON(ai);
      } catch (e) { console.warn('Groq OCR fail:', e); }
    }
    if (!parsed) parsed = localParse(text);

    const { score, reasons } = fraudScore({ ...parsed, method: 'OCR', id: -1 }, state.transactions);
    ocrData = { ...parsed, fraudScore: score, reasons, filename: file.name };
    renderOCRPreview(ocrData);
    showToast('OCR done', '');
  } catch (e) { showToast('OCR failed', e.message); }
  finally { hideLoading(); }
}

function localParse(text) {
  const amt = text.match(/(?:total|amount|₹|rs\.?)\s*[:\s]?\s*([\d,]+(?:\.\d{1,2})?)/i);
  const dt = text.match(/\b(\d{4}[-/]\d{1,2}[-/]\d{1,2})\b/) || text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  let merchant = 'Unknown', category = 'Other';
  for (const [k, v] of Object.entries(KEYWORD_CAT)) {
    if (text.toLowerCase().includes(k)) { merchant = k[0].toUpperCase() + k.slice(1); category = v; break; }
  }
  let date = todayISO();
  if (dt && dt[0].length === 10) date = dt[0];
  return { merchant, date, amount: amt ? parseFloat(amt[1].replace(/,/g, '')) : 0, category };
}

function renderOCRPreview(d) {
  const rows = document.getElementById('o-rows');
  rows.innerHTML = `<div class="or"><span class="ol2">Merchant</span><span class="ov">${escHtml(d.merchant)}</span></div><div class="or"><span class="ol2">Date</span><span class="ov">${d.date}</span></div><div class="or"><span class="ol2">Amount</span><span class="ov">₹${fmtINR(d.amount)}</span></div><div class="or"><span class="ol2">Category</span><span class="ov">${d.category}</span></div><div class="or"><span class="ol2">Fraud Score</span><span class="ov" style="color:${statusCol(d.fraudScore)}">${d.fraudScore}/100</span></div>`;
  document.getElementById('obox').classList.add('on');
}

export function saveOCR() {
  if (!ocrData || !ocrData.amount) { showToast('Nothing to save', ''); return; }
  const t = { id: Date.now(), merchant: ocrData.merchant, amount: ocrData.amount, category: ocrData.category, date: ocrData.date || todayISO(), method: 'OCR Import', notes: 'From: ' + ocrData.filename, fraudScore: ocrData.fraudScore, reasons: ocrData.reasons, status: statusLbl(ocrData.fraudScore) };
  if (addTxn(t)) { showToast('Saved', ''); clearOCR(); }
}

export function clearOCR() {
  document.getElementById('obox').classList.remove('on');
  document.getElementById('ocr-f').value = '';
  ocrData = null;
}
