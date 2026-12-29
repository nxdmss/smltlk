import {groups,type Card,type Dose,type Unit} from "./catalog";

const format=new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2});
const fmt=(n:number)=>format.format(n);
const forms = {кубик:["кубик","кубика","кубиков"],долька:["долька","дольки","долек"],ломтик:["ломтик","ломтика","ломтиков"]};
export function plural(n:number,forms:string[]){
  const mod=n%100;
  return forms[mod>=11 && mod<=14 ? 2 : mod%10===1?0:mod%10>=2 && mod%10<=4?1:2];
}
function scaled(d:Dose,times:number) {
  if(d.amount===null) return d.text!;
  const amount=d.amount*times, max=(d.high??d.amount)*times;
  const unit=d.unit in forms?plural(max,forms[d.unit as keyof typeof forms]):d.unit;
  return [fmt(amount)+(d.high?"–"+fmt(max):""),unit].filter(Boolean).join(" ");
}
export function measures(items:Dose[],times=1) {
  const values=items.map(d=>scaled(d,times));
  const sum=(unit:Unit)=>items.filter(i=>i.unit===unit).reduce((a,d)=>a+Math.round((d.amount??0)*100),0)*times/100;
  // A missing unit is different from an unmeasured garnish. Never infer the unit.
  const unknown=items.some(i=>i.amount!==null&&!i.unit);
  const supplementary=items.filter(i=>!["г","мл"].includes(i.unit));
  const totals=(["г","мл"] as Unit[]).filter(u=>sum(u)>0).map(u=>fmt(sum(u))+" "+u);
  const total=unknown ? "" : totals.join(" + ");
  const excludes = supplementary.map(d=>{
    if(d.name.startsWith("Лёд"))return "льда";
    if(d.name==="Какао")return "посыпки";
    if(d.name==="Сахар")return "сахара";
    if(d.unit==="долька")return times===1?"дольки":"долек";
    return d.name.toLocaleLowerCase("ru");
  });
  return {values,total,extra:total && excludes.length?"без "+excludes.join(" и "):""};
}

const normalize=(word:string)=>word.toLowerCase().replaceAll("ё","е").replace(/[^a-zа-я0-9]+/g," ").trim();
const stem=(w:string)=>{
  if(w==="чай" || w==="чаи")return "чаи";
  const root=w.replace(/(иями|ьями|ами|ыми|его|ого|ная|ный|ные|ной|ным|ый|ий|ая|ой|яя|ое|ее|ие|ые|ом|ем|ым|им|ых|ии|а|я|ы|и|у|е|о|ь)$/,"");
  return root.length>=4?root:w;
};
// Match word beginnings rather than arbitrary characters. Кола and шоколад are different ingredients.
export function indexCards(cards: Card[]) {
  const byId = new Map(cards.map(c=>[c.id,c]));
  const lexicon=cards.map(card=>{
    const variants=card.variants.flatMap(v=>[v.label,...v.items.flatMap(d=>[d.name,d.ref?byId.get(d.ref)?.name:""])]);
    const fields=[card.name,card.aliases,groups[card.group],...variants].filter((s):s is string=>!!s).map(normalize);
    const tokens=fields.flatMap(s=>[...s.split(" "),s.replaceAll(" ","")]);
    return {card,tokens};
  });
  function search(q:string):Card[] {
    const words=normalize(q).split(" ").filter(Boolean).map(stem);
    if(!words.length)return [];
    return lexicon.filter(({tokens})=>words.every(w=>tokens.some(t=>t.startsWith(w))))
      .sort((a,b)=>Number(normalize(b.card.name).startsWith(normalize(q)))-Number(normalize(a.card.name).startsWith(normalize(q)))).map(row=>row.card);
  }
  return {byId,search};
}

// Keep all sizes visible unless the query selects a specific variant.
export function matchingVariants(card:Card,query:string){
  const words=normalize(query).split(" ").filter(Boolean).map(stem);
  const scores=card.variants.map(s=>{
    const tokens=normalize(s.label).split(" ");
    return words.filter(w=>tokens.some(t=>t.startsWith(w))).length;
  });
  const best = Math.max(...scores);
  return scores.flatMap((score, i) => score === best ? [i] : []);
}
export function matchingVariant(card:Card,query:string){
  return matchingVariants(card,query)[0] ?? 0;
}
