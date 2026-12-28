import * as THREE from 'three';
import { getFactionIconPath } from '@/lib/operators/classBranchIcons';
import { workshop, deskProps } from './Bridge';
import { horizon } from './BridgeHorizon';

type Shop = ReturnType<typeof workshop>;
const ink = 0x121923,
  stone = 0x778493,
  cloud = 0xb4bdc2,
  gunmetal = 0x364150,
  pale = 0xe5e2d3;
const aqua = 0x6cfaff,
  warm = 0xffb76c;

export function buildWideLobby(scene: THREE.Scene, contentUrl: (src: string) => string) {
  const kit = workshop(scene);
  const { group, box, light, glow } = kit;
  const atrium = new THREE.Scene();
  atrium.rotation.y = 0.495;
  atrium.position.y = -1.26;
  atrium.rotation.x = -0.075;
  const tick = horizon(atrium);
  scene.add(atrium);
  distantTowers(scene, kit);

  // Keep both edges of the wall at the same depth as the front-facing glass.
  const wall = group(scene, [0.12, 0, -4.16]);
  const main = group(wall, [0, 2.285, 0]);
  const width = 5.55,
    h = 1.95;
  main.scale.set(width, h, 1);
  box(wall, ink, [0, 2.285, -0.083], [width + 0.074, h + 0.074, 0.142]);
  box(wall, stone, [0, 2.285, -0.038], [width + 0.06, h + 0.06, 0.058]);
  box(wall, 0x050813, [0, 2.285, -0.014], [width + 0.046, h + 0.046, 0.025]);
  const screens = { main, ...reception(scene, kit) };
  const w = width + 0.3;
  box(wall, stone, [0, 1.91, -0.34], [w, 3.82, 0.37]);
  box(wall, ink, [0, 2.215, -0.149], [w - 0.103, 2.171, 0.04]);
  box(wall, gunmetal, [0, 3.527, -0.13], [w, 0.5, 0.09]);
  box(wall, ink, [0, 0.124, -0.074], [w, 0.245, 0.26]);
  light(wall, aqua, [0, 0.14, 0.063], [w - 0.12, 0.018, 0.008]);
  glow(wall, aqua, [0, 0.14, 0.074], [w - 0.12, 0.21, 1]);
  for (const side of [-1, 1]) {
    box(wall, ink, [(w / 2 - 0.043) * side, 1.89, -0.071], [0.094, 3.78, 0.19]);
    box(wall, stone, [(w / 2 - 0.043) * side, 1.89, 0.023], [0.079, 3.78, 0.02]);
  }
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 1.747;
    box(wall, gunmetal, [x, 1.182, 0.014], [1.701, 0.107, 0.042]);
    for (let i = 0; i < 6; i++) box(wall, ink, [x - 0.739 + i * 0.046, 1.182, 0.037], [0.026, 0.048, 0.014], [0, 0, -0.23]);
    light(wall, aqua, [x + 0.63, 1.182, 0.04], [0.219, 0.011, 0.011]);
    glow(wall, aqua, [x + 0.63, 1.182, 0.048], [0.423, 0.09, 1]);
  }
  shell(scene, kit, wall, w, contentUrl(getFactionIconPath('Rhodes Island')!));
  deskProps(scene, kit, { mug: [-0.183, 0.052, -2.036] });
  kettle(scene, kit);
  scene.add(new THREE.HemisphereLight(0xcde6ff, 0xdcc6b8, 1.4));
  const sun = new THREE.DirectionalLight(0xffb069, 4.7);
  sun.position.set(-7, 5, -4);
  sun.target.position.set(0, 1, -3.4);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.15, far: 17 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.004;
  sun.shadow.bias = -0.00015;
  floorLight(scene);
  const front = new THREE.PointLight(0x77d9ff, 2.91, 3.6);
  front.position.set(0.54, 2.2, -1.18);
  const reflected = new THREE.PointLight(0xffb16b, 7, 4.8);
  reflected.position.set(-2.2, 2.7, -2);
  scene.add(front, reflected);
  plants(scene, kit);
  fixtures(scene, kit);
  const bounce = new THREE.DirectionalLight(0xabcfff, 1.1);
  bounce.position.set(-2, 4, 3);
  scene.add(sun, sun.target, bounce);
  kit.finish();
  return { screens, tick };
}

