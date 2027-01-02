import { test } from "node:test";
import assert from "node:assert/strict";
import { mapHeight, mapWidth, rail, station } from "../recipes/map-path";

test("Alternating rows keep all 80×100 tap targets separate and inside the board", () => {
  for (const count of [1, 4, 7, 11, 12, 21]) {
    const points = Array.from({length:count}, (_,i) => station(i));
    for (const [i,a] of points.entries()) {
      assert.ok(a.x >= 40 && a.x <= mapWidth-40);
      assert.ok(a.y >= 84 && a.y <= mapHeight(count)-16);
      for (const b of points.slice(i+1)) {
        assert.ok(Math.abs(a.x-b.x) >= 80 || Math.abs(a.y-b.y) >= 100);
      }
    }
  }
});

test("The rail connects each pair of numbers, turning at the edge of a row", () => {
  for (let i=0; i<20; i++) {
    const a=station(i), b=station(i+1), path=rail(i);
    assert.ok(path.startsWith(`M${a.x} ${a.y}`));
    assert.ok(path.endsWith(`H${b.x}`));
    assert.equal(path.includes(" V"), a.y!==b.y);
  }
});
