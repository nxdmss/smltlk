import { useLayoutEffect, useRef } from "react";
import { extraHeight, locationOnMap, mapHeight, mapWidth } from "./map-path";
import { paintLandscape } from "./map-landscape";

type SceneProps = {
  count:number;
  passed:number;
  night:boolean;
  toggle:()=>void;
  play:(who:"cat"|"duck")=>void;
};

function Sky({night}:{night:boolean}) {
  return <svg viewBox="0 0 32 32" shapeRendering="crispEdges" aria-hidden="true">
    {night ? <>
      <path d="M12 5h8v2h-4v3h-2v7h2v3h3v2h5v-2h3v3h-3v2h-4v2h-9v-2H8v-3H6v-4H4v-7h2V8h3V6h3Z" fill="#ffda79"/>
      <path d="M12 6h4v1h-3v3h-2v7h2v4h3v2h5v2H11v-2H8v-3H6v-8h2V9h2V7h2Z" fill="#fff5c3"/>
      <path d="M23 7h2v3h3v2h-3v3h-2v-3h-3v-2h3Z" fill="#fff5b4"/>
    </> : <>
      <path fill="#fff8b6" d="M15 0h2v5h-2zM15 27h2v5h-2zM0 15h5v2H0zM27 15h5v2h-5zM4 5h3v3H4zM25 5h3v3h-3zM4 24h3v3H4zM25 24h3v3h-3z"/>
      <path fill="#ff9e30" d="M11 6h10v2h3v3h2v10h-2v3h-3v2H11v-2H8v-3H6V11h2V8h3Z"/>
      <path fill="#ffe055" d="M11 6h10v2h3v3h2v7h-2v3h-3v2H11v-2H8v-3H6v-7h2V8h3Z"/>
      <path fill="#fff9b2" d="M11 8h6v2h-5v2h-2v3H8v-4h3Z"/>
    </>}
  </svg>;
}

function Cat() {
  return <svg viewBox="0 0 36 32" aria-hidden="true" shapeRendering="crispEdges">
    <g className="kitten">
      <path fill="#492d28" d="M9 10V4h3v2h2v2h6V6h2V4h3v6h1v9h-3v3h2v4h3v-7h4v8h-2v2H8v-8h2v-2H8v-9Z"/>
      <path fill="#f98322" d="M10 10V7h2v2h2v1h6V9h2V7h2v5h1v5H9v-5h1ZM12 19h10v4h1v4H10v-4h2ZM24 27h5v-6h2v5h-2v2h-5Z"/>
      <path fill="#fff3cd" d="M10 16h4v-1h6v1h4v2h-2v1H12v-1h-2ZM15 20h4v6h-4zM10 26h5v2h-5zM19 26h5v2h-5zM29 20h2v3h-2z"/>
      <path fill="#bd4221" d="M13 10h2v2h-2zm3 0h2v3h-2zm3 0h2v2h-2zM10 22h3v2h-3zM21 22h3v2h-3z"/>
      <path fill="#301f22" d="M12 13h2v3h-2zM20 13h2v3h-2zM16 16h2v1h-2z"/>
    </g>
    <g className="cat-love">
      <path fill="#fff8dc" d="M17 0h5v2h2V0h5v2h2v5h-2v2h-2v2h-2v2h-4v-2h-2V9h-2V7h-2V2h2Z"/>
      <path fill="#fa385c" d="M18 2h3v2h4V2h3v2h1v2h-2v2h-2v2h-1v1h-2v-1h-1V8h-2V6h-2V4h1Z"/>
    </g>
  </svg>;
}

function Duck() {
  return <svg viewBox="0 0 40 32" aria-hidden="true" shapeRendering="crispEdges">
    <g className="pond-duck">
      <path fill="#e1fff4" d="M5 22h11v1H5zM21 22h11v1H21zM31 19h5v1h-5z"/>
      <path fill="#27373b" d="M10 10h2V8h7v2h2v5h5v-2h4v6h-2v2H12v-2h-2Z"/>
      <path fill="#fffbe4" d="M11 11h2V9h5v2h2v5h7v-1h2v3h-2v2H13v-2h-2Z"/>
      <path fill="#f8971f" d="M6 13h6v3H6Z"/>
      <path fill="#16292c" d="M13 11h2v2h-2Z"/>
      <path fill="#d2dccb" d="M17 16h9v2h-2v1h-5v-1h-2Z"/>
    </g>
    {[0,1,2].map(n=><g key={n} className="duckling" transform={`translate(${11+10*n} ${24+2*(n%2)})`}>
      <path fill="#ffe65a" d="M1 0h4v3h4v2H8v1H2V5H1Z"/><path fill="#ff8621" d="M-1 2h3v2h-3Z"/>
      <path d="M2 1h1v1H2Z"/><path fill="#a4ebed" d="M2 6h8v1H2Z"/>
    </g>)}
  </svg>;
}

export function CoffeeTown({count,passed,night,toggle,play}:SceneProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const extra=extraHeight(count);
  useLayoutEffect(() => {
    const ctx=ref.current?.getContext("2d");
    if (ctx) paintLandscape(ctx,night,count,passed);
  },[night,count,passed]);
  return <>
    <canvas className="town-scene" ref={ref} width={mapWidth} height={mapHeight+extra} aria-hidden="true"/>
    <span className="town-smoke" style={locationOnMap({x:234,y:12},extra)} aria-hidden="true"/>
    <button className="map-secret" data-secret="sky" style={locationOnMap({x:31,y:18},extra)}
      onClick={toggle} aria-pressed={night} aria-label="Ночь на карте" title={night?"Встретить рассвет":"Зажечь огни кофейни"}>
      <Sky night={night}/>
    </button>
    <button className="map-secret" data-secret="cat" style={locationOnMap({x:41,y:172},extra)}
      aria-label="Погладить кота" title="Погладить кота" onClick={()=>play("cat")}><Cat/></button>
    <button className="map-secret" data-secret="duck" style={locationOnMap({x:224,y:123},extra)}
      aria-label="Позвать утят" title="Позвать утят" onClick={()=>play("duck")}><Duck/></button>
  </>;
}

export function Cup() {
  return <svg className="map-cup" viewBox="0 0 20 24" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#243033" d="M3 2h14v2h2v4h-1v5h-1v5h-1v5H4v-5H3v-5H2V8H1V4h2Z"/>
    <path fill="#fffdf3" d="M3 5h14v2H3ZM4 8h12v5h-1v5h-1v3H6v-3H5v-5H4Z"/>
    <path fill="#fa4713" d="M6 11h3v4H8v1H6v-1h1v-1H6ZM10 11h3v4h-1v1h-2v-1h1v-1h-1Z"/>
    <path fill="#a8502a" d="M4 4h12v2H4Z"/>
  </svg>;
}
