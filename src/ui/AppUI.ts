import { GameEngine } from '../engine/GameEngine';
import { TrafficEntity } from '../engine/TrafficManager';
import { CAR_REGISTRY, getCarById } from '../registries/cars';
import {
  getAllRoutes,
  getRouteById,
  loadProgress,
  loadSettings,
  saveProgress,
  saveSettings,
} from '../services/storageService';
import { GameSettings, HudSnapshot, PlayerProgress } from '../types/game';
import { openGoogleMapsModal } from './GoogleMapsModal';
import { openSettingsModal } from './SettingsModal';
import { t } from './i18n';

export class AppUI {
  private root: HTMLElement;
  private engine: GameEngine;
  private settings: GameSettings;
  private progress: PlayerProgress;
  private screen: 'garage' | 'driving' | 'paused' | 'gameover' = 'garage';
  private minimapCtx: CanvasRenderingContext2D | null = null;

  constructor(root: HTMLElement, canvas: HTMLCanvasElement) {
    this.root = root;
    this.settings = loadSettings();
    this.progress = loadProgress();
    this.applyDocumentLang();

    this.engine = new GameEngine(canvas, this.settings, {
      onHudUpdate: (hud) => this.handleHudUpdate(hud),
      onNearMissEvent: (combo, points, labelKey) => this.showNearMissToast(combo, points, labelKey),
      onPauseToggle: () => this.togglePause(),
      onMinimapUpdate: (latNorm, playerS, entities, roadW) =>
        this.drawMinimap(latNorm, playerS, entities, roadW),
    });

    this.enterGarage();
  }

  private applyDocumentLang(): void {
    document.documentElement.lang = this.settings.language === 'ar' ? 'ar-DZ' : this.settings.language;
    document.documentElement.dir = this.settings.language === 'ar' ? 'rtl' : 'ltr';
  }

  private enterGarage(): void {
    this.screen = 'garage';
    const car = getCarById(this.progress.selectedCarId);
    const color = car.colors[this.progress.selectedColorIndex] ?? car.colors[0];
    const route = getRouteById(this.progress, this.progress.selectedRouteId);
    this.engine.enterGarage(car, color, route);
    this.render();
  }

  private startDrive(): void {
    const car = getCarById(this.progress.selectedCarId);
    if (!this.progress.unlockedCarIds.includes(car.id)) return;
    const color = car.colors[this.progress.selectedColorIndex] ?? car.colors[0];
    const route = getRouteById(this.progress, this.progress.selectedRouteId);
    this.screen = 'driving';
    this.render();
    this.engine.startDrive(car, color, route);
  }

  private togglePause(): void {
    if (this.screen === 'driving') {
      this.screen = 'paused';
      this.engine.setPaused(true);
      this.renderPauseOverlay();
    } else if (this.screen === 'paused') {
      this.screen = 'driving';
      this.engine.setPaused(false);
      this.root.querySelector('#pause-modal')?.remove();
    }
  }

  private render(): void {
    if (this.screen === 'garage') {
      this.renderGarage();
    } else {
      this.renderDrivingHud();
    }
  }

