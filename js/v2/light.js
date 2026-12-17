// How the ambient light behaves: one description of the light, shared by the floor, the product and the glow around it.
// Checked against a Cycles render of the same scene (blender/light-reference.py).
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

// The product catches the light too: directly from the strips on anything below them, and back up off the floor.
// Shiny parts reflect the lit floor; rough parts just pick up its color.
export function catchLight(m, U) {
  const before = m.onBeforeCompile, key = before.toString();
  m.onBeforeCompile = (h, r) => { before.call(m, h, r); Object.assign(h.uniforms, U);
    h.fragmentShader = h.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}
      vec3 floorSeen(vec3 p, vec3 d, float rough){ if (d.y > -.02) return vec3(0.); float t = (uFloor - p.y)/d.y; return pool(p.xz + d.xz*t, rough*t) * smoothstep(-.02,-.3,d.y); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 P = cameraPosition - vViewPosition*mat3(viewMatrix), N = normalize(normal*mat3(viewMatrix)), E = normalize(cameraPosition-P), D = reflect(-E, N);
        vec3 f0 = mix(vec3(.04), diffuseColor.rgb, metalnessFactor), fr = f0 + (max(vec3(1.-roughnessFactor), f0)-f0)*pow(1.-clamp(dot(N,E),0.,1.), 5.);
        vec3 soft = floorSeen(P, normalize(N + vec3(0.,-.9,0.)), .9)*clamp(.5-.5*N.y, 0., 1.)/(1.+pow((P.y-uFloor)/.085, 2.)), direct = vec3(0.);
        for (int i = 0; i < 3; i++) { vec4 s = uA[i]; if (s.w < .5) continue; vec3 L = vec3(clamp(P.x, s.x-.1175, min(s.x+.1175, max(uDrain, s.x-.1175))), s.y+uFloor, s.z) - P; float d2 = dot(L,L) + .0004; L /= sqrt(d2);
          direct += uG[i]*uPow*max(dot(N,L),0.)*max(L.y,0.)*.0035/d2*step(s.x-.1175, uDrain); }
        totalEmissiveRadiance += (diffuseColor.rgb*(1.-metalnessFactor) + f0*.6)*(soft*.34 + direct*.5) + fr*floorSeen(P, D, roughnessFactor*roughnessFactor*.9 + .02)*.10; }`); };
  m.customProgramCacheKey = () => 'catch' + key;
}

// The glow a camera sees around a bright light. Only the lights are drawn, small, hidden where the product covers them, then softened
// at four sizes and added to the picture.
export function createBloom(renderer, scene, phone) {
  const gl = renderer.getContext(); if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const N = 5, rt = [], up = [], black = new THREE.MeshBasicMaterial({ color: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  for (let i = 0; i < N; i++) { const o = { type: THREE.HalfFloatType, depthBuffer: i === 0, samples: i || phone ? 0 : 4 }; rt.push(new THREE.WebGLRenderTarget(2, 2, o)); if (i && i < N - 1) up.push(new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false })); else up.push(null); }
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), stage = new THREE.Scene(); stage.add(quad); quad.frustumCulled = false;
  const pass = (body, o = {}) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { a: { value: null }, b: { value: null }, ka: { value: new THREE.Vector4() }, kb: { value: new THREE.Vector4() } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 u; uniform sampler2D a, b; uniform vec4 ka, kb; // how much of each texture is in use, and the size of one pixel
      vec3 at(sampler2D t, vec4 k, vec2 d){ return texture2D(t, clamp(u*k.xy + d*k.zw, k.zw*.5, k.xy - k.zw*.5)).rgb; }
      vec3 tent(sampler2D t, vec4 k){ return (at(t,k,vec2(0))*4. + (at(t,k,vec2(1,0))+at(t,k,vec2(-1,0))+at(t,k,vec2(0,1))+at(t,k,vec2(0,-1)))*2. + at(t,k,vec2(1))+at(t,k,vec2(-1))+at(t,k,vec2(1,-1))+at(t,k,vec2(-1,1)))/16.; }
      ${body}`, ...o });
  const down = pass('void main(){ gl_FragColor = vec4((at(a,ka,vec2(0))*4. + at(a,ka,vec2(1))+at(a,ka,vec2(-1))+at(a,ka,vec2(1,-1))+at(a,ka,vec2(-1,1)))/8., 1.); }');
  const mix = pass('uniform float g; void main(){ gl_FragColor = vec4(tent(a,ka) + tent(b,kb)*g, 1.); }'); mix.uniforms.g = { value: 1 };
  const out = pass(`void main(){ vec3 c = 1.-exp(-tent(a,ka)*.34); c = mix(c*12.92, 1.055*pow(max(c,vec3(.0031308)), vec3(1./2.4))-.055, step(.0031308, c));
      c = max(c - .008, 0.) + (fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))))-.5)/255.; c = clamp(c, 0., 1.); gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }`,
    { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  let W = 0, H = 0; const size = [];
  const use = (u, k, t, s) => { u[k].value = t.texture; u['k' + k].value.set(s[0] / t.width, s[1] / t.height, 1 / t.width, 1 / t.height); };
  const draw = (m, t, s) => { quad.material = m; if (t) { t.viewport.set(0, 0, ...s); t.scissor.set(0, 0, ...s); t.scissorTest = true; } renderer.setRenderTarget(t); renderer.render(stage, cam); };
  // w, h: this view in real pixels. maxW, maxH: the biggest view.
  return function bloom(camera, w, h, maxW, maxH, hide) {
    if (maxW !== W || maxH !== H) { W = maxW; H = maxH; for (let i = 0; i < N; i++) { const q = 4 << i, a = Math.max(2, Math.ceil(W / q)), b = Math.max(2, Math.ceil(H / q)); rt[i].setSize(a, b); up[i]?.setSize(a, b); } }
    for (let i = 0; i < N; i++) size[i] = [Math.max(1, Math.round(w / (4 << i))), Math.max(1, Math.round(h / (4 << i)))];
    const seen = hide.map(o => o && o.visible), auto = renderer.autoClear, env = scene.environment; hide.forEach(o => { if (o) o.visible = false; });
    rt[0].viewport.set(0, 0, ...size[0]); rt[0].scissor.set(0, 0, ...size[0]); rt[0].scissorTest = true; renderer.setRenderTarget(rt[0]);
    scene.overrideMaterial = black; renderer.autoClear = true; camera.layers.set(2); renderer.render(scene, camera); scene.overrideMaterial = null;
    renderer.autoClear = false; camera.layers.set(1); renderer.render(scene, camera); camera.layers.set(0); hide.forEach((o, i) => { if (o) o.visible = seen[i]; });
    for (let i = 1; i < N; i++) { use(down.uniforms, 'a', rt[i - 1], size[i - 1]); draw(down, rt[i], size[i]); }
    let last = rt[N - 1]; for (let i = N - 2; i > 0; i--) { use(mix.uniforms, 'a', rt[i], size[i]); use(mix.uniforms, 'b', last, size[i + 1]); mix.uniforms.g.value = 1.05; draw(mix, up[i], size[i]); last = up[i]; }
    use(out.uniforms, 'a', last, size[1]); draw(out, null); renderer.autoClear = auto; scene.environment = env;
  };
}
// The lights as the glow sees them: plain color, no shading.
export const bloomCap = (color, drain, gain) => new THREE.ShaderMaterial({ toneMapped: false, uniforms: { c: { value: color }, uDrain: drain, g: gain },
  vertexShader: 'varying float x; void main(){ vec4 p = modelMatrix*vec4(position,1.); x = p.x; gl_Position = projectionMatrix*viewMatrix*p; }',
  fragmentShader: 'varying float x; uniform vec3 c; uniform float uDrain, g; void main(){ gl_FragColor = vec4(c*g*.72*(1.-smoothstep(uDrain-.006, uDrain+.006, x)), 1.); }' });
export const bloomLed = (led, n, g) => new THREE.ShaderMaterial({ toneMapped: false, uniforms: { uLed: { value: led } },
  vertexShader: 'attribute float aLed; varying float v; void main(){ v = aLed; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying float v; uniform vec3 uLed[${n}]; void main(){ gl_FragColor = vec4(uLed[int(v+.5)]*${g.toFixed(2)}, 1.); }` });
