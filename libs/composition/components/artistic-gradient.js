/* Doom Studios component: Artistic gradient.
 * A full-frame background drawn inside the 3D scene (so glass in front of it refracts it): an obsidian ground with up to
 * three soft colour fields that drift on a noise warp, a vignette, and film grain that is stronger in the darks.
 * Import it in a composition as 'doom/components/artistic-gradient.js'. Pure functions of time: no clocks, no Math.random().
 *
 *   const bg = createGradient(THREE, { width: ctx.width, height: ctx.height }); scene.add(bg.mesh);
 *   bg.pose(t, { base: '#0b0b10', fields: [{ color: '#bca1ff', x: -.3, y: .35, radius: .7, strength: .35 }, …], grain: .05 });
 */
export const VERSION = 1;

const FIELDS = 3;
const frag = /* glsl */`
uniform float uTime, uGrain, uVignette, uWarp, uSeed;
uniform vec2 uRes;
uniform vec3 uBase;
uniform vec3 uColor[${FIELDS}];
uniform vec4 uField[${FIELDS}];   // x, y (frame units, centre 0, height 1), radius, strength
varying vec2 vUv;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
uint pcg(uint v){uint s=v*747796405u+2891336453u;uint w=((s>>((s>>28u)+4u))^s)*277803737u;return (w>>22u)^w;}
float grainAt(vec2 p,float f){uvec2 q=uvec2(p);return float(pcg(q.x+pcg(q.y+pcg(uint(f)))))/4294967295.;}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}
void main(){
  vec2 p=(vUv-.5)*vec2(uRes.x/uRes.y,1.);
  vec2 w=vec2(fbm(p*1.35+vec2(uSeed,uTime*.045)),fbm(p*1.35+vec2(uTime*.04,uSeed+5.2)))-.5;
  vec2 q=p+w*uWarp;
  vec3 col=uBase;
  for(int i=0;i<${FIELDS};i++){
    float d=length((q-uField[i].xy)*vec2(1.,.82));
    float f=exp(-d*d/(uField[i].z*uField[i].z*.5));
    col+=uColor[i]*uField[i].w*f;
  }
  float v=length(p*vec2(1.05,.85));
  col*=mix(1.,smoothstep(1.05,.18,v),uVignette);
  float lum=dot(col,vec3(.2126,.7152,.0722));
  float f=floor(uTime*60.+.5), g=(grainAt(gl_FragCoord.xy,f)-.5)+(grainAt(gl_FragCoord.xy+vec2(7.,3.),f+977.)-.5); // integer hash: no streaks at 4K
  col+=g*uGrain*(1.15-min(lum*3.,1.))*.5;
  gl_FragColor=vec4(max(col,0.),1.);
  #include <colorspace_fragment>
}`;

export function createGradient(THREE, o = {}) {
  const lin = c => new THREE.Color(c); // THREE.Color takes CSS as sRGB and stores linear, which is what the shader mixes in
  const uniforms = {
    uTime: { value: 0 }, uGrain: { value: 0.05 }, uVignette: { value: 0.55 }, uWarp: { value: 0.32 }, uSeed: { value: (o.seed ?? 1) * 3.7 },
    uRes: { value: new THREE.Vector2(o.width || 1080, o.height || 1920) }, uBase: { value: lin(o.base || '#0b0b10') },
    uColor: { value: Array.from({ length: FIELDS }, () => new THREE.Color(0, 0, 0)) },
    uField: { value: Array.from({ length: FIELDS }, () => new THREE.Vector4(0, 0, .5, 0)) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, fragmentShader: frag, depthWrite: false, depthTest: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }',
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.name = 'artistic-gradient'; mesh.frustumCulled = false; mesh.renderOrder = -1000;
  const tmp = new THREE.Color();
  return {
    mesh, material, uniforms,
    /** base: CSS colour; fields: up to three {color, x, y, radius, strength}; grain, vignette, warp: numbers. */
    pose(t, p = {}) {
      uniforms.uTime.value = t;
      if (p.base) uniforms.uBase.value.set(p.base);
      if (p.grain != null) uniforms.uGrain.value = p.grain;
      if (p.vignette != null) uniforms.uVignette.value = p.vignette;
      if (p.warp != null) uniforms.uWarp.value = p.warp;
      for (let i = 0; i < FIELDS; i++) {
        const f = (p.fields || [])[i];
        if (!f) { uniforms.uField.value[i].w = 0; continue; }
        uniforms.uColor.value[i].copy(tmp.set(f.color));
        uniforms.uField.value[i].set(f.x ?? 0, f.y ?? 0, f.radius ?? .5, f.strength ?? .3);
      }
    },
    resize(w, h) { uniforms.uRes.value.set(w, h); },
    dispose() { mesh.geometry.dispose(); material.dispose(); },
  };
}

/** Blend two field lists (same length) by k, for moving between scene looks. */
export function mixFields(THREE, a, b, k) {
  const ca = new THREE.Color(), cb = new THREE.Color();
  return a.map((f, i) => {
    const g = b[i] || f;
    ca.set(f.color); cb.set(g.color); ca.lerp(cb, k);
    const m = (x, y) => x + (y - x) * k;
    return { color: '#' + ca.getHexString(), x: m(f.x, g.x), y: m(f.y, g.y), radius: m(f.radius, g.radius), strength: m(f.strength, g.strength) };
  });
}
