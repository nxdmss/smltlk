// Each illustration uses a 64-unit square. The same geometry works in both
// themes, including the small moving parts inside the selected object.
const orange = "var(--orange-fill)";
const blue = "var(--aqua)";
const ink = "var(--ink)";
const paper = "var(--surface)";

function Brand({x,y,scale=1}: {x:number; y:number; scale?:number}) {
  return <path transform={`translate(${x} ${y}) scale(${scale})`} stroke="none" fill={orange}
    d="M0 0h8c0 6-2 10-8 11V8c3-1 4-2 4-4H0Zm10 0h8c0 6-2 10-8 11V8c3-1 4-2 4-4h-4Z"/>;
}

function Register() {
  return <>
    <path d="M18 37V22h9v15" fill={ink}/>
    <rect x="5" y="9" width="34" height="19" rx="1" fill={blue}/>
    <path d="M11 16h6m-6 5h11m9-5v5" fill="none"/>
    <g className="map-print">
      <path d="M42 35V9l4 2.5L50 9l4 2.5L58 9v26"/>
      <path d="M47 18h6m-6 5h4"/>
    </g>
    <path d="M6 45l7-12h43l4 12v13H6Z" fill={orange}/>
    <path d="M6 45h54M40 33h19M27 51.5h12"/>
    <path d="M17 39h15" strokeWidth="4" strokeDasharray="3.5 2"/>
    <circle cx="51" cy="39" r="2" fill={ink} stroke="none"/>
  </>;
}

function Dessert() {
  return <>
    <path d="M8 32v21h48V22Q47 15 33 16Z"/>
    <path d="M8 39h48v7H8Z" fill={orange}/>
    <path d="M8 32l25-16q17 0 23 6v10q-4 8-10 0-5 9-11 0-6 9-12 0-7 9-15 0Z" fill="var(--pink)"/>
    <path d="M8 32h48" strokeWidth="1.8"/>
    <g className="map-pop">
      <path d="M38 17q0-9 10-13" fill="none"/>
      <circle cx="37" cy="17" r="6.8" fill={orange}/>
      <path d="M34 16l2-2" stroke="#fff" strokeWidth="2"/>
    </g>
    <path d="M3 53h58l-5 5H8Z" fill={blue}/>
  </>;
}

function Grinder() {
  return <>
    <g className="map-shake">
      <path d="M16 7h32v9l-8 12H24l-8-12Z" fill={blue}/>
      <path d="M16 16l6 1 4-3 6 3 6-3 4 3 6-1-8 12H24Z" fill={ink}/>
      <path d="M14 6h36" strokeWidth="4"/>
    </g>
    <path d="M19 54V26h26v12H29v16" fill={orange}/>
    <path d="M39 38v5m-6 5h12m-5 0v7" fill="none"/>
    <path d="M17 26h30M35 32h4"/>
    <circle cx="25" cy="33" r="2" fill={ink} stroke="none"/>
    <path d="M14 53h36v6H14Z" fill={orange}/>
  </>;
}

function Machine() {
  return <>
    <path d="M13 16V9h12v7m10 0V9h12v7m0-6h4v4h-4M25 10h4v4h-4"/>
    <path d="M8 23v34h48V23" fill={blue}/>
    <path d="M14 29v23h36V29" fill={paper}/>
    <path d="M22 33h11v5H22Zm11 2h10" fill={ink}/>
    <path className="map-pour" d="M27.5 38v8" stroke={orange} strokeWidth="3"/>
    <path d="M19 44h16l-2 8H21Z" fill={orange}/>
    <path d="M35 45h3a2 2 0 0 1 0 4h-3M47 29v10l-4 6" fill="none"/>
    <path d="M4 16h56v14H4Z" fill={orange}/>
    <path d="M10 23h12" strokeWidth="3.5" strokeDasharray="3 2"/>
    <circle cx="48" cy="23" r="3.7"/>
    <path d="M6 53h52v5H6Zm7 5v2m38-2v2" fill={ink}/>
  </>;
}

function Espresso() {
  return <>
    <path className="map-steam" d="M24 19c6-6-5-7 0-13m10 13c6-6-5-7 0-13" fill="none"/>
    <path d="M45 29h7a7 7 0 1 1 0 14h-9" fill="none" strokeWidth="4"/>
    <path d="M10 26h38l-2 13q-2 9-10 12H22q-9-3-10-12Z"/>
    <Brand x={21} y={32} scale={.88}/>
    <path d="M5 51h54l-7 6H12Z" fill={orange}/>
  </>;
}

