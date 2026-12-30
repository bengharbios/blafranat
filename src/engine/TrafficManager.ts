import * as THREE from 'three';
import { RouteConfig } from '../types/game';
import { CAR_REGISTRY } from '../registries/cars';
import { buildCarMesh, BuiltCarMesh } from './CarMeshBuilder';
import { RoadGenerator } from './RoadGenerator';

export interface TrafficEntity {
  id: number;
  kind: 'car' | 'wedding' | 'roadblock';
  s: number;
  laneIndex: number;
  lateralOffset: number;
  speedMs: number;
  mesh: THREE.Group;
  builtCar?: BuiltCarMesh;
  nearMissed: boolean;
  flashTimer: number;
}

const TRAFFIC_COLORS = ['#e2e8f0', '#334155', '#64748b', '#1e40af', '#991b1b', '#047857', '#d97706'];

export class TrafficManager {
  private scene: THREE.Scene;
  private route: RouteConfig;
  private road: RoadGenerator;
  private entities: TrafficEntity[] = [];
  private nextId = 1;
  private spawnCursorS = 110;

  constructor(scene: THREE.Scene, route: RouteConfig, road: RoadGenerator) {
    this.scene = scene;
    this.route = route;
    this.road = road;
  }

  public getEntities(): TrafficEntity[] {
    return this.entities;
  }

  public reset(playerS: number): void {
    for (const e of this.entities) {
      this.scene.remove(e.mesh);
    }
    this.entities = [];
    this.spawnCursorS = playerS + 95;
  }

