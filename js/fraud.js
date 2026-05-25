// Heuristic fraud detection engine - 4 behavioral layers
// Inspired by anomaly detection. NOT machine learning.
export function fraudScore(txn, allTxns) {
  let score = 0;
  const reasons = [];
  const others = (allTxns || []).filter(x => x.id !== txn.id);

  // Layer 1: Amount spike vs personal average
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
  if (sameDay >= 6) { score += 22; reasons.push('6+ same day'); }
  else if (sameDay >= 4) { score += 12; reasons.push('Many same day'); }

  // Layer 3: Absolute thresholds
  if (txn.amount >= 75000) { score += 30; reasons.push('Very high value'); }
  else if (txn.amount >= 20000) { score += 15; reasons.push('High value'); }
  else if (txn.amount >= 10000) { score += 6; reasons.push('Above threshold'); }

  // Layer 4: Contextual signals
  if (!txn.merchant || String(txn.merchant).trim().length < 3) { score += 15; reasons.push('Unknown merchant'); }
  if (txn.category === 'Other') { score += 5; reasons.push('Unknown category'); }
  if (txn.method === 'Cash' && txn.amount >= 5000) { score += 8; reasons.push('Large cash'); }

  score = Math.min(100, Math.max(0, Math.round(score)));
  return { score, reasons: reasons.length ? reasons : ['Normal'] };
}

export const statusLbl = s => s >= 70 ? 'fraud' : s >= 35 ? 'warn' : 'safe';
export const statusTxt = s => s >= 70 ? 'Fraud' : s >= 35 ? 'Warning' : 'Safe';
export const statusCol = s => s >= 70 ? 'var(--red)' : s >= 35 ? 'var(--amber)' : 'var(--green)';
