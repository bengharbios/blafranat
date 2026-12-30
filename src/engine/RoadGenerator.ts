import * as THREE from 'three';
import { BiomeConfig, RouteConfig, RoutePoint } from '../types/game';
import { getBiome } from '../registries/biomes';

export interface RoadFrame {
  x: number;
  z: number;
  tx: number; // unit tangent X (forward)
  tz: number; // unit tangent Z (forward)
  nx: number; // unit right normal X
  nz: number; // unit right normal Z
  yaw: number;
}

interface RoadChunk {
  startS: number;
  endS: number;
  group: THREE.Group;
}

const CHUNK_LENGTH = 80;
const VISIBLE_CHUNKS_AHEAD = 7;
const VISIBLE_CHUNKS_BEHIND = 2;

export class RoadGenerator {
  private scene: THREE.Scene;
  private route: RouteConfig;
  private biome: BiomeConfig;
  private chunks: Map<number, RoadChunk> = new Map();
  private lampBulbs: THREE.MeshBasicMaterial[] = [];
  private waterMesh: THREE.Mesh | null = null;
  private groundMesh: THREE.Mesh | null = null;

  // Precomputed arc-length table for Google Maps / Polyline routes
  private arcLengths: number[] = [];
  private totalRouteLen = 0;

  constructor(scene: THREE.Scene, route: RouteConfig) {
    this.scene = scene;
    this.route = route;
    this.biome = getBiome(route.biome);
    this.buildArcLengthTable();
    this.createBasePlanes();
  }

