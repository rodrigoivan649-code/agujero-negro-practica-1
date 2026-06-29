import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const CONFIG = {
  inclination: 60,
  diskInner: 2.0,
  diskOuter: 14.0,
  diskParticles: 40000,
  galaxyStars: 30000,
  fieldStars: 10000,
  numPlanets: 4,
  bhMass: 1.0,
  autoZoomSpeed: 0.15,
  bloomStrength: 0.9,
  bloomRadius: 0.4,
  bloomThreshold: 0.05
};

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.position.set(0, 8, 28);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 3;
controls.maxDistance = 150;
controls.target.set(0, 0, 0);
controls.update();

const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

let blackHoleScreenPos = new THREE.Vector2(0.5, 0.5);

const LensShader = {
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    bhScreenPos: { value: new THREE.Vector2(0.5, 0.5) },
    rs: { value: 80.0 },
    strength: { value: 1.0 }
  },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform vec2 bhScreenPos;
    uniform float rs;
    uniform float strength;
    varying vec2 vUv;

    void main(){
      vec2 uv=vUv;
      vec2 pixel=uv*resolution;
      vec2 bhPix=bhScreenPos*resolution;
      vec2 delta=pixel-bhPix;
      float dist=length(delta);
      float eps=rs*0.35;
      float r=max(dist,eps);
      float deflect=2.0*rs*rs/(r-rs*0.35);
      float shift=deflect*0.12*strength;
      vec2 dir=delta/r;
      vec2 sampledPix=pixel+dir*shift;
      vec2 sampUV=clamp(sampledPix/resolution,0.001,0.999);
      vec4 col=texture(tDiffuse,sampUV);
      float ringR=rs*2.8;
      float ring=exp(-pow((r-ringR)/4.0,2.0));
      col.rgb+=ring*1.2*vec3(1.0,0.85,0.55);
      float shadow=smoothstep(rs*2.2,0.0,r);
      col.rgb*=1.0-shadow*0.97;
      float glow=exp(-r*r/(rs*rs*1.5));
      col.rgb+=glow*0.08*vec3(0.3,0.5,1.0);
      gl_FragColor=col;
    }
  `
};

const lensPass = new ShaderPass(LensShader);
composer.addPass(lensPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  CONFIG.bloomStrength, CONFIG.bloomRadius, CONFIG.bloomThreshold
);
bloomPass.renderToScreen = true;
composer.addPass(bloomPass);

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
let audioSource = null;
let audioGain = null;
let audioPlaying = false;
let audioBuffer = null;

async function initAudio() {
  const exts = ['mp3','ogg','wav','m4a','flac','aac','opus'];
  let url = null;
  for (const ext of exts) {
    try {
      const resp = await fetch(`z.${ext}`, { method: 'HEAD' });
      if (resp.ok) { url = `z.${ext}`; break; }
    } catch {}
  }
  if (!url) {
    try {
      const resp = await fetch('z', { method: 'HEAD' });
      if (resp.ok) url = 'z';
    } catch {}
  }
  if (!url) return;
  try {
    const resp = await fetch(url);
    const buf = await resp.arrayBuffer();
    audioBuffer = await audioCtx.decodeAudioData(buf);
    audioGain = audioCtx.createGain();
    audioGain.gain.value = 0.5;
    audioGain.connect(audioCtx.destination);
    audioPlaying = true;
    document.getElementById('btnMusic').classList.add('active');
  } catch {}
}

function toggleMusic() {
  if (!audioBuffer) return;
  if (audioPlaying) {
    if (audioSource) audioSource.stop();
    audioPlaying = false;
    document.getElementById('btnMusic').classList.remove('active');
  } else {
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = audioBuffer;
    audioSource.loop = true;
    audioSource.connect(audioGain);
    audioSource.start(0);
    audioPlaying = true;
    document.getElementById('btnMusic').classList.add('active');
  }
}

function createGalaxy() {
  const group = new THREE.Group();
  const numArms = 3;
  const bulgeRadius = 4;
  const galRadius = 65;
  const twist = 0.3;
  const heightScale = 2.0;
  const starCount = CONFIG.galaxyStars;

  const pos = new Float32Array(starCount * 3);
  const col = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);

  const tempCol = new THREE.Color();

  function starColor() {
    const r = Math.random();
    if (r < 0.00003) return tempCol.setRGB(0.25,0.35,1.0);
    if (r < 0.001) return tempCol.setRGB(0.4,0.55,1.0);
    if (r < 0.01) return tempCol.setRGB(0.7,0.75,1.0);
    if (r < 0.05) return tempCol.setRGB(1.0,0.95,0.75);
    if (r < 0.15) return tempCol.setRGB(1.0,0.9,0.5);
    if (r < 0.35) return tempCol.setRGB(1.0,0.65,0.3);
    return tempCol.setRGB(1.0,0.3,0.1);
  }

  let i = 0;
  while (i < starCount) {
    const isBulge = i < starCount * 0.15;
    let r, theta, y;
    if (isBulge) {
      r = Math.random() * bulgeRadius;
      theta = Math.random() * 2 * Math.PI;
      y = (Math.random() - 0.5) * heightScale * 0.3;
    } else {
      const arm = Math.floor(Math.random() * numArms);
      r = bulgeRadius + Math.random() * (galRadius - bulgeRadius);
      const scatter = 0.3 + 0.5 * (r / galRadius);
      theta = arm * (2 * Math.PI / numArms) + r * twist + (Math.random() - 0.5) * scatter;
      y = (Math.random() - 0.5) * heightScale * (r / galRadius) * 0.4;
    }
    pos[i * 3] = r * Math.cos(theta);
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = r * Math.sin(theta);

    const c = starColor();
    const bright = 0.3 + Math.random() * 0.7;
    col[i * 3] = c.r * bright;
    col[i * 3 + 1] = c.g * bright;
    col[i * 3 + 2] = c.b * bright;

    const sizeBase = isBulge ? 0.5 : 0.15;
    sizes[i] = sizeBase + Math.random() * (isBulge ? 0.8 : 0.4);
    i++;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

  const tex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0,'rgba(255,255,255,1)');
    g.addColorStop(0.1,'rgba(255,220,180,0.8)');
    g.addColorStop(0.5,'rgba(255,200,100,0.3)');
    g.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0,0,64,64);
    return new THREE.CanvasTexture(c);
  })();

  const mat = new THREE.PointsMaterial({
    size: 0.5, vertexColors: true, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    map: tex
  });

  const stars = new THREE.Points(geo, mat);
  stars.rotation.x = -0.3;
  group.add(stars);

  const fieldPos = new Float32Array(CONFIG.fieldStars * 3);
  const fieldCol = new Float32Array(CONFIG.fieldStars * 3);
  for (let i = 0; i < CONFIG.fieldStars; i++) {
    const r = 80 + Math.random() * 500;
    const theta = Math.random() * 2 * Math.PI;
    const phi = Math.acos(2 * Math.random() - 1);
    fieldPos[i*3] = r * Math.sin(phi) * Math.cos(theta);
    fieldPos[i*3+1] = r * Math.cos(phi);
    fieldPos[i*3+2] = r * Math.sin(phi) * Math.sin(theta);
    const b = 0.2 + Math.random() * 0.8;
    fieldCol[i*3] = b; fieldCol[i*3+1] = b; fieldCol[i*3+2] = b * (0.8 + Math.random() * 0.2);
  }
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.BufferAttribute(fieldPos, 3));
  fGeo.setAttribute('color', new THREE.BufferAttribute(fieldCol, 3));
  const fMat = new THREE.PointsMaterial({
    size: 0.3, vertexColors: true, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    map: tex
  });
  const fStars = new THREE.Points(fGeo, fMat);
  group.add(fStars);

  for (let q = 0; q < 5; q++) {
    const qR = 100 + Math.random() * 300;
    const qTheta = Math.random() * 2 * Math.PI;
    const qPhi = Math.acos(2 * Math.random() - 1);
    const qPos = new THREE.Vector3(
      qR * Math.sin(qPhi) * Math.cos(qTheta),
      qR * Math.cos(qPhi),
      qR * Math.sin(qPhi) * Math.sin(qTheta)
    );
    const qParticles = 200;
    const qp = new Float32Array(qParticles * 3);
    const qc = new Float32Array(qParticles * 3);
    const qs = new Float32Array(qParticles);
    const hue = 0.5 + Math.random() * 0.3;
    for (let j = 0; j < qParticles; j++) {
      const spread = 2 + Math.random() * 4;
      const dir = new THREE.Vector3(Math.random()-0.5, Math.random()-0.5, Math.random()-0.5).normalize();
      qp[j*3] = qPos.x + dir.x * spread;
      qp[j*3+1] = qPos.y + dir.y * spread * 0.3;
      qp[j*3+2] = qPos.z + dir.z * spread;
      const c = new THREE.Color().setHSL(hue, 0.8, 0.5 + Math.random() * 0.5);
      qc[j*3] = c.r; qc[j*3+1] = c.g; qc[j*3+2] = c.b;
      qs[j] = 0.5 + Math.random() * 1.5;
    }
    const qGeo = new THREE.BufferGeometry();
    qGeo.setAttribute('position', new THREE.BufferAttribute(qp, 3));
    qGeo.setAttribute('color', new THREE.BufferAttribute(qc, 3));
    qGeo.setAttribute('size', new THREE.BufferAttribute(qs, 1));
    const qMat = new THREE.PointsMaterial({
      size: 1.5, vertexColors: true, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, map: tex
    });
    const quasar = new THREE.Points(qGeo, qMat);
    quasar.userData = { baseOpacity: 0.4 + Math.random() * 0.4, phase: Math.random() * 10, speed: 0.5 + Math.random() };
    group.add(quasar);
  }

  return group;
}

function createAccretionDisk() {
  const count = CONFIG.diskParticles;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const velDir = new Float32Array(count);
  const tempCol = new THREE.Color();

  const inner = CONFIG.diskInner;
  const outer = CONFIG.diskOuter;

  for (let i = 0; i < count; i++) {
    const r = inner + Math.random() * (outer - inner);
    const theta = Math.random() * 2 * Math.PI;
    const thickness = 0.15 + 0.5 * (1 - (r - inner) / (outer - inner));
    const h = (Math.random() - 0.5) * thickness;

    pos[i * 3] = r * Math.cos(theta);
    pos[i * 3 + 1] = h;
    pos[i * 3 + 2] = r * Math.sin(theta);

    const t = (r - inner) / (outer - inner);
    tempCol.lerpColors(
      new THREE.Color(0.3, 0.6, 1.0),
      new THREE.Color(1.0, 0.15, 0.02),
      Math.pow(t, 0.6)
    );
    const bright = 0.6 + 0.4 * (1 - t);
    col[i * 3] = tempCol.r * bright;
    col[i * 3 + 1] = tempCol.g * bright;
    col[i * 3 + 2] = tempCol.b * bright;

    sizes[i] = 0.04 + 0.12 * (1 - t) + Math.random() * 0.03;

    const omega = 1.0 / Math.pow(r, 1.5);
    velDir[i] = omega > 0.01 ? omega : 0.01;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('customColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('cSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('velDir', new THREE.BufferAttribute(velDir, 1));

  const tex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0,'rgba(255,255,255,1)');
    g.addColorStop(0.3,'rgba(255,200,150,0.7)');
    g.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0,0,64,64);
    return new THREE.CanvasTexture(c);
  })();

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uTexture: { value: tex }
    },
    vertexShader: `
      attribute float cSize;
      attribute vec3 customColor;
      attribute float velDir;
      uniform float uTime;
      uniform vec3 uCamPos;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = customColor;
        vec3 pos = position;
        float angle = velDir * uTime * 0.3;
        float c = cos(angle);
        float s = sin(angle);
        vec3 rPos = vec3(pos.x*c - pos.z*s, pos.y, pos.x*s + pos.z*c);
        vec3 vel = vec3(-rPos.z, 0.0, rPos.x);
        float velLen = length(vel);
        vec3 velN = velLen > 0.001 ? vel/velLen : vec3(0.0,0.0,1.0);
        vec3 viewDir = normalize(uCamPos - rPos);
        float doppler = 1.0 + 0.35 * dot(velN, viewDir);
        vColor *= doppler;
        float dist = length(rPos);
        float t = clamp((dist - 2.0) / 12.0, 0.0, 1.0);
        vAlpha = 0.7 + 0.3 * (1.0 - t);
        vec4 mvPos = modelViewMatrix * vec4(rPos, 1.0);
        gl_PointSize = cSize * (400.0 / -mvPos.z);
        gl_PointSize = clamp(gl_PointSize, 1.0, 25.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTexture;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 tex = texture(uTexture, gl_PointCoord);
        if (tex.a < 0.01) discard;
        gl_FragColor = vec4(vColor * tex.rgb, vAlpha * tex.a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  const points = new THREE.Points(geo, mat);
  return points;
}

function createBlackHole() {
  const group = new THREE.Group();

  const sphereGeo = new THREE.SphereGeometry(1.0, 48, 48);
  const sphereMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = 1.0 - abs(dot(vNormal, vViewDir));
        rim = pow(rim, 3.0);
        float glow = rim * 0.6;
        float pulse = 0.95 + 0.05 * sin(uTime * 0.5);
        vec3 col = vec3(0.0);
        col += vec3(0.15, 0.08, 0.3) * glow * pulse;
        col += vec3(0.3, 0.15, 0.6) * glow * glow * 0.5;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const sphere = new THREE.Mesh(sphereGeo, sphereMat);
  group.add(sphere);

  const ringGeo = new THREE.RingGeometry(1.35, 1.65, 128);
  const ringMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float dist = length(vUv - 0.5) * 2.0;
        float glow = exp(-pow((dist - 1.0) * 8.0, 2.0));
        float pulse = 0.9 + 0.1 * sin(uTime * 0.8 + vUv.x * 10.0);
        vec3 col = vec3(1.0, 0.85, 0.5) * glow * 0.8 * pulse;
        float bright = 0.5 + 0.5 * sin(vUv.x * 20.0 + uTime * 2.0);
        col += vec3(1.0, 0.9, 0.6) * glow * bright * 0.3;
        gl_FragColor = vec4(col, glow * 0.9);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  group.add(ring);

  const jetCount = 2000;
  const jPos = new Float32Array(jetCount * 3);
  const jCol = new Float32Array(jetCount * 3);
  const jSize = new Float32Array(jetCount);
  for (let i = 0; i < jetCount; i++) {
    const r = Math.random() * 2.5;
    const theta = Math.random() * 2 * Math.PI;
    const dir = Math.random() > 0.5 ? 1 : -1;
    const h = dir * (0.5 + Math.random() * 6.0);
    const spread = 0.1 + 0.3 * (h / 6.0);
    jPos[i*3] = r * spread * Math.cos(theta);
    jPos[i*3+1] = h;
    jPos[i*3+2] = r * spread * Math.sin(theta);
    const t = Math.abs(h) / 6.5;
    const c = new THREE.Color().lerpColors(
      new THREE.Color(0.5, 0.7, 1.0),
      new THREE.Color(0.1, 0.15, 0.5),
      t
    );
    jCol[i*3] = c.r * (1 - t * 0.5);
    jCol[i*3+1] = c.g * (1 - t * 0.5);
    jCol[i*3+2] = c.b * (1 - t * 0.5);
    jSize[i] = 0.03 + 0.08 * (1 - t);
  }
  const jGeo = new THREE.BufferGeometry();
  jGeo.setAttribute('position', new THREE.BufferAttribute(jPos, 3));
  jGeo.setAttribute('color', new THREE.BufferAttribute(jCol, 3));
  jGeo.setAttribute('size', new THREE.BufferAttribute(jSize, 1));
  const jMat = new THREE.PointsMaterial({
    size: 0.1, vertexColors: true, transparent: true, opacity: 0.4,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
  });
  const jets = new THREE.Points(jGeo, jMat);
  group.add(jets);

  return group;
}

function createPlanets() {
  const group = new THREE.Group();
  const planets = [];

  const colors = [
    { base: 0x4a90d9, atmos: 0x6bb8ff, name: 'Azur' },
    { base: 0xd9644a, atmos: 0xff8a6b, name: 'Ignis' },
    { base: 0x7ac97a, atmos: 0x9ae89a, name: 'Verdant' },
    { base: 0xc9a87a, atmos: 0xe8c89a, name: 'Desert' }
  ];

  for (let i = 0; i < CONFIG.numPlanets; i++) {
    const radius = 8 + i * 6 + Math.random() * 2;
    const angle = Math.random() * 2 * Math.PI;
    const speed = 0.08 / Math.pow(radius, 0.5);
    const size = 0.25 + Math.random() * 0.15;
    const tilt = (Math.random() - 0.5) * 0.3;
    const tex = (() => {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 128;
      const ctx = c.getContext('2d');
      const col = new THREE.Color(colors[i].base);
      const r = col.r * 255, g = col.g * 255, b = col.b * 255;
      const imgData = ctx.createImageData(256, 128);
      for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 256; x++) {
          const idx = (y * 256 + x) * 4;
          const noise = (Math.sin(x * 0.1 + y * 0.05) * Math.cos(y * 0.08 + x * 0.03) + 1) * 0.5;
          const noise2 = (Math.sin(x * 0.05 + y * 0.1) * 0.5 + 0.5);
          const v = 0.6 + noise * 0.3 + noise2 * 0.1;
          imgData.data[idx] = r * v;
          imgData.data[idx+1] = g * v;
          imgData.data[idx+2] = b * v;
          imgData.data[idx+3] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
      const tx = new THREE.CanvasTexture(c);
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
      return tx;
    })();

    const geo = new THREE.SphereGeometry(size, 32, 32);
    const mat = new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.7, metalness: 0.1, emissive: new THREE.Color(colors[i].base).multiplyScalar(0.05)
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData = {
      orbitRadius: radius, orbitAngle: angle, orbitSpeed: speed,
      tilt: tilt, size: size, color: colors[i], decayRate: 0.0001 + Math.random() * 0.0003,
      trailParticles: [], maxTrail: 800
    };
    const x = radius * Math.cos(angle);
    const z = radius * Math.sin(angle);
    mesh.position.set(x, 0, z);
    group.add(mesh);
    planets.push(mesh);

    const atmosMat = new THREE.MeshStandardMaterial({
      color: colors[i].atmos, transparent: true, opacity: 0.15, side: THREE.BackSide, roughness: 0.3
    });
    const atmos = new THREE.Mesh(new THREE.SphereGeometry(size * 1.15, 24, 24), atmosMat);
    mesh.add(atmos);
  }

  return { group, planets };
}

function createDebrisSystems(planets) {
  const systems = [];
  for (const planet of planets) {
    const count = planet.userData.maxTrail;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const opacity = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i*3] = pos[i*3+1] = pos[i*3+2] = 0;
      col[i*3] = col[i*3+1] = col[i*3+2] = 0;
      sizes[i] = 0;
      opacity[i] = 0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('dColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('dSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('dOpacity', new THREE.BufferAttribute(opacity, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: { uTexture: { value: createGlowTexture() } },
      vertexShader: `
        attribute float dSize;
        attribute float dOpacity;
        attribute vec3 dColor;
        varying float vOpacity;
        varying vec3 vColor;
        void main() {
          vOpacity = dOpacity;
          vColor = dColor;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = dSize * (200.0 / -mvPos.z);
          gl_PointSize = clamp(gl_PointSize, 0.0, 30.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uTexture;
        varying float vOpacity;
        varying vec3 vColor;
        void main() {
          vec4 tex = texture(uTexture, gl_PointCoord);
          gl_FragColor = vec4(tex.rgb * vColor, tex.a * vOpacity);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    systems.push({ points, planet, geo, mat, index: 0, count: 0, pos, col, sizes, opacity });
  }
  return systems;
}

function createGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(255,255,255,1)');
  g.addColorStop(0.1,'rgba(255,200,150,0.6)');
  g.addColorStop(0.4,'rgba(200,150,100,0.2)');
  g.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0,0,64,64);
  return new THREE.CanvasTexture(c);
}

const galaxy = createGalaxy();
scene.add(galaxy);

const bhGroup = createBlackHole();
bhGroup.rotation.x = CONFIG.inclination * Math.PI / 180;
scene.add(bhGroup);

const disk = createAccretionDisk();
disk.rotation.x = CONFIG.inclination * Math.PI / 180;
scene.add(disk);

const planetData = createPlanets();
planetData.group.rotation.x = CONFIG.inclination * Math.PI / 180;
scene.add(planetData.group);

const debrisSystems = createDebrisSystems(planetData.planets);
for (const ds of debrisSystems) {
  ds.points.rotation.x = CONFIG.inclination * Math.PI / 180;
  scene.add(ds.points);
}

const ambientLight = new THREE.AmbientLight(0x222244, 0.3);
scene.add(ambientLight);

const pointLight = new THREE.PointLight(0xff8844, 2, 30);
pointLight.position.set(2, 1, 2);
scene.add(pointLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 0.5);
dirLight.position.set(1, 2, 1);
scene.add(dirLight);

let paused = false;
let autoZoom = true;
let zoomPhase = 0;
let totalTime = 0;

function updateDebris(delta) {
  for (const ds of debrisSystems) {
    const p = ds.planet;
    const pPos = new THREE.Vector3();
    p.getWorldPosition(pPos);
    const col = new THREE.Color(p.userData.color.base);
    const t = p.userData.orbitRadius;
    const decayFactor = Math.max(0, Math.min(1, (t - 1) / 7));
    ds.index = (ds.index + 1) % ds.pos.length;
    ds.pos[ds.index * 3] = pPos.x + (Math.random() - 0.5) * 0.1;
    ds.pos[ds.index * 3 + 1] = pPos.y + (Math.random() - 0.5) * 0.05;
    ds.pos[ds.index * 3 + 2] = pPos.z + (Math.random() - 0.5) * 0.1;
    const c = col.clone().lerp(new THREE.Color(1.0, 0.5, 0.1), decayFactor);
    ds.col[ds.index * 3] = c.r;
    ds.col[ds.index * 3 + 1] = c.g;
    ds.col[ds.index * 3 + 2] = c.b;
    ds.sizes[ds.index] = 0.02 + 0.06 * (1 - decayFactor) + Math.random() * 0.04;
    ds.opacity[ds.index] = 0.3 + 0.7 * (1 - decayFactor);
    ds.count = Math.min(ds.count + 1, ds.pos.length);

    const posAttr = ds.geo.getAttribute('position');
    const colAttr = ds.geo.getAttribute('dColor');
    const sizeAttr = ds.geo.getAttribute('dSize');
    const opAttr = ds.geo.getAttribute('dOpacity');

    for (let k = 0; k < ds.count; k++) {
      const idx = (ds.index - k + ds.pos.length) % ds.pos.length;
      const fade = 1 - k / ds.count;
      posAttr.array[k*3] = ds.pos[idx*3];
      posAttr.array[k*3+1] = ds.pos[idx*3+1];
      posAttr.array[k*3+2] = ds.pos[idx*3+2];
      colAttr.array[k*3] = ds.col[idx*3] * fade;
      colAttr.array[k*3+1] = ds.col[idx*3+1] * fade;
      colAttr.array[k*3+2] = ds.col[idx*3+2] * fade;
      sizeAttr.array[k] = ds.sizes[idx] * fade;
      opAttr.array[k] = ds.opacity[idx] * fade * fade;
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    opAttr.needsUpdate = true;
    ds.geo.setDrawRange(0, ds.count);
  }
}

function animate() {
  requestAnimationFrame(animate);

  if (!paused) {
    totalTime += 0.016;
    const dt = controls.enabled ? 0.016 : 0.016;

    disk.material.uniforms.uTime.value = totalTime;
    disk.material.uniforms.uCamPos.value.copy(camera.position);

    bhGroup.children.forEach(child => {
      if (child.material && child.material.uniforms && child.material.uniforms.uTime) {
        child.material.uniforms.uTime.value = totalTime;
      }
    });

    for (const p of planetData.planets) {
      const user = p.userData;
      if (user.orbitRadius > 1.5) {
        user.orbitRadius -= user.decayRate * 0.5;
        user.orbitAngle += user.orbitSpeed * 1.5;
      }
      const r = user.orbitRadius;
      const a = user.orbitAngle;
      p.position.x = r * Math.cos(a);
      p.position.z = r * Math.sin(a);
      p.rotation.y += 0.01;
      p.rotation.x = user.tilt;

      if (r < 2.5) {
        const strain = 1 + (2.5 - r) * 0.3;
        p.scale.set(strain, 1 / Math.sqrt(strain), 1 / Math.sqrt(strain));
        p.material.emissive.setHex(user.color.base);
        p.material.emissiveIntensity = (2.5 - r) * 0.3;
      }
      if (r < 1.5) {
        p.visible = false;
      }
    }

    updateDebris(dt);

    galaxy.children.forEach((child, idx) => {
      if (child.isPoints && child.material.opacity !== undefined && idx > 0) {
        const data = child.userData;
        if (data && data.baseOpacity) {
          child.material.opacity = data.baseOpacity + 0.3 * Math.sin(totalTime * data.speed + data.phase);
        }
      }
    });

    if (autoZoom) {
      zoomPhase += CONFIG.autoZoomSpeed * 0.016;
      const zoomTarget = 8 + 22 * (0.5 + 0.5 * Math.sin(zoomPhase));
      if (!controls.enabled) {
        const currentDist = camera.position.length();
        const targetPos = camera.position.clone().normalize().multiplyScalar(zoomTarget);
        camera.position.lerp(targetPos, 0.02);
      }
    }

    controls.update();

    const bhWorldPos = new THREE.Vector3(0, 0, 0);
    bhWorldPos.project(camera);
    blackHoleScreenPos.set(
      bhWorldPos.x * 0.5 + 0.5,
      bhWorldPos.y * 0.5 + 0.5
    );
    lensPass.uniforms.bhScreenPos.value.copy(blackHoleScreenPos);
    lensPass.uniforms.rs.value = 65 / Math.max(camera.position.length() * 0.8, 1);
    lensPass.uniforms.strength.value = 1.0;

    const dist = camera.position.length();
    bloomPass.strength = CONFIG.bloomStrength * (0.6 + 0.4 * Math.max(0, Math.min(1, (30 - dist) / 25)));

    composer.render();
  }
}

let resizeTimeout;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimeout);
  resizeTimeout = setTimeout(() => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    lensPass.uniforms.resolution.value.set(w, h);
  }, 100);
});

document.getElementById('btnPause').addEventListener('click', () => {
  paused = !paused;
  document.getElementById('btnPause').textContent = paused ? '▶' : '⏸';
  document.getElementById('btnPause').classList.toggle('active', paused);
});

document.getElementById('btnZoomToggle').addEventListener('click', () => {
  autoZoom = !autoZoom;
  controls.enabled = !autoZoom;
  document.getElementById('btnZoomToggle').classList.toggle('active', autoZoom);
  if (autoZoom) {
    camera.position.set(0, 8, 28);
    controls.target.set(0, 0, 0);
  }
});
document.getElementById('btnZoomToggle').classList.add('active');

document.getElementById('btnReset').addEventListener('click', () => {
  camera.position.set(0, 8, 28);
  controls.target.set(0, 0, 0);
  controls.update();
  zoomPhase = 0;
});

document.getElementById('btnMusic').addEventListener('click', toggleMusic);

document.addEventListener('keydown', (e) => {
  if (e.key === ' ') { e.preventDefault(); document.getElementById('btnPause').click(); }
  if (e.key === 'f' || e.key === 'F') document.getElementById('btnZoomToggle').click();
  if (e.key === 'm' || e.key === 'M') document.getElementById('btnMusic').click();
});

let loaded = false;
function hideLoading() {
  if (loaded) return;
  loaded = true;
  document.getElementById('loading').classList.add('hidden');
}
setTimeout(hideLoading, 3000);

const origRender = composer.render.bind(composer);
composer.render = function() {
  origRender();
  hideLoading();
};

initAudio();

animate();
