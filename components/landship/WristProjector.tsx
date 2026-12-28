import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Wrist-local coordinates. +X runs down the hand, +Z faces out of the lens.
// Batch the stationary pieces into a single draw per material.
function makeArm() {
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>()
  const surface = (color: number, metalness = .4, roughness = .56) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness })
  // A fine twill pattern follows the folds instead of sliding with the camera.
  const pixels = new Uint8Array(64*64*4)
  for (let y=0; y<64; y++) for (let x=0; x<64; x++) {
    const tone = (x+y)%8<3 ? 161 : 245
    pixels.set([tone,tone,tone,255],(x+y*64)*4)
  }
  const weave = new THREE.DataTexture(pixels,64,64)
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping
  weave.magFilter = THREE.LinearFilter
  weave.minFilter = THREE.LinearMipmapLinearFilter
  weave.generateMipmaps = true
  weave.needsUpdate = true
  const sleeve = surface(0x222e41, .05, .82)
  sleeve.map = weave
  const glove = surface(0x242938, .12, .68)
  const rubber = surface(0x0c1018, .13, .7)
  const steel = surface(0x73808e, .73, .3)
  const shell = surface(0x394555, .53, .41)
  const trim = surface(0xc6c9c6, .53, .4)
  const blue = surface(0x3687a7, .36)
  const yellow = new THREE.MeshBasicMaterial({ color: 0xffe756 })
  const core = new THREE.MeshBasicMaterial({ color: 0xffffce })

  function add(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    if (material !== sleeve) g.deleteAttribute('uv')
    g.translate(x, y, z)
    if (!batches.has(material)) batches.set(material, [])
    batches.get(material)!.push(g)
  }
  function plate(material: THREE.Material, x: number, y: number, z: number,
    width: number, height: number, depth: number, angle = 0, bevel = .045, tilt = 0) {
    add(new RoundedBoxGeometry(width, height, depth, 2, bevel).rotateY(tilt).rotateZ(angle), material, x, y, z)
  }
  // A sleeve of elliptical cross-sections. Vary the seam radii for cloth folds.
  type Ring = [x: number, width: number, depth: number, y?: number, z?: number]
  function loft(material: THREE.Material, rings: Ring[], folds = 0) {
    const vertices: number[] = []
    const uv: number[] = []
    const indices: number[] = []
    const n = 40
    rings.forEach(([x, width, depth, y = 0, z = -1.06], i) => {
      for (let j = 0; j < n; j++) {
        const a = j / n * 2 * Math.PI
        const r = 1 + folds * Math.sin(a * 7 - x * 1.5) * Math.sin(a * 2 + 3 * x)
        uv.push(x*3.5,j*28/n)
        vertices.push(x + folds * Math.sin(a * 3 + x), y + Math.cos(a) * width * r, z + Math.sin(a) * depth * r)
        if (i) {
          const u = (i - 1) * n + j
          const v = (i - 1) * n + (j + 1) % n
          indices.push(u, v, u+n, v, v+n, u+n)
        }
      }
    })
    const mesh = new THREE.BufferGeometry()
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    mesh.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    mesh.setIndex(indices)
    mesh.computeVertexNormals()
    add(mesh, material)
  }
  function band(x: number, w: number, r: number, material: THREE.Material) {
    loft(material, [[x-w, r-.13, r-.21], [x-w*.84,r,r-.08], [x+w*.84,r,r-.08], [x+w,r-.13,r-.21]])
  }
  loft(sleeve, [[-14,2.2,2],[-6,1.68,1.46],[-5.1,1.49,1.24],[-4.7,1.66,1.4],
    [-4.4,1.62,1.45],[-3.9,1.4,1.25],[-3.8,1.29,1.2],[-3.5,1.48,1.34],[-3.3,1.54,1.33],
    [-3,1.36,1.2],[-2.85,1.29,1.12],[-2.4,1.42,1.25],[-2.24,1.29,1.22],[-2,1.15,1.04],[-1,.84,.75]], .1)
  band(-4.02,.2,1.54,rubber)
  band(-4.1,.025,1.56,blue)
  band(-3.97,.026,1.56,blue)
  band(-2.1,.12,1.27,blue)
  band(-1.72,.31,1.22,rubber)
  band(-1.45,.085,1.24,trim)
  band(-1.24,.16,1.13,shell)
  plate(shell,-1.8,0,.1,.39,1.36,.13)
  for (let i=0; i<6; i++) plate(i===1 ? yellow : steel,-1.8,i*.18-.45,.17,.22,.046,.025)
  // Glove, thumb and four articulated fingers, curled away from the viewer.
  loft(glove,[[-1.35,1,.89],[.84,.87,.65],[1.25,.87,.7],[1.68,1.04,.77],
    [2.48,1.2,.83],[3.02,1.17,.78],[3.36,1.04,.65],[3.5,.75,.3],[3.55,.1,.06]],.024)
  band(.91,.15,.98,rubber)
  band(1.08,.055,.94,blue)
  plate(glove,2.3,-1,-1.26,1.66,.68,.91,-.57,.31,.27)
  plate(rubber,2.84,-1.34,-1.55,.93,.54,.73,-.15,.24,.44)
  for (let i=0; i<4; i++) {
    const x = [3.22,3.35,3.23,3.02][i]
    const y = -.8+i*.54
    const z = i===3 ? -.79 : -.68
    plate(glove,x+.24,y,z-.39,1.55,.53,.76,0,.225,.84)
    plate(rubber,x+.44,y,z-.36,.22,.545,.78,0,.075,.84)
    plate(glove,x+.54,y,z-1.06,.93,.49,.6,0,.22,1.69)
    plate(rubber,x-.16,y,z+.15,.72,.52,.39,0,.17,.18)
    plate(shell,x-.13,y,z+.24,.61,.43,.31,0,.13,.18)
    plate(steel,x-.02,y,z+.39,.055,.22,.024,0,.01,.18)
    plate(rubber,x-.79,y,-.335,.85,.4,.15,(i-1.5)*.14,.06,-.1)
  }
  plate(rubber,1.79,0,-.32,1.05,1.47,.17,-.09,.08,-.09)
  plate(shell,1.78,0,-.245,.91,1.25,.16,-.09,.07,-.09)
  for (const dx of [0,.14,.28]) plate(trim,1.65+dx,0,-.153,.069,.51,.025,-.37)
  band(0,.79,1.04,rubber)
  plate(shell,0,0,-.29,1.76,1.93,.4,0,.16)
  plate(rubber,0,0,-.18,1.67,1.79,.34,0,.15)
  for (const side of [-1,1]) {
    plate(steel,0,side*.98,-.32,.94,.16,.22)
    plate(blue,0,side*1.08,-.32,.6,.08,.14)
    for (const dy of [-1,1]) {
      plate(steel,side*.72,dy*.66,-.14,.19,.35,.17,-side*dy*.28)
      plate(rubber,side*.72,dy*.66,-.047,.088,.115,.02,-side*dy*.28)
    }
  }
  function disc(r: number, d: number, z: number, mat: THREE.Material, sides=64) {
    add(new THREE.CylinderGeometry(r,r+.015,d,sides).rotateX(Math.PI/2),mat,0,0,z)
  }
  disc(.88,.19,-.05,shell,12)
  disc(.805,.12,.077,steel)
  disc(.75,.09,.134,rubber)
  disc(.636,.064,.18,steel)
  disc(.59,.06,.202,rubber)
  disc(.52,.05,.22,yellow)
  disc(.465,.05,.231,shell)
  disc(.38,.048,.254,rubber)
  disc(.258,.044,.28,yellow)
  disc(.206,.045,.305,core)
  for(let i=0; i<60; i++) {
    const a = i*Math.PI/30
    const big = i%5===0
    add(new THREE.BoxGeometry(big?.104:.04,big?.042:.018,.03).rotateZ(a),
      big?yellow:trim,Math.cos(a)*.697,Math.sin(a)*.697,.191)
  }
  for(let i=0; i<6; i++) {
    add(new THREE.TorusGeometry(.335,.013,5,20,.71).rotateZ(i*Math.PI/3),yellow,0,0,.285)
  }
  const arm = new THREE.Group()
  batches.forEach((parts, material) => {
    arm.add(new THREE.Mesh(mergeGeometries(parts), material))
    parts.forEach(g => g.dispose())
  })
  return arm
}

