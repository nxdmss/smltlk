import {useMemo,useState,useRef,useEffect,useLayoutEffect} from "react";
import {Bookmark,Search,X,Sparkles,GlassWater,Coffee,Milk,IceCreamBowl,CookingPot,Leaf,LayoutGrid, List,ChevronLeft,BookOpen,ChevronDown,SearchX,type LucideIcon} from "lucide-react";
import {groups,type Group,type RecipeBook,type Card} from "./catalog";
import {Art} from "./glass";
import {indexCards,matchingVariant} from "./measures";
import {Recipe} from "./recipe";

const labels={all:"Все",saved:"Избранное",...groups};
type Section=keyof typeof labels;
const keys=Object.keys(labels) as Section[];
const icons:Record<Section,LucideIcon>={all:LayoutGrid,saved:Bookmark,new:Sparkles,classic:Coffee,cold:GlassWater,sweet:IceCreamBowl,shake:Milk,tea:Leaf,prep:CookingPot};
function getSaved(prefKey:string,byId:Map<string,Card>):string[]{
  try {
    const result=JSON.parse(localStorage.getItem(prefKey)??"[]");
    if(Array.isArray(result)) return result.filter(k=>byId.has(k));
  }catch{}
  return [];
}
export type IndexState={section:Section;q:string;id?:string;parent?:string;times:number;variant:number};
export function initialBook():IndexState {
  return {section:"new",q:"",times:1,variant:0};
}
type Props = {
  account:string; data:RecipeBook; active:boolean; state:IndexState;
  change:(state:IndexState,push?:boolean)=>void; back:()=>void;
};
export function Library({account,data,active,state,change,back}:Props){
  const {cards,reference}=data;
  const {byId,search}=useMemo(()=>indexCards(cards),[cards]);
  const prefKey="st-shifts.recipe-bookmarks.1."+account;
  const [saved,setSaved]=useState(()=>getSaved(prefKey,byId));
  const input=useRef<HTMLInputElement>(null),list=useRef<HTMLDivElement>(null),menu=useRef<HTMLDialogElement>(null);
  const {section,q,id,parent,times,variant}=state;
  const searching=!!q.trim();
  const members=(key:Section)=>cards.filter(c=>key==="all"||(key==="saved"?saved.includes(c.id):c.group===key));
  const results=searching?search(q):members(section);
  const card=(id&&byId.get(id))||results[0];
  const chosen=parent??card?.id;
  const hasDetail=!!id&&!!card;
  const note=!searching&&reference[section as Group];
  const open=(next:string,linked=false)=>{
    change({...state,id:next,times:1,variant:linked?0:matchingVariant(byId.get(next)!,q),parent:linked?chosen:undefined},true);
  };
  const filter=(section:Section)=>{
    menu.current?.close(); change({...initialBook(),section});
    if(list.current)list.current.scrollTop=0;
  };
  const find=(value:string)=>{
    const first=value.trim()?search(value)[0]:undefined;
    change({...initialBook(),section,q:value,variant:first?matchingVariant(first,value):0});
    if(list.current)list.current.scrollTop=0;
  };
  const focusSearch=()=>{
    if(hasDetail&&matchMedia("(max-width:740px)").matches)change({...initialBook(),section,q});
    requestAnimationFrame(()=>{input.current?.focus(); input.current?.select()});
  };
  function toggle(){
    if(!card)return;
    const updated=saved.includes(card.id)?saved.filter(k=>k!==card.id):[...saved,card.id];
    setSaved(updated);
    try{localStorage.setItem(prefKey,JSON.stringify(updated))}catch{}
    if(!searching&&section==="saved"&&!parent&&!updated.includes(card.id)&&!matchMedia("(max-width:740px)").matches)filter("saved");
  }
  useEffect(()=>{
    if(!active)return;
    const press=(e:KeyboardEvent)=>{
      if(menu.current?.open||document.querySelector("dialog[open]")||e.metaKey||e.altKey||e.ctrlKey)return;
      if(e.key==="/"&&document.activeElement!==input.current){e.preventDefault();focusSearch()}
      if(e.key==="Escape"){
        if(q&&document.activeElement===input.current)find("");
        else if(document.activeElement===input.current)input.current?.blur();
        else if(hasDetail)back();
        else if(q)find("");
      }
    };
    document.addEventListener("keydown",press);
    return ()=>document.removeEventListener("keydown",press);
  });
  useLayoutEffect(()=>{
    if(!active){menu.current?.close();return;}
    const entry=list.current?.querySelector<HTMLButtonElement>("[aria-current=true]");
    if(entry&&list.current&&list.current.offsetHeight&&entry.offsetHeight&&list.current.scrollHeight>list.current.clientHeight+1){
      const offset=entry.offsetTop-list.current.scrollTop;
      if(offset<0||offset+entry.offsetHeight>list.current.clientHeight)list.current.scrollTop=entry.offsetTop-list.current.clientHeight/2;
    }
  },[active,section,id,q,chosen]);
  function groupOptions(){
    return keys.map(k=>{
      const Icon=icons[k];
      return <button key={k} type="button" aria-pressed={!searching&&section===k} onClick={()=>filter(k)}>
        <Icon aria-hidden="true"/>
        <span>{labels[k]}</span>
        <span className="group-count">{members(k).length}</span>
      </button>
    });
  }
  return <div className={"books"+(hasDetail?" show-page":"")}>
    <section className="browse" aria-label="Каталог техкарт">
      <div className="book-search">
        <Search aria-hidden="true"/>
        <input ref={input} type="search" autoComplete="off" autoCorrect="off" spellCheck="false" aria-label="Найти напиток или ингредиент" placeholder="Напиток или ингредиент" value={q} onChange={e=>find(e.target.value)}/>
        {q?<button type="button" aria-label="Очистить поиск" onClick={()=>{find("");input.current?.focus()}}><X/></button>:<kbd aria-hidden="true">/</kbd>}
      </div>
      <div className="mobile-groups">
        <button className="open-groups" type="button" aria-label="Все группы" aria-haspopup="dialog" aria-pressed={!searching&&section!=="saved"&&section!=="all"} onClick={()=>menu.current?.showModal()}>
          {searching||section==="saved"||section==="all"?"Группы":labels[section]}<ChevronDown/>
        </button>
        <button type="button" aria-pressed={!searching&&section==="all"} onClick={()=>filter("all")}>Все</button>
        <button type="button" aria-pressed={!searching&&section==="saved"} onClick={()=>filter("saved")}><Bookmark/>Избранное</button>
      </div>
      <div className="browse-inner">
        <aside className="categories"><div className="group-list">{groupOptions()}</div></aside>
        <div className="book-results">
          {searching&&<div className="found" role="status">Найдено <b>{results.length}</b></div>}
          <div className="recipe-list" ref={list}>
            {results.map((c)=>(
              <button type="button" className={"recipe-row flavor-"+c.group} aria-current={c.id===chosen} key={c.id} onClick={()=>open(c.id)}>
                <span className="mini-art"><Art card={c} small/></span>
                <span className="row-label">{c.name}</span>
                {saved.includes(c.id)&&<Bookmark aria-label="В избранном" className="pinned" fill="currentColor"/>}
              </button>
            ))}
            {note&&<p className="group-foot">{note}</p>}
          </div>
          {!results.length&&<div className="nothing">
            {searching?<SearchX/>:<Bookmark/>}
            <h2>{searching?"Ничего не найдено":"Пока пусто"}</h2>
            <p>{searching?"Проверьте название или попробуйте другой ингредиент.":"Нажмите на закладку в рецепте, чтобы сохранить его здесь."}</p>
            <button type="button" onClick={()=>filter("all")}>Все техкарты</button>
          </div>}
        </div>
      </div>
      <dialog className="group-sheet" ref={menu} aria-label="Группы напитков" onClick={e=>{if(e.target===menu.current)menu.current?.close()}}>
        <div className="group-inner">
          <div className="spread"><h2>Группы</h2><button className="icon" type="button" aria-label="Закрыть" onClick={()=>menu.current?.close()}><X/></button></div>
          <div className="group-list">{groupOptions()}</div>
        </div>
      </dialog>
    </section>
    <div className="read">
      {card?<>{hasDetail&&<div className={"detail-tools"+(parent?" linked":"")}>
        <button type="button" onClick={back}>{parent?<ChevronLeft/>:<List/>}{parent?"К рецепту":"К списку"}</button>
        <button type="button" aria-label="Поиск по техкартам" onClick={focusSearch}><Search/></button>
      </div>}
      <Recipe key={card.id} {...{card,times,toggle}} variant={card.variants[variant]?variant:0} saved={saved.includes(card.id)}
        setTimes={times=>change({...state,times})} setVariant={variant=>change({...state,variant})}
        openBase={key=>open(key,true)}/></>:<div className="read-empty" aria-hidden="true"><BookOpen/></div>}
    </div>
  </div>;
}