  private buildArcLengthTable(): void {
    const pts = this.route.waypoints;
    if (!pts || pts.length < 2) {
      this.arcLengths = [];
      this.totalRouteLen = 0;
      return;
    }
    this.arcLengths = [0];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - pts[i - 1].x;
      const dz = pts[i].z - pts[i - 1].z;
      acc += Math.hypot(dx, dz);
      this.arcLengths.push(acc);
    }
    this.totalRouteLen = acc;
  }

  public getRoadWidth(): number {
    return this.route.lanes * this.route.laneWidth;
  }

  /**
   * Maps forward distance `s` (meters) to world-space position, tangent, and right-normal.
   * Works for both infinite procedural routes and real Google Maps polylines.
   */
  public getFrameAtS(s: number): RoadFrame {
    const pts = this.route.waypoints;
    if (pts && pts.length >= 2 && this.totalRouteLen > 10) {
      // Wrap or clamp along real-world polyline
      const wrappedS = ((s % this.totalRouteLen) + this.totalRouteLen) % this.totalRouteLen;
      let idx = 0;
      // Binary search
      let lo = 0;
      let hi = this.arcLengths.length - 2;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (this.arcLengths[mid] <= wrappedS && wrappedS <= this.arcLengths[mid + 1]) {
          idx = mid;
          break;
        } else if (this.arcLengths[mid] < wrappedS) {
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      const s0 = this.arcLengths[idx];
      const s1 = this.arcLengths[idx + 1];
      const segLen = Math.max(0.001, s1 - s0);
      const t = (wrappedS - s0) / segLen;
      const p0: RoutePoint = pts[idx];
      const p1: RoutePoint = pts[idx + 1];

      const x = p0.x + (p1.x - p0.x) * t;
      const z = p0.z + (p1.z - p0.z) * t;
      const tx = (p1.x - p0.x) / segLen;
      const tz = (p1.z - p0.z) / segLen;
      // Right normal in XZ plane when forward is (tx, tz): ( -tz, tx )
      const nx = -tz;
      const nz = tx;
      const yaw = Math.atan2(-tx, -tz);
      return { x, z, tx, tz, nx, nz, yaw };
    }

    // Built-in coastal highway gentle curves
    const curveAmp = this.route.id === 'algiers-babeloued' ? 22 : 12;
    const freq = this.route.id === 'algiers-babeloued' ? 0.0042 : 0.0024;
    const x = Math.sin(s * freq) * curveAmp + Math.sin(s * freq * 0.43) * (curveAmp * 0.5);
    const z = -s;
    const dxdS =
      Math.cos(s * freq) * curveAmp * freq +
      Math.cos(s * freq * 0.43) * (curveAmp * 0.5) * (freq * 0.43);
    const len = Math.hypot(dxdS, -1);
    const tx = dxdS / len;
    const tz = -1 / len;
    const nx = -tz;
    const nz = tx;
    const yaw = Math.atan2(-tx, -tz);
    return { x, z, tx, tz, nx, nz, yaw };
  }

  private createBasePlanes(): void {
    const groundGeo = new THREE.PlaneGeometry(4000, 4000);
    const groundMat = new THREE.MeshStandardMaterial({
      color: this.biome.groundColor,
      roughness: 0.95,
      metalness: 0.05,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.y = -0.15;
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    if (this.biome.hasWater && this.biome.waterColor !== undefined) {
      const waterGeo = new THREE.PlaneGeometry(4000, 4000);
      const waterMat = new THREE.MeshStandardMaterial({
        color: this.biome.waterColor,
        roughness: 0.18,
        metalness: 0.55,
      });
      this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
      this.waterMesh.rotation.x = -Math.PI / 2;
      this.waterMesh.position.y = -0.35;
      this.scene.add(this.waterMesh);
    }
  }

  public update(playerS: number, isNight: boolean): void {
    const centerFrame = this.getFrameAtS(playerS);
    if (this.groundMesh) {
      this.groundMesh.position.x = centerFrame.x;
      this.groundMesh.position.z = centerFrame.z;
    }
    if (this.waterMesh) {
      // Offset water to the coastal side
      const sideOffset = this.biome.waterSide === 'left' ? -1980 : 1980;
      this.waterMesh.position.x = centerFrame.x + centerFrame.nx * sideOffset;
      this.waterMesh.position.z = centerFrame.z + centerFrame.nz * sideOffset;
    }

    const currentChunkIdx = Math.floor(playerS / CHUNK_LENGTH);
    const minIdx = currentChunkIdx - VISIBLE_CHUNKS_BEHIND;
    const maxIdx = currentChunkIdx + VISIBLE_CHUNKS_AHEAD;

    // Remove old chunks
    for (const [idx, chunk] of this.chunks.entries()) {
      if (idx < minIdx || idx > maxIdx) {
        this.scene.remove(chunk.group);
        this.chunks.delete(idx);
      }
    }

    // Build missing chunks
    for (let idx = minIdx; idx <= maxIdx; idx++) {
      if (!this.chunks.has(idx)) {
        const chunk = this.buildChunk(idx);
        this.chunks.set(idx, chunk);
        this.scene.add(chunk.group);
      }
    }

    // Update street lamp glow for night/day
    const lampColor = isNight ? 0xffd27d : 0x475569;
    for (const mat of this.lampBulbs) {
      mat.color.setHex(lampColor);
    }
  }

  private buildChunk(chunkIdx: number): RoadChunk {
    const startS = chunkIdx * CHUNK_LENGTH;
    const endS = startS + CHUNK_LENGTH;
    const group = new THREE.Group();

    const roadW = this.getRoadWidth();
    const totalW = roadW + 3.2; // shoulders
    const steps = 8;
    const stepLen = CHUNK_LENGTH / steps;

    const roadMat = new THREE.MeshStandardMaterial({
      color: this.biome.roadColor,
      roughness: 0.85,
      metalness: 0.1,
    });
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: this.biome.shoulderColor,
      roughness: 0.9,
    });
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xe9b44c });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.4 });

    for (let i = 0; i < steps; i++) {
      const sA = startS + i * stepLen;
      const sMid = sA + stepLen * 0.5;
      const f = this.getFrameAtS(sMid);

      // Road slab
      const roadSeg = new THREE.Mesh(new THREE.BoxGeometry(roadW, 0.12, stepLen + 0.6), roadMat);
      roadSeg.position.set(f.x, -0.04, f.z);
      roadSeg.rotation.y = f.yaw;
      roadSeg.receiveShadow = true;
      group.add(roadSeg);

      // Shoulders
      const shoulderSeg = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.08, stepLen + 0.6), shoulderMat);
      shoulderSeg.position.set(f.x, -0.06, f.z);
      shoulderSeg.rotation.y = f.yaw;
      group.add(shoulderSeg);

      // Edge lines
      [-roadW / 2 + 0.18, roadW / 2 - 0.18].forEach((offset) => {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, stepLen + 0.3), edgeMat);
        edge.position.set(f.x + f.nx * offset, 0.025, f.z + f.nz * offset);
        edge.rotation.y = f.yaw;
        group.add(edge);
      });

      // Dashed lane dividers
      if (i % 2 === 0) {
        for (let l = 1; l < this.route.lanes; l++) {
          const offset = -roadW / 2 + l * this.route.laneWidth;
          const dash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, stepLen * 0.55), lineMat);
          dash.position.set(f.x + f.nx * offset, 0.025, f.z + f.nz * offset);
          dash.rotation.y = f.yaw;
          group.add(dash);
        }
      }

      // Guardrails
      [-totalW / 2 - 0.25, totalW / 2 + 0.25].forEach((offset) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.65, stepLen + 0.4), railMat);
        rail.position.set(f.x + f.nx * offset, 0.32, f.z + f.nz * offset);
        rail.rotation.y = f.yaw;
        group.add(rail);
      });
    }

    // Street lamps & Biome props (2 per chunk)
    for (let k = 0; k < 2; k++) {
      const sProp = startS + k * (CHUNK_LENGTH / 2) + 12;
      const f = this.getFrameAtS(sProp);
      this.addStreetLamp(group, f, -totalW / 2 - 1.2, 1);
      this.addStreetLamp(group, f, totalW / 2 + 1.2, -1);
      this.addBiomeProps(group, f, totalW, chunkIdx * 2 + k);
    }

    return { startS, endS, group };
  }

  private addStreetLamp(group: THREE.Group, f: RoadFrame, lateralOffset: number, armDir: number): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.3 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 6.2, 6), poleMat);
    pole.position.set(f.x + f.nx * lateralOffset, 3.1, f.z + f.nz * lateralOffset);
    group.add(pole);

    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd27d });
    if (this.lampBulbs.length < 40) this.lampBulbs.push(bulbMat);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.28), bulbMat);
    bulb.position.set(
      f.x + f.nx * (lateralOffset + armDir * 0.9),
      6.15,
      f.z + f.nz * (lateralOffset + armDir * 0.9)
    );
    bulb.rotation.y = f.yaw;
    group.add(bulb);
  }

  private addBiomeProps(group: THREE.Group, f: RoadFrame, totalW: number, seed: number): void {
    const leftSide = -totalW / 2 - 8 - (seed % 3) * 4;
    const rightSide = totalW / 2 + 8 + ((seed + 1) % 3) * 4;

    if (this.biome.propType === 'palms-city' || this.biome.propType === 'cliffs-palms') {
      this.addPalmTree(group, f.x + f.nx * (totalW / 2 + 3.5), f.z + f.nz * (totalW / 2 + 3.5));
      if (seed % 2 === 0) {
        this.addBuilding(group, f.x + f.nx * leftSide, f.z + f.nz * leftSide, 12 + (seed % 4) * 6);
      }
      if (this.biome.propType === 'cliffs-palms') {
        this.addRockCliff(group, f.x + f.nx * (leftSide - 10), f.z + f.nz * (leftSide - 10));
      }
    } else if (this.biome.propType === 'port-cranes') {
      if (seed % 2 === 0) {
        this.addPortCrane(group, f.x + f.nx * (rightSide + 12), f.z + f.nz * (rightSide + 12), f.yaw);
      } else {
        this.addBuilding(group, f.x + f.nx * leftSide, f.z + f.nz * leftSide, 16);
      }
    } else if (this.biome.propType === 'mountains-pine') {
      this.addPineTree(group, f.x + f.nx * leftSide, f.z + f.nz * leftSide);
      this.addPineTree(group, f.x + f.nx * rightSide, f.z + f.nz * rightSide);
    } else if (this.biome.propType === 'desert-dunes') {
      this.addDune(group, f.x + f.nx * (leftSide - 8), f.z + f.nz * (leftSide - 8));
      this.addDune(group, f.x + f.nx * (rightSide + 8), f.z + f.nz * (rightSide + 8));
    } else {
      this.addBuilding(group, f.x + f.nx * leftSide, f.z + f.nz * leftSide, 18 + (seed % 5) * 5);
      this.addBuilding(group, f.x + f.nx * rightSide, f.z + f.nz * rightSide, 14 + (seed % 4) * 6);
    }
  }

  private addPalmTree(group: THREE.Group, x: number, z: number): void {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 7.5, 6),
      new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.9 })
    );
    trunk.position.set(x, 3.75, z);
    group.add(trunk);

    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(2.4, 2.0, 6),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 })
    );
    crown.position.set(x, 7.6, z);
    group.add(crown);
  }

  private addPineTree(group: THREE.Group, x: number, z: number): void {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.3, 3, 6),
      new THREE.MeshStandardMaterial({ color: 0x5c4033 })
    );
    trunk.position.set(x, 1.5, z);
    group.add(trunk);

    const leaves = new THREE.Mesh(
      new THREE.ConeGeometry(2.6, 7.5, 7),
      new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.85 })
    );
    leaves.position.set(x, 6.2, z);
    group.add(leaves);
  }

  private addBuilding(group: THREE.Group, x: number, z: number, height: number): void {
    const b = new THREE.Mesh(
      new THREE.BoxGeometry(9, height, 11),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 })
    );
    b.position.set(x, height / 2, z);
    group.add(b);
  }

  private addRockCliff(group: THREE.Group, x: number, z: number): void {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(9, 0),
      new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.95 })
    );
    rock.position.set(x, 4, z);
    group.add(rock);
  }

  private addPortCrane(group: THREE.Group, x: number, z: number, yaw: number): void {
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xea580c, metalness: 0.5, roughness: 0.4 });
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.8, 22, 1.8), craneMat);
    tower.position.set(x, 11, z);
    group.add(tower);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(16, 1.2, 1.4), craneMat);
    arm.position.set(x, 21.5, z);
    arm.rotation.y = yaw;
    group.add(arm);
  }

  private addDune(group: THREE.Group, x: number, z: number): void {
    const dune = new THREE.Mesh(
      new THREE.ConeGeometry(16, 6, 8),
      new THREE.MeshStandardMaterial({ color: 0xd9a86c, roughness: 0.95 })
    );
    dune.position.set(x, 2.2, z);
    group.add(dune);
  }

  public dispose(): void {
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.group);
    }
    this.chunks.clear();
    if (this.groundMesh) this.scene.remove(this.groundMesh);
    if (this.waterMesh) this.scene.remove(this.waterMesh);
  }
}
