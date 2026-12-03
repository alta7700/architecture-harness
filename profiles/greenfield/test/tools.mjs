import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const directory =
  process.env.HARNESS_GREENFIELD_TOOLS ?? fileURLToPath(new URL('../toolchain/', import.meta.url));
export const toolPath = (name) => join(directory, name + '.mjs');
export const loadTool = (name) => import(pathToFileURL(toolPath(name)));
