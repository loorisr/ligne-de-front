import {
  DataTexture,
  LinearFilter,
  MeshLambertMaterial,
  RedFormat,
  UnsignedByteType,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { col } from './palette';

/** Valeurs partagées par tous les matériaux du monde. */
export const shared = {
  uFog: { value: null as DataTexture | null },
  uMapSize: { value: 96 },
  uTime: { value: 0 },
};

export function makeFogTexture(size: number): DataTexture {
  const t = new DataTexture(new Uint8Array(size * size), size, size, RedFormat, UnsignedByteType);
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  shared.uFog.value = t;
  shared.uMapSize.value = size;
  return t;
}

const FOG_FRAGMENT_HEAD = /* glsl */ `
uniform sampler2D uFog;
uniform float uMapSize;
varying vec2 vWorldXZ;
float fogAt(vec2 xz) {
  vec2 uv = xz / uMapSize;
  float e = 0.7 / uMapSize;
  return (texture2D(uFog, uv).r * 2.0
    + texture2D(uFog, uv + vec2(e, 0.0)).r + texture2D(uFog, uv - vec2(e, 0.0)).r
    + texture2D(uFog, uv + vec2(0.0, e)).r + texture2D(uFog, uv - vec2(0.0, e)).r) / 6.0;
}
vec3 applyFog(vec3 rgb, float f) {
  float l = dot(rgb, vec3(0.3, 0.55, 0.15));
  vec3 dim = mix(vec3(l), rgb, 0.5) * vec3(0.42, 0.45, 0.50);
  return mix(dim, rgb, smoothstep(0.52, 0.95, f));
}
`;

const WORLD_XZ = /* glsl */ `
#include <project_vertex>
{
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  #endif
  vWorldXZ = (modelMatrix * wp).xz;
}`;

function bind(shader: WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uFog = shared.uFog;
  shader.uniforms.uMapSize = shared.uMapSize;
  shader.uniforms.uTime = shared.uTime;
}

/**
 * Matériau des unités, bâtiments et décors instanciés.
 * aPart : 0 fixe, 1-2 jambes, 3 tourelle, 4 affût qui recule, 5 canon de tourelle,
 *         6 drapeau, 7 balancier, 8 outil, 9 chargement, 10 hélice, 11 antenne tournante,
 *         12 rotor horizontal.
 * iTeam : couleur du camp + luminosité. iAnim : phase, amplitude (ou décalage de l'antenne), angle ou charge, recul ou outil.
 */
export function modelMaterial(): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  mat.onBeforeCompile = (shader) => {
    bind(shader);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
attribute float aPart;
attribute float aTeam;
attribute vec3 aPivot;
attribute vec4 iTeam;
attribute vec4 iAnim;
uniform float uTime;
varying vec2 vWorldXZ;
varying float vLocalY;
varying float vCut;
vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
vLocalY = position.y;
vCut = iTeam.w < 0.0 ? iAnim.x : 99.0;
if (aPart > 0.5) {
  vec3 p = transformed - aPivot;
  if (aPart < 2.5) {
    float a = sin(iAnim.x + (aPart > 1.5 ? 3.14159 : 0.0)) * iAnim.y;
    p.xy = rot(p.xy, a);
  } else if (aPart < 3.5) {
    p.xz = rot(p.xz, iAnim.z);
  } else if (aPart < 4.5) {
    p.x -= iAnim.w * 0.22;
  } else if (aPart < 5.5) {
    p.x -= iAnim.w * 0.14;
    p.xz = rot(p.xz, iAnim.z);
  } else if (aPart < 6.5) {
    float d = length(p.xz);
    p.z += sin(uTime * 5.0 - d * 5.0 + instanceMatrix[3][0]) * 0.16 * d;
    p.y -= d * 0.08;
  } else if (aPart < 7.5) {
    p.xy = rot(p.xy, sin(uTime * 2.2 + instanceMatrix[3][0]) * 0.28);
  } else if (aPart < 8.5) {
    p.xy = rot(p.xy, iAnim.w);
  } else if (aPart < 9.5) {
    p *= iAnim.z;
  } else if (aPart < 10.5) {
    p.yz = rot(p.yz, iAnim.x);
  } else if (aPart < 11.5) {
    p.xz = rot(p.xz, uTime * 1.1 + iAnim.y);
  } else {
    p.xz = rot(p.xz, iAnim.x);
  }
  transformed = p + aPivot;
}
if (iTeam.w >= 0.0) transformed.y += abs(sin(iAnim.x)) * iAnim.y * 0.05;`,
      )
      .replace(
        '#include <color_vertex>',
        /* glsl */ `#include <color_vertex>
vColor.rgb = mix(vColor.rgb, iTeam.rgb * (0.35 + 0.65 * vColor.r / max(0.2, max(vColor.r, vColor.g))), aTeam) * abs(iTeam.w);`,
      )
      .replace('#include <project_vertex>', WORLD_XZ);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vLocalY;\nvarying float vCut;\n${FOG_FRAGMENT_HEAD}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vLocalY > vCut) discard;')
      .replace(
        '#include <tonemapping_fragment>',
        'gl_FragColor.rgb = applyFog(gl_FragColor.rgb, fogAt(vWorldXZ));\n#include <tonemapping_fragment>',
      );
  };
  return mat;
}

/**
 * Sol : relief en couleur là où l'on est passé, carte d'état-major sur papier
 * partout ailleurs.
 */
export function terrainMaterial(): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  mat.onBeforeCompile = (shader) => {
    bind(shader);
    shader.uniforms.uPaper = { value: col('#cdbf9b') };
    shader.uniforms.uInk = { value: col('#6d5a3c') };
    shader.uniforms.uWood = { value: col('#8fa070') };
    shader.uniforms.uBlue = { value: col('#7fa3b4') };
    shader.uniforms.uMudInk = { value: col('#b9a27a') };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aContour;\nattribute vec3 aKind;\nvarying vec2 vWorldXZ;\nvarying float vContour;\nvarying vec3 vKind;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvContour = aContour;\nvKind = aKind;')
      .replace('#include <project_vertex>', WORLD_XZ);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform vec3 uPaper, uInk, uWood, uBlue, uMudInk;
varying float vContour;
varying vec3 vKind;
${FOG_FRAGMENT_HEAD}
float line(float v, float w) { float d = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-4); return 1.0 - smoothstep(w, w + 1.0, d); }
vec3 paperMap() {
  vec2 p = vWorldXZ;
  vec3 c = uPaper;
  float grain = fract(sin(dot(floor(p * 7.0), vec2(12.9898, 78.233))) * 43758.5453);
  c *= 0.97 + 0.05 * grain;
  c = mix(c, uMudInk, vKind.z * 0.55);
  c = mix(c, uWood, smoothstep(0.35, 0.65, vKind.x) * 0.62);
  float hatch = smoothstep(0.35, 0.6, vKind.x) * step(0.62, sin(p.x * 9.0) * sin(p.y * 9.0) + 0.35);
  c = mix(c, uWood * 0.55, hatch * 0.35);
  c = mix(c, uBlue, smoothstep(0.35, 0.65, vKind.y) * 0.85);
  c = mix(c, uInk, line(vContour * 9.0, 0.35) * 0.42);
  c = mix(c, uInk, max(line(p.x / 8.0, 0.2), line(p.y / 8.0, 0.2)) * 0.28);
  return c;
}
`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        /* glsl */ `float f = fogAt(vWorldXZ);
gl_FragColor.rgb = mix(paperMap() * 0.82, applyFog(gl_FragColor.rgb, f), smoothstep(0.12, 0.42, f));
#include <tonemapping_fragment>`,
      );
  };
  return mat;
}

/** Matériau simple soumis au brouillard, pour l'eau et les décalcomanies. */
export function flatMaterial(css: string, opacity = 1): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({ color: col(css), transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  mat.onBeforeCompile = (shader) => {
    bind(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;')
      .replace('#include <project_vertex>', WORLD_XZ);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FOG_FRAGMENT_HEAD}`)
      .replace(
        '#include <tonemapping_fragment>',
        `float f = fogAt(vWorldXZ);
if (f < 0.25) discard;
gl_FragColor.rgb = applyFog(gl_FragColor.rgb, f);
#include <tonemapping_fragment>`,
      );
  };
  return mat;
}
