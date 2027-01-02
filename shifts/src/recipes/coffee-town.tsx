import { memo } from "react";

// Two horizontal units = one vertical unit on the ground. Each block starts
// at its nearest bottom corner, so neighbouring streets share their edges.
type BlockProps = {
  x?: number; y?: number; left:number; right:number; height:number;
  colors?: readonly [string,string,string];
};
const stone = ["#fffaf0","#c6c1b6","#e7e1d6"] as const;
const wood = ["#f5bb7d","#995c39","#c4814b"] as const;
const iron = ["#506067","#182127","#2a373e"] as const;
const orange = ["#ff814d","#d13d0e","#ff561b"] as const;
const mint = ["#94cbb0","#326a59","#58977b"] as const;
function Block({x=0,y=0,left:l,right:r,height:h,colors=stone}:BlockProps) {
  return <g transform={`translate(${x} ${y})`}>
    <path d={`M0 0l${-l} ${-l/2}v${-h}l${l} ${l/2}Z`} fill={colors[1]}/>
    <path d={`M0 0l${r} ${-r/2}v${-h}l${-r} ${r/2}Z`} fill={colors[2]}/>
    <path d={`M0 ${-h}l${-l} ${-l/2} ${r} ${-r/2} ${l} ${l/2}Z`} fill={colors[0]}/>
  </g>;
}

function Island({x,y,left:l,right:r}:Omit<BlockProps,"height">) {
  return <g transform={`translate(${x} ${y})`}>
    <path transform="translate(6 5)" fill="var(--map-shadow)" d={`M0 0l${-l} ${-l/2} ${r} ${-r/2} ${l} ${l/2}Z`}/>
    <Block left={l} right={r} height={5} colors={["var(--plaza)","var(--curb)","var(--curb-light)"]}/>
    <path d={`M0 -5l${-l} ${-l/2} ${r} ${-r/2} ${l} ${l/2}Z`} fill="url(#pavers)"/>
  </g>;
}

function Tree({x,y,size=1}:{x:number;y:number;size?:number}) {
  return <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path fill="var(--map-shadow)" d="M0 0L-10 -5 16 -18 36 -8 19 1Z"/>
    <Block left={11} right={11} height={7}/>
    <Block y={-8} left={9} right={9} height={2} colors={mint}/>
    <Block y={-13} left={2.2} right={2.2} height={21} colors={wood}/>
    <Block y={-24} left={15} right={15} height={16} colors={mint}/>
    <Block x={-2} y={-43} left={10} right={12} height={10} colors={["#b1d398","#427b60","#74a57a"]}/>
  </g>;
}

function Bench({x,y}:{x:number;y:number}) {
  return <g transform={`translate(${x} ${y})`}>
    <path fill="var(--map-shadow)" d="M0 0l-11 -5 33 -17 18 9 -32 16Z"/>
    {[3,26].map(p => <Block key={p} x={p} y={-p/2} left={9} right={2.5} height={7} colors={iron}/>)}
    {[0,4,8].map(p => <Block key={p} x={-p} y={-7-p/2} left={3.5} right={32} height={2.2} colors={wood}/>)}
    <Block x={-10} y={-16} left={1.8} right={32} height={5} colors={wood}/>
  </g>;
}

