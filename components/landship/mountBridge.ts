import * as THREE from 'three';
import { buildBridge } from './Bridge';
import { buildWideLobby } from './LobbyWide';

export type Station = 'operators' | 'story' | 'schedule';

// A display is a 1x1 plane in its mount's local axes. Keep text and hit testing in
// the DOM while the exact same projection that paints the bezel maps its glass.
function displayProjection(element: HTMLElement, surface: THREE.Object3D) {
  const toSurface = new THREE.Matrix4()
    .makeTranslation(-0.5, 0.5, 0)
    .scale(new THREE.Vector3(1 / element.offsetWidth, -1 / element.offsetHeight, 1));
  const result = new THREE.Matrix4();
  return (toPixels: THREE.Matrix4) => {
    result.multiplyMatrices(toPixels, surface.matrixWorld).multiply(toSurface);
    // Flatten the depth component only. The homogeneous W keeps the foreshortening.
    const values = result.elements;
    values[2] = values[6] = values[8] = values[9] = values[11] = values[14] = 0;
    values[10] = 1;
    element.style.transform = 'matrix3d(' + values.join(',') + ')';
  };
}

const widget = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest(
    '[data-readout], dialog, .skin-shelf, input, select, textarea, .front-events-dots, .front-gacha-tabs, .front-featured-lineup, .front-materials-grid',
  );

const panelControl = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('[data-swipe], [data-display] :is(button, a, [role="tablist"])');