function Clean() {
  return <>
    <path d="M11 55h43l-3 4H14Z" fill={blue}/>
    <g className="map-scrub">
      <path d="M17 38 45 10q5-5 9 0t-1 9L25 44Z" fill={orange}/>
      <path d="m27 28 8 8-11 10L13 35Z"/>
      <path d="m14 36 10 10-6 8L5 42Z" fill={blue}/>
      <path d="m11 46 4-4m0 8 4-4m17-18 10-10"/>
    </g>
    <path d="M13 13v13m-6-6.5h12M49 34v12m-6-6h12" stroke={ink} fill="none"/>
  </>;
}

function Beans() {
  return <>
    <path d="M12 7h32v8l4 9v32H8V24l4-9Z" fill={orange}/>
    <path d="M12 15h32M8 24h40"/>
    <path d="M16 31h22v17H16Z"/>
    <Brand x={20} y={35} scale={.77}/>
    <g className="map-shake">
      <g transform="rotate(36 50 50)">
        <ellipse cx="50" cy="50" rx="8" ry="11" fill={blue}/>
        <path d="M50 39c-7 8 6 14 0 22" fill="none"/>
      </g>
    </g>
  </>;
}

function Latte() {
  return <>
    <path d="M46 26h9a6 6 0 0 1 0 12h-9" strokeWidth="4" fill="none"/>
    <circle cx="28" cy="32" r="24"/>
    <circle cx="28" cy="32" r="19" fill={orange}/>
    <g className="map-pop" fill="#fff" stroke="none">
      <path d="M28 42C3 23 26 19 28 28c3-9 25-5 0 14Z"/>
      <path d="M14 29q3 10 14 16 11-6 14-16-1 12-14 18Q15 41 14 29Z"/>
    </g>
  </>;
}

function Filter() {
  return <>
    <path d="M14 9h36L38 30H26Z" fill={orange}/>
    <path d="M47 14h6a4 4 0 0 1 0 8H43M11 9h42M18 30h28M24 15l4 8m5-8 1 6" fill="none"/>
    <path d="M42 35h9q10 0 6 10l-6 6h-5" fill="none" strokeWidth="3.7"/>
    <path d="M20 35h23l6 18q2 5-4 5H17q-6 0-4-5Z"/>
    <path d="M15 47q7-4 16 0t16 0l2 6q2 5-4 5H17q-6 0-4-5Z" fill={blue}/>
    <path className="map-drip" d="M31 34v6" stroke={orange} strokeWidth="3.5"/>
  </>;
}

function Orders() {
  return <>
    <g transform="translate(6 0) rotate(-8 16 37)">
      <path d="M4 23h24l-3 33H8Z" fill={blue}/>
      <path d="M2 25h28l-2-7H4Z"/>
    </g>
    <g className="map-pop">
      <path d="M26 17h30l-4 41H30Z"/>
      <path d="M24 19h34l-2-9H26Z" fill={orange}/>
      <Brand x={33} y={32} scale={.9}/>
    </g>
  </>;
}

function Crown() {
  return <>
    <path d="M5 18l15 11L32 10l12 19 15-11-7 31H12Z" fill="var(--gold)"/>
    <path d="M12 49h40v8H12Z" fill={orange}/>
    <path d="m32 28 6 7-6 7-6-7Z" fill={blue}/>
    <g fill="var(--gold)">
      <circle cx="5" cy="17" r="3"/>
      <circle cx="59" cy="17" r="3"/>
      <circle cx="32" cy="9" r="3"/>
    </g>
    <path className="map-shine" d="M13 3v10M8 8h10m28-3v8m-4-4h8"/>
  </>;
}

const illustrations = {
  register:Register, dessert:Dessert, grinder:Grinder, machine:Machine,
  espresso:Espresso, clean:Clean, beans:Beans, latte:Latte,
  filter:Filter, orders:Orders, crown:Crown,
};
type Item = keyof typeof illustrations;
const items = new Map<string, Item>([
  ["cash","register"], ["cash-display","dessert"], ["barista","grinder"], ["station-pro","machine"],
  ["espresso-pro","espresso"], ["clean-pro","clean"], ["sensory-pro","beans"], ["milk-pro","latte"],
  ["brew-pro","filter"], ["service-pro","orders"], ["lead-pro","crown"],
]);

export const itemFor = (id: string) => items.get(id) ?? "espresso";

export function MapObject({item}:{item:Item}) {
  const Drawing = illustrations[item];
  return <g className="map-object" fill={paper} stroke={ink} strokeWidth="2.6" strokeLinejoin="round">
    <Drawing/>
  </g>;
}
