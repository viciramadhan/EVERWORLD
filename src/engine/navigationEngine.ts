import { Building, RoadSegment } from '../model/worldModels';
import { TerrainEngine } from './terrainEngine';

const CELL_SIZE = 3.0;
const MAX_EXPANSIONS = 3800;

interface PathNode {
  keyStr: string;
  gx: number;
  gz: number;
  g: number;
  f: number;
}

function keyOf(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function toGrid(x: number, z: number): [number, number] {
  return [Math.round(x / CELL_SIZE), Math.round(z / CELL_SIZE)];
}

function heuristic(gx1: number, gz1: number, gx2: number, gz2: number): number {
  return Math.hypot(gx1 - gx2, gz1 - gz2);
}

function isCellBlocked(wx: number, wz: number, buildings: Building[], roads: RoadSegment[]): boolean {
  const onBridge = roads.some(
    (r) => r.isBridge && TerrainEngine.distToSegment(wx, wz, r.x1, r.z1, r.x2, r.z2) < r.width * 0.9
  );
  if (!onBridge && TerrainEngine.getHeight(wx, wz) < TerrainEngine.WATER_LEVEL + 0.1) {
    return true;
  }
  return buildings.some((b) => TerrainEngine.isPointInsideBuilding(wx, wz, b, 0.45));
}

function isSegmentBlocked(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  buildings: Building[],
  roads: RoadSegment[]
): boolean {
  const steps = Math.max(4, Math.min(160, Math.floor(Math.hypot(x2 - x1, z2 - z1))));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    const onBridge = roads.some(
      (r) => r.isBridge && TerrainEngine.distToSegment(px, pz, r.x1, r.z1, r.x2, r.z2) < r.width * 0.9
    );
    if (!onBridge && TerrainEngine.getHeight(px, pz) < TerrainEngine.WATER_LEVEL + 0.1) return true;
    if (buildings.some((b) => TerrainEngine.isPointInsideBuilding(px, pz, b, 0.25))) return true;
  }
  return false;
}

function isNearRoad(wx: number, wz: number, roads: RoadSegment[]): boolean {
  return roads.some((r) => TerrainEngine.distToSegment(wx, wz, r.x1, r.z1, r.x2, r.z2) < r.width + 1.0);
}

function smoothPath(
  startX: number,
  startZ: number,
  raw: Array<[number, number]>,
  buildings: Building[],
  roads: RoadSegment[]
): Array<[number, number]> {
  if (raw.length <= 2) return raw;
  const smoothed: Array<[number, number]> = [];
  let anchorX = startX;
  let anchorZ = startZ;
  let idx = 0;
  while (idx < raw.length) {
    let farthest = idx;
    let probe = Math.min(raw.length - 1, idx + 1);
    while (probe < raw.length) {
      const [px, pz] = raw[probe];
      if (!isSegmentBlocked(anchorX, anchorZ, px, pz, buildings, roads)) {
        farthest = probe;
        probe++;
      } else {
        break;
      }
    }
    const chosen = raw[farthest];
    smoothed.push(chosen);
    anchorX = chosen[0];
    anchorZ = chosen[1];
    idx = farthest + 1;
  }
  return smoothed;
}

