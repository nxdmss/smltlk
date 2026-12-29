import type {Card} from "./catalog";

// Small, flat illustrations use the same trademark as the app header.
function Mark({x=68,y=79,size=.26,ink="#fa4713"}:{x?:number;y?:number;size?:number;ink?:string}){
  return <g transform={`translate(${x} ${y}) scale(${size})`} stroke="none" fill={ink}>
    <path d="M0 0H44V17.5C44 47.5 29.5 67 0 72V52.6C15.4 51.7 24.4 41.8 25.3 24H0V0Z"/>
    <path d="M53 0H97V17.5C97 47.5 82.5 67 53 72V52.6C68.4 51.7 77.4 41.8 78.3 24H53V0Z"/>
  </g>
}
const dark="#141311", sky="#a2e4ef", cream="#fff1d4";
function Steam(){
  return <g fill="none" strokeWidth="3.6"><path d="M57 30C43 18 70 17 58 6M74 25C65 17 83 11 76 3M91 31C81 21 98 18 92 11"/></g>;
}
function Hot({card,small}:{card:Card;small:boolean}){
  const k=card.art,short=k==="espresso",tall=["mug","tea","chocolate"].includes(k),c=card.color;
  const latte=k==="cup"||k==="milk";
  const plain=k==="tea"||k==="espresso"||k==="mug";
  const body=k==="tea"?"#ffedb9":"#fff";
  return <g>
    <ellipse cx="81" cy="128" rx="60" ry="9" stroke="none" fill={dark}/>
    <path d="M10 113Q11 127 43 132Q79 141 117 131Q145 125 147 113Z" fill={sky}/>
    <ellipse cx="78.5" cy="112" rx="68.5" ry="14.8" fill="white"/>
    <ellipse cx="78" cy="112" rx="45" ry="8" fill={dark} stroke="none"/>
    <g transform={short?"translate(19 23) scale(.77)":tall?"translate(10 -10) scale(.86 1.08)":"translate(0 0)"}>
      <path d="M116 59C154 39 166 75 140 92Q129 99 109 98L111 86Q134 87 138 72C141 63 130 63 118 72Z" fill="white"/>
      <path d={tall?"M23 52L31 102Q33 115 56 117H92Q115 116 116 101L123 52Z":"M20 52C21 86 31 102 47 110L48 114Q72 122 98 114L99 110C116 100 124 78 125 52Z"} fill={body}/>
      {!small&&<path d={tall?"M104 71Q112 65 119 62L113 99Q111 114 87 113Q107 107 104 71":"M107 67L121 61Q117 91 103 102L93 109L62 114Q101 106 107 67"} fill={k==="tea"?"#e8a355":sky} stroke="none"/>}
      <ellipse cx="72.5" cy="51" rx={tall?50:52.5} ry="17.4" fill="white"/>
      <ellipse cx="72.5" cy="52.5" rx={tall?43:45} ry="12.2" fill={c} strokeWidth="2.4"/>
      <ellipse cx="72.5" cy="52.1" rx={tall?38:40} ry="9.5" fill={plain?c:latte?c:cream} stroke="none"/>
      {latte?<path d="M74 61Q62 55 54 54C36 47 61 43 71 50Q82 42 94 48Q103 54 74 61Z" fill="#fffdf3" stroke="none"/>:plain?<path d="M40 53Q41 48 59 47" fill="none" stroke="#fff1d4" strokeWidth="2.8"/>:
      <g fill={c} stroke="none">{[[43,53],[51,50],[55,56],[62,52],[68,47],[71,57],[81,54],[90,49],[96,53],[86,58],[67,52],[78,48],[58,48],[99,50],[48,55],[75,55],[64,56],[89,53]].map(([x,y],i)=><circle cx={x} cy={y} r={i%3===0?2:1.35} key={i}/>)}</g>}
      {card.id==="bueno"&&<path d="M49 52Q64 43 87 51Q92 56 70 57Q59 55 73 51" stroke="#74462c" fill="none" strokeWidth="1.5"/>}
      <Mark x={58.5} y={79} size={.29}/>
      <Steam/>
    </g>
  </g>
}
function Ice({x,y,r}:{x:number;y:number;r:number}){
 return <g transform={`translate(${x} ${y}) rotate(${r})`} strokeWidth="2.1">
   <path d="M-9 -7Q-9 -10 -4 -10H6Q10 -10 10 -6V6Q10 10 6 10H-6Q-10 10 -10 6Z" fill="#e1faff" fillOpacity=".88"/>
   <path d="M-5 -2V-5H2" stroke="white" fill="none" strokeWidth="3"/>
 </g>
}
function Tall({card,small,variant}:{card:Card;small:boolean;variant:number}){
  const k=card.art, shake=k==="shake", foam=["matcha","strawberry","coldfoam"].includes(k);
  const c=card.id==="fresh"?["#ffac1d","#c0d75d","#c82e43"][variant]:card.color;
  const lid=k==="coldfoam"?(card.id==="popcorn"?"#fff0d6":"#C89064"):foam?"#99c44e":k==="soda"||k==="iced"?"#774129":c;
  const ice=card.variants[variant].items.some(d=>d.name.toLowerCase().includes("лёд"));
  const wedge=["filter","barberry","kiwi","whisky","espresso-tonic"].includes(card.id);
  const top=k==="milk"||k==="strawberry"?"#fff1d9":k==="iced"?cream:c;
  return <g>
   <ellipse cx="85" cy="133" rx="47" ry="7" stroke="none" fill={dark}/>
   <path d="M39 28L48 127Q49 139 80 139Q111 139 112 127L121 28Z" fill="#fff"/>
   <path d="M44 38L52 123Q55 132 80 132Q105 132 108 123L116 38Z" fill={top} stroke="none"/>
   {k==="strawberry"&&<path d="M50 96Q57 102 64 96Q75 91 85 99Q96 105 111 97L108 123Q105 132 80 132Q55 132 52 123Z" fill="#ed5163" stroke="none"/>}
   {(k==="soda"||k==="iced"||foam||k==="milk")&&<path d="M44 30H116L114 58Q101 67 88 60T67 61Q58 67 46 58Z" stroke="none" fill={k==="milk"?c:lid}/>}
   {k==="milk"&&<path d="M43 32H117L115 42Q80 52 45 42Z" stroke="none" fill={cream}/>}
   <ellipse cx="80" cy="28" rx="41" ry="10" fill={foam||k==="milk"?cream:"white"}/>
   <ellipse cx="80" cy="29" rx="36" ry="7" fill={k==="milk"?cream:lid} strokeWidth="1.8"/>
   {foam && <path d="M43 29Q44 21 60 19Q66 11 85 16Q99 11 105 22Q117 21 117 29Q99 37 78 35Q52 36 43 29Z" fill={lid} strokeWidth="2.2"/>}
   {shake&&<g><path d="M81 28L100 3L105 7L91 30Z" fill="#6bcbdd"/><path d="M46 30Q46 20 60 21C62 14 74 13 83 19Q94 15 101 22Q112 23 114 29Q86 39 46 30Z" fill={cream} strokeWidth="2"/></g>}
   {ice&&<g><Ice x={63} y={46} r={-18}/><Ice x={97} y={39} r={12}/>{!small&&<Ice x={85} y={61} r={-8}/>}</g>}
   {wedge&&<g transform="translate(114 24) rotate(-23)" strokeWidth="3">
     <path d="M-20 -5H24C22 23 -18 23 -20 -5Z" fill={["kiwi","whisky","espresso-tonic"].includes(card.id)?"#bcd754":"#ffd04c"}/>
     <path d="M-13 0H16M-6 7L1 -2L9 6" fill="none" stroke="white" strokeWidth="2.5"/>
   </g>}
   <path d="M51 47L54 75M55 81L56 88M109 76L106 114" fill="none" strokeWidth="3.5" stroke="white" opacity=".8"/>
   {k==="juice"||k==="soda"?<g fill="white" stroke="none">{[[73,70],[61,86],[98,90],[64,104],[99,113],[77,118],[72,110],[60,66],[94,80]].map(([x,y],i)=><circle key={i} cx={x} cy={y} r={i%2===0?1.7:2.4}/>)}</g>:null}
   <Mark x={67.5} y={79} size={.255} ink={k==="strawberry"||k==="milk"||card.id==="iced-matcha"||k==="iced"?"#fa4713":"#fff"}/>
   {k==="milk"&&<g transform="translate(6 -7) scale(.84)"><Steam/></g>}
   {k==="whisky"&&<g transform="translate(76 82) scale(.45)"><Hot card={{...card,art:"espresso"}} small/></g>}
  </g>
}
function Base({card}:{card:Card}){
  const c=card.color,foam=card.art==="foam";
  return <g>
    <ellipse cx="84" cy="130" rx="52" ry="8" fill={dark} stroke="none"/>
    <path d="M46 27V43L34 56V119Q34 134 50 134H110Q126 134 126 119V56L114 43V27Z" fill="white"/>
    <path d="M39 61H121V117Q121 128 110 128H50Q39 128 39 117Z" fill={c} stroke="none"/>
    <ellipse cx="80" cy="60" rx="41" ry="6" fill={c} strokeWidth="2"/>
    <path d="M45 71V108M45 113V116" fill="none" stroke="white" strokeWidth="4"/>
    <path d="M40 19H120V34H40Z" fill={foam?sky:"#fe7843"}/>
    <ellipse cx="80" cy="19" rx="40" ry="6" fill="white"/>
    <path d="M47 24V31M54 25V32M61 25V32M68 26V32M75 26V32M82 26V32M89 26V32M96 26V32M103 25V32M110 24V32" strokeWidth="2"/>
    <path d="M49 40H112M51 46H109" strokeWidth="2"/>
    <path d="M53 73H107V115H53Z" fill={cream} strokeWidth="2.5"/>
    <Mark x={65} y={83} size={.32}/>
  </g>
}
export function Art({card,small=false,variant=0,scene=false}:{card:Card;small?:boolean;variant?:number;scene?:boolean}){
  const hot=["cup","raf","espresso","mug","tea","chocolate"].includes(card.art);
  return <svg aria-hidden="true" className="drink-art" viewBox="0 0 160 148" fill="none" stroke={dark} strokeLinecap="round" strokeLinejoin="round" style={{strokeWidth:small?5:3.5}}>
   {scene&&<g fill="white" stroke="none"><path d="M17 16Q18 29 30 30Q18 31 17 44Q15 31 4 30Q16 29 17 16Z"/><path d="M139 12Q140 22 149 23Q140 24 139 34Q137 24 129 23Q138 22 139 12Z"/>{!hot&&<path d="M134 90Q136 106 148 107Q136 109 134 122Q132 109 119 107Q132 105 134 90Z"/>}</g>}
   {hot?<Hot card={card} small={small}/>:card.art==="jar"||card.art==="foam"?<Base card={card}/>:<Tall {...{card,small,variant}}/>}
  </svg>
}
