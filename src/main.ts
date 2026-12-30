import './styles/main.css';
import { AppUI } from './ui/AppUI';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

if (canvas && uiRoot) {
  new AppUI(uiRoot, canvas);
}