const DIRS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export const NavigationEngine = {
  findPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    buildings: Building[],
    roads: RoadSegment[]
  ): Array<[number, number]> {
    const trappingBuilding = buildings.find((b) =>
      TerrainEngine.isPointInsideBuilding(startX, startZ, b, 0.45)
    );
    let planStartX = startX;
    let planStartZ = startZ;
    let exitPoint: [number, number] | null = null;
    if (trappingBuilding) {
      const [ex, ez] = TerrainEngine.getSafeBuildingApproachSpot(
        trappingBuilding,
        buildings,
        roads,
        0,
        1.15
      );
      if (Math.hypot(ex - startX, ez - startZ) > 0.25) {
        exitPoint = [ex, ez];
        planStartX = ex;
        planStartZ = ez;
      }
    }

    const distDirect = Math.hypot(goalX - planStartX, goalZ - planStartZ);
    if (
      distDirect < 8 &&
      !isSegmentBlocked(planStartX, planStartZ, goalX, goalZ, buildings, roads)
    ) {
      return exitPoint ? [exitPoint, [goalX, goalZ]] : [[goalX, goalZ]];
    }

    const [sgx, sgz] = toGrid(planStartX, planStartZ);
    const [ggx, ggz] = toGrid(goalX, goalZ);
    if (sgx === ggx && sgz === ggz) {
      return exitPoint ? [exitPoint, [goalX, goalZ]] : [[goalX, goalZ]];
    }

    const startKey = keyOf(sgx, sgz);
    const goalKey = keyOf(ggx, ggz);

    const open: PathNode[] = [
      { keyStr: startKey, gx: sgx, gz: sgz, g: 0, f: heuristic(sgx, sgz, ggx, ggz) },
    ];
    const gScore = new Map<string, number>([[startKey, 0]]);
    const cameFrom = new Map<string, { gx: number; gz: number; keyStr: string }>();
    const closed = new Set<string>();

    let expansions = 0;
    let reachedKey: string | null = null;
    let closestKey = startKey;
    let closestCoords: [number, number] = [sgx, sgz];
    let closestH = heuristic(sgx, sgz, ggx, ggz);

    while (open.length > 0 && expansions < MAX_EXPANSIONS) {
      // Pop smallest f
      let bestIdx = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i].f < open[bestIdx].f) bestIdx = i;
      }
      const current = open[bestIdx];
      open[bestIdx] = open[open.length - 1];
      open.pop();

      if (closed.has(current.keyStr)) continue;
      if (current.keyStr === goalKey) {
        reachedKey = current.keyStr;
        break;
      }
      closed.add(current.keyStr);
      expansions++;

      const curH = heuristic(current.gx, current.gz, ggx, ggz);
      if (curH < closestH) {
        closestH = curH;
        closestKey = current.keyStr;
        closestCoords = [current.gx, current.gz];
      }

      for (const [dx, dz] of DIRS) {
        const ngx = current.gx + dx;
        const ngz = current.gz + dz;
        const nKey = keyOf(ngx, ngz);
        if (closed.has(nKey)) continue;

        const wx = ngx * CELL_SIZE;
        const wz = ngz * CELL_SIZE;
        const navLimit = TerrainEngine.WORLD_HALF_EXTENT + 2;
        if (Math.abs(wx) > navLimit || Math.abs(wz) > navLimit) continue;
        if (nKey !== goalKey && isCellBlocked(wx, wz, buildings, roads)) continue;

        const stepCost = dx !== 0 && dz !== 0 ? 1.414 : 1.0;
        const roadDiscount = isNearRoad(wx, wz, roads) ? 0.68 : 1.0;
        const tentativeG = (gScore.get(current.keyStr) ?? Number.MAX_VALUE) + stepCost * roadDiscount;

        if (tentativeG < (gScore.get(nKey) ?? Number.MAX_VALUE)) {
          cameFrom.set(nKey, { gx: current.gx, gz: current.gz, keyStr: current.keyStr });
          gScore.set(nKey, tentativeG);
          open.push({
            keyStr: nKey,
            gx: ngx,
            gz: ngz,
            g: tentativeG,
            f: tentativeG + heuristic(ngx, ngz, ggx, ggz),
          });
        }
      }
    }

    const endKey = reachedKey ?? closestKey;
    const endCoords: [number, number] = reachedKey ? [ggx, ggz] : closestCoords;
    const rawPath: Array<[number, number]> = [];
    let curKey: string | undefined = endKey;
    let curX = endCoords[0];
    let curZ = endCoords[1];

    while (curKey && curKey !== startKey) {
      rawPath.push([curX * CELL_SIZE, curZ * CELL_SIZE]);
      const prev = cameFrom.get(curKey);
      if (!prev) break;
      curKey = prev.keyStr;
      curX = prev.gx;
      curZ = prev.gz;
    }
    rawPath.reverse();
    if (rawPath.length === 0 || reachedKey !== null) {
      rawPath.push([goalX, goalZ]);
    }
    const smoothed = smoothPath(planStartX, planStartZ, rawPath, buildings, roads);
    return exitPoint ? [exitPoint, ...smoothed] : smoothed;
  },
};
