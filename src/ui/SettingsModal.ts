import { GameSettings, KeyboardLayout, Language, SteeringMode } from '../types/game';
import { t } from './i18n';

export function openSettingsModal(
  container: HTMLElement,
  settings: GameSettings,
  onSave: (updated: GameSettings) => void
): void {
  const lang = settings.language;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  backdrop.innerHTML = `
    <div class="glass-panel modal-card">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <h3 style="margin:0;">⚙️ ${t(lang, 'settings')}</h3>
        <button class="btn" id="set-close">✕</button>
      </div>

      <div class="form-grid">
        <div class="form-field">
          <label>${t(lang, 'language')}</label>
          <select id="set-lang">
            <option value="ar" ${settings.language === 'ar' ? 'selected' : ''}>العربية (الجزائر)</option>
            <option value="fr" ${settings.language === 'fr' ? 'selected' : ''}>Français</option>
            <option value="en" ${settings.language === 'en' ? 'selected' : ''}>English</option>
          </select>
        </div>

        <div class="form-field">
          <label>${t(lang, 'steeringMode')}</label>
          <select id="set-steer">
            <option value="wheel" ${settings.steeringMode === 'wheel' ? 'selected' : ''}>${t(lang, 'wheel')}</option>
            <option value="arrows" ${settings.steeringMode === 'arrows' ? 'selected' : ''}>${t(lang, 'arrows')}</option>
          </select>
        </div>

        <div class="form-field">
          <label>${t(lang, 'keyboardLayout')}</label>
          <select id="set-kb">
            <option value="azerty" ${settings.keyboardLayout === 'azerty' ? 'selected' : ''}>AZERTY (ZQSD / الأسهم)</option>
            <option value="qwerty" ${settings.keyboardLayout === 'qwerty' ? 'selected' : ''}>QWERTY (WASD / Arrows)</option>
          </select>
        </div>

        <div class="form-field">
          <label>${t(lang, 'sound')}</label>
          <select id="set-sound">
            <option value="1" ${settings.soundEnabled ? 'selected' : ''}>${t(lang, 'on')}</option>
            <option value="0" ${!settings.soundEnabled ? 'selected' : ''}>${t(lang, 'off')}</option>
          </select>
        </div>
      </div>

      <div class="form-field">
        <label>${t(lang, 'gmapsApiKey')}</label>
        <input id="set-gmaps" type="password" value="${settings.googleMapsApiKey}" placeholder="AIzaSy..." />
      </div>

      <div style="font-size:0.78rem;color:var(--text-muted);line-height:1.5;">
        ${t(lang, 'hintsPc')}
      </div>

      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button class="btn" id="set-cancel">${t(lang, 'close')}</button>
        <button class="btn btn-primary" id="set-save">${t(lang, 'save')}</button>
      </div>
    </div>
  `;

  container.appendChild(backdrop);

  const close = () => backdrop.remove();
  backdrop.querySelector('#set-close')?.addEventListener('click', close);
  backdrop.querySelector('#set-cancel')?.addEventListener('click', close);

  backdrop.querySelector('#set-save')?.addEventListener('click', () => {
    const updated: GameSettings = {
      ...settings,
      language: (backdrop.querySelector('#set-lang') as HTMLSelectElement).value as Language,
      steeringMode: (backdrop.querySelector('#set-steer') as HTMLSelectElement).value as SteeringMode,
      keyboardLayout: (backdrop.querySelector('#set-kb') as HTMLSelectElement).value as KeyboardLayout,
      soundEnabled: (backdrop.querySelector('#set-sound') as HTMLSelectElement).value === '1',
      googleMapsApiKey: (backdrop.querySelector('#set-gmaps') as HTMLInputElement).value.trim(),
    };
    close();
    onSave(updated);
  });
}
