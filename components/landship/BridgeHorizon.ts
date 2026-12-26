import * as THREE from 'three';

// Sky colours are authored in display space, independent of exposure on the
// station. Use the same bearings for the sun and the rim light on the ridges.
const sky = `
varying vec3 ray;
uniform float seconds;
float hash(vec2 p) {
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
  vec2 i=floor(p), a=fract(p);
  a=a*a*(3.-2.*a);
  return mix(mix(hash(i),hash(i+vec2(1,0)),a.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),a.x),a.y);
}
float cloud(vec2 p){
  float a=.53, v=0.;
  for(int i=0;i<6;i++){
    v+=noise(p)*a;
    p=mat2(1.76,-1.01,1.01,1.76)*p+2.7;
    a*=.5;
  }
  return v;
}
void main(){
  vec2 uv=ray.xy/max(.001,-ray.z);
  vec2 delta=uv-vec2(-.226,.302);
  float d=length(delta);
  float h=smoothstep(.23,.55,uv.y);
  vec3 color=mix(vec3(1.,.69,.456),vec3(.25,.38,.64),h);
  vec2 p=vec2(uv.x*3.75,uv.y*11.)+vec2(seconds*.004,3.);
  float v=cloud(p)+h*.14;
  vec3 vapor=mix(vec3(1.,.757,.55),vec3(.48,.385,.52),smoothstep(.47,.81,v));
  vapor+=vec3(.19,.125,.08)*smoothstep(.015,.06,cloud(p+vec2(0,.06))-v);
  color=mix(color,vapor,smoothstep(.465,.55,v));
  color+=vec3(.42,.25,.067)*exp(-d*6.);
  color+=vec3(.63,.47,.23)*exp(-d*19.);
  color=mix(color,vec3(1.,1.,.916),1.-smoothstep(.024,.026,d));
  color+=.014*(hash(gl_FragCoord.xy)-.5);
  gl_FragColor=vec4(color,1.);
}
`;

export function horizon(scene: THREE.Scene) {
  let seed = 947;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const seconds = { value: 0 };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(88, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: { seconds },
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: sky,
    }),
  );
  dome.position.y = 1.65;
  dome.renderOrder = -10;
  scene.add(dome);

  // Three bands of faceted ridges. The nearer foothills emerge from warm
  // valley haze, with a bright saddle below the setting sun.
  for (const [z, altitude, tint] of [
    [48, 0.248, 0xb27780],
    [35, 0.207, 0x805e73],
    [15, 0.137, 0x4d465e],
  ]) {
    const ridge = new THREE.PlaneGeometry(z * 2.7, z * 0.5, 300, 10);
    const pos = ridge.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / z;
      const t = Math.floor(i / 301) * 0.1;
      const f = x * 27 + z;
      const crest = Math.sin(f * 0.44) * 0.036 + Math.cos(f) * 0.013 + Math.sin(f * 3) * 0.008 + rand() * 0.012;
      const y = altitude + crest - 0.047 * Math.exp(-((x + 0.226) ** 2) * 65) - t * 0.41;
      pos.setXYZ(i, x * z, 1.65 + z * y, -z * (1 - t * 0.28 - 0.025 * rand()));
      const glow = 0.48 * Math.exp(-((x + 0.226) ** 2) * 47);
      const c = new THREE.Color(tint).lerp(new THREE.Color(0xffb372), glow + Math.min(0.43, t * 1.95));
      c.multiplyScalar(0.94 + rand() * 0.16).toArray(colors, i * 3);
    }
    ridge.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    scene.add(
      new THREE.Mesh(ridge, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide })),
    );
  }

  const blocks: { mat: THREE.Matrix4; color: THREE.Color }[] = [];
  function block(x: number, y: number, z: number, w: number, h: number, d: number, tint: number, angle = 0) {
    const mat = new THREE.Matrix4().makeRotationZ(angle);
    mat.scale(new THREE.Vector3(w, h, d)).setPosition(x, 1.65 + y, -z);
    const color = new THREE.Color(tint).lerp(
      new THREE.Color(0xf6a986),
      Math.min(0.61, (z - 16) * 0.044 + 0.21 * Math.exp(-((x / z + 0.226) ** 2) * 38)),
    );
    blocks.push({ mat, color });
  }
  for (const [center, depth, base] of [
    [8, 21, 4.18],
    [-13, 24, 4.55],
    [2.66, 25, 3.56],
  ]) {
    block(center, base - 1.5, depth, 10, 3, 2, 0x534661);
    for (let i = 0; i < 76; i++) {
      const x = center + (rand() - 0.5) * 10;
      const z = depth - rand() * 3;
      const h = base + rand() * 0.82 + Math.exp(-((x - center) ** 2) * 0.83) * rand() * (center === 8 ? 3.6 : 1.52);
      const w = 0.09 + rand() * 0.44;
      const tint = rand() > 0.65 ? 0x675467 : 0x473d53;
      block(x, h / 2, z, w, h, w, tint);
      block(x - w * 0.42, h / 2, z - 0.01, w * 0.16, h, w + 0.02, 0xb47765);
      block(x, h - 0.19, z, w + 0.07, 0.11, w + 0.07, 0x43384e);
      if (i % 3 === 0) {
        block(x, h + 0.43, z, 0.031, 0.93, 0.031, tint);
        block(x, h + 0.88, z, 0.053, 0.053, 0.053, 0xff6d2e);
      }
      for (let j = 0; j < 6; j++) {
        if (rand() > 0.59) block(x, h - 0.33 - j * 0.115, z - w / 2 - 0.02, w * 0.54, 0.025, 0.026, 0xffbc78);
      }
    }
    const x = center - 2.28,
      y = base + 1.9;
    block(x, y / 2, depth - 2, 0.086, y, 0.08, 0x473d53);
    block(x - 0.48, y, depth - 2, 2, 0.105, 0.07, 0x473d53, 0.19);
    block(x - 1.3, y - 0.72, depth - 2, 0.018, 1.08, 0.018, 0x534661);
  }
  const city = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    blocks.length,
  );
  blocks.forEach(({ mat, color }, i) => {
    city.setMatrixAt(i, mat);
    city.setColorAt(i, color);
  });
  scene.add(city);
  return (elapsed: number) => {
    seconds.value = elapsed;
  };
}
