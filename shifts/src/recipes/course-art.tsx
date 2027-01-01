// Two print-style illustrations for the level banners.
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
function Coffee() {
  return <>
    <g transform="rotate(-12 105 130)">
      <path d="M43 69h121l-14 123H59Z" fill="#101214" transform="translate(9 5)"/>
      <path d="M43 66h121l-14 123H59Z" fill="#fffdf7"/>
      <path d="M29 70h148V56h-8l-7-15H43l-7 15h-7Z" fill="#131415"/>
      <path d="M45 55h94" stroke="#fdfcf8"/>
      <Mark x={78} y={113} size={.54}/>
    </g>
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
export function CourseArt({cash}:{cash:boolean}) {
  return <svg className="course-art" aria-hidden="true" viewBox="0 0 312 226" fill="none" stroke="#101214" strokeWidth="3.6">
    {cash ? <Till/> : <Coffee/>}
    <path d="M25 25v30M10 40h30m228 134v36m-18-18h36" strokeWidth="5"/>
    <path d="M116 16l7 19m14-20-4 18" stroke="#fffdf7" strokeWidth="5"/>
  </svg>;
}
