export const MAX_COURT_SLOT=239;

export function validCourtSettings(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s.date || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.start || '')) return false;
  const date=new Date(s.date+'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10)!==s.date) return false;
  return Number.isInteger(s.courtCount) && s.courtCount>=1 && s.courtCount<=12 &&
    Number.isInteger(s.slotMinutes) && s.slotMinutes>=10 && s.slotMinutes<=180 &&
    Number.isInteger(s.restMinutes) && s.restMinutes>=0 && s.restMinutes<=180;
}

export function courtTime(settings, slot) {
  const date=new Date(settings.date+'T'+settings.start+':00Z');
  date.setUTCMinutes(date.getUTCMinutes()+slot*settings.slotMinutes);
  if (Number.isNaN(date.getTime())) return {date:'',time:''};
  return {date:date.toISOString().slice(0,10),time:date.toISOString().slice(11,16)};
}

function playersIn(match) {
  return [match?.a?.id,match?.b?.id].filter(id=>id!=null);
}
function sharedPlayer(a,b) {
  const ids=new Set(playersIn(a));
  return playersIn(b).some(id=>ids.has(id));
}

export function courtIssues(matches, settings, assignments) {
  if (!validCourtSettings(settings)) return [{message:'Проверьте дату, время и параметры кортов.',matchIds:[]}];
  if (!Array.isArray(assignments)) return [{message:'Некорректное расписание.',matchIds:[]}];
  const byId=new Map(matches.map(m=>[m.id,m])), placed=new Map(), issues=[];
  const add=(message,...matchIds)=>{ if (issues.length<50) issues.push({message,matchIds}); };
  for (const a of assignments) {
    if (!a || !byId.has(a.matchId) || !Number.isInteger(a.court) || a.court<1 || a.court>settings.courtCount ||
        !Number.isInteger(a.slot) || a.slot<0 || a.slot>MAX_COURT_SLOT) {
      add('Некорректный корт или время матча.',a?.matchId); continue;
    }
    if (placed.has(a.matchId)) { add('Матч указан дважды.',a.matchId); continue; }
    placed.set(a.matchId,a);
  }
  const list=[...placed.values()];
  const gap=settings.slotMinutes+settings.restMinutes;
  for (let i=0;i<list.length;i++) {
    const a=list[i], ma=byId.get(a.matchId);
    for (const dep of ma.dependencies || []) {
      const previous=placed.get(dep), dm=byId.get(dep);
      if (!previous) {
        if (dm?.status!=='finished') add('Матч №'+ma.num+' требует расписания предыдущего матча.',ma.id,dep);
      } else if ((a.slot-previous.slot)*settings.slotMinutes<gap) {
        add('Матч №'+ma.num+' должен идти после матча №'+(dm?.num ?? '?')+' с учётом отдыха.',ma.id,dep);
      }
    }
    for (let j=i+1;j<list.length;j++) {
      const b=list[j], mb=byId.get(b.matchId), delta=Math.abs(a.slot-b.slot)*settings.slotMinutes;
      if (a.court===b.court && a.slot===b.slot)
        add('Корт '+a.court+' занят матчами №'+ma.num+' и №'+mb.num+'.',ma.id,mb.id);
      if (delta<gap && sharedPlayer(ma,mb))
        add('Игроку не хватает отдыха между матчами №'+ma.num+' и №'+mb.num+'.',ma.id,mb.id);
    }
  }
  return issues;
}

export function autoCourtSchedule(matches, settings, existing=[]) {
  if (!validCourtSettings(settings)) return {assignments:[],issues:courtIssues(matches,settings,[])};
  const byId=new Map(matches.map(m=>[m.id,m]));
  const placed=new Map(existing.filter(a=>['started','finished'].includes(byId.get(a.matchId)?.status))
    .map(a=>[a.matchId,{...a}]));
  const pending=matches.filter(m=>!placed.has(m.id) && !['started','finished'].includes(m.status))
    .sort((a,b)=>a.round-b.round || a.num-b.num);
  for (;;) {
    let progress=false;
    for (let i=0;i<pending.length;) {
      const m=pending[i], deps=m.dependencies || [];
      if (deps.some(id=>!placed.has(id) && byId.get(id)?.status!=='finished')) { i++; continue; }
      const min=Math.max(0,...deps.map(id=>placed.has(id) ?
        placed.get(id).slot+Math.ceil((settings.slotMinutes+settings.restMinutes)/settings.slotMinutes) : 0));
      let chosen=null;
      for (let slot=min;slot<=MAX_COURT_SLOT && !chosen;slot++) {
        for (let court=1;court<=settings.courtCount;court++) {
          const conflict=[...placed.values()].some(a=>{
            const delta=Math.abs(a.slot-slot)*settings.slotMinutes;
            return (a.court===court && a.slot===slot) ||
              (delta<settings.slotMinutes+settings.restMinutes && sharedPlayer(m,byId.get(a.matchId)));
          });
          if (!conflict) { chosen={matchId:m.id,court,slot}; break; }
        }
      }
      if (chosen) { placed.set(m.id,chosen); pending.splice(i,1); progress=true; }
      else i++;
    }
    if (!progress) break;
  }
  const assignments=[...placed.values()];
  const issues=courtIssues(matches,settings,assignments);
  if (pending.length) issues.push({message:'Не удалось разместить матчей '+pending.length+'. Проверьте зависимости и доступное время.',matchIds:pending.map(m=>m.id)});
  return {assignments,issues};
}
