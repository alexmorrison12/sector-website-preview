// How the ambient light behaves: one description of the light, used by the floor.
// Checked against a Cycles render of the same scene (docs/ambient-light-v2/light-reference.py).
import * as THREE from 'three';

// uG: color of each strip (left, right, dot matrix). uA: its x, height above the floor, z and on/off. uC, uE: the two end cap lights.
export const strips = () => ({
  uG: { value: [0, 1, 2].map(() => new THREE.Color()) }, uA: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uPow: { value: 1 }, uDrain: { value: 9 }, uFloor: { value: 0 },
  uC: { value: [0, 1].map(() => new THREE.Color()) }, uE: { value: [0, 1].map(() => new THREE.Vector4()) },
});
const COMMON = `uniform vec3 uG[3]; uniform vec4 uA[3]; uniform float uPow; uniform float uDrain; uniform float uFloor; uniform vec3 uC[2]; uniform vec4 uE[2];
  // Light landing on the floor at p from a strip 235 mm long facing down. "h" above the real height softens it, as a blur would.
  float strip(vec4 s, vec2 p, float h){ float a2 = h*h + (p.y-s.z)*(p.y-s.z), a = sqrt(a2), x1 = p.x-s.x+.1175, x0 = p.x-clamp(uDrain, s.x-.1175, s.x+.1175);
    return s.w*h*h*((x1/(a2+x1*x1) - x0/(a2+x0*x0))/(2.*a2) + (atan(x1/a)-atan(x0/a))/(2.*a2*a)); }
  float capPool(vec4 c, vec2 p, float h){ float d2 = h*h + dot(p-c.xz, p-c.xz); return c.w*h*h*.0016/(d2*d2); }
  vec3 pool(vec2 p, float blur){ vec3 e = vec3(0.); for (int i = 0; i < 3; i++) if (uA[i].w > .5) e += uG[i]*strip(uA[i], p, max(uA[i].y, .012) + blur);
    for (int i = 0; i < 2; i++) if (uE[i].w > .5) e += uC[i]*capPool(uE[i], p, max(uE[i].y, .012) + blur); return e*uPow; }`;

// A matte, fine-grained surface, like a dark desk. The light shows its texture and fades off without an edge.
export function floorMaterial(U) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uBase: { value: new THREE.Vector3() }, uSpot: { value: 1 } },
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w; uniform vec3 uBase; uniform float uSpot; ${COMMON}
      float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float grain(vec2 p, float k, float px){ return (noise(p*k)-.5) * (1.-smoothstep(.25,.9,px*k)); } // each layer fades out before it gets too fine to draw
      void main(){ float r = length(w.xz); if (r > 1.6) discard; vec3 V = normalize(cameraPosition - w); float px = length(fwidth(w.xz))*.75;
        mat2 R = mat2(.8,.6,-.6,.8); float g = grain(w.xz,30.,px)*.07 + grain(R*w.xz,260.,px)*.10 + grain(w.zx,760.,px)*.34 + grain(R*w.zx,1500.,px)*.5;
        vec3 e = pool(w.xz, 0.);
        // At a low angle a matte surface still throws a little light forward, much softer than a reflection.
        vec2 fwd = normalize(V.xz)*(.05 + .10*(1.-V.y)); e = e*(1. + g*1.15) + pool(w.xz - fwd, .075)*.5*(1.-V.y)*(1. + g*1.6);
        float sp = 2.1*uSpot*exp(-pow(r/.62, 2.))*(1.+g*.8);
        gl_FragColor = vec4(.0265*e + .0159*vec3(.8,.87,1.)*sp, 1.-smoothstep(.45,1.55,r));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += uBase + (hash(gl_FragCoord.xy)-.5)/255.; }`,
  });
}

// The gloss black front: pure black, and it reflects the Blender lights directly, at full sharpness, instead of through the softened reflection map.
// The lights sit 2 m away, as in Blender, so the reflection also shifts across the width of the product.
// g.uGloss: strength. g.uPano: the 360 picture, brightness only (front.webp). g.uEnv: the dimmer.
export function darkGloss(m, g) {
  m.color.setRGB(0, 0, 0); m.clearcoat = 0; m.specularIntensity = 0;
  m.onBeforeCompile = h => { Object.assign(h.uniforms, { uPano: g.uPano, uGloss: g.uGloss, uEnv: g.uEnv });
    h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP, vN;').replace('#include <project_vertex>', '#include <project_vertex>\nvP = (modelMatrix*vec4(transformed, 1.)).xyz; vN = mat3(modelMatrix)*objectNormal;');
    h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP, vN; uniform sampler2D uPano; uniform float uGloss, uEnv;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 N = normalize(vN), V = normalize(cameraPosition - vP), R = reflect(-V, N); float b = dot(vP, R); vec3 d = normalize(vP + R*(-b + sqrt(b*b - dot(vP, vP) + 4.)));
        float F = .04 + .96*pow(1. - max(dot(N, V), 0.), 5.);
        float l = texture2D(uPano, vec2(atan(d.z, d.x)/6.2831853 + .5, asin(clamp(d.y, -1., 1.))/3.14159265 + .5)).r;
        totalEmissiveRadiance += vec3(.86, .93, 1.)*l*l*4.*F*uGloss*uEnv; }`); };
  m.customProgramCacheKey = () => 'darkgloss';
}
