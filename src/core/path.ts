import type { MapDef, TilePos, Vec2 } from './types';

/** 타일 좌표 → 타일 중심의 월드 좌표 (타일 단위) */
export const tileCenter = ([c, r]: TilePos): Vec2 => ({ x: c + 0.5, y: r + 0.5 });

export interface Path {
  points: Vec2[];
  /** 각 웨이포인트까지의 누적 거리 */
  cumulative: number[];
  length: number;
  /** 경로가 지나가는 타일 "col,row" 집합 (건설 불가) */
  tiles: Set<string>;
}

export const tileKey = (col: number, row: number) => `${col},${row}`;

export function buildPath(map: MapDef): Path {
  const points = map.path.map(tileCenter);
  const cumulative = [0];
  const tiles = new Set<string>();

  for (let i = 1; i < map.path.length; i++) {
    const [c0, r0] = map.path[i - 1]!;
    const [c1, r1] = map.path[i]!;
    if (c0 !== c1 && r0 !== r1) {
      throw new Error(`path segment ${i} is not axis-aligned: [${c0},${r0}] -> [${c1},${r1}]`);
    }
    const dc = Math.sign(c1 - c0);
    const dr = Math.sign(r1 - r0);
    let c = c0;
    let r = r0;
    for (;;) {
      if (c >= 0 && c < map.cols && r >= 0 && r < map.rows) tiles.add(tileKey(c, r));
      if (c === c1 && r === r1) break;
      c += dc;
      r += dr;
    }
    cumulative.push(cumulative[i - 1]! + Math.abs(c1 - c0) + Math.abs(r1 - r0));
  }

  return { points, cumulative, length: cumulative[cumulative.length - 1]!, tiles };
}

/** 경로 시작점에서 dist 만큼 이동한 위치 */
export function positionAt(path: Path, dist: number): Vec2 {
  const d = Math.max(0, Math.min(dist, path.length));
  for (let i = 1; i < path.points.length; i++) {
    const end = path.cumulative[i]!;
    if (d <= end) {
      const start = path.cumulative[i - 1]!;
      const a = path.points[i - 1]!;
      const b = path.points[i]!;
      const t = end === start ? 0 : (d - start) / (end - start);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  const last = path.points[path.points.length - 1]!;
  return { x: last.x, y: last.y };
}
