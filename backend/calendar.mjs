export function romeParts(date) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
}
export function romeStart(date,hour) {
  const [year,month,day]=date.split('-').map(Number),desired=Date.UTC(year,month-1,day,hour);
  let value=desired;
  for(let i=0;i<3;i++) {const p=romeParts(new Date(value));value+=desired-Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);}
  return new Date(value).toISOString();
}
export function agendaSlots(now=new Date()) {
  const p=romeParts(now),start=Date.UTC(+p.year,+p.month-1,+p.day),slots=[];
  for(let day=0;day<28;day++) {
    const d=new Date(start+day*86400000);if(![0,2,4,6].includes(d.getUTCDay()))continue;
    const local=d.toISOString().slice(0,10);
    for(const hour of [21,23]) {const starts_at=romeStart(local,hour);if(starts_at>now.toISOString())slots.push({slot:`${local}/${hour}:00`,starts_at});}
  }return slots;
}
