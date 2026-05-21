// Pure rule-based fraud heuristic. Four layers: amount-vs-history, velocity,
// absolute-threshold, and contextual signals (merchant/category/method).
export function fraudScore(txn, allTxns) {
  let score = 0;
  const reasons = [];
  const others = (allTxns || []).filter(x => x.id !== txn.id);

  // Layer 1: amount vs personal average
  if (others.length >= 3) {
    const avg = others.reduce((s, x) => s + (Number(x.amount) || 0), 0) / others.length;
    if (avg > 0) {
      const ratio = txn.amount / avg;
      if (ratio > 4) { score += 35; reasons.push(`Amount is ${ratio.toFixed(1)}x your average`); }
      else if (ratio > 2.5) { score += 20; reasons.push(`Amount is ${ratio.toFixed(1)}x your average`); }
      else if (ratio > 1.5) { score += 8; reasons.push('Slightly above average'); }
    }
  }

  // Layer 2: velocity (multiple transactions same day)
  const sameDay = (allTxns || []).filter(x => x.date === txn.date && x.id !== txn.id).length;
  if (sameDay >= 6) { score += 22; reasons.push('6+ transactions on same day'); }
  else if (sameDay >= 4) { score += 12; reasons.push('Multiple transactions same day'); }

  // Layer 3: absolute thresholds
  if (txn.amount >= 75000) { score += 30; reasons.push('Very high value transaction'); }
  else if (txn.amount >= 20000) { score += 15; reasons.push('High value transaction'); }
  else if (txn.amount >= 10000) { score += 6; reasons.push('Above typical threshold'); }

  // Layer 4: contextual signals
  if (!txn.merchant || String(txn.merchant).trim().length < 3) {
    score += 15; reasons.push('Unrecognized merchant');
  }
  if (txn.category === 'Other') { score += 5; reasons.push('Unknown category'); }
  if (txn.method === 'Cash' && txn.amount >= 5000) {
    score += 8; reasons.push('Large cash transaction');
  }

  score = Math.min(100, Math.max(0, Math.round(score)));
  return { score, reasons: reasons.length ? reasons : ['Within normal parameters'] };
}

export const getStatusLabel = s => s >= 70 ? 'fraud' : s >= 35 ? 'warn' : 'safe';
export const getStatusText  = s => s >= 70 ? 'Fraud Risk' : s >= 35 ? 'Warning' : 'Safe';
export const getScoreColor  = s => s >= 70 ? 'var(--red)' : s >= 35 ? 'var(--amber)' : 'var(--green)';