function Sign({x,y,scale=1}:{x:number;y:number;scale?:number}) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`} fill="#fb4816">
    <path d="M0 0H44V17.5C44 47.5 29.5 67 0 72V52.6C15.4 51.7 24.4 41.8 25.3 24H0Z"/>
    <path d="M53 0H97V17.5C97 47.5 82.5 67 53 72V52.6C68.4 51.7 77.4 41.8 78.3 24H53Z"/>
  </g>;
}

function Cafe() {
  return <g>
    <Island x={74} y={144} left={67} right={101}/>
    <path d="M71 128l95 -47 -36 -18 -81 41Z" fill="var(--map-shadow)"/>
    <g transform="translate(68 125)">
      <Block left={48} right={75} height={51}/>
      <g transform="matrix(1 .5 0 1 -48 -51)">
        <path fill="#eee9dc" d="M0 1h48v50H0z"/>
        <Sign x={14} y={9} scale={.28}/>
        <path d="M5 38h38v3H5z" fill="#cbc6ba"/>
        {[6,11,16,21,26,31,36,41].map(x=><path key={x} d={`M${x} 39v9`} stroke="#ab9b88" strokeWidth="1.5"/>)}
      </g>
      <g transform="matrix(1 -.5 0 1 0 -51)">
        <path fill="#fbf8f2" d="M0 0h75v51H0z"/>
        <text x="37.5" y="12.5" fill="#172024" fontSize="9.5" letterSpacing=".35" fontWeight="880" textAnchor="middle">SMALL TALK</text>
        <path fill="#212d30" d="M4 17h67v30H4z"/>
        <path fill="#466266" d="M6 22h42v22H6zm47 0h16v26H53z"/>
        <path fill="#7fa3a1" d="M6 22h13L6 40zm20 0h14L24 42H10z" opacity=".56"/>
        <path d="M7 39h40v6H7z" fill="#ecac6c"/>
        <path d="M8 36h5v3H8zm22 -5h11v8H30zm13 4h3v4h-3z" fill="#e8e7dd"/>
        <path stroke="#171e1c" strokeWidth="2" d="M24 18v28m25 -28v30"/>
        <path d="M55 32v7" stroke="#fff9ef" strokeWidth="1.5"/>
        <path d="M51 47h20v4H51z" fill="#31373b"/>
        <path d="M2 18h71v10H2z" opacity=".22"/>
      </g>
      <Block x={6} y={-21.5} left={7} right={73} height={3.5} colors={orange}/>
      {Array.from({length:13},(_,i)=>
        <path key={i} transform={`translate(${i*5.5+1} ${-i*2.75})`} d="M0 -35l5.6 -2.8 8 12 -5.6 2.8Z" fill={i%2?"#fff1d9":"#ff5a20"}/>)}
      <Block x={9} y={-19} left={1.5} right={71.5} height={4} colors={orange}/>
      <Block y={-51} left={49} right={76} height={3}/>
      <path d="M0 -56l-42 -21 69 -34.5 42 21Z" fill="#dad5c9"/>
      <Block x={12} y={-77} left={14} right={17} height={7} colors={stone}/>
      <path d="M4 -92l10 -5m-6 7 10 -5m-6 7 10 -5" fill="none" stroke="#aba99f" strokeWidth="1.4"/>
    </g>
    <Tree x={21} y={112} size={.62}/>
    <Block x={103} y={124} left={5} right={11} height={14} colors={iron}/>
    <path stroke="#fff" strokeWidth="1.3" d="M105 113l6 -3m-6 6 5 -2.5"/>
  </g>;
}

function Terrace() {
  return <g>
    <Island x={341} y={232} left={74} right={82}/>
    <Tree x={327} y={165} size={1.05}/>
    <Tree x={304} y={176} size={.69}/>
    <Bench x={307} y={201}/>
    <Tree x={396} y={191} size={.85}/>
    <g transform="translate(357 205)">
      <path d="M-23 -5l32 -16 29 14L6 9Z" fill="var(--map-shadow)"/>
      <Block left={11} right={11} height={3} colors={iron}/>
      <Block y={-6} left={2} right={2} height={44} colors={iron}/>
      <Block y={-10} left={16} right={16} height={2} colors={wood}/>
      <Block x={-18} y={3} left={7} right={7} height={9} colors={orange}/>
      <Block x={19} y={2} left={7} right={7} height={9} colors={orange}/>
      <g transform="translate(0 -53)">
        {["M0 0l0 21 -32 -12Z","M0 0l-32 9 0 -13Z","M0 0l-32 -4 32 -10Z",
          "M0 0l0 -14 32 10Z","M0 0l32 -4v13Z","M0 0l32 9 -32 12Z"].map((d,i)=>
          <path key={i} d={d} fill={["#e34512","#fff2d6","#ff662d","#fff7e2","#ff5320","#fffbec"][i]}/>)}
        <path d="M-32 9l32 12v4l-32 -12Z" fill="#b53914"/>
        <path d="M32 9l-32 12v4l32 -12Z" fill="#e7d8bd"/>
      </g>
    </g>
  </g>;
}

function Cart() {
  return <g>
    <Island x={343} y={445} left={77} right={81}/>
    <Tree x={392} y={407} size={.97}/>
    <g transform="translate(332 423)">
      <path fill="var(--map-shadow)" d="M0 0l-36 -18 60 -27 40 20Z"/>
      <g transform="matrix(1 .5 0 1 -28 -14)">
        {[2,24].map(x=><circle key={x} cx={x} cy="-1" r="6" fill="#273639"/>)}
      </g>
      <Block y={-5} left={31} right={40} height={20} colors={orange}/>
      <g transform="matrix(1 -.5 0 1 0 0)">
        {[6,34].map(x=><circle key={x} cx={x} cy="-6" r="5.6" fill="#ede7d7" stroke="#223036" strokeWidth="3.5"/>)}
        <path d="M4 -22h32v9H4z" fill="#fffae9"/>
        <text x="20" y="-15" fontWeight="800" textAnchor="middle" fontSize="6" fill="#152123">COFFEE</text>
      </g>
      <Block y={-25} left={34} right={43} height={3} colors={iron}/>
      <Block x={-6} y={-36} left={13} right={18} height={10}/>
      <Block x={15} y={-38} left={5} right={6} height={12} colors={iron}/>
      <path stroke="#253535" strokeWidth="2" d="M-29 -44v-26m66 23v-23M0 -29v-29"/>
      {Array.from({length:9},(_,i)=><Block key={i} x={i*5} y={-53-i*2.5} left={36} right={5.15} height={4}
        colors={i%2 ? stone : orange}/>)}
    </g>
    <Tree x={304} y={417} size={.55}/>
  </g>;
}

export const CoffeeTown = memo(function CoffeeTown() {
  return <g>
    <defs>
      <pattern id="pavers" width="26" height="13" patternUnits="userSpaceOnUse">
        <path d="M0 0L26 13M26 0L0 13" stroke="var(--map-shadow)" strokeWidth=".55"/>
      </pattern>
      <pattern id="street" width="40" height="20" patternUnits="userSpaceOnUse" y="6">
        <path d="M0 0L40 20M40 0L0 20" fill="none" stroke="var(--map-grid)" strokeWidth=".65"/>
      </pattern>
    </defs>
    <path fill="url(#street)" d="M0 0h444v460H0z"/>
    <Cafe/>
    <Terrace/>
    <Island x={78} y={339} left={65} right={67}/>
    <Tree x={80} y={285} size={1.07}/>
    <Tree x={48} y={298} size={.89}/>
    <Bench x={84} y={315}/>
    <Tree x={65} y={321} size={.54}/>
    <Cart/>
    <Island x={401} y={91} left={20} right={19}/>
    <Tree x={401} y={81} size={.7}/>
  </g>;
});

export function Cup() {
  return <svg className="map-cup" viewBox="0 0 40 48" aria-hidden="true">
    <ellipse cx="22" cy="42" rx="14" ry="5" fill="#271305" opacity=".25"/>
    <path d="M3 9Q3 -1 20 0T37 9L32 39Q20 47 8 39Z" fill="#fffdf7" stroke="#282520" strokeWidth="1.2"/>
    <path d="M24 14L23 42Q28 42 32 39L36 10Z" fill="#e0d9ce"/>
    <ellipse cx="20" cy="8" rx="17" ry="7.5" fill="#fbf5eb" stroke="#282520" strokeWidth="1.25"/>
    <ellipse cx="20" cy="8.5" rx="14" ry="5.3" fill="#a14a15"/>
    <ellipse cx="20" cy="9.5" rx="12.5" ry="4.3" fill="#c87940"/>
    <path d="M20 7c-5 -3 -12 0 0 6 12 -6 5 -9 0 -6" fill="#fff3d4"/>
    <Sign x={11} y={20} scale={.16}/>
  </svg>;
}
