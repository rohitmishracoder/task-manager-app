import { createApp } from './app.js';
import { createGenerator } from './generators/index.js';
import { Store } from './store.js';

const store = new Store(process.env.DATA_FILE || 'data/db.json');
const generator = createGenerator();
const port = Number(process.env.PORT) || 3000;

createApp({ store, generator }).listen(port, () => {
  console.log(`EDMO 360 Campaign Planner on http://localhost:${port} (text generator: ${generator.name})`);
});
