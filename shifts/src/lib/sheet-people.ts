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

type Match = {who:string;issue:string;matchedFill?:string;outside?:"unknown"|"archived"};
const archived:Match={who:"",issue:"Сотрудник в архиве",outside:"archived"};
const ambiguous:Match={who:"",issue:"Уточните, кто из тёзок"};

// Workbook conventions are independent of today's position and of any
// trainee suffix still stored on the employee card.
const islamNumbers = new Map([
  ["ислам",1],["ислам 1",1],["ислам 2",2],
  ["ислам стажер",2],["ислам новенький",2],["ислам новенький стажер",2],
  ["ислам стажер новенький",2],["ислам 2 стажер",2],["ислам стажер 2",2],
]);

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
      if (p.name!==name) alias(p.name,p.id);
      if (group.length===1) alias(name+" стажёр",p.id);
      if (!p.archived) labels.set(p.id,label);
    });
  }
  const staff = people.filter(p => !p.archived).map(p => ({
    id:p.id, label:labels.get(p.id)!, status:p.job,
    numbered:labels.get(p.id) !== displayName(p.name),
  })).sort((a,b) => a.label.localeCompare(b.label,"ru",{numeric:true}));
  function resolve(text:string,fill?:string,paired=false):Match {
    if (text.length>128) return {who:"", issue:"Уточните имя сотрудника"};
    const k=key(text);
    const number=islamNumbers.get(k);
    const islams=groups.get("ислам");
    if (number && islams) {
      const employee=islams[number-1];
      if (!employee) return {who:"",issue:"Проверьте номер сотрудника в команде."};
      return employee.archived ? archived : {who:employee.id,issue:""};
    }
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
        if (employee?.archived) return archived;
        if (!employee || key(labels.get(employee.id) ?? "")!==base+" "+rule.number)
          return {who:"",issue:"Проверьте номер сотрудника в команде."};
        return {who:employee.id,issue:"",matchedFill:fill};
      }
    }
    const ids=matches.get(k);
    if (!ids?.size) {
      // Bad numbers, notes and entries containing multiple people still need
      // review. Never silently treat a malformed active name as a leaver.
      const first=k.split(/[ /,(]/u,1)[0];
      if (!k || groups.has(first)) return {who:"",issue:"Уточните имя сотрудника"};
      return {who:"",issue:"Нет в команде",outside:"unknown"};
    }
    if (![...ids].some(id=>labels.has(id))) return archived;
    if (ids.size>1) {
      // A paired old roster explicitly distinguishes "Имя" and "Имя стажёр".
      // Only resolve the pair if the staff card still carries that suffix.
      const trainee=matches.get(k+" стажер");
      if (paired && ids.size===2 && trainee?.size===1 && !sheetNameColors.some(rule=>key(rule.name)===k)) {
        const who=[...ids].find(id=>!trainee.has(id));
        if (who && [...trainee].every(id=>ids.has(id))) return labels.has(who) ? {who,issue:""} : archived;
      }
      return ambiguous;
    }
    return {who:[...ids][0],issue:""};
  }
  function pairedNames(entries: {name:string; fill?:string}[]) {
    const paired=new Set<string>();
    const colored=new Map<string,Set<string>>();
    for (const {name:raw,fill} of entries) {
      if (raw.length>128) continue;
      const name=key(raw);
      if (!name.endsWith(" стажер")) continue;
      paired.add(name.slice(0,-7));
      if (fill && sheetNameColors.some(rule=>rule.fill===fill && key(rule.name)+" стажер"===name)) {
        if (!colored.has(name)) colored.set(name,new Set());
        colored.get(name)!.add(fill);
      }
    }
    return (raw:string,fill?:string):Match=>{
      if (raw.length>128) return resolve(raw);
      const name=key(raw);
      const match=resolve(raw,fill,paired.has(name));
      if (match.who || match.outside) return match;
      // The uncoloured historical trainee spelling can inherit a unanimous
      // binding from the same workbook. Never infer the plain name by colour.
      const fills=colored.get(name);
      if (fills?.size===1 && (!fill || fill==="#FFFFFF")) {
        const {who,issue,outside}=resolve(raw,[...fills][0]);
        return {who,issue,outside};
      }
      // Two distinct profiles in this workbook. The cashier can also appear
      // alongside the barista on the till, so never infer identity from К.
      if ((name==="мухаммад" || name==="мухаммад стажер") && paired.has("мухаммад")) {
        const group=groups.get("мухаммад");
        if (group?.length===2 && group.some(p=>p.skill==="cashier") && group.some(p=>p.skill==="barista")) {
          const employee=group.find(p=>p.skill===(name==="мухаммад" ? "barista" : "cashier"))!;
          return employee.archived ? archived : {who:employee.id,issue:""};
        }
      }
      return match;
    };
  }
  return {staff,labels,resolve,pairedNames};
}
