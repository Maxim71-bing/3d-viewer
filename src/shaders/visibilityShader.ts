import * as THREE from 'three';

export const VIEWER_MAX_DIST = 600.0;

export const CUBE_DIRECTIONS = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
] as const;

export const CUBE_UPS = [
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, -1, 0),
] as const;

export interface VisibilityUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uViewerPos: THREE.IUniform<THREE.Vector3>;
  uViewerDir: THREE.IUniform<THREE.Vector3>;
  uViewerMode: THREE.IUniform<number>; // 0 = omnidirectional, 1 = cone_fov
  uViewerCosHalfFov: THREE.IUniform<number>;
  uViewerViewProj: THREE.IUniform<THREE.Matrix4>;
  uCubeDepthMap: THREE.IUniform<THREE.CubeTexture | null>;
  uDirDepthMap: THREE.IUniform<THREE.Texture | null>;
  uMaxDist: THREE.IUniform<number>;
  uHighlightStyle: THREE.IUniform<number>; // 0 = color_zones, 1 = hatch_shadow
  uIsDraftingFlat: THREE.IUniform<number>; // 0 = visibility shading, 1 = pure drafting white
  uIsSelected: THREE.IUniform<number>;
  uSectionEnabled: THREE.IUniform<number>;
  uSectionOrigin: THREE.IUniform<THREE.Vector3>;
  uSectionNormal: THREE.IUniform<THREE.Vector3>;
}

