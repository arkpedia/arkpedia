import * as THREE from 'three';
import { horizon } from './BridgeHorizon';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

type Point = [number, number, number];

const rubber = 0x161924,
  graphite = 0x343b49,
  steel = 0x68707a,
  silver = 0xa1acb7;
const amber = 0xff962f,
  ice = 0x53e8ff;

// Batch all of the small, stationary parts by material and shape. Transforms
// are local to the console, panel, etc., then baked into world coordinates.
export function workshop(scene: THREE.Scene) {
  const alloy = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.21 });
  const lamp = new THREE.MeshBasicMaterial({ toneMapped: false });
  // Tiny additive halos simulate the falloff around the cabin lamps.
  const halo = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 coord;
      varying vec3 hue;
      void main(){
        coord=uv*2.-1.;
        hue=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying vec3 hue;
      void main(){
        float proximity=dot(coord,coord);
        gl_FragColor=vec4(hue,.49*exp(-proximity*5.)+.1*exp(-proximity*2.));
      }`,
  });
  const batches: (() => void)[] = [];
  function batch(shape: THREE.BufferGeometry, material: THREE.Material) {
    const parts: { matrix: THREE.Matrix4; color: number }[] = [];
    batches.push(() => {
      const mesh = new THREE.InstancedMesh(shape, material, parts.length);
      mesh.castShadow = mesh.receiveShadow = material === alloy;
      parts.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, new THREE.Color(color));
      });
      scene.add(mesh);
    });
    return (parent: THREE.Object3D, color: number, at: Point, size: Point, rotation: Point = [0, 0, 0]) => {
      const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation));
      matrix.scale(new THREE.Vector3(...size)).setPosition(...at);
      parent.updateWorldMatrix(true, false);
      parts.push({ matrix: matrix.premultiply(parent.matrixWorld), color });
    };
  }
  function group(parent: THREE.Object3D, at: Point, yaw = 0) {
    const part = new THREE.Group();
    part.position.set(...at);
    part.rotation.y = yaw;
    parent.add(part);
    return part;
  }
  function pipe(parent: THREE.Object3D, path: Point[], thickness: number, color = rubber) {
    const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, thickness, 8), new THREE.MeshStandardMaterial({ color }));
    tube.castShadow = true;
    parent.add(tube);
  }
  return {
    group,
    pipe,
    box: batch(new THREE.BoxGeometry(), alloy),
    bevel: batch(new RoundedBoxGeometry(1, 1, 1, 1, 0.09), alloy),
    cylinder: batch(new THREE.CylinderGeometry(0.5, 0.5, 1, 24), alloy),
    glow: batch(new THREE.PlaneGeometry(), halo),
    light: batch(new THREE.BoxGeometry(), lamp),
    finish: () => batches.forEach((build) => build()),
  };
}

type Shop = ReturnType<typeof workshop>;

function consoles(scene: THREE.Scene, { group, bevel, box, light, cylinder, pipe, glow }: Shop) {
  function monitor(x: number, z: number, yaw: number, w: number, h: number) {
    const unit = group(scene, [x, 1.57, z], yaw);
    const surface = group(unit, [0, 0, 0]);
    surface.scale.set(w, h, 1);
    bevel(unit, rubber, [0, 0, -0.065], [w + 0.082, h + 0.11, 0.103]);
    bevel(unit, steel, [0, 0, -0.034], [w + 0.07, h + 0.085, 0.04]);
    bevel(unit, graphite, [0, 0, -0.025], [w + 0.064, h + 0.078, 0.04]);
    box(unit, 0x040609, [0, 0, -0.009], [w + 0.009, h + 0.01, 0.017]);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        const cx = (w / 2 + 0.018) * s,
          cy = (h / 2 + 0.021) * t;
        box(unit, rubber, [cx - s * 0.015, cy, -0.003], [0.057, 0.03, 0.01]);
        cylinder(unit, steel, [cx, cy, 0.004], [0.014, 0.006, 0.014], [Math.PI / 2, 0, 0]);
        box(unit, rubber, [cx, cy, 0.008], [0.01, 0.002, 0.002], [0, 0, s * 0.45]);
      }
      for (let i = 0; i < 10; i++) {
        box(unit, rubber, [s * (w / 2 - 0.07 - i * 0.018), -h / 2 - 0.019, -0.003], [0.009, 0.014, 0.005], [0, 0, 0.31]);
      }
      pipe(
        unit,
        [
          [s * 0.17, -0.31, -0.1],
          [s * 0.26, -0.48, -0.09],
          [s * 0.16, -0.54, -0.05],
          [s * 0.1, -0.7, -0.33],
        ],
        0.015,
      );
    }
    box(unit, rubber, [0, -h / 2 - 0.023, 0], [0.18, 0.032, 0.009]);
    light(unit, ice, [0, -h / 2 - 0.023, 0.005], [0.084, 0.005, 0.002]);
    glow(unit, ice, [0, -h / 2 - 0.023, 0.008], [0.24, 0.048, 1]);
    light(unit, amber, [w / 2 - 0.07, h / 2 + 0.023, -0.003], [0.052, 0.005, 0.004]);
    bevel(unit, graphite, [0, -0.5, -0.11], [0.19, 0.36, 0.14]);
    box(unit, steel, [0, -0.5, -0.034], [0.125, 0.096, 0.022]);
    bevel(unit, rubber, [0, -0.548, -0.1], [0.42, 0.036, 0.32]);
    return surface;
  }
  return {
    story: monitor(0, -2.1, 0, 1.64, 0.78),
    operators: monitor(-1.233, -1.929, 0.46, 0.778, 0.756),
    schedule: monitor(1.233, -1.929, -0.46, 0.778, 0.756),
  };
}

function lighting(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xd6eaff, 0xd1b6be, 1.94));
  const key = new THREE.DirectionalLight(0xffb369, 4.6);
  key.position.set(-3, 5, -5);
  key.target.position.set(0, 1.3, -1.8);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.1, far: 10 });
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.002;
  key.shadow.bias = -0.00025;
  const fill = new THREE.PointLight(0x8bdfff, 0.75, 3);
  fill.position.set(0, 1.57, -1.4);
  const bounce = new THREE.DirectionalLight(0xffba89, 1.25);
  bounce.position.set(-3, 2, 1);
  const reflection = new THREE.PointLight(0xffaa63, 1.46, 2.85);
  reflection.position.set(-0.68, 2.66, -2.18);
  scene.add(key, key.target, fill, bounce, reflection);
}

export function buildBridge(scene: THREE.Scene) {
  const parts = workshop(scene);
  const screens = consoles(scene, parts);
  lighting(scene);
  parts.box(scene, graphite, [0, 0.95, -1.65], [5, 0.1, 1.95]);
  cabin(scene, parts);
  dashboard(scene, parts);
  deskProps(scene, parts);
  parts.finish();
  return { screens, tick: horizon(scene) };
}

function cabin(scene: THREE.Scene, { box, bevel, light, cylinder, pipe, group, glow }: Shop) {
  glow(scene, 0xff9349, [-0.508, 2.33, -2.25], [1.23, 0.82, 1]);
  glow(scene, 0xffac55, [-0.508, 2.33, -2.25], [2.8, 0.057, 1]);
  box(scene, graphite, [0, 1.1, -3.38], [9, 2.15, 0.22]);
  box(scene, rubber, [0, 2.178, -3.35], [9, 0.09, 0.31]);
  box(scene, graphite, [0, 3.95, -3.02], [9, 1.15, 1.12]);
  box(scene, rubber, [0, 3.43, -3.35], [9, 0.26, 0.34]);
  for (const sign of [-1, 1]) {
    box(scene, graphite, [sign * 3.55, 2.4, -1.51], [1.1, 4.7, 4]);
    for (const offset of [1.96, 3.21]) {
      const rib = group(scene, [offset * sign, 2.81, -3.38]);
      rib.rotation.z = sign * 0.41;
      bevel(rib, rubber, [0, 0, 0], [0.27, 2.42, 0.3]);
      box(rib, steel, [sign * 0.124, 0, 0.14], [0.012, 2.16, 0.026]);
      bevel(rib, graphite, [0, 0, 0.16], [0.194, 2.29, 0.055]);
      for (const y of [-0.54, 0.42]) {
        box(rib, rubber, [0, y, 0.21], [0.21, 0.25, 0.063]);
        box(rib, steel, [0, y + 0.114, 0.242], [0.21, 0.016, 0.014]);
        glow(rib, amber, [0, y, 0.251], [0.23, 0.54, 1]);
        light(rib, amber, [0, y, 0.246], [0.025, 0.127, 0.008]);
      }
    }
    for (let i = 0; i < 3; i++) {
      const y = 3.12 + i * 0.061;
      pipe(
        scene,
        [
          [sign * 2.88, 3.97, -2.99],
          [sign * 2.26, y + 0.15, -3.03],
          [sign * 1.66, y, -3.04],
          [sign * 1.22, y + 0.13, -3.05],
          [sign * 0.91, 3.76, -3.08],
        ],
        0.012 + i * 0.003,
      );
    }
    for (let i = 0; i < 5; i++) {
      box(scene, graphite, [sign * (0.32 + i * 0.665), 3.375, -3.128], [0.64, 0.24, 0.13]);
      bevel(scene, rubber, [sign * (0.32 + i * 0.665), 3.301, -3.042], [0.51, 0.056, 0.057]);
      glow(scene, i % 2 === 0 ? amber : ice, [sign * (0.32 + i * 0.665), 3.297, -2.997], [0.86, 0.21, 1]);
      light(scene, i % 2 === 0 ? amber : ice, [sign * (0.32 + i * 0.665), 3.297, -3.008], [0.4, 0.012, 0.009]);
    }
    for (let i = 0; i < 4; i++) {
      box(scene, rubber, [sign * (0.44 + 0.87 * i), 1.62, -3.208], [0.78, 0.91, 0.06]);
      box(scene, graphite, [sign * (0.44 + 0.87 * i), 1.62, -3.17], [0.73, 0.85, 0.07]);
    }
  }

  for (const sign of [-1, 1]) {
    const side = group(scene, [sign * 2.58, 1.64, -2.27], -sign * 0.86);
    bevel(side, rubber, [0, 0.17, 0], [0.75, 2.6, 0.24]);
    for (let i = 0; i < 5; i++) {
      const y = 0.94 - i * 0.46;
      bevel(side, graphite, [0, y, 0.151], [0.69, 0.43, 0.12]);
      box(side, steel, [0, y + 0.17, 0.216], [0.61, 0.009, 0.014]);
      for (let j = 0; j < 5; j++) {
        box(side, rubber, [0, y + 0.046 * j - 0.113, 0.216], [0.388, 0.023, 0.013]);
      }
      light(side, ice, [sign * -0.251, y, 0.219], [0.008, 0.3, 0.027]);
      glow(side, ice, [sign * -0.251, y, 0.241], [0.18, 0.62, 1]);
    }
  }
  const flag = group(scene, [-2.32, 2.835, -2.942], 0.03);
  cylinder(flag, steel, [0, 0.419, 0], [0.031, 0.57, 0.031], [0, 0, Math.PI / 2]);
  for (const x of [-0.18, 0.18]) box(flag, rubber, [x, 0.55, 0], [0.051, 0.37, 0.043]);
  box(flag, 0x2a3343, [0, 0.027, 0], [0.438, 0.79, 0.017]);
  for (const x of [-0.196, 0.196]) box(flag, steel, [x, 0.021, 0.012], [0.008, 0.777, 0.002]);
  for (const y of [-0.34, -0.319]) box(flag, steel, [0, y, 0.012], [0.39, 0.007, 0.002]);
  const logo = new THREE.TextureLoader().load('/landship/island.webp');
  logo.colorSpace = THREE.SRGBColorSpace;
  const insignia = new THREE.Mesh(
    new THREE.PlaneGeometry(0.41, 0.41),
    new THREE.MeshBasicMaterial({
      map: logo,
      transparent: true,
      color: 0xffe8c7,
      toneMapped: false,
    }),
  );
  insignia.position.z = 0.014;
  flag.add(insignia);
}

function dashboard(scene: THREE.Scene, { group, box, bevel, cylinder, light, glow }: Shop) {
  const keyboard = group(scene, [0, 1.03, -1.53]);
  bevel(keyboard, rubber, [0, 0, 0], [1.144, 0.056, 0.39]);
  bevel(keyboard, steel, [0, 0.019, 0], [1.127, 0.03, 0.377]);
  bevel(keyboard, rubber, [0, 0.027, 0], [1.09, 0.028, 0.346]);
  glow(keyboard, ice, [0, 0.004, 0.198], [1.11, 0.068, 1]);
  light(keyboard, ice, [0, 0.003, 0.196], [0.72, 0.006, 0.002]);
  for (let row = 0; row < 5; row++) {
    for (let key = 0; key < 16; key++) {
      if (row === 4 && key > 3 && key < 10) continue;
      const space = key === 3 && row === 4;
      const x = ((space ? 6 : key) - 7.5) * 0.066;
      const z = (row - 2) * 0.066;
      const color = key === 0 && row === 0 ? 0xc05323 : key > 13 || key < 1 || row === 0 ? steel : graphite;
      bevel(keyboard, color, [x, 0.059, z], [space ? 0.454 : 0.058, 0.041, 0.057], [-0.09, 0, 0]);
      box(keyboard, silver, [x - 0.009, 0.08, z - 0.006], [0.013, 0.001, 0.006]);
    }
  }
  for (const s of [-1, 1]) {
    const panel = group(scene, [s * 0.788, 1.043, -1.607], -s * 0.17);
    panel.rotation.x = 0.18;
    bevel(panel, rubber, [0, 0, 0], [0.313, 0.055, 0.372]);
    box(panel, steel, [0, 0.03, 0], [0.3, 0.008, 0.351]);
    box(panel, graphite, [0, 0.036, 0], [0.289, 0.008, 0.342]);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.068;
      glow(panel, i === 1 ? ice : amber, [x, 0.049, -0.125], [0.097, 0.071, 1], [-0.85, 0, 0]);
      light(panel, i === 1 ? ice : amber, [x, 0.041, -0.131], [0.036, 0.004, 0.012]);
      box(panel, rubber, [x, 0.044, -0.061], [0.032, 0.005, 0.083]);
      cylinder(panel, silver, [x, 0.071, -0.06], [0.012, 0.06, 0.012], [i === 1 ? 0.55 : -0.56, 0, 0]);
      cylinder(panel, rubber, [x, 0.104, i === 1 ? -0.041 : -0.081], [0.019, 0.05, 0.019], [0, 0, Math.PI / 2]);
      for (let j = 0; j < 2; j++) {
        bevel(panel, i === 3 && j === 1 ? 0xce682d : steel, [x, 0.052, 0.041 + j * 0.07], [0.056, 0.025, 0.06]);
        if (j === 1) light(panel, ice, [x, 0.065, 0.1], [0.025, 0.002, 0.006]);
      }
    }
  }
}

export function deskProps(
  scene: THREE.Scene,
  { group, cylinder, bevel, light, box, pipe }: Shop,
  placement?: { mug: Point; books?: Point },
) {
  // Soft pools of contact shadow keep the small objects grounded under the
  // diffuse light from the screens, even when the key is behind the bulkhead.
  const contact = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 coord;
      void main(){
        coord=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      void main(){
        vec2 d=abs(coord);
        gl_FragColor=vec4(.005,.009,.02,.72*(1.-smoothstep(.56,1.,length(d*d*d))));
      }`,
  });
  function shadow(part: THREE.Object3D, x: number, z: number, w: number, d: number) {
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(w, d), contact);
    shade.rotation.x = -Math.PI / 2;
    shade.position.set(x, 1.001, z);
    part.add(shade);
  }
  if (!placement) {
    shadow(scene, 0, -1.52, 1.52, 0.66);
    shadow(scene, 0, -2.11, 0.65, 0.53);
    for (const s of [-1, 1]) {
      shadow(scene, s * 0.78, -1.6, 0.54, 0.56);
      shadow(scene, s * 1.28, -1.99, 0.65, 0.51);
      for (let i = 0; i < 7; i++) {
        const x = s * (0.14 + i * 0.269);
        box(scene, rubber, [x, 0.999, -1.21], [0.246, 0.005, 0.009]);
        cylinder(scene, steel, [x + 0.09, 1.002, -1.194], [0.014, 0.002, 0.014]);
        cylinder(scene, rubber, [x + 0.09, 1.0035, -1.194], [0.006, 0.002, 0.006]);
      }
      for (let j = 0; j < 3; j++) {
        box(scene, rubber, [s * (1.36 + j * 0.02), 1, -1.59], [0.008, 0.003, 0.69]);
      }
      light(scene, ice, [s * 1.38, 1.002, -1.56], [0.007, 0.002, 0.16]);
    }
  }
  const mug = group(scene, placement?.mug ?? [1.083, 0, -1.438], placement ? 0.56 : -0.09);
  shadow(mug, 0, 0, 0.38, 0.38);
  cylinder(mug, rubber, [0, 1.007, 0], [0.264, 0.014, 0.264]);
  cylinder(mug, steel, [0, 1.012, 0], [0.257, 0.01, 0.257]);
  cylinder(mug, graphite, [0, 1.017, 0], [0.252, 0.006, 0.252]);
  const porcelain = 0xf8edcf;
  const points = [
    new THREE.Vector2(0.062, 0),
    new THREE.Vector2(0.071, 0.009),
    new THREE.Vector2(0.083, 0.175),
    new THREE.Vector2(0.082, 0.18),
    new THREE.Vector2(0.076, 0.181),
    new THREE.Vector2(0.075, 0.178),
    new THREE.Vector2(0.06, 0.01),
  ];
  const vessel = new THREE.Mesh(
    new THREE.LatheGeometry(points, 48),
    new THREE.MeshStandardMaterial({ color: porcelain, roughness: 0.24, side: THREE.DoubleSide }),
  );
  vessel.position.y = 1.02;
  mug.add(vessel);
  cylinder(mug, 0x422118, [0, 1.183, 0], [0.15, 0.002, 0.15]);
  pipe(
    mug,
    [
      [0.072, 1.171, 0],
      [0.13, 1.174, 0],
      [0.14, 1.12, 0],
      [0.114, 1.075, 0],
      [0.065, 1.071, 0],
    ],
    0.012,
    porcelain,
  );
  const decal = new THREE.TextureLoader().load('/event-preview/tm_rhodes_day/icon_rhodes.webp');
  decal.colorSpace = THREE.SRGBColorSpace;
  const crest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.081, 0.075, 0.085, 24, 1, true, -1.13, 1.24),
    new THREE.MeshBasicMaterial({ map: decal, color: 0xffedc3, transparent: true, toneMapped: false }),
  );
  crest.position.y = 1.115;
  mug.add(crest);

  if (placement && !placement.books) return;
  const stack = group(scene, placement?.books ?? [-1.194, 0, -1.484], 0.125);
  shadow(stack, 0, 0.03, 0.59, 0.58);
  for (let i = 0; i < 2; i++) {
    const book = group(stack, [0, 1.034 + i * 0.058, 0], i === 1 ? 0.09 : -0.16);
    const color = [0x914936, 0x283240][i];
    bevel(book, 0xd3c6b3, [0, 0, 0], [0.316, 0.052, 0.387]);
    for (const t of [-1, 1]) box(book, color, [0, t * 0.0265, 0], [0.331, 0.005, 0.404]);
    bevel(book, color, [-0.164, 0, 0], [0.016, 0.06, 0.403]);
    box(book, graphite, [0.078, 0, 0.196], [0.021, 0.054, 0.005]);
    for (let j = 0; j < 5; j++) box(book, 0xaca396, [0, 0.008 * j - 0.016, 0.194], [0.31, 0.001, 0.001]);
    if (i === 1) {
      box(book, silver, [-0.045, 0.03, -0.037], [0.146, 0.002, 0.086]);
      for (let j = 0; j < 4; j++) box(book, graphite, [-0.053, 0.032, -0.059 + 0.015 * j], [0.091, 0.002, 0.005]);
      box(book, 0xb95426, [0.078, 0.03, 0], [0.022, 0.003, 0.403]);
      cylinder(book, steel, [-0.04, 0.043, 0.089], [0.019, 0.218, 0.019], [0, 0, 1.57]);
    }
  }
}