function reception(scene: THREE.Scene, { group, bevel, box, light, glow }: Shop) {
  const desk = group(scene, [0, 0, -1.824]);
  bevel(desk, gunmetal, [0, 0.52, -0.232], [1.86, 1.04, 0.42]);
  bevel(desk, cloud, [0, 1.014, -0.245], [1.88, 0.06, 0.529]);
  bevel(desk, gunmetal, [0, 1.044, -0.245], [1.9, 0.016, 0.54]);
  box(desk, gunmetal, [0.562, 0.521, 0.294], [0.896, 1.04, 0.678]);
  bevel(desk, cloud, [0.562, 1.014, 0.329], [0.906, 0.06, 0.662]);
  bevel(desk, gunmetal, [0.562, 1.044, 0.346], [0.925, 0.016, 0.652]);
  for (const x of [-0.876, 0.077, 0.524]) {
    const z = x > 0.2 ? 0.664 : 0.029;
    light(desk, aqua, [x, 0.99, z], [x > 0.2 ? 0.67 : 0.039, 0.009, 0.006]);
    glow(desk, aqua, [x, 0.99, z + 0.005], [x > 0.2 ? 0.8 : 0.13, 0.056, 1]);
  }
  box(desk, ink, [-0.38, 0.936, -0.014], [0.89, 0.225, 0.024]);
  box(desk, ink, [-0.38, 0.803, -0.014], [0.916, 0.035, 0.035]);
  light(desk, aqua, [-0.38, 0.803, 0.005], [0.8, 0.005, 0.004]);
  glow(desk, aqua, [-0.38, 0.803, 0.011], [0.84, 0.049, 1]);
  for (const x of [-0.867, 0.098]) {
    box(desk, ink, [x, 0.44, -0.019], [0.042, 0.914, 0.051]);
    light(desk, warm, [x, 0.881, 0.01], [0.016, 0.076, 0.007]);
  }
  for (let i = 0; i < 12; i++) {
    box(desk, ink, [0.198 + i * 0.059, 0.831, 0.635], [0.029, 0.176, 0.012], [0, 0, -0.15]);
  }
  const farming = group(desk, [-0.38, 0.936, 0]);
  farming.scale.set(0.85, 0.194, 1);
  // Keep both sides of the laptop toolbar level within the perspective projection.
  const laptop = group(scene, [0.524, 0, -1.659], -0.075);
  const lid = group(laptop, [0, 1.267, 0]);
  lid.rotation.x = -0.12;
  bevel(lid, stone, [0, 0, -0.014], [0.801, 0.416, 0.022]);
  box(lid, ink, [0, 0, -0.005], [0.79, 0.402, 0.009]);
  const community = group(lid, [0, 0, 0]);
  community.scale.set(0.754, 0.368, 1);
  bevel(laptop, gunmetal, [0, 1.064, 0.201], [0.817, 0.024, 0.396]);
  box(laptop, ink, [0, 1.077, 0.179], [0.775, 0.004, 0.198]);
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 15; col++) {
      if (row === 4 && col > 3 && col < 10) continue;
      const space = row === 4 && col === 3;
      box(laptop, stone, [((space ? 6 : col) - 7) * 0.051, 1.081, 0.106 + row * 0.036], [space ? 0.351 : 0.045, 0.008, 0.031]);
    }
  }
  box(laptop, stone, [0, 1.077, 0.33], [0.212, 0.003, 0.1]);
  light(laptop, aqua, [0, 1.064, 0.4], [0.12, 0.003, 0.002]);
  glow(laptop, aqua, [0, 1.064, 0.402], [0.24, 0.02, 1]);
  return { community, farming };
}

// Raised wayfinding signs, each fitted to a physical aluminium fascia.
function lettering(
  parent: THREE.Object3D,
  text: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  color = '#ffe3ae',
) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((112 * w) / h);
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 92px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, 60, canvas.width);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map, toneMapped: false, transparent: true }),
  );
  sign.position.set(x, y, z);
  parent.add(sign);
}