export function mountBridge(
  root: HTMLElement,
  turn: (station: Station) => void,
  lobby: boolean,
  contentUrl: (src: string) => string,
) {
  const renderer = new THREE.WebGLRenderer({ canvas: root.querySelector('canvas')!, antialias: true, alpha: false });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1.9, 0.035, 150);
  const { screens, tick }: { screens: Record<string, THREE.Object3D>; tick: (time: number) => void } = lobby
    ? buildWideLobby(scene, contentUrl)
    : buildBridge(scene);
  const displays = Array.from(root.querySelectorAll<HTMLElement>('[data-display]'), (element) =>
    displayProjection(element, screens[element.dataset.display!]),
  );
  const readout = root.querySelector<HTMLElement>('[data-readout]');
  const pagePlane = new THREE.Object3D();
  const screenCenter = new THREE.Vector3();
  const readerPosition = new THREE.Vector3();
  const farmingEdge = new THREE.Vector3(0, -0.5, 0);
  let placePage: ((matrix: THREE.Matrix4) => void) | undefined;
  const readingDistance = 2.55;
  if (lobby) {
    screens.main.getWorldPosition(screenCenter);
    screens.farming.localToWorld(farmingEdge);
    screens.main.getWorldDirection(readerPosition).multiplyScalar(readingDistance).add(screenCenter);
    pagePlane.position.copy(screenCenter);
    screens.main.getWorldQuaternion(pagePlane.quaternion);
  }
  const viewport = new THREE.Matrix4();
  const toPixels = new THREE.Matrix4();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = new THREE.Vector2();
  const gaze = new THREE.Vector2();
  const position = new THREE.Vector3();
  const target = new THREE.Vector3();
  const aim = new THREE.Vector3(0, 1.65, -2);
  const narrow = matchMedia('(max-aspect-ratio: 6/5), (max-width: 760px)');
  let width = 1,
    height = 1;
  let previous = 0;
  const stations = root.querySelector<HTMLElement>('[data-stations]');
  let bottomInset = 0;
  // The projection centre and anchor live in client pixels. This keeps a
  // stationary cursor pinned even if the ticker changes the stage height.
  const stageCenter = new THREE.Vector2();
  const lensCenter = new THREE.Vector2();
  const stationShift = new THREE.Vector2();
  const desiredShift = new THREE.Vector2();
  const anchor = new THREE.Vector2();
  const dragCenter = new THREE.Vector2();
  let zoom = 0;
  let pinned = false;
  let scale = 1;
  let baseHeight = 1;
  function resize() {
    const box = root.getBoundingClientRect();
    if (width !== root.clientWidth && lobby) {
      pinned = false;
      zoom = 0;
      scale = 1;
    }
    width = root.clientWidth;
    height = root.clientHeight;
    stageCenter.set(box.left + width / 2, box.top + height / 2);
    if (stations && narrow.matches) bottomInset = (height - stations.offsetTop + 16) / height;
    if (!pinned) {
      lensCenter.copy(stageCenter);
      baseHeight = height;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    if (readout) {
      pagePlane.scale.set(screens.main.scale.y * camera.aspect, screens.main.scale.y, 1);
      pagePlane.updateMatrixWorld();
      placePage = displayProjection(readout, pagePlane);
    }
    viewport.makeTranslation(width / 2, height / 2, 0).scale(new THREE.Vector3(width / 2, -height / 2, 1));
    if (root.dataset.still) delete root.dataset.still;
  }
  // Changing the backing buffer clears the canvas. Reproject the DOM and
  // paint the room in the same frame as the ticker's layout change.
  const size = new ResizeObserver(() => {
    if (width === root.clientWidth && height === root.clientHeight) return;
    resize();
    paint(previous || performance.now());
  });
  size.observe(root);
  resize();

  const events = new AbortController();
  const opts = { signal: events.signal };
  const drag = new THREE.Vector2();
  const start = new THREE.Vector2();
  let pressed = false,
    moved = false,
    focus = 0;
  const order: Station[] = lobby ? ['schedule', 'story', 'operators'] : ['operators', 'story', 'schedule'];
  function resetZoom() {
    zoom = 0;
    pinned = false;
  }
  function projectLens(blend: number) {
    const goal = pinned ? 1 + 1.35 * zoom : 1;
    const next = Math.abs(goal - scale) < 0.0001 ? goal : THREE.MathUtils.lerp(scale, goal, blend);
    if (pinned) {
      // Scale the *last rendered* view about the cursor. Updating the centre
      // incrementally lets each wheel event choose a new anchor in either
      // direction without displacing the scene from the preceding frame.
      lensCenter.lerp(anchor, 1 - next / scale);
    } else {
      lensCenter.lerp(stageCenter, blend);
      baseHeight = THREE.MathUtils.lerp(baseHeight, height, blend);
    }
    scale = next;
    const matrix = camera.projectionMatrix.elements;
    const factor = (scale * baseHeight) / height;
    matrix[0] *= factor;
    matrix[5] *= factor;
    matrix[8] = stationShift.x * matrix[0] + (2 * (stageCenter.x - lensCenter.x)) / width;
    matrix[9] = stationShift.y * matrix[5] + (2 * (lensCenter.y - stageCenter.y)) / height;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  root.addEventListener(
    'pointerdown',
    (e) => {
      moved = false;
      if (e.button !== 0 || root.dataset.reading || widget(e.target) || (lobby && panelControl(e.target))) return;
      pressed = true;
      start.set(e.clientX, e.clientY);
      dragCenter.copy(lensCenter);
    },
    opts,
  );
  root.addEventListener(
    'pointermove',
    (e) => {
      if (pressed) {
        const dx = start.x - e.clientX;
        const dy = e.clientY - start.y;
        if (Math.hypot(dx, dy) > 7) {
          moved = true;
          root.dataset.dragging = 'true';
          root.setPointerCapture(e.pointerId);
        }
        if (!narrow.matches && moved) {
          if (pinned) lensCenter.set(dragCenter.x - dx, dragCenter.y + dy);
          else
            drag.set(THREE.MathUtils.clamp((dx * 3) / width, -1, 1), THREE.MathUtils.clamp((dy * 2) / height, -1, 1));
        }
        return;
      }
    },
    opts,
  );
  // Read the whole viewport, including the site nav. Keep the point under a
  // pressed mouse stable and let touch gestures use station switching instead.
  window.addEventListener(
    'pointermove',
    (e) => {
      if (
        e.pointerType === 'touch' ||
        pressed ||
        root.dataset.active ||
        root.dataset.reading ||
        document.querySelector('dialog[open]')
      )
        return;
      // A fully reversed gesture may have ended at a different point. Keep
      // the view anchored until the user deliberately resumes looking around.
      if (pinned && !zoom && scale === 1 && Math.hypot(e.clientX - anchor.x, e.clientY - anchor.y) > 4) pinned = false;
      pointer.set((e.clientX * 2) / window.innerWidth - 1, (e.clientY * 2) / window.innerHeight - 1);
    },
    opts,
  );
  const resetGaze = () => pointer.set(0, 0);
  document.documentElement.addEventListener('pointerleave', resetGaze, opts);
  window.addEventListener('blur', resetGaze, opts);
  function rotate(direction: number) {
    const index = order.indexOf(root.dataset.facing as Station);
    turn(order[THREE.MathUtils.clamp(index + direction, 0, order.length - 1)]);
  }
  function release(e: PointerEvent) {
    const distance = start.x - e.clientX;
    if (pressed && narrow.matches && Math.abs(distance) > 50 && e.type === 'pointerup') rotate(Math.sign(distance));
    drag.set(0, 0);
    pressed = false;
    delete root.dataset.dragging;
  }
  root.addEventListener('pointerup', release, opts);
  root.addEventListener('pointercancel', release, opts);
  root.addEventListener(
    'click',
    (e) => {
      if (moved && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    { ...opts, capture: true },
  );
  root.addEventListener(
    'wheel',
    (e) => {
      // Horizontal trackpad gestures and Shift-wheel stay with the native shelves.
      // Once a page or modal opens it owns all scrolling.
      if (
        root.dataset.reading ||
        root.dataset.active ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        Math.abs(e.deltaY) <= Math.abs(e.deltaX) ||
        document.querySelector('dialog[open]')
      )
        return;
      if (!lobby && (widget(e.target) || narrow.matches)) return;
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? height : 1);
      if (lobby) {
        if (delta > 0 && !zoom && !pinned) return;
        // Freeze the actual pose, including any unfinished mouse-follow ease.
        // Both the WebGL room and its DOM screens use the same projection.
        pinned = true;
        anchor.set(e.clientX, e.clientY);
      } else if (!zoom) {
        const key = (e.target as Element).closest<HTMLElement>('[data-display]')?.dataset.display;
        focus = order.indexOf((key as Station) ?? 'story') - 1;
      }
      zoom = THREE.MathUtils.clamp(zoom - delta * 0.002, 0, 1);
    },
    { ...opts, capture: true, passive: false },
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) {
        resetZoom();
      }
    },
    opts,
  );
  root.addEventListener(
    'dblclick',
    (e) => {
      if (widget(e.target) || panelControl(e.target)) return;
      resetZoom();
    },
    opts,
  );
  root.addEventListener(
    'focusin',
    (e) => {
      const key = (e.target as HTMLElement).closest<HTMLElement>('[data-display]')?.dataset.display;
      if (key && narrow.matches) {
        if (!lobby) turn(key as Station);
        else if (key !== 'main') turn('story');
        else if ((e.target as HTMLElement).matches(':focus-visible'))
          turn((e.target as HTMLElement).closest('[data-recruiting]') ? 'operators' : 'schedule');
      }
    },
    opts,
  );
  root.addEventListener(
    'keydown',
    (e) => {
      if (
        !root.dataset.reading &&
        !widget(e.target) &&
        !panelControl(e.target) &&
        narrow.matches &&
        ['ArrowRight', 'ArrowLeft'].includes(e.key)
      )
        rotate(e.key === 'ArrowRight' ? 1 : -1);
    },
    opts,
  );

  let station = root.dataset.facing;
  function paint(time: number) {
    const reading = !!root.dataset.reading;
    if (pinned && (width !== root.clientWidth || height !== root.clientHeight)) resize();
    // Keep the animation clock current while a settled page owns the viewport.
    // A long read must not turn the first frame back into a jump cut.
    if (document.hidden || root.dataset.active || (reading && previous && root.dataset.still)) {
      previous = time;
      return;
    }
    if (!reading && root.dataset.still) delete root.dataset.still;
    const dt = THREE.MathUtils.clamp((time - previous) / 1000, 0, 0.065);
    const blend = !previous || reduce.matches ? 1 : 1 - Math.exp(-dt * 5.8);
    const push = !previous || reduce.matches ? 1 : 1 - Math.exp(-dt * 8);
    previous = time;
    const small = narrow.matches;
    const side = small ? order.indexOf(root.dataset.facing as Station) - 1 : focus * zoom;
    if (lobby && (reading || station !== root.dataset.facing)) resetZoom();
    station = root.dataset.facing;
    if (reading) pointer.set(0, 0);
    gaze.lerp(pointer, reading ? push : blend);
    const x = reduce.matches ? 0 : gaze.x;
    const y = reduce.matches ? 0 : gaze.y;
    const breath = lobby || reduce.matches ? 0 : Math.sin(time * 0.0012) * 0.004;
    const lean = small ? Math.abs(side) : zoom;
    let vertical: number;
    desiredShift.set(0, 0);
    if (reading) {
      // The page spans a centered section of the physical panel. Its projection
      // converges on exactly one screen pixel per CSS pixel, whatever the aspect.
      position.copy(readerPosition);
      target.copy(screenCenter);
      vertical = (screens.main.scale.y * 0.5) / readingDistance;
      zoom = 0;
    } else if (lobby) {
      // Move parallel to the wall to keep its edges level. The nearby desk
      // and the distant skyline still move at different rates.
      position.set(x * 0.18 + drag.x * 0.72, 1.65 - y * 0.046 + drag.y * 0.26, 0);
      if (small) {
        if (side === 0) {
          // At Reception sit directly in front of the laptop, leaving the
          // bezel and keyboard in shot and both feeds within thumb reach.
          screens.community.getWorldPosition(target);
          position.set(target.x - 0.21 + x * 0.035, 1.58 - y * 0.018, -0.04);
          const horizontal = screens.community.scale.x / (2 * 0.83 * position.distanceTo(target));
          vertical = Math.max(0.24, horizontal / camera.aspect);
        } else {
          // Frame each half with an off-axis lens so the entire wall stays
          // parallel to the viewport, including in a narrow desktop window.
          const eye = side < 0 ? 0.2 : 0.1;
          position.set(eye + x * 0.07, 1.65 - y * 0.024, 0);
          target.set(position.x, position.y, -4);
          const distance = -screenCenter.z;
          const center = screenCenter.x + (side < 0 ? -1.56 : 1.22);
          desiredShift.set((center - eye) / distance, 0.46 / distance);
          vertical = Math.max(0.39, (side < 0 ? 1.45 : 1.74) / (distance * camera.aspect));
          if (side < 0) {
            // Events shares its station with the desk. Fit the upper fascia
            // and the lower edge of the farming glass, which are at different
            // depths, into the area above the station controls.
            const top = (3.88 - position.y) / distance;
            const bottom = (position.y - farmingEdge.y) / -farmingEdge.z;
            const reserve = Math.min(0.45, bottomInset);
            vertical = Math.max(vertical, (top + bottom) / (2 * (1 - reserve)));
            desiredShift.y = Math.min(desiredShift.y, vertical * (1 - 2 * reserve) - bottom);
          }
        }
      } else {
        target.set(position.x, position.y, -4);
        vertical = Math.max(0.545, 1.02 / camera.aspect);
      }
    } else {
      position.set(
        side * 0.75 + x * 0.145 + drag.x * 0.38,
        1.65 + breath - y * 0.068 + drag.y * 0.09,
        -0.55 * lean - 0.035 * Math.abs(x),
      );
      target.set(
        side * 1.233 + x * 0.054 + drag.x * 0.95,
        1.65 + breath * 0.55 - y * 0.042 - lean * 0.09 + drag.y * 0.58,
        -2.1 + 0.171 * Math.abs(side),
      );
      // Fit the full desk on a laptop. On a phone, turn to each station individually.
      const horizontal = small ? (side ? 0.36 : 0.46) : 1.01 - zoom * 0.32;
      vertical = Math.max(small ? 0.4 : 0.33, horizontal / camera.aspect);
    }
    const finish =
      reading &&
      camera.position.distanceTo(position) < 0.005 &&
      aim.distanceTo(target) < 0.005 &&
      Math.abs(camera.fov - THREE.MathUtils.radToDeg(2 * Math.atan(vertical))) < 0.04;
    if (!pinned) {
      const smooth = reading ? (finish ? 1 : push) : blend;
      stationShift.lerp(desiredShift, smooth);
      camera.position.lerp(position, smooth);
      aim.lerp(target, smooth);
      camera.lookAt(aim);
      if (!lobby) {
        const follow = (v: number) => v * (0.28 + 0.72 * Math.abs(v));
        const range = (small ? 0.54 : 1) * (1 - 0.68 * zoom);
        camera.rotateY(-follow(x) * 0.235 * range);
        camera.rotateX(-follow(y) * 0.139 * range);
      }
      const fov = THREE.MathUtils.radToDeg(2 * Math.atan(vertical));
      camera.fov = THREE.MathUtils.lerp(camera.fov, fov, smooth);
    }
    camera.updateProjectionMatrix();
    if (lobby) projectLens(finish ? 1 : push);
    tick?.(reduce.matches ? 0 : time / 1000);
    renderer.render(scene, camera);
    toPixels.multiplyMatrices(viewport, camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    for (const project of displays) project(toPixels);
    // Project even while hidden. The first visible frame starts on the wall.
    if (readout) {
      if (finish) {
        readout.style.transform = 'none';
        root.dataset.still = 'true';
      } else placePage?.(toPixels);
    }
    if (!root.dataset.ready) root.dataset.ready = 'true';
  }
  renderer.setAnimationLoop(paint);

  return () => {
    renderer.setAnimationLoop(null);
    events.abort();
    size.disconnect();
    const materials = new Set<THREE.Material>();
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
        for (const m of [obj.material].flat()) materials.add(m);
      }
      if (obj instanceof THREE.DirectionalLight) obj.shadow.dispose();
    });
    for (const m of materials) {
      for (const prop of Object.values(m)) if (prop instanceof THREE.Texture) prop.dispose();
      m.dispose();
    }
    renderer.dispose();
  };
}
