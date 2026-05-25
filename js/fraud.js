// Heuristic anomaly analysis inspired by fraud detection systems.
// 4-layer explainable scoring. NOT machine learning.
//
// Category-aware thresholds tuned per spending type to reduce false positives:
// e.g., a Rs 8000 grocery bill is normal but Rs 8000 entertainment is suspicious.
const CATEGORY_NORMAL_MAX = {
  Food: 3000, Travel: 5000, Shopping: 8000, Bills: 15000,
  Health: 10000, Entertainment: 3000, Education: 25000, Other: 5000
};

// Trusted merchant prefixes - reduce false positives for known brands
const TRUSTED_MERCHANTS = ['amazon', 'flipkart', 'swiggy', 'zomato', 'uber', 'ola',
  'netflix', 'spotify', 'jio', 'airtel', 'bsnl', 'big basket', 'bigbasket',
  'apollo', 'medplus', 'irctc', 'indigo', 'air india', 'paytm', 'phonepe', 'gpay'];

function isTrustedMerchant(m) {
  if (!m) return false;
  const lower = String(m).toLowerCase();
  return TRUSTED_MERCHANTS.some(t => lower.includes(t));
}

export function fraudScore(txn, allTxns) {
  let score = 0;
  const reasons = [];
  const others = (allTxns || []).filter(x => x.id !== txn.id);
  const trusted = isTrustedMerchant(txn.merchant);

  // Layer 1: Amount spike vs personal average (require enough history)
  if (others.length >= 3) {
    const avg = others.reduce((s, x) => s + Number(x.amount || 0), 0) / others.length;
    if (avg > 0) {
      const ratio = txn.amount / avg;
      if (ratio > 4) { score += 35; reasons.push(`${ratio.toFixed(1)}x your average`); }
      else if (ratio > 2.5) { score += 20; reasons.push(`${ratio.toFixed(1)}x average`); }
      else if (ratio > 1.5) { score += 8; reasons.push('Above average'); }
    }
  }

  // Layer 2: Velocity - same day transactions
  const sameDay = (allTxns || []).filter(x => x.date === txn.date && x.id !== txn.id).length;
  if (sameDay >= 6) { score += 22; reasons.push('6+ transactions same day'); }
  else if (sameDay >= 4) { score += 12; reasons.push('Multiple transactions same day'); }

  // Layer 3: Absolute thresholds (category-aware)
  const catMax = CATEGORY_NORMAL_MAX[txn.category] || 5000;
  if (txn.amount >= catMax * 5) { score += 30; reasons.push(`Very high for ${txn.category}`); }
  else if (txn.amount >= catMax * 3) { score += 15; reasons.push(`High for ${txn.category}`); }
  else if (txn.amount >= catMax * 2) { score += 6; reasons.push(`Above ${txn.category} norm`); }

  // Hard absolute cap
  if (txn.amount >= 75000) { score += 20; reasons.push('Very high value'); }
  else if (txn.amount >= 30000) { score += 8; reasons.push('High value'); }

  // Layer 4: Contextual signals
  if (!txn.merchant || String(txn.merchant).trim().length < 3) {
    score += 15; reasons.push('Unrecognized merchant');
  }
  if (txn.category === 'Other') { score += 5; reasons.push('Unknown category'); }
  if (txn.method === 'Cash' && txn.amount >= 5000) { score += 8; reasons.push('Large cash transaction'); }

  // False-positive reduction: trusted merchants get -10 (min 0)
  if (trusted && score > 0) {
    score = Math.max(0, score - 10);
    if (!reasons.includes('Trusted merchant')) reasons.push('Trusted merchant');
  }

  score = Math.min(100, Math.max(0, Math.round(score)));
  return { score, reasons: reasons.length ? reasons : ['Within normal parameters'] };
}

export const statusLbl = s => s >= 70 ? 'fraud' : s >= 35 ? 'warn' : 'safe';
export const statusTxt = s => s >= 70 ? 'Fraud Risk' : s >= 35 ? 'Warning' : 'Safe';
export const statusCol = s => s >= 70 ? 'var(--red)' : s >= 35 ? 'var(--amber)' : 'var(--green)';
