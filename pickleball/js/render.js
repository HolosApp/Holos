import { THREE } from './util.js';
import { EffectComposer } from '../vendor/three/EffectComposer.js';
import { RenderPass } from '../vendor/three/RenderPass.js';
import { ShaderPass } from '../vendor/three/ShaderPass.js';
import { UnrealBloomPass } from '../vendor/three/UnrealBloomPass.js';
import { GTAOPass } from '../vendor/three/GTAOPass.js';
const Grade = { uniforms: { tDiffuse: { value: null }, ex: { value: 1 }, t: { value: 0 }, vig: { value: .32 }, fl: { value: 0 }, sat: { value: 1.10 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec2 u;uniform sampler2D tDiffuse;uniform float ex,t,vig,fl,sat;
  vec3 aces(vec3 c){mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);c=a*c;vec3 x=c*(c+.0245786)-.000090537,y=c*(.983729*c+.4329510)+.238081;return clamp(b*(x/y),0.,1.);}
  void main(){vec3 c=texture2D(tDiffuse,u).rgb*ex*1.35;vec2 d=u-.5;c*=1.-vig*smoothstep(.25,.85,length(d*vec2(1.05,1.)));c=aces(c);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,sat);c=mix(c,smoothstep(0.,1.,c),.16);c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));float n=fract(sin(dot(u*vec2(917.,731.)+t,vec2(12.9898,78.233)))*43758.5453);c+=(n-.5)*.014;c+=fl;gl_FragColor=vec4(c,1.);}` };
export class View {
  constructor(el) {
    const mob = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(innerWidth, innerHeight) < 900); this.q = mob ? 1 : 2; this.mob = mob;
    const r = this.r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; el.prepend(r.domElement); r.domElement.id = 'gl';
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(42, 1, .1, 900); this.acc = 0; this.n = 0; this.build(); addEventListener('resize', () => this.size());
  }
  build() {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q ? 4 : 2 }); this.c?.dispose?.(); const c = this.c = new EffectComposer(this.r, rt); c.addPass(new RenderPass(this.scene, this.cam)); this.ao = null;
    if (this.q >= 2) { const a = this.ao = new GTAOPass(this.scene, this.cam, 4, 4); a.updateGtaoMaterial({ radius: .32, distanceExponent: 1.4, thickness: 1, scale: 1.05, samples: 12 }); a.blendIntensity = .85; const hide = () => { a._hid = []; this.scene.traverseVisible(o => { const m = o.material; if (o.isPoints || o.isLine || (m && (m.transparent || m.alphaTest > 0 || m.isShaderMaterial))) a._hid.push(o); }); a._hid.forEach(o => o.visible = false); }, show = () => a._hid.forEach(o => o.visible = true); a._overrideVisibility = a.overrideVisibility = hide; a._restoreVisibility = a.restoreVisibility = show; c.addPass(a); }
    if (this.q >= 1) { this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .20, .55, 1.15); c.addPass(this.bloom); } this.grade = new ShaderPass(Grade); c.addPass(this.grade); this.size();
  }
  setQuality(q) { this.q = q; this.build(); }
  size() { const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, [1, 1.5, 2][this.q] ?? 1.5); this.r.setPixelRatio(pr); this.r.setSize(w, h); this.c.setPixelRatio(pr); this.c.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  /** drop a quality level if the frame rate can't hold */
  watch(dt) { if (this.lock || document.hidden) return; this.acc += dt; this.n++; if (this.n >= 90) { const f = this.n / this.acc; this.acc = this.n = 0; if (f < 38 && this.q > 0) { this.slow = (this.slow || 0) + 1; if (this.slow >= 2) { this.slow = 0; this.setQuality(this.q - 1); } } else this.slow = 0; } }
  render(t) { this.grade.uniforms.t.value = t % 10; this.c.render(); }
}
