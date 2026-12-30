import { BIOME_REGISTRY } from '../registries/biomes';
import { WILAYA_REGISTRY, getWilayaByCode } from '../registries/wilayas';
import {
  createRouteFromGoogleMaps,
  createWilayaPresetOrPolylineRoute,
  loadGoogleMapsApi,
} from '../services/googleMapsService';
import { BiomeId, GameSettings, RouteConfig } from '../types/game';
import { t } from './i18n';

export function openGoogleMapsModal(
  container: HTMLElement,
  settings: GameSettings,
  onRouteCreated: (route: RouteConfig) => void
): void {
  const lang = settings.language;
  const apiKey = settings.googleMapsApiKey || (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || '';

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const wilayaOptions = WILAYA_REGISTRY.map(
    (w) => `<option value="${w.code}">${w.code} · ${w.name[lang]}</option>`
  ).join('');

  const biomeOptions = Object.values(BIOME_REGISTRY)
    .map((b) => `<option value="${b.id}">${b.name[lang]}</option>`)
    .join('');

  backdrop.innerHTML = `
    <div class="glass-panel modal-card">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <h3 style="margin:0;">🗺️ ${t(lang, 'expandGoogleMaps')}</h3>
        <button class="btn" id="gm-close">✕</button>
      </div>

      <div class="form-grid">
        <div class="form-field">
          <label>${t(lang, 'wilaya')}</label>
          <select id="gm-wilaya">${wilayaOptions}</select>
        </div>
        <div class="form-field">
          <label>${t(lang, 'biome')}</label>
          <select id="gm-biome">${biomeOptions}</select>
        </div>
        <div class="form-field">
          <label>${t(lang, 'routeName')}</label>
          <input id="gm-name" type="text" placeholder="Ex: Corniche Jijel" />
        </div>
        <div class="form-field">
          <label>${t(lang, 'lanes')}</label>
          <select id="gm-lanes">
            <option value="2">2</option>
            <option value="3">3</option>
            <option value="4" selected>4</option>
            <option value="5">5</option>
          </select>
        </div>
      </div>

      <div class="gmaps-preview" id="gm-map-box">
        ${apiKey ? 'Loading Google Maps...' : '💡 أضف مفتاح Google Maps API في الإعدادات لاختيار المسار مباشرة على الخريطة، أو أنشئ طريق الولاية فوراً أدناه.'}
      </div>

      <div class="form-grid">
        <div class="form-field">
          <label>${t(lang, 'origin')}</label>
          <input id="gm-origin" type="text" placeholder="Ex: 36.7538, 3.0588 or Place" />
        </div>
        <div class="form-field">
          <label>${t(lang, 'destination')}</label>
          <input id="gm-dest" type="text" placeholder="Ex: 36.7664, 3.4772 or Place" />
        </div>
      </div>

      <div class="form-field">
        <label>${t(lang, 'encodedPolyline')}</label>
        <input id="gm-poly" type="text" placeholder="Optional: _p~iF~ps|U_ulLnnqC..." />
      </div>

      <div id="gm-error" style="color:#ef4444;font-size:0.85rem;display:none;"></div>

      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button class="btn" id="gm-cancel">${t(lang, 'close')}</button>
        <button class="btn btn-primary" id="gm-submit">🚗 ${t(lang, 'generateRoute')}</button>
      </div>
    </div>
  `;

  container.appendChild(backdrop);

  const wilayaSel = backdrop.querySelector('#gm-wilaya') as HTMLSelectElement;
  const biomeSel = backdrop.querySelector('#gm-biome') as HTMLSelectElement;
  const nameInput = backdrop.querySelector('#gm-name') as HTMLInputElement;
  const lanesSel = backdrop.querySelector('#gm-lanes') as HTMLSelectElement;
  const originInput = backdrop.querySelector('#gm-origin') as HTMLInputElement;
  const destInput = backdrop.querySelector('#gm-dest') as HTMLInputElement;
  const polyInput = backdrop.querySelector('#gm-poly') as HTMLInputElement;
  const mapBox = backdrop.querySelector('#gm-map-box') as HTMLDivElement;
  const errBox = backdrop.querySelector('#gm-error') as HTMLDivElement;
  const submitBtn = backdrop.querySelector('#gm-submit') as HTMLButtonElement;

  wilayaSel.value = '06'; // Default to Bejaia as an exciting expansion example
  biomeSel.value = getWilayaByCode('06').defaultBiome;

  let gmap: any = null;
  let clickCount = 0;

  if (apiKey) {
    loadGoogleMapsApi(apiKey)
      .then((maps) => {
        const w = getWilayaByCode(wilayaSel.value);
        gmap = new maps.Map(mapBox, {
          center: w.center,
          zoom: 11,
          disableDefaultUI: true,
          zoomControl: true,
        });
        gmap.addListener('click', (ev: any) => {
          const latLngStr = `${ev.latLng.lat().toFixed(5)}, ${ev.latLng.lng().toFixed(5)}`;
          if (clickCount % 2 === 0) {
            originInput.value = latLngStr;
          } else {
            destInput.value = latLngStr;
          }
          clickCount++;
        });
      })
      .catch(() => {
        mapBox.textContent = '⚠️ تعذر تحميل خرائط جوجل. تحقق من مفتاح API أو أنشئ مسار الولاية مباشرة.';
      });
  }

  wilayaSel.addEventListener('change', () => {
    const w = getWilayaByCode(wilayaSel.value);
    biomeSel.value = w.defaultBiome;
    if (gmap) {
      gmap.panTo(w.center);
    }
  });

  const close = () => backdrop.remove();
  backdrop.querySelector('#gm-close')?.addEventListener('click', close);
  backdrop.querySelector('#gm-cancel')?.addEventListener('click', close);

  submitBtn.addEventListener('click', async () => {
    errBox.style.display = 'none';
    const wilayaCode = wilayaSel.value;
    const biome = biomeSel.value as BiomeId;
    const lanes = Number(lanesSel.value) || 4;
    const routeName = nameInput.value.trim();

    if (apiKey && originInput.value.trim() && destInput.value.trim()) {
      submitBtn.disabled = true;
      try {
        const route = await createRouteFromGoogleMaps({
          apiKey,
          origin: originInput.value.trim(),
          destination: destInput.value.trim(),
          wilayaCode,
          routeName,
          biome,
          lanes,
        });
        close();
        onRouteCreated(route);
        return;
      } catch (err: any) {
        errBox.textContent = `Google Maps Error: ${err?.message || err}`;
        errBox.style.display = 'block';
        submitBtn.disabled = false;
        return;
      }
    }

    const route = createWilayaPresetOrPolylineRoute({
      wilayaCode,
      routeName,
      biome,
      lanes,
      encodedPolyline: polyInput.value,
    });
    close();
    onRouteCreated(route);
  });
}