function shell(scene: THREE.Scene, { group, box, light, glow, bevel }: Shop, wall: THREE.Group, w: number, emblemUrl: string) {
  // Dark grout and brushed stone tiles follow the seam of the event wall.
  const floor = group(scene, [0, 0, -3], wall.rotation.y);
  box(floor, ink, [0, -0.09, 0], [23, 0.12, 24]);
  for (let i = -8; i <= 8; i++) {
    for (let j = -8; j <= 8; j++) {
      box(floor, (i + j) % 2 === 0 ? 0x536174 : 0x4e5969, [i, -0.034, j], [0.992, 0.067, 0.992]);
    }
  }
  box(scene, ink, [0, 4.8, -1.319], [17, 0.26, 7.32]);
  box(scene, ink, [1.7, 4.35, -6.69], [9.88, 0.77, 0.36]);
  const window = group(scene, [-3.726, 0, -0.966], 1.195);
  box(window, gunmetal, [0, 0.41, 0], [6, 0.82, 0.2]);
  box(window, ink, [0, 0.845, 0], [6, 0.09, 0.26]);
  for (const y of [1.06, 1.17, 3.74]) box(window, ink, [0, y, 0.05], [6, 0.06, 0.12]);
  for (const x of [-2.54, 0.251, 1.64, 2.935]) {
    bevel(window, ink, [x, 2.31, 0], [0.21, 4.62, 0.34]);
    box(window, stone, [x, 2.31, 0.174], [0.135, 4.62, 0.031]);
    for (const y of [1.31, 3.38]) {
      box(window, gunmetal, [x, y, 0.196], [0.201, 0.49, 0.092]);
      light(window, warm, [x, y, 0.25], [0.033, 0.32, 0.02]);
      glow(window, warm, [x, y, 0.271], [0.26, 0.73, 1]);
    }
  }
  for (let i = 0; i < 4; i++) {
    const z = -4.73 + i * 1.02;
    box(scene, gunmetal, [0, 4.38, z], [16, 0.52, 0.28]);
    light(scene, pale, [0, 4.118, z], [14, 0.023, 0.052]);
    glow(scene, warm, [0, 4.11, z], [11, 0.16, 1], [-Math.PI / 2, 0, 0]);
  }
  // Tie the display fascia to the concrete base.
  box(wall, ink, [0, 4.23, -0.2], [w, 0.89, 0.4]);
  const n = 8;
  const span = (w - 0.16) / n;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) * 0.5) * span;
    bevel(wall, gunmetal, [x, 0.58, -0.113], [span - 0.014, 0.63, 0.14]);
    box(wall, ink, [x, 0.49, -0.035], [span - 0.14, 0.25, 0.027]);
    for (let j = 0; j < 7; j++) box(wall, gunmetal, [x, 0.383 + j * 0.034, -0.017], [span - 0.185, 0.019, 0.013]);
    for (const sign of [-1, 1]) box(wall, stone, [x + sign * (span / 2 - 0.05), 0.818, -0.031], [0.023, 0.025, 0.014]);
  }
  bevel(wall, ink, [0, 0.97, -0.029], [w - 0.14, 0.14, 0.24]);
  box(wall, gunmetal, [0, 0.979, 0.09], [w - 0.206, 0.1, 0.041]);
  light(wall, warm, [0, 0.942, 0.116], [w - 0.47, 0.011, 0.01]);
  glow(wall, warm, [0, 0.94, 0.126], [w - 0.47, 0.19, 1]);
  bevel(wall, ink, [0, 3.82, 0.014], [w, 0.109, 0.236]);
  for (const sign of [-1, 1]) {
    const x = sign * (w / 2 - 0.043);
    for (const y of [0.44, 2.32, 3.56]) {
      box(wall, gunmetal, [x, y, 0.039], [0.133, 0.37, 0.052]);
      light(wall, aqua, [x, y, 0.068], [0.019, 0.249, 0.009]);
      glow(wall, aqua, [x, y, 0.076], [0.132, 0.53, 1]);
    }
  }
  const logo = new THREE.TextureLoader().load(emblemUrl);
  logo.colorSpace = THREE.SRGBColorSpace;
  const emblem = new THREE.Mesh(
    new THREE.PlaneGeometry(0.395, 0.395),
    new THREE.MeshBasicMaterial({ map: logo, transparent: true, toneMapped: false }),
  );
  emblem.position.set(-2.493, 3.485, 0.049);
  wall.add(emblem);
  bevel(wall, ink, [-1.196, 3.486, -0.024], [2.035, 0.299, 0.114]);
  lettering(wall, 'R H O D E S   I S L A N D', -1.196, 3.486, 0.039, 1.886, 0.225);
  bevel(wall, ink, [1.976, 3.484, -0.016], [1.606, 0.264, 0.124]);
  lettering(wall, '01   /   L O B B Y', 1.794, 3.484, 0.052, 1.066, 0.174, '#c1f5ff');
  for (let i = 0; i < 4; i++) light(wall, warm, [2.415 + i * 0.083, 3.487, 0.053], [0.039, 0.155, 0.012], [0, 0, -0.39]);
  for (let i = 0; i < 12; i++) box(wall, ink, [0.104 + i * 0.073, 3.489, -0.044], [0.028, 0.16, 0.091], [0, 0, -0.32]);

  // A recessed airlock at the end of the concourse.
  const door = group(scene, [4.12, 0, -4.42], -0.28);
  box(door, gunmetal, [0, 2.42, -0.27], [2.37, 4.84, 0.37]);
  box(door, ink, [0, 1.59, -0.064], [1.88, 3.18, 0.16]);
  for (const s of [-1, 1]) {
    box(door, stone, [s * 0.371, 1.43, 0.014], [0.728, 2.86, 0.057]);
    bevel(door, gunmetal, [s * 0.371, 1.73, 0.048], [0.612, 1.96, 0.035]);
    box(door, ink, [s * 0.371, 2.011, 0.072], [0.367, 0.86, 0.035]);
    box(door, 0x326077, [s * 0.371, 2.014, 0.092], [0.292, 0.781, 0.01]);
    light(door, aqua, [s * 0.82, 1.353, 0.04], [0.027, 2.33, 0.034]);
    glow(door, aqua, [s * 0.82, 1.353, 0.064], [0.295, 2.8, 1]);
  }
  lettering(door, 'A  /  02', -0.31, 3.427, 0.062, 0.575, 0.264);
  light(door, warm, [0, 2.974, 0.053], [1.27, 0.048, 0.01]);
  glow(door, warm, [0, 2.974, 0.074], [1.73, 0.42, 1]);
  box(scene, ink, [5.48, 2.42, -1.6], [0.334, 4.84, 9]);
  for (let i = 0; i < 5; i++) {
    const bay = group(scene, [5.298, 0, -3.496 + i * 1.098], -Math.PI / 2);
    bevel(bay, gunmetal, [0, 2.15, 0.01], [1.061, 4.274, 0.143]);
    box(bay, ink, [0, 2.12, 0.09], [0.851, 3.11, 0.022]);
    for (let j = 0; j < 9; j++) bevel(bay, gunmetal, [0, 1.011 + j * 0.235, 0.114], [0.73, 0.137, 0.084]);
    light(bay, warm, [0, 3.497, 0.148], [0.612, 0.052, 0.017]);
    glow(bay, warm, [0, 3.497, 0.161], [1, 0.396, 1]);
    light(bay, aqua, [-0.527, 1.872, 0.117], [0.016, 2.968, 0.048]);
    glow(bay, aqua, [-0.527, 1.872, 0.152], [0.233, 3.625, 1]);
  }
}

