// Minimize the rating-sum gap between two subgroups.
export function balanceSubgroups(members) {
  const sorted=members.map((p,i)=>({...p,order:i}))
    .sort((a,b)=>b.rating-a.rating || a.order-b.order);
  const n=sorted.length, size=Math.ceil(n/2);
  if (!n) return new Map();
  if (n>8) {
    // An overfull division is a draft only; generation requires eight.
    return new Map(sorted.map((p,i)=>[p.id, [0,3].includes(i%4)?1:2]));
  }
  const values=sorted.map(p=>Math.round(p.rating*100)), total=values.reduce((a,b)=>a+b,0);
  let bestMask=0, bestGap=Infinity, bestSeed=Infinity;
  for (let mask=0;mask<(1<<n);mask++) {
    let count=0, sum=0, seedPenalty=0;
    for (let i=0;i<n;i++) {
      const selected=!!(mask & (1<<i));
      if (selected) { count++; sum+=values[i]; }
      if (selected !== [0,3].includes(i%4)) seedPenalty++;
    }
    if (count!==size) continue;
    const gap=Math.abs(total-2*sum);
    if (gap<bestGap || (gap===bestGap && seedPenalty<bestSeed)) {
      bestMask=mask; bestGap=gap; bestSeed=seedPenalty;
    }
  }
  return new Map(sorted.map((p,i)=>[p.id,(bestMask & (1<<i)) ? 1 : 2]));
}
