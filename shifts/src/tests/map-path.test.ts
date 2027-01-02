import { test } from "node:test";
import assert from "node:assert/strict";
import { alongTrail, station, extraHeight, locationOnMap, mapWidth, mapHeight } from "../recipes/map-path";

test("The cup and the painted path meet every level centre and fit on the map", () => {
  for (const count of [10, 12]) {
    const extra = extraHeight(count);
    for (let i=0; i<count; i++) {
      const {x,y} = station(i);
      assert.ok(x >= 18 && x <= mapWidth-18);
      assert.ok(y+extra >= 36 && y <= mapHeight-16);
      const position = locationOnMap(station(i),extra);
      assert.ok(Math.abs(parseFloat(position.left)*mapWidth/100 - x) < .001);
      assert.ok(Math.abs(parseFloat(position.top)*(mapHeight+extra)/100 - extra - y) < .001);
      if (i===0) continue;
      assert.deepEqual(alongTrail(i-1,0),station(i-1));
      assert.deepEqual(alongTrail(i-1,1),station(i));
      for (let s=0; s<=60; s++) {
        const point = alongTrail(i-1,s/60);
        assert.ok(point.x >= 10 && point.x <= mapWidth-10);
        assert.ok(point.y+extra >= 10 && point.y <= mapHeight-10);
      }
    }
  }
});

test("Neighbouring signs and their touch targets do not overlap", () => {
  const points = Array.from({length:10},(_,i) => station(i));
  for (const [i,a] of points.entries()) for (const b of points.slice(i+1)) {
    assert.ok(Math.abs(a.x-b.x) >= 36 || Math.abs(a.y-b.y) >= 32);
  }
});