function plants(scene: THREE.Scene, { group, cylinder, bevel, glow, light }: Shop) {
  // Curled, tapered blades share one geometry so the planter is a single draw.
  const blade = new THREE.PlaneGeometry(1, 1, 4, 9);
  const p = blade.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    const x = p.getX(i);
    p.setXYZ(i, x * Math.pow(Math.sin(t * Math.PI), 0.73), Math.sin(2.09 * t), t * t + 0.14 * x * x);
  }
  blade.computeVertexNormals();
  const foliage = new THREE.InstancedMesh(
    blade,
    new THREE.MeshStandardMaterial({ roughness: 0.66, side: THREE.DoubleSide }),
    88,
  );
  foliage.castShadow = foliage.receiveShadow = true;
  const origin = group(scene, [-2.216, 0, -2.64], 0.47);
  origin.scale.set(0.8, 0.831, 0.8);
  bevel(origin, ink, [0, 0.29, 0], [0.696, 0.58, 0.58]);
  bevel(origin, gunmetal, [0, 0.35, 0], [0.737, 0.475, 0.61]);
  bevel(origin, ink, [0, 0.593, 0], [0.746, 0.049, 0.624]);
  light(origin, warm, [0, 0.153, 0.31], [0.591, 0.011, 0.008]);
  glow(origin, warm, [0, 0.153, 0.33], [0.738, 0.159, 1]);
  cylinder(origin, 0x211c1a, [0, 0.614, 0], [0.551, 0.017, 0.54]);
  origin.updateMatrixWorld(true);
  const leaf = new THREE.Object3D();
  for (let i = 0; i < foliage.count; i++) {
    const t = i / foliage.count;
    const a = i * 2.4;
    const h = 0.3 + 0.91 * t + 0.13 * Math.sin(i * 3.25);
    leaf.position.set(0.169 * Math.sin(a), 0.613, 0.139 * Math.cos(a));
    leaf.scale.set(0.074 + 0.06 * Math.sin(i * 0.8) ** 2, h, 0.56 - 0.39 * t);
    leaf.rotation.set(0.084 * Math.sin(i), a, 0.121 * Math.cos(i), 'YXZ');
    leaf.updateMatrix();
    foliage.setMatrixAt(i, leaf.matrix.premultiply(origin.matrixWorld));
    foliage.setColorAt(i, new THREE.Color([0x406355, 0x415831, 0x63834b, 0x28533a][i % 4]));
  }
  scene.add(foliage);
}

