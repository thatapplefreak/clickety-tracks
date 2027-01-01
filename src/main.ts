import './style.css';
import { startApp } from './editor/app';

const root = document.querySelector<HTMLDivElement>('#app');
if (!root) {
  throw new Error('Missing #app root');
}
void startApp(root);
