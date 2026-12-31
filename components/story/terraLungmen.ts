import { at, rain, ripples, scene } from './terraMotifs';

// The launch and neon signs belong to the model. Let its wake pick up
// the colors of the harbor, even if the quay rotates with the camera.
export const city = scene('lungmen', [
  rain(0, -5, 51),
  at('wake', ripples(0, 0, 10, '#9fe6ff')),
], [-31, -40, 70, 77]);
