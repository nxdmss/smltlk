// Print-style illustrations for the level banners.
function Mark({x,y,size=0.48}:{x:number;y:number;size?:number}) {
  return <g transform={`translate(${x} ${y}) scale(${size})`} stroke="none" fill="#fa4713">
    <path d="M0 0H44V17.5C44 47.5 29.5 67 0 72V52.6C15.4 51.7 25.3 41.8 25.3 24H0Z"/>
    <path d="M53 0H97V17.5C97 47.5 82.5 67 53 72V52.6C68.4 51.7 77.4 41.8 78.3 24H53Z"/>
  </g>;
}
function Till() {
  return <>
    <g transform="rotate(-16 106 108)">
      <path d="M52 59h97l12 12v127H65l-13-14Z" fill="#111"/>
      <path d="M52 59h97v125H52Z" fill="#77d7e8"/>
      <path d="M64 72h73v35H64Z" fill="#f9faf6"/>
      <path d="M90 95h36" strokeWidth="5"/>
      {[0,1,2].map(n => <path key={n} transform={`translate(0 ${n*19})`} d="M65 122h17m10 0h17m10 0h17" strokeWidth="10"/>)}
      <path d="M65 172h70" strokeWidth="4"/>
    </g>
    <g transform="rotate(13 205 100)">
      <path d="M150 40l12 11 12-11 12 11 12-11 12 11 12-11 12 11 12-11 12 11v144H150Z" fill="#111"/>
      <path d="M143 29l12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10v149l-12-10-12 10-12-10-12 10-12-10-12 10-12-10-12 10-12-10Z" fill="#fffdf7"/>
      <Mark x={176} y={53} size={.44}/>
      <path d="M158 100h47m12 0h19m-78 12h33m26 0h19m-78 12h40m19 0h19"/>
      <path d="M158 137h78" strokeDasharray="4 4"/>
      <path d="M158 151h28m21 0h29" strokeWidth="6"/>
    </g>
  </>;
}
function Cup() {
  return <g transform="rotate(-12 105 130)">
      <path d="M43 69h121l-14 123H59Z" fill="#101214" transform="translate(9 5)"/>
      <path d="M43 66h121l-14 123H59Z" fill="#fffdf7"/>
      <path d="M29 70h148V56h-8l-7-15H43l-7 15h-7Z" fill="#131415"/>
      <path d="M45 55h94" stroke="#fdfcf8"/>
      <Mark x={78} y={113} size={.54}/>
  </g>;
}
function Opening() {
  return <>
    <Cup/>
    <g transform="translate(203 125)">
      <circle cx="7" cy="7" r="73" fill="#101214"/>
      <circle r="73" fill="#75d9e8"/>
      <circle r="60" fill="#fffdf7"/>
      {Array.from({length:12}, (_,i) =>
        <path key={i} d="M0-54v8" transform={"rotate(" + i * 30 + ")"} strokeWidth="4"/>)}
      <path d="M-34-20 0 0l-26 19" strokeWidth="7" fill="none"/>
      <circle r="7" fill="#fa4713"/>
    </g>
  </>;
}
function Coffee() {
  return <>
    <Cup/>
    <g transform="rotate(13 212 120)">
      <path d="M154 98h122l-58 72h-12Z" fill="#ff6023"/>
      <path d="M161 92l21-18 17 10 18-21 19 17 16-8 16 20" fill="#fffdf7"/>
      <path d="M258 102h16q35 0 12 27l-44 19" strokeWidth="9" fill="none"/>
      <path d="M181 112l24 33m-6-33l13 33m5-33l-1 33m18-33l-11 33"/>
      <path d="M146 91h136v9H146Zm33 75h71v10h-71Z" fill="#ff6023"/>
      <path d="M200 37q-10 10 0 19m21-33q-10 10 0 19" fill="none"/>
    </g>
  </>;
}
function Station() {
  return <g transform="rotate(-7 157 115)" strokeLinejoin="round">
    <path d="M37 67h158v116H37z" fill="#141617"/>
    <path d="M32 58h156v39H32z" fill="#fdfcf8"/>
    <path d="M41 78h21m66 0h19" strokeWidth="8"/>
    <circle cx="95" cy="78" r="11" fill="#75d9e8"/>
    <path d="m95 78 4-6m-57 26v63m136-63v63" strokeWidth="5"/>
    <path d="M55 103h106v55H55z" fill="#777e82"/>
    <path d="M79 98h46v10H79zM83 108h38v10H83z" fill="#fffdf7"/>
    <path d="M118 108l54 11" strokeWidth="9" strokeLinecap="round"/>
    <path d="M99 118v18m6-18v18" stroke="#743c18" strokeWidth="3"/>
    <path d="M106 131h17q9 0 6 8t-18 6M81 129h39q-2 19-13 25H94q-12-5-13-25Z" fill="#fffdf7"/>
    <path d="M22 154h167v24H22z" fill="#75d9e8"/>
    <path d="M32 162h144" strokeDasharray="5 6" strokeWidth="4"/>
    <path d="M209 88h50l8 92h-71l7-80z" fill="#fffdf7"/>
    <path d="M201 91h62v34h-62zm-9 84h82v12h-82z" fill="#101214"/>
    <path d="m199 36 14 48h36l13-48z" fill="#a16b41"/>
    <path d="M195 29h72v10h-72zM203 78h56v11h-56z" fill="#75d9e8"/>
    <path d="m211 49 6 17m25-10 5-7" stroke="#ffe8cf"/>
    <path d="M211 107h23" stroke="#ff6023" strokeWidth="8"/>
    <Mark x={218} y={138} size={.33}/>
  </g>;
}
function Milk() {
  return <g strokeLinejoin="round">
    <g transform="rotate(19 215 85)">
      <path d="M227 55h45v60h-27" strokeWidth="10"/>
      <path d="m168 38 25 9h52l8 89-79 4 11-82z" fill="#fffdf7"/>
      <path d="M184 128h61m-10-73 5 60" stroke="#acaeb0" strokeWidth="5"/>
      <Mark x={201} y={76} size={.36}/>
    </g>
    <g transform="rotate(-16 111 126)">
      <path d="M65 103H35v40h28" strokeWidth="14"/>
      <circle cx="118" cy="123" r="72" fill="#fefdf9"/>
      <circle cx="118" cy="123" r="59" fill="#b75822"/>
      <path d="M118 161C28 88 103 80 118 105C133 80 208 88 118 161Z" fill="#fffdf7" stroke="none"/>
      <path d="M115 73q-4 58 3 87" stroke="#fffdf7" strokeWidth="4"/>
    </g>
  </g>;
}
function Skills() {
  return <g transform="rotate(10 161 110)" strokeLinejoin="round">
    <path d="M71 27h148v169H71z" fill="#111"/>
    <path d="M65 21h148v169H65z" fill="#fffdf7"/>
    <path d="M105 15h65v20h-65z" fill="#73d9e9"/>
    <Mark x={85} y={48} size={.38}/>
    {[0,1,2].map(n => <g key={n} transform={`translate(0 ${n*30})`}>
      <path d="M86 89h15v15H86z" fill="#73d9e9"/>
      <path d="m88 93 6 6 11-14m9 12h72" strokeWidth="4"/>
    </g>)}
    <path d="m254 37 17 9-59 115-18 14 1-24z" fill="#ff6023"/>
    <path d="m195 151 16 10-17 14z" fill="#111"/>
  </g>;
}
export function CourseArt({course}:{course:string}) {
  const Art = course === "morning-opening" ? Opening : course === "cash" ? Till : ["station-pro","espresso-pro","clean-pro"].includes(course) ? Station :
    ["milk-pro","sensory-pro"].includes(course) ? Milk : ["lead-pro","service-pro"].includes(course) ? Skills : Coffee;
  return <svg className="course-art" aria-hidden="true" viewBox="0 0 312 226" fill="none" stroke="#101214" strokeWidth="3.6">
    <Art/>
    <path d="M25 25v30M10 40h30m228 134v36m-18-18h36" strokeWidth="5"/>
    <path d="M116 16l7 19m14-20-4 18" stroke="#fffdf7" strokeWidth="5"/>
  </svg>;
}