function fixtures(scene: THREE.Scene, { box, bevel, light, glow, group }: Shop) {
  // Slim access terminal and directional floor guides at the airlock.
  const gate = group(scene, [3.116, 0, -3.78], -0.342);
  bevel(gate, ink, [0, 0.044, 0], [0.497, 0.088, 0.433]);
  bevel(gate, gunmetal, [0, 0.543, 0], [0.285, 1.038, 0.28]);
  bevel(gate, ink, [0, 1.121, 0], [0.348, 0.386, 0.325], [-0.32, 0, 0]);
  bevel(gate, stone, [0, 1.18, 0.132], [0.303, 0.3, 0.108], [-0.32, 0, 0]);
  box(gate, ink, [0, 1.198, 0.192], [0.233, 0.229, 0.018], [-0.32, 0, 0]);
  for (let i = 0; i < 4; i++) {
    light(gate, aqua, [0, 1.149 + i * 0.019, 0.189 + i * 0.006], [0.116, 0.008, 0.012], [-0.32, 0, 0]);
  }
  light(gate, aqua, [0, 0.54, 0.145], [0.023, 0.623, 0.014]);
  glow(gate, aqua, [0, 0.54, 0.158], [0.252, 0.821, 1]);
  const tray = group(scene, [0.32, 0, -1.19]);
  for (let i = 0; i < 2; i++) {
    box(tray, ink, [i * 0.45, 0.547, -0.022], [0.362, 0.183, 0.044]);
    light(tray, aqua, [i * 0.45, 0.548, 0.001], [0.263, 0.008, 0.004]);
  }
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      light(gate, warm, [0.721 + s * 0.098, 0.004, 0.512 + i * 0.399], [0.243, 0.006, 0.036], [0, -s * 0.49, 0]);
      glow(gate, warm, [0.721 + s * 0.098, 0.01, 0.512 + i * 0.399], [0.441, 0.19, 1], [-Math.PI / 2, 0, -s * 0.49]);
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = -2.78 + i * 0.842;
    box(scene, ink, [x, 4.517, -2.4], [0.089, 0.134, 5.3]);
    for (let j = 0; j < 2; j++) {
      light(scene, aqua, [x, 4.444, -2.63 + j * 1.134], [0.035, 0.01, 0.743]);
      glow(scene, aqua, [x, 4.42, -2.63 + j * 1.134], [0.23, 1.19, 1], [-Math.PI / 2, 0, 0]);
    }
  }
  glow(scene, 0xff993e, [-2.019, 2.302, -2.374], [1.14, 0.963, 1]);
  glow(scene, 0xffa062, [-2.019, 2.302, -2.374], [2.01, 0.049, 1]);
}

// The west window overlooks the antenna district of the city.
function distantTowers(scene: THREE.Scene, { light }: Shop) {
  for (let i = 0; i < 28; i++) {
    const x = -21.9 + i * 0.207;
    const z = -18.114 - 0.824 * Math.sin(i * 16.878);
    const h = 2.64 + Math.sin(i * 21.6) * 0.316 + 1.66 * Math.exp(-(((i - 16) * 0.32) ** 2));
    const w = 0.12 + 0.21 * Math.cos(i * 7) ** 2;
    light(scene, 0x9f726e, [x, h / 2, z], [w, h, 0.28]);
    light(scene, 0xd39171, [x + w * 0.419, h / 2, z], [w * 0.18, h, 0.301]);
    light(scene, 0x916b71, [x, h - 0.15, z], [w + 0.053, 0.111, 0.341]);
    if (i % 3 === 0) light(scene, 0x8b6568, [x, h + 0.279, z], [0.03, 0.589, 0.03]);
    for (let j = 0; j < 3; j++) light(scene, 0xffc186, [x, h - 0.367 - j * 0.095, z + 0.143], [w * 0.538, 0.024, 0.01]);
  }
}

