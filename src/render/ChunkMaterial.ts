import * as THREE from 'three';
import { ATLAS_TILE_UV_SPAN } from '../core/constants';
import type { MeshBucketData } from '../meshing/ChunkMesher';

export interface ChunkMaterialSet {
  readonly opaque: THREE.ShaderMaterial;
  readonly cutout: THREE.ShaderMaterial;
  readonly transparent: THREE.ShaderMaterial;
  setSunIntensity(intensity: number): void;
  setFog(color: THREE.Color, near: number, far: number): void;
  setUnderwater(underwater: boolean): void;
  dispose(): void;
}

const VERTEX_SHADER = /* glsl */ `
attribute vec2 aTileOrigin;
attribute vec3 aColor;
attribute vec2 aLight;

varying vec2 vTileCoord;
varying vec2 vTileOrigin;
varying vec3 vColor;
varying vec2 vLight;
varying float vViewDist;

void main() {
  vTileCoord = uv;
  vTileOrigin = aTileOrigin;
  vColor = aColor;
  vLight = aLight;

  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewDist = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uTileSpan;
uniform float uSunIntensity;
uniform float uAlphaTest;
uniform float uUnderwater;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;

varying vec2 vTileCoord;
varying vec2 vTileOrigin;
varying vec3 vColor;
varying vec2 vLight;
varying float vViewDist;

void main() {
  // UV-Inset prevents texture bleeding across adjacent 16x16 atlas tiles during Greedy Meshing
  vec2 localUv = clamp(fract(vTileCoord), vec2(0.002), vec2(0.998));
  vec2 atlasUv = vTileOrigin + localUv * uTileSpan;
  vec4 texel = texture2D(uAtlas, atlasUv);

  if (texel.a < uAlphaTest) {
    discard;
  }

  float skyLevel = vLight.x * uSunIntensity;
  float blockLevel = vLight.y;
  float lightStrength = clamp(max(skyLevel, blockLevel), 0.08, 1.0);
  vec3 warmTint = mix(vec3(1.0), vec3(1.08, 0.88, 0.64), clamp(blockLevel - skyLevel * 0.6, 0.0, 1.0));
  vec3 litColor = texel.rgb * vColor * lightStrength * warmTint;

  float fogFactor = clamp((vViewDist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
  vec3 finalColor = mix(litColor, uFogColor, fogFactor);
  if (uUnderwater > 0.5) {
    finalColor = mix(finalColor, vec3(0.08, 0.28, 0.62), 0.42);
  }

  gl_FragColor = vec4(finalColor, texel.a);
  #include <colorspace_fragment>
}
`;

export function createChunkMaterialSet(atlasTexture: THREE.Texture): ChunkMaterialSet {
  const fogColor = new THREE.Color(0x87ceeb);
  const makeMat = (opts: {
    alphaTest: number;
    transparent: boolean;
    depthWrite: boolean;
    side: THREE.Side;
  }): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uAtlas: { value: atlasTexture },
        uTileSpan: { value: ATLAS_TILE_UV_SPAN },
        uSunIntensity: { value: 1.0 },
        uFogColor: { value: fogColor },
        uFogNear: { value: 70 },
        uFogFar: { value: 140 },
        uAlphaTest: { value: opts.alphaTest },
        uUnderwater: { value: 0.0 },
      },
      transparent: opts.transparent,
      depthWrite: opts.depthWrite,
      side: opts.side,
    });

  const opaque = makeMat({ alphaTest: 0.0, transparent: false, depthWrite: true, side: THREE.FrontSide });
  const cutout = makeMat({ alphaTest: 0.5, transparent: false, depthWrite: true, side: THREE.DoubleSide });
  const transparent = makeMat({ alphaTest: 0.01, transparent: true, depthWrite: false, side: THREE.DoubleSide });

  return {
    opaque,
    cutout,
    transparent,
    setSunIntensity(intensity: number): void {
      for (const m of [opaque, cutout, transparent]) {
        const u = m.uniforms['uSunIntensity'];
        if (u) u.value = intensity;
      }
    },
    setFog(color: THREE.Color, near: number, far: number): void {
      for (const m of [opaque, cutout, transparent]) {
        const uFog = m.uniforms['uFogColor'];
        if (uFog) uFog.value = color;
        const uNear = m.uniforms['uNear'] ?? m.uniforms['uFogNear'];
        if (uNear) uNear.value = near;
        const uFar = m.uniforms['uFogFar'];
        if (uFar) uFar.value = far;
      }
    },
    setUnderwater(underwater: boolean): void {
      const val = underwater ? 1.0 : 0.0;
      for (const m of [opaque, cutout, transparent]) {
        const u = m.uniforms['uUnderwater'];
        if (u) u.value = val;
      }
    },
    dispose(): void {
      opaque.dispose();
      cutout.dispose();
      transparent.dispose();
      atlasTexture.dispose();
    },
  };
}

export function buildBufferGeometry(bucket: MeshBucketData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(bucket.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(bucket.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(bucket.uvs, 2));
  geo.setAttribute('aTileOrigin', new THREE.BufferAttribute(bucket.tileOrigins, 2));
  geo.setAttribute('aColor', new THREE.BufferAttribute(bucket.colors, 3));
  geo.setAttribute('aLight', new THREE.BufferAttribute(bucket.lights, 2));
  geo.setIndex(new THREE.BufferAttribute(bucket.indices, 1));
  geo.computeBoundingSphere();
  return geo;
}