export function createViewerDepthMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uViewerPos: { value: new THREE.Vector3() },
      uMaxDist: { value: VIEWER_MAX_DIST },
      uSectionEnabled: { value: 0.0 },
      uSectionOrigin: { value: new THREE.Vector3() },
      uSectionNormal: { value: new THREE.Vector3(0, 1, 0) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      #include <packing>
      uniform vec3 uViewerPos;
      uniform float uMaxDist;
      uniform float uSectionEnabled;
      uniform vec3 uSectionOrigin;
      uniform vec3 uSectionNormal;
      varying vec3 vWorldPos;

      void main() {
        if (uSectionEnabled > 0.5 && dot(vWorldPos - uSectionOrigin, uSectionNormal) > 0.0) {
          discard;
        }
        float dist = clamp(length(vWorldPos - uViewerPos) / uMaxDist, 0.0, 1.0);
        gl_FragColor = packDepthToRGBA(dist);
      }
    `,
  });
}

export function createVisibilityMaterial(): THREE.ShaderMaterial {
  const uniforms: VisibilityUniforms = {
    uViewerPos: { value: new THREE.Vector3(-95, 78, 125) },
    uViewerDir: { value: new THREE.Vector3(0, -0.3, -1).normalize() },
    uViewerMode: { value: 0.0 },
    uViewerCosHalfFov: { value: Math.cos(THREE.MathUtils.degToRad(27.5)) },
    uViewerViewProj: { value: new THREE.Matrix4() },
    uCubeDepthMap: { value: null },
    uDirDepthMap: { value: null },
    uMaxDist: { value: VIEWER_MAX_DIST },
    uHighlightStyle: { value: 1.0 },
    uIsDraftingFlat: { value: 0.0 },
    uIsSelected: { value: 0.0 },
    uSectionEnabled: { value: 0.0 },
    uSectionOrigin: { value: new THREE.Vector3() },
    uSectionNormal: { value: new THREE.Vector3(0, 1, 0) },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      #include <packing>

      uniform vec3 uViewerPos;
      uniform vec3 uViewerDir;
      uniform float uViewerMode;
      uniform float uViewerCosHalfFov;
      uniform mat4 uViewerViewProj;
      uniform samplerCube uCubeDepthMap;
      uniform sampler2D uDirDepthMap;
      uniform float uMaxDist;
      uniform float uHighlightStyle;
      uniform float uIsDraftingFlat;
      uniform float uIsSelected;
      uniform float uSectionEnabled;
      uniform vec3 uSectionOrigin;
      uniform vec3 uSectionNormal;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      float sampleViewerDepth(vec3 samplePos, out bool inGazeCone) {
        inGazeCone = true;
        if (uViewerMode < 0.5) {
          vec3 dir = normalize(samplePos - uViewerPos);
          vec4 packedDepth = textureCube(uCubeDepthMap, dir);
          return unpackRGBAToDepth(packedDepth);
        } else {
          vec3 toFrag = normalize(samplePos - uViewerPos);
          float cosAngle = dot(toFrag, normalize(uViewerDir));
          if (cosAngle < uViewerCosHalfFov) {
            inGazeCone = false;
            return 0.0;
          }
          vec4 clip = uViewerViewProj * vec4(samplePos, 1.0);
          if (clip.w <= 0.0001) {
            inGazeCone = false;
            return 0.0;
          }
          vec2 uv = (clip.xy / clip.w) * 0.5 + 0.5;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            inGazeCone = false;
            return 0.0;
          }
          vec4 packedDepth = texture2D(uDirDepthMap, uv);
          return unpackRGBAToDepth(packedDepth);
        }
      }

      void main() {
        if (uSectionEnabled > 0.5 && dot(vWorldPos - uSectionOrigin, uSectionNormal) > 0.0) {
          discard;
        }

        // Pure 2D CAD paper fill mode when shading in 2D is toggled off
        if (uIsDraftingFlat > 0.5) {
          gl_FragColor = vec4(0.985, 0.99, 0.996, 1.0);
          return;
        }

        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) {
          N = -N;
        }

        // Subtle architectural studio lighting so 3D form reads cleanly
        vec3 keyDir = normalize(vec3(0.52, 0.78, 0.48));
        vec3 fillDir = normalize(vec3(-0.6, 0.35, -0.4));
        float keyLight = max(dot(N, keyDir), 0.0);
        float fillLight = max(dot(N, fillDir), 0.0);
        float hemi = 0.5 + 0.5 * N.y;
        float shade = 0.56 + 0.30 * keyLight + 0.10 * fillLight + 0.08 * hemi;

        // Pseudo-viewer visibility classification
        vec3 toViewer = uViewerPos - vWorldPos;
        vec3 V = normalize(toViewer);
        float ndotv = dot(N, V);

        vec3 baseColor;
        bool isCastOccluded = false;

        if (ndotv <= 0.005) {
          // Self-shadowed (Back-facing relative to pseudo-viewer)
          baseColor = vec3(0.94, 0.62, 0.24); // Warm amber/coral
        } else {
          // Front-facing to pseudo-viewer -> check cast occlusion via depth pass
          float normalBias = 0.48;
          vec3 biasedPos = vWorldPos + N * normalBias;
          bool inGazeCone = true;
          float sampledNormDist = sampleViewerDepth(biasedPos, inGazeCone);

          if (!inGazeCone) {
            // Outside directional gaze cone
            baseColor = vec3(0.56, 0.63, 0.72); // Muted cool slate
          } else {
            float fragNormDist = length(biasedPos - uViewerPos) / uMaxDist;
            float depthBias = 0.55 / uMaxDist;
            if (fragNormDist > sampledNormDist + depthBias) {
              isCastOccluded = true;
              baseColor = vec3(0.84, 0.22, 0.25); // High-contrast crimson
            } else {
              // Directly visible to pseudo-viewer
              baseColor = vec3(0.42, 0.71, 0.96); // Clean matte sky blue
            }
          }
        }

        // Procedural 45-deg diagonal hatch overlay on cast-occluded zones
        if (isCastOccluded && uHighlightStyle > 0.5) {
          float diag = gl_FragCoord.x + gl_FragCoord.y;
          float stripe = mod(diag, 10.0);
          if (stripe < 3.2) {
            baseColor = mix(baseColor, vec3(0.45, 0.07, 0.10), 0.72);
          } else {
            baseColor = mix(baseColor, vec3(0.96, 0.42, 0.42), 0.25);
          }
        }

        vec3 finalColor = baseColor * shade;

        // Subtle crisp highlight if solid is selected
        if (uIsSelected > 0.5) {
          finalColor = mix(finalColor, vec3(1.0, 1.0, 1.0), 0.06);
        }

        gl_FragColor = vec4(finalColor, 1.0);
      }
    `,
  });
}