export default function WristProjector() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current!
    const renderer = new THREE.WebGLRenderer({ canvas: element, alpha:true, antialias:true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(26,1,.1,50)
    camera.position.z = 9
    const arm = makeArm()
    const rim = new THREE.DirectionalLight(0x96d7ff,4.6)
    rim.position.set(-2,5,1)
    const front = new THREE.DirectionalLight(0xdbe7ff,2)
    front.position.set(3,-1,5)
    const lamp = new THREE.PointLight(0xffde56,7,5)
    lamp.position.set(.25,1,.68)
    scene.add(arm, rim, front, lamp, new THREE.HemisphereLight(0xa6c4ff,0x567092,1.2))
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const pointer = new THREE.Vector2()
    const start = performance.now()
    let frame = 0
    function render() {
      const t = (performance.now()-start)/1000
      const progress = reduced ? 1 : 1-Math.pow(1-Math.min(t/.6,1),4)
      arm.rotation.set(-.69+pointer.y*.09-(1-progress)*.75, pointer.x*.13, .07+pointer.x*.022+(1-progress)*.34, 'ZXY')
      arm.position.set(-.025-pointer.x*.03,-.19-(1-progress)*3.4,0)
      renderer.render(scene,camera)
      if (progress<1) frame = requestAnimationFrame(render)
    }
    function update() {
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(render)
    }
    function move(event:PointerEvent) {
      pointer.set(event.clientX/window.innerWidth-.5,event.clientY/window.innerHeight-.5)
      update()
    }
    const resize = new ResizeObserver(() => {
      const { clientWidth:w, clientHeight:h } = element
      camera.aspect=w/h
      camera.updateProjectionMatrix()
      renderer.setSize(w,h,false)
      update()
    })
    resize.observe(element)
    if (!reduced) window.addEventListener('pointermove',move)
    return () => {
      resize.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove',move)
      arm.traverse(object => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose()
          object.material.map?.dispose()
          object.material.dispose()
        }
      })
      renderer.dispose()
    }
  },[])
  return <canvas aria-hidden ref={canvas} />
}
