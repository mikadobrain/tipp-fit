import { render } from 'preact';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './ui/styles.css';
import './ui/theme/index.css';
import './ui/features.css';
import { bootstrap } from './bootstrap';
import { App } from './ui/App';

const { app, keyInput } = bootstrap();
const root = document.getElementById('app');
if (root) render(<App app={app} keyInput={keyInput} />, root);
void app.init();
