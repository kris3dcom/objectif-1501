// Poussière et gravillons soulevés par les roues sur le bas-côté : volutes éclairées par le soleil et le ciel de la scène, emportées par le vent.
import * as THREE from 'three';
import { GLSL } from './shaders.js';
const entre = (a, b) => a + (b - a) * Math.random(), borne = (x, a, b) => Math.min(b, Math.max(a, x));
const SOMMET = /* glsl */`
attribute vec4 iP,iV;uniform sampler2D uCanopee;uniform vec4 uBoite;varying vec2 vC;varying vec4 vV;varying vec3 vW;varying float vL,vD;
void main(){vC=position.xy;vV=iV;float c=cos(iV.y),s=sin(iV.y);vec2 q=mat2(c,s,-s,c)*position.xy*iP.w;
  vec3 d=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),h=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);vW=iP.xyz+d*q.x+h*q.y;
  vL=textureLod(uCanopee,(iP.xz-uBoite.xy)*uBoite.zw,0.).g;vec4 e=viewMatrix*vec4(vW,1.);vD=-e.z;gl_Position=projectionMatrix*e;}`;
const PIXEL = GLSL + /* glsl */`
varying vec2 vC;varying vec4 vV;varying vec3 vW;varying float vL,vD;uniform vec3 uTeinte;
void main(){float r=length(vC),g=vV.w;vec3 v=normalize(vW-cameraPosition);vec3 ciel=textureLod(uCielF,vec2(.5,.93),0.).rgb;
  if(vV.z>1.5){ // gravillon : un éclat de pierre, contour cassé
    float n=texture2D(uBruit,vC*.11+vV.y).a;if(r>.62+.5*(n-.5))discard;vec3 N=normalize(vec3(vC*1.2,.7));float l=.35+.65*max(0.,dot(N,normalize(vec3(.3,.9,.3))));vec3 c=uTeinte*1.05*(.7+.6*n)*(ciel*.9+uSolCoul*.3183*l*vL*1.6);gl_FragColor=vec4(perspective(c,vW),vV.x);return;}
  vec2 u=vC*.17+vV.y*vec2(1.7,.9)+vec2(uT*.006,0.);float a=texture2D(uBruit,u).r,b=texture2D(uBruit,u*2.6+.31).g,e=texture2D(uBruit,u*6.1+.7).a,n=a*.52+b*.31+e*.17;
  float m=smoothstep(1.,.12,r+(.5-n)*1.35);m*=mix(.45,1.,smoothstep(.34,.66,n));
  m*=smoothstep(-.02,.16+.22*vV.z,vW.y-g)*smoothstep(.25,1.1,vD); // la volute se fond dans le sol, et devant l'objectif
  float c=dot(v,uSoleil),ph=.62+1.5*pow(max(c,0.),5.)+.35*c*c; // la poussière s'allume à contre-jour
  float vol=.72+.5*(n-.5)+.22*vC.y;vec3 q=uTeinte*(ciel*.95+uSolCoul*.3183*ph*(.10+.90*vL)*1.55)*vol;gl_FragColor=vec4(perspective(q,vW),m*vV.x);}`;
