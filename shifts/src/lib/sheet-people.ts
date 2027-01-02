import { displayName, normalizeSearch, type Person } from "./schedule";

// Use the original roster order (including archived records), never a filtered
// list of employees eligible for this shift. "Мурад 2" stays #2 on the till.
function key(s: string) {
  return normalizeSearch(s).replace(/\s+/g," ").replace(/\s*[№#]?\s*(\d+)$/, " $1").trim();
}

// Exact solid colours from the Small Talk workbook. Never use a fill on its
// own, or the employee's job/position, to identify an unrelated name.
export const sheetNameColors = [
  {name:"Мурад",number:1,fill:"#FFFF00",color:"жёлтый"},
  {name:"Мурад",number:2,fill:"#E69138",color:"оранжевый"},
];

export function sheetPeople(people: Person[]) {
  const groups = new Map<string,Person[]>();
  const matches = new Map<string,Set<string>>();
  const labels = new Map<string,string>();
  function alias(text: string, id: string) {
    const k = key(text);
    if (!matches.has(k)) matches.set(k,new Set());
    matches.get(k)!.add(id);
  }
  for (const p of people) {
    const name = key(displayName(p.name));
    if (!groups.has(name)) groups.set(name,[]);
    groups.get(name)!.push(p);
  }
  for (const group of groups.values()) {
    group.forEach((p,i) => {
      const name = displayName(p.name);
      const label = group.length > 1 ? name+" "+(i+1) : name;
      // Keep ambiguous unnumbered names ambiguous, even when only one person
      // can work espresso. A position is not a permanent identifier.
      alias(name,p.id);
      alias(label,p.id);
      if (p.priorName) alias(p.priorName,p.id);
      if (!p.archived) labels.set(p.id,label);
    });
  }
  const staff = people.filter(p => !p.archived).map(p => ({
    id:p.id, label:labels.get(p.id)!, status:p.job,
    numbered:labels.get(p.id) !== displayName(p.name),
  })).sort((a,b) => a.label.localeCompare(b.label,"ru",{numeric:true}));
  function resolve(text:string,fill?:string):{who:string;issue:string;matchedFill?:string} {
    if (text.length>128) return {who:"", issue:"Уточните имя сотрудника"};
    if (fill) {
      // Preserve a note such as «К опозд» for manual position review.
      const raw=normalizeSearch(text).replace(/\s+(?:э|к)\s+опозд\.?$/u,"").replace(/\s+стажер$/u,"");
      const name=key(raw);
      for (const rule of sheetNameColors) {
        if (fill!==rule.fill) continue;
        const base=key(rule.name);
        const numbered=name.replace(/ \d+$/u,"");
        if (numbered!==base) continue;
        if (name!==base && name!==base+" "+rule.number)
          return {who:"",issue:"Цвет ячейки и номер сотрудника не совпадают."};
        const employee=groups.get(base)?.[rule.number-1];
        if (!employee || key(labels.get(employee.id) ?? "")!==base+" "+rule.number)
          return {who:"",issue:"Проверьте номер сотрудника в команде."};
        return {who:employee.id,issue:"",matchedFill:fill};
      }
    }
    const ids = matches.get(key(text));
    if (!ids || ids.size===0) return {who:"", issue:"Имя не найдено"};
    if (ids.size>1) return {who:"", issue:"Уточните, кто из тёзок"};
    const [who] = ids;
    return labels.has(who) ? {who,issue:""} : {who:"",issue:"Сотрудник в архиве"};
  }
  return {staff,labels,resolve};
}
