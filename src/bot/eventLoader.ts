import * as fs from 'fs';
import * as path from 'path';
import client from './client';

export function loadEvents(): void {
  const eventsPath = path.join(__dirname, '..', 'events');
  const eventFiles = fs.readdirSync(eventsPath).filter((f) => f.endsWith('.ts') || f.endsWith('.js'));

  for (const file of eventFiles) {
    const filePath = path.join(eventsPath, file);
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const event = require(filePath);
    const mod = event.default ?? event;

    if (mod.once) {
      client.once(mod.name, (...args: any[]) => mod.execute(...args));
    } else {
      client.on(mod.name, (...args: any[]) => mod.execute(...args));
    }

    console.log(`[events] Loaded: ${mod.name}`);
  }
}