  private renderGarage(): void {
    const lang = this.settings.language;
    const car = getCarById(this.progress.selectedCarId);
    const isUnlocked = this.progress.unlockedCarIds.includes(car.id);
    const routes = getAllRoutes(this.progress);
    const selectedRouteId = this.progress.selectedRouteId;

    this.root.innerHTML = `
      <div class="top-bar interactive">
        <div class="glass-panel brand-pill">
          <div class="brand-logo">N11</div>
          <div>
            <div style="font-weight:900;font-size:1.05rem;">${t(lang, 'appTitle')}</div>
            <div style="font-size:0.72rem;color:var(--text-muted);">${t(lang, 'garage')}</div>
          </div>
        </div>

        <div class="stats-row">
          <div class="glass-panel stat-chip">
            💰 ${t(lang, 'purse')}: <span class="val">${this.progress.purseDA.toLocaleString()} DA</span>
          </div>
          <div class="glass-panel stat-chip">
            🏆 ${t(lang, 'bestScore')}: <span class="val">${this.progress.bestScore.toLocaleString()}</span>
          </div>
          <button class="btn glass-panel" id="btn-settings">⚙️ ${t(lang, 'settings')}</button>
        </div>
      </div>

      <div class="garage-main">
        <div class="glass-panel garage-left interactive">
          <div style="font-size:0.78rem;color:var(--text-muted);">${t(lang, 'selectCar')}</div>
          <div class="car-nav">
            <button class="btn" id="car-prev">‹</button>
            <div style="text-align:center;">
              <div style="font-weight:900;font-size:1.08rem;">${car.name[lang]}</div>
              <div style="font-size:0.76rem;color:var(--text-muted);">${car.subtitle[lang]}</div>
            </div>
            <button class="btn" id="car-next">›</button>
          </div>

          <div style="font-size:0.78rem;color:var(--text-muted);">${t(lang, 'selectColor')}</div>
          <div class="color-swatches">
            ${car.colors
              .map(
                (hex, i) =>
                  `<button class="swatch ${i === this.progress.selectedColorIndex ? 'active' : ''}" data-color-idx="${i}" style="background:${hex};"></button>`
              )
              .join('')}
          </div>

          <div class="stat-bars">
            <div class="stat-bar-row">
              <span>${t(lang, 'topSpeed')}</span>
              <div class="stat-track"><div class="stat-fill" style="width:${Math.min(100, (car.stats.topSpeedKmh / 320) * 100)}%"></div></div>
            </div>
            <div class="stat-bar-row">
              <span>${t(lang, 'accel')}</span>
              <div class="stat-track"><div class="stat-fill" style="width:${Math.min(100, car.stats.acceleration * 72)}%"></div></div>
            </div>
            <div class="stat-bar-row">
              <span>${t(lang, 'handling')}</span>
              <div class="stat-track"><div class="stat-fill" style="width:${Math.min(100, car.stats.handling * 80)}%"></div></div>
            </div>
            <div class="stat-bar-row">
              <span>${t(lang, 'braking')}</span>
              <div class="stat-track"><div class="stat-fill" style="width:${Math.min(100, car.stats.braking * 78)}%"></div></div>
            </div>
          </div>

          ${
            !isUnlocked
              ? `<button class="btn btn-primary" id="btn-unlock">🔓 ${t(lang, 'unlock')} (${car.price} DA)</button>`
              : `<div style="font-size:0.8rem;color:var(--success);font-weight:700;">✓ ${t(lang, 'unlocked')}</div>`
          }
        </div>

        <div class="glass-panel garage-right interactive">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-weight:800;font-size:0.95rem;">📍 ${t(lang, 'selectRoute')}</span>
          </div>
          <div class="route-list">
            ${routes
              .map(
                (r) => `
                <button class="route-card ${r.id === selectedRouteId ? 'active' : ''}" data-route-id="${r.id}">
                  <div class="route-card-title">${r.wilayaCode} · ${r.name[lang]}</div>
                  <div class="route-card-sub">${r.subtitle[lang]}</div>
                </button>`
              )
              .join('')}
          </div>
          <button class="btn" id="btn-gmaps-expand" style="border:1px dashed var(--accent);color:var(--accent);">
            🗺️ ${t(lang, 'expandGoogleMaps')}
          </button>
        </div>
      </div>

      <div class="garage-bottom interactive">
        <div class="glass-panel sun-slider-box">
          <span>☀️ ${t(lang, 'skyTime')}</span>
          <input id="sun-slider" type="range" min="0" max="1" step="0.01" value="${this.settings.sunProgress}" />
          <span id="sun-label" style="font-size:0.82rem;min-width:48px;">${this.getSunLabel()}</span>
        </div>

        <button class="btn btn-primary drive-cta" id="btn-drive" ${!isUnlocked ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''}>
          ▶ ${t(lang, 'drive')}
        </button>
      </div>
    `;

    // Bind Garage events
    this.root.querySelector('#btn-settings')?.addEventListener('click', () => {
      openSettingsModal(this.root, this.settings, (updated) => {
        this.settings = updated;
        saveSettings(updated);
        this.applyDocumentLang();
        this.engine.updateSettings(updated);
        this.render();
      });
    });

    this.root.querySelector('#btn-gmaps-expand')?.addEventListener('click', () => {
      openGoogleMapsModal(this.root, this.settings, (newRoute) => {
        this.progress.customRoutes.unshift(newRoute);
        this.progress.selectedRouteId = newRoute.id;
        saveProgress(this.progress);
        this.render();
      });
    });

    this.root.querySelector('#car-prev')?.addEventListener('click', () => this.cycleCar(-1));
    this.root.querySelector('#car-next')?.addEventListener('click', () => this.cycleCar(1));

    this.root.querySelectorAll('[data-color-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number((btn as HTMLElement).dataset.colorIdx);
        this.progress.selectedColorIndex = idx;
        saveProgress(this.progress);
        const currentCar = getCarById(this.progress.selectedCarId);
        this.engine.setGarageCar(currentCar, currentCar.colors[idx]);
        this.render();
      });
    });

    this.root.querySelector('#btn-unlock')?.addEventListener('click', () => {
      if (this.progress.purseDA >= car.price) {
        this.progress.purseDA -= car.price;
        this.progress.unlockedCarIds.push(car.id);
        saveProgress(this.progress);
        this.render();
      }
    });

    this.root.querySelectorAll('[data-route-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.progress.selectedRouteId = (btn as HTMLElement).dataset.routeId!;
        saveProgress(this.progress);
        this.render();
      });
    });

    const sunSlider = this.root.querySelector('#sun-slider') as HTMLInputElement;
    sunSlider?.addEventListener('input', () => {
      this.settings.sunProgress = Number(sunSlider.value);
      saveSettings(this.settings);
      this.engine.applySunLighting(this.settings.sunProgress);
      const lbl = this.root.querySelector('#sun-label');
      if (lbl) lbl.textContent = this.getSunLabel();
    });

    this.root.querySelector('#btn-drive')?.addEventListener('click', () => this.startDrive());
  }

  private getSunLabel(): string {
    const p = this.settings.sunProgress;
    const lang = this.settings.language;
    if (p < 0.18) return t(lang, 'dawn');
    if (p < 0.62) return t(lang, 'noon');
    if (p < 0.82) return t(lang, 'sunset');
    return t(lang, 'night');
  }

  private cycleCar(dir: number): void {
    const idx = CAR_REGISTRY.findIndex((c) => c.id === this.progress.selectedCarId);
    const nextIdx = (idx + dir + CAR_REGISTRY.length) % CAR_REGISTRY.length;
    const nextCar = CAR_REGISTRY[nextIdx];
    this.progress.selectedCarId = nextCar.id;
    this.progress.selectedColorIndex = 0;
    saveProgress(this.progress);
    this.engine.setGarageCar(nextCar, nextCar.colors[0]);
    this.render();
  }

  private renderDrivingHud(): void {
    const lang = this.settings.language;
    const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

    this.root.innerHTML = `
      <div class="hud-top">
        <div class="glass-panel hud-score-box">
          <div class="hud-metric">
            <label>${t(lang, 'score')}</label>
            <strong id="hud-score">0</strong>
          </div>
          <div class="hud-metric">
            <label>${t(lang, 'distance')}</label>
            <strong id="hud-dist">0.00 ${t(lang, 'km')}</strong>
          </div>
          <div class="hud-metric" id="hud-combo-box" style="display:none;">
            <label>${t(lang, 'combo')}</label>
            <strong id="hud-combo">x1</strong>
          </div>
        </div>

        <div class="hud-actions interactive">
          <button class="btn glass-panel" id="act-cam" title="C">📷</button>
          <button class="btn glass-panel" id="act-map" title="M">🗺️</button>
          <button class="btn glass-panel" id="act-flash" title="F">🔦</button>
          <button class="btn glass-panel" id="act-horn" title="H">📢</button>
          <button class="btn glass-panel" id="act-hazards" title="X">⚠️</button>
          <button class="btn glass-panel" id="act-radio" title="N">📻</button>
          <button class="btn glass-panel" id="act-pause" title="Esc">⏸️</button>
        </div>
      </div>

      <div class="hud-bottom">
        <div class="glass-panel speedometer">
          <span class="num" id="hud-speed">0</span>
          <span style="color:var(--text-muted);font-weight:700;">${t(lang, 'speed')}</span>
        </div>

        <canvas class="minimap-canvas" id="minimap-canvas" width="130" height="170"></canvas>
      </div>

      ${
        isTouch
          ? `
        <div class="touch-controls">
          <div class="touch-steer-zone" id="touch-steer-zone">
            ${
              this.settings.steeringMode === 'wheel'
                ? `<div class="steering-wheel" id="touch-wheel"></div>`
                : `<button class="pedal-btn" id="touch-left">◀</button>
                   <button class="pedal-btn" id="touch-right">▶</button>`
            }
          </div>
          <div class="touch-pedals">
            <button class="pedal-btn brake" id="touch-brake">${t(lang, 'brake')}</button>
            <button class="pedal-btn gas" id="touch-gas">${t(lang, 'gas')}</button>
          </div>
        </div>`
          : ''
      }
    `;

    const mm = this.root.querySelector('#minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = mm ? mm.getContext('2d') : null;

    this.root.querySelector('#act-cam')?.addEventListener('click', () => this.engine.triggerAction('camera'));
    this.root.querySelector('#act-map')?.addEventListener('click', () => this.engine.triggerAction('map'));
    this.root.querySelector('#act-flash')?.addEventListener('click', () => this.engine.triggerAction('flash'));
    this.root.querySelector('#act-horn')?.addEventListener('click', () => this.engine.triggerAction('horn'));
    this.root.querySelector('#act-hazards')?.addEventListener('click', () => this.engine.triggerAction('hazards'));
    this.root.querySelector('#act-radio')?.addEventListener('click', () => this.engine.triggerAction('radio'));
    this.root.querySelector('#act-pause')?.addEventListener('click', () => this.togglePause());

    if (isTouch) this.bindTouchControls();
  }

  private bindTouchControls(): void {
    const gas = this.root.querySelector('#touch-gas');
    const brake = this.root.querySelector('#touch-brake');

    gas?.addEventListener('pointerdown', () => this.engine.setTouchInput({ throttle: true }));
    gas?.addEventListener('pointerup', () => this.engine.setTouchInput({ throttle: false }));
    gas?.addEventListener('pointercancel', () => this.engine.setTouchInput({ throttle: false }));

    brake?.addEventListener('pointerdown', () => this.engine.setTouchInput({ brake: true }));
    brake?.addEventListener('pointerup', () => this.engine.setTouchInput({ brake: false }));
    brake?.addEventListener('pointercancel', () => this.engine.setTouchInput({ brake: false }));

    if (this.settings.steeringMode === 'wheel') {
      const wheel = this.root.querySelector('#touch-wheel') as HTMLElement;
      let startX = 0;
      wheel?.addEventListener('pointerdown', (e) => {
        startX = e.clientX;
        wheel.setPointerCapture(e.pointerId);
      });
      wheel?.addEventListener('pointermove', (e) => {
        if (e.buttons === 0 && e.pressure === 0) return;
        const delta = Math.max(-1, Math.min(1, (e.clientX - startX) / 55));
        wheel.style.transform = `rotate(${delta * 65}deg)`;
        this.engine.setTouchInput({ steer: delta });
      });
      const resetWheel = () => {
        wheel.style.transform = 'rotate(0deg)';
        this.engine.setTouchInput({ steer: 0 });
      };
      wheel?.addEventListener('pointerup', resetWheel);
      wheel?.addEventListener('pointercancel', resetWheel);
    } else {
      const left = this.root.querySelector('#touch-left');
      const right = this.root.querySelector('#touch-right');
      left?.addEventListener('pointerdown', () => this.engine.setTouchInput({ steer: -1 }));
      left?.addEventListener('pointerup', () => this.engine.setTouchInput({ steer: 0 }));
      right?.addEventListener('pointerdown', () => this.engine.setTouchInput({ steer: 1 }));
      right?.addEventListener('pointerup', () => this.engine.setTouchInput({ steer: 0 }));
    }
  }

  private handleHudUpdate(hud: HudSnapshot): void {
    const speedEl = this.root.querySelector('#hud-speed');
    const scoreEl = this.root.querySelector('#hud-score');
    const distEl = this.root.querySelector('#hud-dist');
    const comboBox = this.root.querySelector('#hud-combo-box') as HTMLElement;
    const comboEl = this.root.querySelector('#hud-combo');
    const mm = this.root.querySelector('#minimap-canvas') as HTMLElement;

    if (speedEl) speedEl.textContent = String(hud.speedKmh);
    if (scoreEl) scoreEl.textContent = hud.score.toLocaleString();
    if (distEl) distEl.textContent = `${hud.distanceKm.toFixed(2)} ${t(this.settings.language, 'km')}`;
    if (comboBox && comboEl) {
      comboBox.style.display = hud.combo > 0 ? 'flex' : 'none';
      comboEl.textContent = `x${hud.combo}`;
    }
    if (mm) {
      mm.style.display = hud.minimapVisible ? 'block' : 'none';
    }

    if (hud.gameOver && this.screen !== 'gameover') {
      this.screen = 'gameover';
      this.progress.purseDA += hud.earnedDA;
      if (hud.score > this.progress.bestScore) this.progress.bestScore = hud.score;
      if (hud.distanceKm > this.progress.bestDistanceKm) this.progress.bestDistanceKm = hud.distanceKm;
      saveProgress(this.progress);
      this.renderGameOverOverlay(hud);
    }
  }

  private showNearMissToast(combo: number, points: number, labelKey: string): void {
    const toast = document.createElement('div');
    toast.className = 'hud-toast';
    toast.textContent = `${t(this.settings.language, labelKey)} x${combo} +${points}`;
    this.root.appendChild(toast);
    setTimeout(() => toast.remove(), 700);
  }

  private drawMinimap(
    playerLateralNorm: number,
    playerS: number,
    entities: TrafficEntity[],
    roadWidth: number
  ): void {
    if (!this.minimapCtx) return;
    const ctx = this.minimapCtx;
    const w = 130;
    const h = 170;
    ctx.clearRect(0, 0, w, h);

    // Road lane background
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(20, 0, w - 40, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();

    const playerY = h - 32;
    const px = w / 2 + playerLateralNorm * ((w - 48) / 2);

    // Traffic & events ahead
    for (const e of entities) {
      const ds = e.s - playerS;
      if (ds < -20 || ds > 180) continue;
      const ey = playerY - (ds / 180) * (h - 40);
      const ex = w / 2 + (e.lateralOffset / (roadWidth / 2)) * ((w - 48) / 2);
      ctx.fillStyle =
        e.kind === 'roadblock' ? '#ef4444' : e.kind === 'wedding' ? '#f8fafc' : '#94a3b8';
      ctx.fillRect(ex - 4, ey - 6, 8, 12);
    }

    // Player dot
    ctx.fillStyle = '#e9b44c';
    ctx.fillRect(px - 5, playerY - 7, 10, 14);
  }

  private renderPauseOverlay(): void {
    const lang = this.settings.language;
    const modal = document.createElement('div');
    modal.id = 'pause-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <div class="glass-panel modal-card" style="width:360px;text-align:center;">
        <h2 style="margin:0;">⏸️ ${t(lang, 'pause')}</h2>
        <button class="btn btn-primary" id="p-resume">▶ ${t(lang, 'resume')}</button>
        <button class="btn" id="p-restart">🔄 ${t(lang, 'restart')}</button>
        <button class="btn" id="p-garage">🏠 ${t(lang, 'backToGarage')}</button>
      </div>
    `;
    this.root.appendChild(modal);

    modal.querySelector('#p-resume')?.addEventListener('click', () => this.togglePause());
    modal.querySelector('#p-restart')?.addEventListener('click', () => {
      modal.remove();
      this.screen = 'driving';
      this.engine.restartDrive();
    });
    modal.querySelector('#p-garage')?.addEventListener('click', () => {
      modal.remove();
      this.enterGarage();
    });
  }

  private renderGameOverOverlay(hud: HudSnapshot): void {
    const lang = this.settings.language;
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <div class="glass-panel modal-card" style="width:380px;text-align:center;">
        <h2 style="margin:0;color:var(--danger);">💥 ${t(lang, 'gameOver')}</h2>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:10px 0;">
          <div class="glass-panel" style="padding:10px;">
            <div style="font-size:0.75rem;color:var(--text-muted);">${t(lang, 'score')}</div>
            <div style="font-size:1.3rem;font-weight:800;color:var(--accent);">${hud.score.toLocaleString()}</div>
          </div>
          <div class="glass-panel" style="padding:10px;">
            <div style="font-size:0.75rem;color:var(--text-muted);">${t(lang, 'earned')}</div>
            <div style="font-size:1.3rem;font-weight:800;color:var(--success);">+${hud.earnedDA} DA</div>
          </div>
        </div>
        <button class="btn btn-primary" id="go-restart">🔄 ${t(lang, 'restart')}</button>
        <button class="btn" id="go-garage">🏠 ${t(lang, 'backToGarage')}</button>
      </div>
    `;
    this.root.appendChild(modal);

    modal.querySelector('#go-restart')?.addEventListener('click', () => {
      modal.remove();
      this.screen = 'driving';
      this.engine.restartDrive();
    });
    modal.querySelector('#go-garage')?.addEventListener('click', () => {
      modal.remove();
      this.enterGarage();
    });
  }
}
