import * as THREE from 'three';
import {
  CameraMode,
  CarConfig,
  GameSettings,
  HudSnapshot,
  RouteConfig,
} from '../types/game';
import { getBiome } from '../registries/biomes';
import { AudioEngine } from './AudioEngine';
import { buildCarMesh, BuiltCarMesh } from './CarMeshBuilder';
import { RoadGenerator } from './RoadGenerator';
import { TrafficEntity, TrafficManager } from './TrafficManager';

export type EngineMode = 'garage' | 'driving' | 'paused' | 'gameover';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onNearMissEvent: (combo: number, points: number, label: string) => void;
  onPauseToggle: () => void;
  onMinimapUpdate: (
    playerLateralNorm: number,
    playerS: number,
    entities: TrafficEntity[],
    roadWidth: number,
    routeWaypoints?: Array<{ x: number; z: number }>
  ) => void;
}

export class GameEngine {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private audio = new AudioEngine();

  private mode: EngineMode = 'garage';
  private settings: GameSettings;
  private carConfig!: CarConfig;
  private carColor = '#1d4ed8';
  private route!: RouteConfig;
  private callbacks: EngineCallbacks;

  private playerCar: BuiltCarMesh | null = null;
  private garagePlatform: THREE.Mesh | null = null;
  private road: RoadGenerator | null = null;
  private traffic: TrafficManager | null = null;

  // Physics state
  private playerS = 0;
  private playerLateral = 0;
  private speedMs = 0;
  private lateralVel = 0;
  private steerAngle = 0;
  private bodyRoll = 0;

  // Gameplay state
  private score = 0;
  private combo = 0;
  private comboTimer = 0;
  private nearMissCount = 0;
  private hazardsOn = false;
  private highBeamFlash = false;
  private cameraMode: CameraMode = 'chase';
  private minimapVisible = true;
  private crashReason = '';

  // Input state
  private keys = new Set<string>();
  private touchThrottle = false;
  private touchBrake = false;
  private touchSteer = 0; // -1..1

  private rafId = 0;
  private lastTime = performance.now();
  private hudTimer = 0;
  private garageAngle = 0;