  public update(
    dt: number,
    playerS: number,
    playerLateral: number,
    playerSpeedMs: number,
    isNight: boolean,
    onNearMiss: (kind: TrafficEntity['kind']) => void,
    onCrash: (reason: string) => void
  ): void {
    // Spawn ahead up to 420m
    const spacingBase = Math.max(26, 62 - this.route.trafficDensity * 32);
    while (this.spawnCursorS < playerS + 420) {
      this.spawnWave(this.spawnCursorS);
      this.spawnCursorS += spacingBase + Math.random() * 28;
    }

    // Update entities & check collisions / near-misses
    const blinkOn = Math.floor(performance.now() / 320) % 2 === 0;

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      e.s += e.speedMs * dt;

      // Remove far behind
      if (e.s < playerS - 45) {
        this.scene.remove(e.mesh);
        this.entities.splice(i, 1);
        continue;
      }

      const f = this.road.getFrameAtS(e.s);
      e.mesh.position.set(f.x + f.nx * e.lateralOffset, 0, f.z + f.nz * e.lateralOffset);
      e.mesh.rotation.y = f.yaw;

      if (e.builtCar) {
        // Spin wheels
        for (const w of e.builtCar.wheels) {
          w.rotation.x -= (e.speedMs * dt) / 0.33;
        }
        // Wedding convoys flash hazards!
        if (e.kind === 'wedding') {
          for (const h of e.builtCar.hazardLights) {
            (h.material as THREE.MeshStandardMaterial).emissiveIntensity = blinkOn ? 2.2 : 0;
          }
        }
        // Night headlights
        for (const hl of e.builtCar.headlights) {
          (hl.material as THREE.MeshStandardMaterial).emissiveIntensity = isNight ? 2.4 : 0.8;
        }
      }

      // Collision & Near-miss ("خيّط!") check
      const ds = Math.abs(e.s - playerS);
      const dx = Math.abs(e.lateralOffset - playerLateral);

      const hitLength = e.kind === 'roadblock' ? 2.6 : 4.15;
      const hitWidth = e.kind === 'roadblock' ? 2.2 : 1.72;

      if (ds < hitLength && dx < hitWidth) {
        onCrash(e.kind === 'roadblock' ? 'roadblock' : 'traffic');
        return;
      }

      // Near miss: close lateral pass at high speed (> 75 km/h)
      if (
        !e.nearMissed &&
        e.kind !== 'roadblock' &&
        playerSpeedMs > 20.8 &&
        ds < 3.4 &&
        dx >= hitWidth &&
        dx < 3.05
      ) {
        e.nearMissed = true;
        onNearMiss(e.kind);
      }
    }
  }

  private laneToLateral(laneIndex: number): number {
    const roadW = this.road.getRoadWidth();
    return -roadW / 2 + (laneIndex + 0.5) * this.route.laneWidth;
  }

  private spawnWave(s: number): void {
    const roll = Math.random();

    // Wedding convoy event ("مواكب الأعراس")
    if (this.route.hasWeddingConvoys && roll < 0.08) {
      const lane = Math.floor(Math.random() * Math.max(1, this.route.lanes - 1));
      const convoySpeed = 14 + Math.random() * 4;
      for (let k = 0; k < 3; k++) {
        this.spawnCar(s + k * 11, lane, convoySpeed, 'wedding', '#f8fafc');
      }
      return;
    }

    // Roadblock event ("الحواجز")
    if (this.route.hasRoadblocks && roll > 0.91) {
      const lane = Math.floor(Math.random() * this.route.lanes);
      this.spawnRoadblock(s, lane);
      return;
    }

    // Normal traffic: 1 or 2 cars in different lanes (always leaves at least 1 lane open!)
    const maxCars = Math.min(this.route.lanes - 1, Math.random() < this.route.trafficDensity ? 2 : 1);
    const usedLanes = new Set<number>();
    for (let c = 0; c < maxCars; c++) {
      const lane = Math.floor(Math.random() * this.route.lanes);
      if (usedLanes.has(lane)) continue;
      usedLanes.add(lane);
      const speedMs = 13 + Math.random() * 14; // 46 - 97 km/h
      const color = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];
      this.spawnCar(s + c * 6, lane, speedMs, 'car', color);
    }
  }

  private spawnCar(
    s: number,
    laneIndex: number,
    speedMs: number,
    kind: 'car' | 'wedding',
    colorHex: string
  ): void {
    const template = CAR_REGISTRY[Math.floor(Math.random() * CAR_REGISTRY.length)];
    const built = buildCarMesh(template, colorHex, false);
    this.scene.add(built.root);

    this.entities.push({
      id: this.nextId++,
      kind,
      s,
      laneIndex,
      lateralOffset: this.laneToLateral(laneIndex),
      speedMs,
      mesh: built.root,
      builtCar: built,
      nearMissed: false,
      flashTimer: 0,
    });
  }

  private spawnRoadblock(s: number, laneIndex: number): void {
    const group = new THREE.Group();
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.6 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

    const block = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 0.65), barrierMat);
    block.position.y = 0.48;
    group.add(block);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.22, 0.67), stripeMat);
    stripe.position.y = 0.62;
    group.add(stripe);

    [-1.1, 1.1].forEach((x) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 8), barrierMat);
      cone.position.set(x, 0.32, 0.9);
      group.add(cone);
    });

    this.scene.add(group);
    this.entities.push({
      id: this.nextId++,
      kind: 'roadblock',
      s,
      laneIndex,
      lateralOffset: this.laneToLateral(laneIndex),
      speedMs: 0,
      mesh: group,
      nearMissed: true,
      flashTimer: 0,
    });
  }

  /**
   * Reacts when player flashes headlights (F) or honks (H) — nearby traffic gently nudges/speeds up.
   */
  public reactToPlayerSignal(playerS: number, playerLateral: number): void {
    for (const e of this.entities) {
      if (e.kind === 'roadblock') continue;
      const ahead = e.s - playerS;
      if (ahead > 0 && ahead < 45 && Math.abs(e.lateralOffset - playerLateral) < 2.2) {
        e.speedMs = Math.min(e.speedMs + 3.5, 32);
      }
    }
  }
}
