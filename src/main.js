import { Engine } from './Engine.js';
import './style.css';

const loading = document.getElementById('loading');
try {
  const engine = new Engine(document.getElementById('scene'));
  window.nightRun = engine;
} catch (error) {
  console.error('Night Run could not initialize the WebGL game engine.', error);
  loading.classList.remove('hidden');
  loading.innerHTML = '<span class="load-error">WEBGL REQUIRED</span><span>ENABLE WEBGL AND RELOAD TO RIDE</span>';
}