export class Poussiere {
  constructor(scene, U, leger) {
    this.n = leger ? 130 : 300; this.i = 0; this.P = Array.from({ length: this.n }, () => ({ t: 1, d: 0 })); const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const k of ['iP', 'iV']) { g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4)); g.attributes[k].setUsage(THREE.DynamicDrawUsage); } g.instanceCount = 0; this.reste = new Map(); this.leger = leger; this.z = new THREE.Vector3();
    const m = new THREE.ShaderMaterial({ uniforms: Object.assign({}, U, { uTeinte: { value: new THREE.Color(.40, .335, .25) } }), vertexShader: SOMMET, fragmentShader: PIXEL, transparent: true, depthWrite: false }), x = this.maille = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = 6; x.name = 'poussiere'; scene.add(x);
  }
  naitre(o) { const p = this.P[this.i]; this.i = (this.i + 1) % this.n; Object.assign(p, { t: 0, ax: 0 }, o); }
  // q : { p, tx, tz } posé au sol ; dev : distance de la roue à l'avant ; f : force de 0 à 1
  gerbe(q, dev, v, f, cote, vl = 0) {
    const x = q.p.x + q.tx * dev, z = q.p.z + q.tz * dev, y = q.p.y - Math.sin(q.pente || 0) * -dev, nx = -q.tz, nz = q.tx, r = Math.random();
    const av = v * entre(.10, .34), la = entre(-.5, .5) + cote * entre(0, .5) - vl * .4;
    if (r < .30) this.naitre({ k: 2, x, y: y + .02, z, sol: y, vx: q.tx * v * entre(-.1, .55) + nx * entre(-1.5, 1.5), vy: entre(.7, 1.5 + v * .13), vz: q.tz * v * entre(-.1, .55) + nz * entre(-1.5, 1.5), d: entre(.35, .8), s0: entre(.004, .012), s1: 0, a: 1, r: entre(0, 6.28), w: entre(-14, 14) });
    else if (r < .62) this.naitre({ k: 0, x, y: y + .03, z, sol: y, vx: q.tx * av * 1.6 + nx * la * 1.6, vy: entre(.4, .9 + v * .07), vz: q.tz * av * 1.6 + nz * la * 1.6, d: entre(.45, .9), s0: .05, s1: entre(.36, .68), a: .42 + .46 * f, r: entre(0, 6.28), w: entre(-1.2, 1.2) });
    else this.naitre({ k: 1, x, y: y + .06, z, sol: y, vx: q.tx * av + nx * la, vy: entre(.30, .75 + v * .05), vz: q.tz * av + nz * la, d: entre(1.6, 3.3), s0: .14, s1: entre(.85, 1.55 + v * .06), a: .21 + .37 * f, r: entre(0, 6.28), w: entre(-.45, .45) });
  }
  // S : coureurs sur le bas-côté { id, q, v, bas, cote, vl, choc }
  maj(dt, S) {
    if (dt > 0) for (const s of S) { const f = borne(s.bas * (.25 + s.v / 13) + (s.choc || 0) * .5, 0, 1); let n = (this.reste.get(s.id) || 0) + f * (this.leger ? 34 : 70) * Math.min(dt, .1); while (n > 1) { n--; const ar = Math.random() < .68; this.gerbe(s.q, ar ? -.52 : .50, s.v, f, s.cote, s.vl); } this.reste.set(s.id, n); }
    const A = this.g.attributes.iP, B = this.g.attributes.iV, h = Math.min(dt, .1), fr = Math.exp(-h * 2.4); let j = 0;
    for (const p of this.P) { if (p.t >= 1) continue; p.t += h / p.d; if (p.t >= 1) continue; p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h; p.r += p.w * h;
      if (p.k === 2) { p.vy -= 9.81 * h; if (p.y < p.sol + .008 && p.vy < 0) { p.y = p.sol + .008; p.vy *= -.32; p.vx *= .55; p.vz *= .55; p.w *= .5; } } else { p.vx = .55 + (p.vx - .55) * fr; p.vz = -.25 + (p.vz + .25) * fr; p.vy = .10 + (p.vy - .10) * fr; }
      const t = p.t, e = p.k === 2 ? 1 : Math.min(1, t * (p.k ? 9 : 14)) * (1 - t) * (1 - t * .35); A.setXYZW(j, p.x, p.y, p.z, p.k === 2 ? p.s0 : p.s0 + (p.s1 - p.s0) * (1 - Math.pow(1 - t, 2.2))); B.setXYZW(j, p.a * (p.k === 2 ? Math.min(1, (1 - t) * 5) : e), p.r, p.k, p.sol); j++; }
    this.g.instanceCount = j; this.maille.visible = j > 0 || !this.vu; this.vu = 1; if (j) { A.needsUpdate = B.needsUpdate = true; }
  }
  vider() { for (const p of this.P) p.t = 1; }
}
