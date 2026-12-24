import { createGLEngine } from './gl-engine.js';

export function createPosterRenderer(canvas) {
  return createGLEngine(canvas);
}
