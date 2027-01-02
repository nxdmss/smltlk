// The pixel landscape, tappable signs and cup all use these map coordinates.
export const mapWidth = 256;
export const mapHeight = 264;
export type Point = { x:number; y:number };
const trail:Point[] = [
  {x:42,y:231}, {x:103,y:215}, {x:166,y:223}, {x:214,y:178}, {x:150,y:148},
  {x:94,y:158}, {x:39,y:133}, {x:62,y:86}, {x:120,y:72}, {x:174,y:83},
];

export function station(i:number):Point {
  if (i < trail.length) return trail[i];
  const n = i-trail.length;
  return {x: 48 + (2-Math.abs(2-n%4))*74, y:-28-48*n};
}

// Extra rows need headroom above the last sign for the cup.
export const extraHeight = (count:number) => count <= trail.length ? 0 : (count-trail.length)*48+20;
export const locationOnMap = ({x,y}:Point, extra:number) => ({
  left:x/mapWidth*100+"%", top:(y+extra)/(mapHeight+extra)*100+"%",
});

// Interpolate the same smooth bends in both directions. The end anchors
// extend the first and last bends towards the gate and the café entrance.
export function alongTrail(i:number, t:number):Point {
  const b=station(i), c=station(i+1);
  const a=i===0 ? {x:0,y:232} : station(i-1);
  const d=i===trail.length-2 ? {x:204,y:81} : station(i+2);
  const blend = (axis:keyof Point) => b[axis]+t*(c[axis]-a[axis]+t*(
    2*a[axis]-5*b[axis]+4*c[axis]-d[axis]+t*(-a[axis]+3*b[axis]-3*c[axis]+d[axis])))/2;
  return {x:blend("x"), y:blend("y")};
}