// Broad, faint reflections on brushed stone. Local contact shading anchors the
// furniture underneath the wash of light from the windows.
function floorLight(scene: THREE.Scene) {
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 pos;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        pos=world.xz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
      fragmentShader: `
      varying vec2 pos;
      float wash(vec2 origin, vec2 radius){
        vec2 d=(pos-origin)/radius;
        return exp(-dot(d,d));
      }
      void main(){
        float contact=wash(vec2(3.116,-3.78),vec2(.48,.39))
          +wash(vec2(-2.216,-2.64),vec2(.61,.47))
          +wash(vec2(0.,-1.89),vec2(1.34,.778));
        float edge=wash(vec2(3.49,-3.21),vec2(.203,.965))
          +wash(vec2(1.67,-3.94),vec2(1.54,.32))
          +wash(vec2(-1.915,-3.397),vec2(.39,.495));
        float amber=wash(vec2(-1.917,-2.338),vec2(.53,1.243));
        float total=.69*contact+.239*edge+.381*amber;
        vec3 col=(vec3(.035,.689,.88)*.239*edge+vec3(1.,.672,.389)*.381*amber)/(total+.001);
        gl_FragColor=vec4(col,min(total,1.));
      }`,
    }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(0, 0.0006, -2);
  scene.add(plane);
}

