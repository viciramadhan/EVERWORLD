import { Building, RoadSegment } from '../model/worldModels';
import { TerrainEngine } from './terrainEngine';

interface GridNode {
  gx: number;
  gz: number;
  g: number;
  f: number;
  key: number;
}

export interface NavigationMetrics {
  findPathCalls: number;
  cacheHits: number;
  astarExecutions: number;
  failedPaths: number;
  recoveryCalls: number;
}

const CELL_SIZE = 3.0;
const BASE_MAX_ITERATIONS = 480;
const MAX_CONTINENTAL_ITERATIONS = 3200;
const MAX_CACHE_SIZE = 360;

const DIRS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 1.0],
  [-1, 0, 1.0],
  [0, 1, 1.0],
  [0, -1, 1.0],
  [1, 1, 1.414],
  [-1, 1, 1.414],
  [1, -1, 1.414],
  [-1, -1, 1.414],
];

function toGrid(v: number): number {
  return Math.round(v / CELL_SIZE);
}

function toWorld(g: number): number {
  return g * CELL_SIZE;
}

function cellKey(gx: number, gz: number): number {
  return (gx + 512) * 1024 + (gz + 512);
}

class MinHeap {
  private data: GridNode[] = [];

  get size(): number {
    return this.data.length;
  }

  push(node: GridNode): void {
    this.data.push(node);
    this.bubbleUp(this.data.length - 1);
  }

  pop(): GridNode | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(idx: number): void {
    let i = idx;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.data[i].f >= this.data[parent].f) break;
      const tmp = this.data[i];
      this.data[i] = this.data[parent];
      this.data[parent] = tmp;
      i = parent;
    }
  }

  private sinkDown(idx: number): void {
    let i = idx;
    const n = this.data.length;
    while (true) {
      const left = i * 2 + 1;
      const right = left + 1;
      let smallest = i;
      if (left < n && this.data[left].f < this.data[smallest].f) smallest = left;
      if (right < n && this.data[right].f < this.data[smallest].f) smallest = right;
      if (smallest === i) break;
      const tmp = this.data[i];
      this.data[i] = this.data[smallest];
      this.data[smallest] = tmp;
      i = smallest;
    }
  }
}

const pathCache = new Map<string, Array<[number, number]>>();
const cellCostCache = new Map<number, number>();
let cachedLayoutSignature = '';

const metrics: NavigationMetrics = {
  findPathCalls: 0,
  cacheHits: 0,
  astarExecutions: 0,
  failedPaths: 0,
  recoveryCalls: 0,
};

function computeLayoutSignature(buildings: Building[], roads: RoadSegment[]): string {
  // Fast deterministic layout signature so cache invalidates when buildings/roads change
  let sum = buildings.length * 131 + roads.length * 17;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    sum = (sum * 31 + Math.round(b.x * 2) * 7 + Math.round(b.z * 2) * 13) | 0;
  }
  return `${buildings.length}:${roads.length}:${sum}`;
}

