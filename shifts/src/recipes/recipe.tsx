import {Bookmark,BookOpen,Lightbulb,Minus,Plus,Thermometer} from "lucide-react";
import {type Card,groups} from "./catalog";
import {measures,plural} from "./measures";
import {Art} from "./glass";

type Props={
 card:Card; variant:number; times:number; saved:boolean;
 setVariant:(v:number)=>void; setTimes:(n:number)=>void;
 toggle:()=>void; openBase:(id:string)=>void;
};
export function Recipe({card,variant,times,saved,setVariant,setTimes,toggle,openBase}:Props){
  const serving=card.variants[variant];
  const {values,total,extra}=measures(serving.items,times);
  const prepped=card.group==="prep";
  const portions=times*(card.batch??1);
  const label=prepped&&!card.batch?plural(times,["замес","замеса","замесов"]):plural(portions,["порция","порции","порций"]);
  const portionNote=times>1 && !prepped;
  const bookmark=saved?"Убрать из избранного":"В избранное";
  return <article className="recipe" aria-label={card.name}>
    <div className={"recipe-cover "+(prepped?"recipe-cover-prep":card.group==="cold"?"recipe-cover-cold":"")}>
      <div className="recipe-cover-title">
        <span>{groups[card.group]}</span>
        <h1 className={card.name.length>19?"long-name":""}>{card.name}</h1>
      </div>
      <Art card={card} variant={variant} scene />
      <button className="save-recipe" type="button" onClick={toggle} aria-label={bookmark} title={bookmark} aria-pressed={saved}>
        <Bookmark fill={saved?"currentColor":"none"}/>
      </button>
    </div>
    {card.variants.length>1&&<div className={"recipe-sizes"+(card.variants.length===4?" four":"")} role="group" aria-label="Вариант">
      {card.variants.map((v,i)=><button key={v.label} type="button" aria-pressed={i===variant} onClick={()=>setVariant(i)}>{v.label}</button>)}
    </div>}
    <section>
      <div className="recipe-sub">
        <h2>Состав</h2>
        {total&&<div className="amount" role="group" aria-label="Количество">
          <button type="button" onClick={()=>setTimes(times-1)} aria-label="Уменьшить количество" disabled={times<=1}><Minus/></button>
          <b aria-live="polite">{portions} {label}</b>
          <button type="button" onClick={()=>setTimes(times+1)} aria-label="Увеличить количество" disabled={times>=10}><Plus/></button>
        </div>}
      </div>
      <dl className="doses">
        {serving.items.map((d,i)=><div className="dose" key={d.name}>
          <dt>{d.ref?<button type="button" title="Открыть рецепт заготовки" aria-label={"Открыть рецепт · "+d.name} onClick={()=>openBase(d.ref!)}>{d.name}<BookOpen/></button>:d.name.replace(/· ([12])×$/,(_,n)=>"· "+(Number(n)*times)+"×")}</dt>
          <dd className={d.amount===null?"free-dose":""}>{values[i]}</dd>
        </div>)}
        {total&&<div className="dose sum-row"><dt>Итого{extra&&<span> {extra}</span>}</dt><dd aria-live="polite">{total}</dd></div>}
      </dl>
      {card.note&&<p className={total?"method-foot":"dose-caution"}>{card.note}</p>}
    </section>
    <section>
      <div className="recipe-sub procedure">
        <h2>{card.advised?"Как приготовить":"Приготовление"}</h2>
        {serving.temp&&<span className="heat"><Thermometer/>{serving.temp}</span>}
      </div>
      {(card.advised||portionNote)&&<p className="advice">{card.advised?(portionNote?"Рекомендация для каждой порции":"Рекомендация по приготовлению"):"Порядок действий для каждой порции"}</p>}
      <ol className="steps">{card.steps.map((s,i)=><li key={i}>{s.replace("{temp}",serving.temp??"")}</li>)}</ol>
    </section>
    <aside className="bar-tip">
      <Lightbulb/><div><b>Подсказка</b><p>{card.tip}</p></div>
    </aside>
  </article>
}