// Turned enamel shell, chrome bands and insulated handle, modelled after
// the Hot Water Kettle relic (rogue_1_relic_r01).
function kettle(scene: THREE.Scene, { group, bevel, cylinder, pipe, light, glow }: Shop) {
  const jug = group(scene, [-0.619, 1.052, -2.01], 0.209);
  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(0.199, 32),
    new THREE.MeshBasicMaterial({ color: 0x03050a, transparent: true, opacity: 0.57 }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0.013, 0.001, 0);
  jug.add(contact);
  const chrome = 0xd7e4e6;
  const enamel = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 n;
      varying vec3 p;
      void main(){
        n=normalize(mat3(modelMatrix)*normal);
        p=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 n;
      varying vec3 p;
      void main(){
        vec3 normal=normalize(n);
        vec3 view=normalize(cameraPosition-p);
        vec3 r=reflect(-view,normal);
        float rim=pow(1.-max(0.,dot(view,normal)),2.);
        // Reflections of the tall atrium glazing and contrasting light strips.
        float pane=(1.-smoothstep(.083,.153,abs(r.x+.849)))*smoothstep(-.14,.31,r.z);
        float strip=exp(-94.*abs(r.x-.873)) * smoothstep(.1,.24,r.z);
        vec3 color=mix(vec3(.005,.042,.094),vec3(.009,.167,.357),.61-.37*normal.x+.19*normal.y);
        color+=vec3(.41,.56,.69)*pane*.55;
        color+=vec3(1.,.571,.279)*strip;
        color+=vec3(.18,.38,.46)*rim;
        color+=vec3(.059,.131,.192)*exp(-82.*abs(r.y-.199));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const silver = new THREE.MeshStandardMaterial({ color: chrome, metalness: 0.36, roughness: 0.18 });
  function turn(points: number[][], material: THREE.Material) {
    const surface = new THREE.Mesh(
      new THREE.LatheGeometry(
        points.map(([r, y]) => new THREE.Vector2(r, y)),
        64,
      ),
      material,
    );
    surface.castShadow = true;
    jug.add(surface);
  }
  cylinder(jug, ink, [0, 0.009, 0], [0.292, 0.018, 0.292]);
  cylinder(jug, gunmetal, [0, 0.024, 0], [0.305, 0.022, 0.305]);
  turn(
    [
      [0.141, 0.027],
      [0.154, 0.035],
      [0.155, 0.048],
      [0.148, 0.056],
    ],
    silver,
  );
  turn(
    [
      [0.149, 0.051],
      [0.155, 0.058],
      [0.157, 0.076],
      [0.153, 0.106],
      [0.145, 0.137],
      [0.101, 0.251],
      [0.092, 0.278],
      [0.091, 0.292],
      [0.087, 0.294],
    ],
    enamel,
  );
  turn(
    [
      [0.091, 0.285],
      [0.095, 0.292],
      [0.092, 0.299],
      [0.071, 0.307],
      [0.043, 0.312],
      [0.018, 0.312],
    ],
    silver,
  );
  cylinder(jug, ink, [0, 0.313, 0], [0.077, 0.009, 0.077]);
  cylinder(jug, gunmetal, [0, 0.323, 0], [0.036, 0.018, 0.036]);
  const button = new THREE.Mesh(
    new THREE.SphereGeometry(0.023, 24, 12),
    new THREE.MeshStandardMaterial({ color: ink, roughness: 0.22 }),
  );
  button.position.y = 0.34;
  button.scale.y = 0.779;
  jug.add(button);
  pipe(
    jug,
    [
      [0.089, 0.267, 0],
      [0.154, 0.246, 0],
      [0.191, 0.181, 0],
      [0.204, 0.105, 0],
      [0.209, 0.066, 0],
    ],
    0.022,
    ink,
  );
  pipe(
    jug,
    [
      [0.094, 0.261, 0],
      [0.148, 0.241, 0],
      [0.182, 0.178, 0],
      [0.194, 0.121, 0],
    ],
    0.006,
    0x808c98,
  );
  bevel(jug, gunmetal, [0.105, 0.259, 0], [0.04, 0.055, 0.059], [0, 0, -0.159]);
  bevel(jug, ink, [0.158, 0.038, 0.01], [0.046, 0.019, 0.041], [0, 0, 0.14]);
  light(jug, warm, [0.172, 0.041, 0.034], [0.018, 0.007, 0.005]);
  glow(jug, warm, [0.172, 0.041, 0.039], [0.047, 0.036, 1]);

  // Folded spout with an open lip.
  const spout = new THREE.BufferGeometry();
  spout.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.114, 0.183, -0.024, -0.174, 0.282, -0.052, -0.083, 0.273, -0.048, -0.114, 0.183, 0.024, -0.174, 0.282, 0.052, -0.083,
        0.273, 0.048, -0.122, 0.196, 0, -0.179, 0.288, 0,
      ],
      3,
    ),
  );
  spout.setIndex([0, 1, 2, 3, 4, 5, 0, 1, 6, 1, 6, 7, 3, 4, 6, 6, 4, 7, 0, 2, 6, 3, 5, 6]);
  spout.computeVertexNormals();
  jug.add(new THREE.Mesh(spout, new THREE.MeshStandardMaterial({ color: 0x4c6580, side: THREE.DoubleSide, metalness: 0.31 })));
  pipe(
    jug,
    [
      [-0.082, 0.273, -0.048],
      [-0.173, 0.282, -0.05],
      [-0.179, 0.288, 0],
      [-0.173, 0.282, 0.05],
      [-0.082, 0.273, 0.048],
    ],
    0.003,
    silver.color.getHex(),
  );
  bevel(jug, ink, [-0.118, 0.269, 0], [0.082, 0.005, 0.093], [0, 0, -0.07]);
  const logo = new THREE.TextureLoader().load('/event-preview/tm_rhodes_day/icon_rhodes.webp');
  logo.colorSpace = THREE.SRGBColorSpace;
  const wrap = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.1585, 0.076),
      new THREE.Vector2(0.1545, 0.106),
      new THREE.Vector2(0.1465, 0.137),
      new THREE.Vector2(0.124, 0.196),
    ],
    32,
    -0.417,
    1.046,
  );
  for (let i = 0; i < wrap.attributes.uv.count; i++) {
    wrap.attributes.uv.setY(i, (wrap.attributes.position.getY(i) - 0.076) / 0.12);
  }
  const decal = new THREE.Mesh(wrap, new THREE.MeshBasicMaterial({ alphaMap: logo, transparent: true, toneMapped: false }));
  jug.add(decal);
  pipe(
    jug,
    [
      [0.095, 0.026, -0.05],
      [0.184, 0.012, -0.132],
      [0.041, 0.008, -0.211],
      [-0.152, 0.014, -0.234],
      [-0.206, -0.152, -0.419],
    ],
    0.006,
    ink,
  );
}