  constructor(
    canvas: HTMLCanvasElement,
    settings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.settings = settings;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: settings.quality === 'high',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.quality === 'high' ? 2 : 1.25));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = settings.quality === 'high';
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 650);

    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.5);
    this.sunLight.position.set(35, 55, 25);
    this.sunLight.castShadow = settings.quality === 'high';
    this.scene.add(this.sunLight);

    this.applySunLighting(settings.sunProgress);
    this.bindEvents();
    this.loop();
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = settings;
    this.audio.setEnabled(settings.soundEnabled);
    this.audio.setRadio(settings.radioEnabled);
    this.applySunLighting(settings.sunProgress);
  }

  public applySunLighting(sunProgress: number): void {
    // 0: dawn, 0.35: noon, 0.72: golden sunset, 0.92+: night
    const isNight = sunProgress >= 0.82;
    const isSunset = sunProgress >= 0.62 && sunProgress < 0.82;
    const isDawn = sunProgress < 0.18;

    let skyHex = 0x38bdf8;
    let fogHex = 0x7dd3fc;
    let sunIntensity = 1.6;
    let hemiIntensity = 0.95;

    if (isNight) {
      skyHex = 0x090f1a;
      fogHex = 0x0d1524;
      sunIntensity = 0.22;
      hemiIntensity = 0.32;
    } else if (isSunset) {
      skyHex = 0xf97316;
      fogHex = 0xfb923c;
      sunIntensity = 1.2;
      hemiIntensity = 0.68;
    } else if (isDawn) {
      skyHex = 0x6366f1;
      fogHex = 0x93c5fd;
      sunIntensity = 0.9;
      hemiIntensity = 0.65;
    }

    this.scene.background = new THREE.Color(skyHex);
    const density = this.route ? getBiome(this.route.biome).fogDensity : 0.0022;
    this.scene.fog = new THREE.FogExp2(fogHex, density);

    this.sunLight.intensity = sunIntensity;
    this.hemiLight.intensity = hemiIntensity;

    const sunAngle = sunProgress * Math.PI;
    this.sunLight.position.set(Math.cos(sunAngle) * 70, Math.max(8, Math.sin(sunAngle) * 80), 25);

    if (this.playerCar) {
      this.playerCar.headlightSpot.intensity = isNight && this.mode === 'driving' ? 5.5 : 0;
    }
  }

  public enterGarage(car: CarConfig, colorHex: string, route: RouteConfig): void {
    this.mode = 'garage';
    this.carConfig = car;
    this.carColor = colorHex;
    this.route = route;
    this.audio.stopEngine();

    this.clearDrivingWorld();
    this.buildGarageWorld();
    this.applySunLighting(this.settings.sunProgress);
  }

  public setGarageCar(car: CarConfig, colorHex: string): void {
    this.carConfig = car;
    this.carColor = colorHex;
    if (this.mode === 'garage') {
      if (this.playerCar) this.scene.remove(this.playerCar.root);
      this.playerCar = buildCarMesh(car, colorHex, true);
      this.playerCar.root.position.set(0, 0.14, 0);
      this.scene.add(this.playerCar.root);
    }
  }

  public startDrive(car: CarConfig, colorHex: string, route: RouteConfig): void {
    this.carConfig = car;
    this.carColor = colorHex;
    this.route = route;

    this.clearGarageWorld();
    this.clearDrivingWorld();

    this.road = new RoadGenerator(this.scene, route);
    this.traffic = new TrafficManager(this.scene, route, this.road);
    this.playerCar = buildCarMesh(car, colorHex, true);
    this.scene.add(this.playerCar.root);

    this.resetRunState();
    this.mode = 'driving';
    this.applySunLighting(this.settings.sunProgress);
    this.audio.setEnabled(this.settings.soundEnabled);
    this.audio.startEngine();
    if (this.settings.radioEnabled) this.audio.setRadio(true);
  }

  public restartDrive(): void {
    if (!this.carConfig || !this.route) return;
    this.startDrive(this.carConfig, this.carColor, this.route);
  }

  public setPaused(paused: boolean): void {
    if (this.mode !== 'driving' && this.mode !== 'paused') return;
    this.mode = paused ? 'paused' : 'driving';
    if (paused) {
      this.audio.stopEngine();
    } else {
      this.audio.startEngine();
    }
  }

  public setTouchInput(input: { throttle?: boolean; brake?: boolean; steer?: number }): void {
    if (input.throttle !== undefined) this.touchThrottle = input.throttle;
    if (input.brake !== undefined) this.touchBrake = input.brake;
    if (input.steer !== undefined) this.touchSteer = Math.max(-1, Math.min(1, input.steer));
  }

  public triggerAction(action: 'camera' | 'map' | 'flash' | 'horn' | 'hazards' | 'radio'): void {
    if (action === 'camera') {
      const order: CameraMode[] = ['chase', 'hood', 'far'];
      this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    } else if (action === 'map') {
      this.minimapVisible = !this.minimapVisible;
    } else if (action === 'flash') {
      this.highBeamFlash = true;
      setTimeout(() => {
        this.highBeamFlash = false;
      }, 220);
      this.traffic?.reactToPlayerSignal(this.playerS, this.playerLateral);
    } else if (action === 'horn') {
      this.audio.playHorn();
      this.traffic?.reactToPlayerSignal(this.playerS, this.playerLateral);
    } else if (action === 'hazards') {
      this.hazardsOn = !this.hazardsOn;
    } else if (action === 'radio') {
      const next = !this.audio.isRadioOn();
      this.audio.setRadio(next);
    }
  }

  private resetRunState(): void {
    this.playerS = 0;
    this.playerLateral = 0;
    this.speedMs = 14; // rolling start ~50 km/h
    this.lateralVel = 0;
    this.steerAngle = 0;
    this.bodyRoll = 0;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.nearMissCount = 0;
    this.crashReason = '';
    this.traffic?.reset(0);
  }

  private buildGarageWorld(): void {
    if (this.garagePlatform) this.scene.remove(this.garagePlatform);
    const platGeo = new THREE.CylinderGeometry(4.2, 4.6, 0.25, 48);
    const platMat = new THREE.MeshStandardMaterial({
      color: 0x16202c,
      metalness: 0.7,
      roughness: 0.25,
    });
    this.garagePlatform = new THREE.Mesh(platGeo, platMat);
    this.garagePlatform.position.y = 0;
    this.garagePlatform.receiveShadow = true;
    this.scene.add(this.garagePlatform);

    this.setGarageCar(this.carConfig, this.carColor);
  }

  private clearGarageWorld(): void {
    if (this.garagePlatform) {
      this.scene.remove(this.garagePlatform);
      this.garagePlatform = null;
    }
    if (this.playerCar) {
      this.scene.remove(this.playerCar.root);
      this.playerCar = null;
    }
  }

  private clearDrivingWorld(): void {
    if (this.road) {
      this.road.dispose();
      this.road = null;
    }
    if (this.traffic) {
      this.traffic.reset(-9999);
      this.traffic = null;
    }
    if (this.playerCar) {
      this.scene.remove(this.playerCar.root);
      this.playerCar = null;
    }
  }

  private readKeyboard(): { throttle: boolean; brake: boolean; handbrake: boolean; steer: number } {
    const k = this.keys;
    const throttle = k.has('ArrowUp') || k.has('KeyW') || k.has('KeyZ') || this.touchThrottle;
    const brake = k.has('ArrowDown') || k.has('KeyS') || this.touchBrake;
    const handbrake = k.has('Space');

    let steer = this.touchSteer;
    const left = k.has('ArrowLeft') || k.has('KeyA') || k.has('KeyQ');
    const right = k.has('ArrowRight') || k.has('KeyD');
    if (left) steer -= 1;
    if (right) steer += 1;
    steer = Math.max(-1, Math.min(1, steer));

    return { throttle, brake, handbrake, steer };
  }

  private loop = (): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.mode === 'garage') {
      this.updateGarage(dt);
    } else if (this.mode === 'driving') {
      this.updateDriving(dt);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private updateGarage(dt: number): void {
    this.garageAngle += dt * 0.32;
    const radius = 6.2;
    this.camera.position.set(
      Math.sin(this.garageAngle) * radius,
      2.35,
      Math.cos(this.garageAngle) * radius
    );
    this.camera.lookAt(0, 0.75, 0);
  }

  private updateDriving(dt: number): void {
    if (!this.road || !this.traffic || !this.playerCar) return;

    const input = this.readKeyboard();
    const stats = this.carConfig.stats;
    const maxSpeedMs = stats.topSpeedKmh / 3.6;

    // Longitudinal physics
    if (input.throttle) {
      const accelForce = 12.5 * stats.acceleration * (1 - 0.35 * (this.speedMs / maxSpeedMs));
      this.speedMs = Math.min(maxSpeedMs, this.speedMs + accelForce * dt);
    } else if (input.brake) {
      this.speedMs = Math.max(4, this.speedMs - 26 * stats.braking * dt);
    } else {
      // Natural coasting drag
      this.speedMs = Math.max(6, this.speedMs - 4.2 * dt);
    }

    if (input.handbrake) {
      this.speedMs = Math.max(4, this.speedMs - 16 * dt);
    }

    // Lateral steering physics
    const targetSteer = input.steer;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 10);
    const speedFactor = 0.45 + 0.55 * Math.min(1, this.speedMs / 28);
    const driftBoost = input.handbrake ? 1.35 : 1.0;
    const targetLatVel = this.steerAngle * 11.5 * stats.handling * speedFactor * driftBoost;
    this.lateralVel += (targetLatVel - this.lateralVel) * Math.min(1, dt * 9);

    this.playerS += this.speedMs * dt;
    this.playerLateral += this.lateralVel * dt;

    // Clamp to road guardrails
    const halfRoad = this.road.getRoadWidth() / 2 - 1.15;
    if (this.playerLateral < -halfRoad) {
      this.playerLateral = -halfRoad;
      this.lateralVel = 0;
      this.speedMs = Math.max(8, this.speedMs * 0.96);
    } else if (this.playerLateral > halfRoad) {
      this.playerLateral = halfRoad;
      this.lateralVel = 0;
      this.speedMs = Math.max(8, this.speedMs * 0.96);
    }

    // Position player car along road frame
    const f = this.road.getFrameAtS(this.playerS);
    this.playerCar.root.position.set(
      f.x + f.nx * this.playerLateral,
      0,
      f.z + f.nz * this.playerLateral
    );
    this.playerCar.root.rotation.y = f.yaw - this.steerAngle * 0.14;

    // Visual body roll & wheel spin
    const targetRoll = this.steerAngle * 0.055;
    this.bodyRoll += (targetRoll - this.bodyRoll) * Math.min(1, dt * 10);
    this.playerCar.bodyMesh.rotation.z = this.bodyRoll;

    for (const w of this.playerCar.wheels) {
      w.rotation.x -= (this.speedMs * dt) / 0.33;
    }
    for (const pivot of this.playerCar.frontWheelPivots) {
      pivot.rotation.y = -this.steerAngle * 0.38;
    }

    // Lights
    const isNight = this.settings.sunProgress >= 0.82;
    this.playerCar.headlightSpot.intensity = this.highBeamFlash ? 14 : isNight ? 6.5 : 0;
    for (const bl of this.playerCar.brakeLights) {
      (bl.material as THREE.MeshStandardMaterial).emissiveIntensity =
        input.brake || input.handbrake ? 2.8 : 0.5;
    }
    const blinkOn = Math.floor(performance.now() / 320) % 2 === 0;
    for (const hl of this.playerCar.hazardLights) {
      (hl.material as THREE.MeshStandardMaterial).emissiveIntensity =
        this.hazardsOn && blinkOn ? 2.5 : 0;
    }

    // Update road & traffic
    this.road.update(this.playerS, isNight);
    this.traffic.update(
      dt,
      this.playerS,
      this.playerLateral,
      this.speedMs,
      isNight,
      (kind) => {
        this.combo += 1;
        this.comboTimer = 3.2;
        this.nearMissCount += 1;
        const pts = 100 * this.combo;
        this.score += pts;
        this.audio.playNearMiss(this.combo);
        const label = kind === 'wedding' ? 'weddingConvoy' : 'nearMiss';
        this.callbacks.onNearMissEvent(this.combo, pts, label);
      },
      (reason) => {
        this.mode = 'gameover';
        this.crashReason = reason;
        this.audio.stopEngine();
        this.audio.playCrash();
        this.emitHud(true);
      }
    );

    // Distance & combo decay
    const speedKmh = this.speedMs * 3.6;
    this.score += (speedKmh * dt) * 0.25;
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.combo = 0;
    }

    // Audio RPM
    this.audio.updateEngineRpm(speedKmh, input.throttle);

    // Camera follow
    this.updateDrivingCamera(f, dt);

    // Throttled HUD & Minimap updates
    this.hudTimer += dt;
    if (this.hudTimer >= 0.06) {
      this.hudTimer = 0;
      this.emitHud(false);
      this.callbacks.onMinimapUpdate(
        this.playerLateral / halfRoad,
        this.playerS,
        this.traffic.getEntities(),
        this.road.getRoadWidth(),
        this.route.waypoints
      );
    }
  }

  private updateDrivingCamera(f: { x: number; z: number; tx: number; tz: number; nx: number; nz: number }, dt: number): void {
    if (!this.playerCar) return;
    const carPos = this.playerCar.root.position;
    let camDist = 7.4;
    let camHeight = 2.85;
    let lookAhead = 14;

    if (this.cameraMode === 'hood') {
      camDist = -0.35;
      camHeight = 1.42;
      lookAhead = 25;
    } else if (this.cameraMode === 'far') {
      camDist = 11.2;
      camHeight = 4.4;
      lookAhead = 18;
    }

    const desiredPos = new THREE.Vector3(
      carPos.x - f.tx * camDist,
      camHeight,
      carPos.z - f.tz * camDist
    );
    const lerpSpeed = this.cameraMode === 'hood' ? 1.0 : Math.min(1, dt * 10);
    this.camera.position.lerp(desiredPos, lerpSpeed);

    this.camera.lookAt(
      carPos.x + f.tx * lookAhead,
      this.cameraMode === 'hood' ? 1.25 : 1.1,
      carPos.z + f.tz * lookAhead
    );
  }

  private emitHud(gameOver: boolean): void {
    const distanceKm = this.playerS / 1000;
    const earnedDA = Math.floor(this.score * 0.15 + distanceKm * 80);
    this.callbacks.onHudUpdate({
      speedKmh: Math.round(this.speedMs * 3.6),
      score: Math.round(this.score),
      combo: this.combo,
      comboTimer: this.comboTimer / 3.2,
      distanceKm: Number(distanceKm.toFixed(2)),
      earnedDA,
      nearMissCount: this.nearMissCount,
      hazardsOn: this.hazardsOn,
      highBeamFlash: this.highBeamFlash,
      cameraMode: this.cameraMode,
      minimapVisible: this.minimapVisible,
      radioOn: this.audio.isRadioOn(),
      gameOver,
      crashReason: this.crashReason,
    });
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
    this.keys.add(e.code);

    if (this.mode !== 'driving' && this.mode !== 'paused') return;

    if (e.code === 'Escape') {
      this.callbacks.onPauseToggle();
    } else if (e.code === 'KeyR' && this.mode === 'driving') {
      this.restartDrive();
    } else if (this.mode === 'driving') {
      if (e.code === 'KeyC') this.triggerAction('camera');
      if (e.code === 'KeyM') this.triggerAction('map');
      if (e.code === 'KeyF') this.triggerAction('flash');
      if (e.code === 'KeyH') this.triggerAction('horn');
      if (e.code === 'KeyX') this.triggerAction('hazards');
      if (e.code === 'KeyN') this.triggerAction('radio');
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.audio.stopEngine();
    this.audio.setRadio(false);
    this.renderer.dispose();
  }
}