export const NavigationEngine = {
  getMetrics(): NavigationMetrics {
    return { ...metrics };
  },

  resetMetrics(): void {
    metrics.findPathCalls = 0;
    metrics.cacheHits = 0;
    metrics.astarExecutions = 0;
    metrics.failedPaths = 0;
    metrics.recoveryCalls = 0;
    pathCache.clear();
    cellCostCache.clear();
    cachedLayoutSignature = '';
  },

  isWalkablePoint(
    wx: number,
    wz: number,
    buildings: Building[],
    roads: RoadSegment[],
    buildingMargin = 0.45
  ): boolean {
    if (
      wx < TerrainEngine.WORLD_MIN + 2 ||
      wx > TerrainEngine.WORLD_MAX - 2 ||
      wz < TerrainEngine.WORLD_MIN + 2 ||
      wz > TerrainEngine.WORLD_MAX - 2
    ) {
      return false;
    }
    const onBridge = TerrainEngine.isOnBridge(wx, wz, roads);
    const rawY = TerrainEngine.getHeight(wx, wz);
    if (!onBridge && rawY < TerrainEngine.WATER_LEVEL + 0.12) return false;
    if (!onBridge) {
      const slope = TerrainEngine.getSlope(wx, wz);
      if (slope > 0.72) {
        const onRoad = TerrainEngine.getRoadProximity(wx, wz, roads) < 1.6;
        if (!onRoad || slope > 1.2) return false;
      }
    }
    const nearby = TerrainEngine.queryNearbyBuildings(wx, wz, 12, buildings);
    for (let i = 0; i < nearby.length; i++) {
      if (TerrainEngine.isPointInsideBuilding(wx, wz, nearby[i], buildingMargin)) {
        return false;
      }
    }
    return true;
  },

  /**
   * Finds the closest valid walkable point around (x, z) using expanding ring search.
   * Used for stuck recovery and unreachable goal projection.
   */
  findNearestWalkablePoint(
    x: number,
    z: number,
    buildings: Building[],
    roads: RoadSegment[],
    maxRadius = 12
  ): [number, number] {
    metrics.recoveryCalls++;
    if (this.isWalkablePoint(x, z, buildings, roads, 0.4)) {
      return [x, z];
    }
    for (let r = 1.5; r <= maxRadius; r += 1.5) {
      const steps = Math.max(8, Math.round(r * 4));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const cx = x + Math.cos(a) * r;
        const cz = z + Math.sin(a) * r;
        if (this.isWalkablePoint(cx, cz, buildings, roads, 0.45)) {
          return [cx, cz];
        }
      }
    }
    return [TerrainEngine.VILLAGE_CENTER_X + 3.5, TerrainEngine.VILLAGE_CENTER_Z + 3.5];
  },

  isLineOfSightClear(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    buildings: Building[],
    roads: RoadSegment[]
  ): boolean {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(2, Math.ceil(dist / 1.4));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = x1 + (x2 - x1) * t;
      const sz = z1 + (z2 - z1) * t;
      if (!this.isWalkablePoint(sx, sz, buildings, roads, 0.35)) {
        return false;
      }
    }
    return true;
  },

  findPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    buildings: Building[],
    roads: RoadSegment[]
  ): Array<[number, number]> {
    metrics.findPathCalls++;

    const distDirect = Math.hypot(goalX - startX, goalZ - startZ);
    if (distDirect < 1.2) {
      return [[goalX, goalZ]];
    }

    // Fast straight-line check for short clear routes (zero A* overhead)
    if (distDirect <= 10.5 && this.isLineOfSightClear(startX, startZ, goalX, goalZ, buildings, roads)) {
      return [[goalX, goalZ]];
    }

    const layoutSig = computeLayoutSignature(buildings, roads);
    if (layoutSig !== cachedLayoutSignature) {
      pathCache.clear();
      cellCostCache.clear();
      cachedLayoutSignature = layoutSig;
    }

    const startGx = toGrid(startX);
    const startGz = toGrid(startZ);
    const goalGx = toGrid(goalX);
    const goalGz = toGrid(goalZ);

    if (startGx === goalGx && startGz === goalGz) {
      return [[goalX, goalZ]];
    }

    const cacheKey = `${startGx},${startGz}->${goalGx},${goalGz}`;
    const cached = pathCache.get(cacheKey);
    if (cached) {
      metrics.cacheHits++;
      // Return cloned array with exact final goal coordinates
      const copy = cached.slice(0, -1);
      copy.push([goalX, goalZ]);
      return copy;
    }

    metrics.astarExecutions++;

    const startKey = cellKey(startGx, startGz);
    const goalKey = cellKey(goalGx, goalGz);

    const open = new MinHeap();
    const gScore = new Map<number, number>();
    const cameFrom = new Map<number, [number, number]>();
    const closed = new Set<number>();

    const heuristic = (gx: number, gz: number): number =>
      Math.hypot(gx - goalGx, gz - goalGz);

    gScore.set(startKey, 0);
    open.push({
      gx: startGx,
      gz: startGz,
      g: 0,
      f: heuristic(startGx, startGz),
      key: startKey,
    });

    let bestClosestKey = startKey;
    let bestClosestDist = heuristic(startGx, startGz);
    let iterations = 0;
    const maxIterations = Math.min(
      MAX_CONTINENTAL_ITERATIONS,
      Math.max(BASE_MAX_ITERATIONS, Math.ceil(distDirect * 12))
    );
    const heuristicWeight = distDirect > 65 ? 1.32 : 1.15;

    while (open.size > 0 && iterations < maxIterations) {
      iterations++;
      const current = open.pop()!;

      if (closed.has(current.key)) continue;
      closed.add(current.key);

      if (current.key === goalKey) {
        const result = this.reconstructPath(cameFrom, current.gx, current.gz, goalX, goalZ);
        this.storeCache(cacheKey, result);
        return result;
      }

      const dToGoal = heuristic(current.gx, current.gz);
      if (dToGoal < bestClosestDist) {
        bestClosestDist = dToGoal;
        bestClosestKey = current.key;
      }

      for (let dIdx = 0; dIdx < DIRS.length; dIdx++) {
        const [dx, dz, baseStep] = DIRS[dIdx];
        const nx = current.gx + dx;
        const nz = current.gz + dz;
        const nKey = cellKey(nx, nz);
        if (closed.has(nKey)) continue;

        const wx = toWorld(nx);
        const wz = toWorld(nz);
        if (
          wx < TerrainEngine.WORLD_MIN + 2 ||
          wx > TerrainEngine.WORLD_MAX - 2 ||
          wz < TerrainEngine.WORLD_MIN + 2 ||
          wz > TerrainEngine.WORLD_MAX - 2
        ) {
          continue;
        }

        const isGoal = nKey === goalKey;
        let stepCost: number;
        if (isGoal) {
          stepCost = this.cellTraversalCost(wx, wz, buildings, roads, true);
        } else {
          const cachedCost = cellCostCache.get(nKey);
          if (cachedCost !== undefined) {
            stepCost = cachedCost;
          } else {
            stepCost = this.cellTraversalCost(wx, wz, buildings, roads, false);
            if (cellCostCache.size > 24000) {
              cellCostCache.clear();
            }
            cellCostCache.set(nKey, stepCost);
          }
        }
        if (stepCost > 900) continue;

        const tentativeG = current.g + baseStep * stepCost;
        const existingG = gScore.get(nKey);
        if (existingG === undefined || tentativeG < existingG) {
          gScore.set(nKey, tentativeG);
          cameFrom.set(nKey, [current.gx, current.gz]);
          open.push({
            gx: nx,
            gz: nz,
            g: tentativeG,
            f: tentativeG + heuristic(nx, nz) * heuristicWeight,
            key: nKey,
          });
        }
      }
    }

    // Fallback: route to closest reachable node if exact goal was unreachable
    if (bestClosestKey !== startKey) {
      const gx = Math.floor(bestClosestKey / 1024) - 512;
      const gz = (bestClosestKey % 1024) - 512;
      const partial = this.reconstructPath(cameFrom, gx, gz, toWorld(gx), toWorld(gz));
      if (partial.length > 0) {
        this.storeCache(cacheKey, partial);
        return partial;
      }
    }

    metrics.failedPaths++;
    const safeFallback = this.findNearestWalkablePoint(goalX, goalZ, buildings, roads, 10);
    return [safeFallback];
  },

  storeCache(key: string, path: Array<[number, number]>): void {
    if (pathCache.size >= MAX_CACHE_SIZE) {
      const firstKey = pathCache.keys().next().value;
      if (firstKey !== undefined) {
        pathCache.delete(firstKey);
      }
    }
    pathCache.set(key, path.slice());
  },

  cellTraversalCost(
    wx: number,
    wz: number,
    buildings: Building[],
    roads: RoadSegment[],
    isGoalCell: boolean
  ): number {
    const onBridge = TerrainEngine.isOnBridge(wx, wz, roads);
    const rawY = TerrainEngine.getHeight(wx, wz);
    if (!onBridge && rawY < TerrainEngine.WATER_LEVEL + 0.15) return 9999;

    if (!isGoalCell) {
      const nearby = TerrainEngine.queryNearbyBuildings(wx, wz, 12, buildings);
      for (let i = 0; i < nearby.length; i++) {
        if (TerrainEngine.isPointInsideBuilding(wx, wz, nearby[i], 0.55)) {
          return 9999;
        }
      }
    }

    if (onBridge) return 0.45;
    const roadDist = TerrainEngine.getRoadProximity(wx, wz, roads);
    const slope = TerrainEngine.getSlope(wx, wz);
    if (roadDist < 1.55) {
      if (slope > 1.2) return 9999;
      return 0.52 + slope * 0.25;
    }
    if (slope > 0.68) return 9999;
    if (roadDist < 3.0) return 0.85 + slope * 0.4;
    return 1.25 + slope * 1.6;
  },

  reconstructPath(
    cameFrom: Map<number, [number, number]>,
    endGx: number,
    endGz: number,
    goalX: number,
    goalZ: number
  ): Array<[number, number]> {
    const rev: Array<[number, number]> = [[goalX, goalZ]];
    let curGx = endGx;
    let curGz = endGz;
    let guard = 0;

    while (guard < 320) {
      guard++;
      const prev = cameFrom.get(cellKey(curGx, curGz));
      if (!prev) break;
      curGx = prev[0];
      curGz = prev[1];
      if (cameFrom.has(cellKey(curGx, curGz))) {
        rev.push([toWorld(curGx), toWorld(curGz)]);
      }
    }

    rev.reverse();

    // Remove redundant collinear intermediate points for smoother cornering
    if (rev.length <= 2) return rev;
    const pruned: Array<[number, number]> = [rev[0]];
    for (let i = 1; i < rev.length - 1; i++) {
      const a = pruned[pruned.length - 1];
      const b = rev[i];
      const c = rev[i + 1];
      const v1x = b[0] - a[0];
      const v1z = b[1] - a[1];
      const v2x = c[0] - b[0];
      const v2z = c[1] - b[1];
      const cross = Math.abs(v1x * v2z - v1z * v2x);
      const dot = v1x * v2x + v1z * v2z;
      if (cross > 0.25 || dot <= 0) {
        pruned.push(b);
      }
    }
    pruned.push(rev[rev.length - 1]);
    return pruned;
  },
};
