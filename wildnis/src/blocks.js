// Blocktypen. t = Texturen [oben, seite, unten]
export const AIR = 0;
const defs = [
  ['air', 'Luft', {}],
  ['grass', 'Grasboden', { t: ['grassTop', 'grassSide', 'dirt'], hard: 0.6, drop: 'dirt' }],
  ['dirt', 'Erde', { t: ['dirt'], hard: 0.5 }],
  ['stone', 'Stein', { t: ['stone'], hard: 3, tool: 'pickaxe', drop: 'rock' }],
  ['sand', 'Sand', { t: ['sand'], hard: 0.5 }],
  ['log', 'Eichenstamm', { t: ['logTop', 'bark', 'logTop'], hard: 2, tool: 'axe' }],
  ['leaves', 'Laub', { t: ['leaves'], hard: 0.25, cutout: true }],
  ['pine', 'Nadeln', { t: ['pine'], hard: 0.25, cutout: true }],
  ['water', 'Wasser', { t: ['water'], liquid: true }],
  ['snow', 'Schneeboden', { t: ['snow', 'snowSide', 'dirt'], hard: 0.6, drop: 'dirt' }],
  ['coalore', 'Kohleader', { t: ['coalore'], hard: 3.5, tool: 'pickaxe', drop: 'coal' }],
  ['ironore', 'Eisenader', { t: ['ironore'], hard: 5, tool: 'pickaxe', drop: 'iron' }],
  ['planks', 'Bretter', { t: ['planks'], hard: 1.5, tool: 'axe' }],
  ['bush', 'Beerenstrauch', { t: ['bush'], cross: true, hard: 0.15, drop: 'berry' }],
  ['tallgrass', 'Hohes Gras', { t: ['tallgrass'], cross: true, hard: 0.05, drop: 'fiber', replace: true }],
  ['flower', 'Blume', { t: ['flower'], cross: true, hard: 0.05, drop: 'fiber', replace: true }],
  ['torch', 'Fackel', { t: ['torch'], cross: true, hard: 0.05, light: 1 }],
  ['campfire', 'Lagerfeuer', { t: ['fire'], cross: true, hard: 0.8, light: 1.8 }],
  ['cobble', 'Bruchsteinmauer', { t: ['cobble'], hard: 2.5, tool: 'pickaxe' }],
  ['bedrock', 'Grundgestein', { t: ['bedrock'], hard: Infinity }],
];
export const BLOCKS = defs.map(([key, name, o], id) => ({ id, key, name, ...o }));
export const B = Object.fromEntries(BLOCKS.map(b => [b.key, b.id]));
export const isSolid = id => id !== AIR && !BLOCKS[id].cross && !BLOCKS[id].liquid;
export const isOpaque = id => isSolid(id) && !BLOCKS[id].cutout;
