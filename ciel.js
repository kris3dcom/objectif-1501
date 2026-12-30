// Ciel, lumière ambiante et brume tirés d'une seule source : diffusion de Rayleigh et de Mie, ozone, cumulus légers.
import * as THREE from 'three';

export const SOLEIL_HAUT = 26 * Math.PI / 180, SOLEIL_AZ = 278 * Math.PI / 180, CAP = 73.54 * Math.PI / 180; // mi-juillet, vers 19 h au Grand Colombier
export function directionSoleil() { const e = Math.sin(SOLEIL_AZ), n = Math.cos(SOLEIL_AZ), c = Math.cos(CAP), s = Math.sin(CAP), h = Math.cos(SOLEIL_HAUT); return new THREE.Vector3((c * e + s * n) * h, Math.sin(SOLEIL_HAUT), (s * e - c * n) * h); }

const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const CIEL = /* glsl */`varying vec2 v;uniform vec3 S;uniform float nuages,pasN;
const float RT=6371e3,RA=6451e3,PI=3.14159265;const vec3 BR=vec3(5.6e-6,13.0e-6,31.0e-6),BO=vec3(.65e-6,1.88e-6,.085e-6);const float BM=9.5e-6;
vec2 inter(vec3 o,vec3 d,float r){float b=dot(o,d),c=dot(o,o)-r*r,q=b*b-c;if(q<0.)return vec2(1e9,-1e9);q=sqrt(q);return vec2(-b-q,-b+q);}
vec3 prof(vec3 o,vec3 d,float L,int n){vec3 s=vec3(0.);float h=L/float(n);for(int i=0;i<12;i++){if(i>=n)break;float a=length(o+d*(float(i)+.5)*h)-RT;s+=vec3(exp(-a/8000.),exp(-a/1200.),max(0.,1.-abs(a-25000.)/15000.))*h;}return s;}
vec3 ext(vec3 p){return exp(-(BR*p.x+vec3(BM*1.1)*p.y+BO*p.z));}
vec3 atmos(vec3 d,out vec3 tr){vec3 o=vec3(0.,RT+1000.,0.);d=normalize(vec3(d.x,max(d.y,.004),d.z));float L=inter(o,d,RA).y,h=L/28.;vec3 sr=vec3(0.),sm=vec3(0.),p=vec3(0.);
  for(int i=0;i<28;i++){float t=(float(i)+.5)/28.;t=t*t;float dt=2.*(float(i)+.5)/784.*L;vec3 x=o+d*t*L;float a=length(x)-RT;vec3 q=vec3(exp(-a/8000.),exp(-a/1200.),max(0.,1.-abs(a-25000.)/15000.))*dt;p+=q;vec3 l=prof(x,S,inter(x,S,RA).y,7);vec3 e=ext(p+l);sr+=e*q.x;sm+=e*q.y;}
  float c=dot(d,S),g=.80;float fr=.0596831*(1.+c*c),fm=.1193662*((1.-g*g)*(1.+c*c))/((2.+g*g)*pow(1.+g*g-2.*g*c,1.5));tr=ext(p);
  vec3 r=(sr*BR*fr+sm*BM*fm)*22.;vec3 ms=(1.-tr)*vec3(.030,.052,.105);return r+ms;} // ms : lumière déjà diffusée plusieurs fois
float ha(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float no(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(ha(i),ha(i+vec3(1,0,0)),f.x),mix(ha(i+vec3(0,1,0)),ha(i+vec3(1,1,0)),f.x),f.y),mix(mix(ha(i+vec3(0,0,1)),ha(i+vec3(1,0,1)),f.x),mix(ha(i+vec3(0,1,1)),ha(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*no(p);p=p*2.03+vec3(7.1,3.7,5.3);a*=.5;}return s;}
float dens(vec3 p){float h=(p.y-1500.)/900.;if(h<0.||h>1.)return 0.;float zone=smoothstep(.40,.66,no(p*vec3(1./9000.,0.,1./9000.)+11.));float b=fb(p*vec3(1./1500.,1./1150.,1./1500.)+4.2);return clamp((b-.590-.24*h*h+.26*(zone-.62))*5.5,0.,1.)*smoothstep(0.,.10,h);}
void main(){float a=(v.x-.5)*2.*PI,b=(v.y-.5)*PI;vec3 d=vec3(cos(b)*cos(a),sin(b),cos(b)*sin(a)),tr;vec3 c=atmos(d,tr);
  if(nuages>.5&&d.y>.02){vec3 sc=ext(prof(vec3(0.,RT+2000.,0.),S,inter(vec3(0.,RT+2000.,0.),S,RA).y,8))*13.;vec3 amb=atmos(vec3(0.,1.,0.),tr)*1.5+atmos(normalize(vec3(-S.x,.25,-S.z)),tr)*.35;float t0=1500./d.y,t1=2400./d.y,T=1.;vec3 q=vec3(0.);float dt=(t1-t0)/pasN,mu=dot(d,S);float ph=.0796*(.55+1.5*pow(max(mu,0.),6.)*2.2+.9*pow(max(mu,0.),40.)*6.);
    float j=fract(sin(dot(v,vec2(127.1,311.7)))*43758.5);for(int i=0;i<40;i++){if(float(i)>=pasN||T<.03)break;vec3 p=d*(t0+dt*(float(i)+j));float n=dens(p);if(n>.01){float l=0.;for(int k=1;k<5;k++)l+=dens(p+S*float(k*k)*32.)*float(k*2-1)*32.;float s=n*min(dt,170.)*.013;float e=exp(-s);vec3 L=sc*ph*(exp(-l*.013)+.35*exp(-l*.0035))*3.4+amb*(.45+.55*(p.y-1500.)/900.);q+=T*(1.-e)*L;T*=e;}}
    float f=smoothstep(.02,.10,d.y);vec3 at=atmos(normalize(vec3(d.x,.03,d.z)),tr);q=mix(at*(1.-T),q,exp(-t0/32000.));c=mix(c,c*T+q,f);}
  gl_FragColor=vec4(max(c,0.),1.);}`;

export function creerCiel(rendu, S, leger) {
  const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), pl = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); pl.frustumCulled = false; sc.add(pl);
  const cible = (w, h) => { const r = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }); r.texture.wrapS = THREE.RepeatWrapping; return r; };
  const L = leger ? 1536 : 2560, A = cible(L, L / 2), B = cible(128, 64), avant = rendu.getRenderTarget();
  const m = new THREE.ShaderMaterial({ uniforms: { S: { value: S }, nuages: { value: 1 }, pasN: { value: leger ? 22 : 36 } }, vertexShader: VS, fragmentShader: CIEL, depthTest: false, depthWrite: false }); pl.material = m;
  rendu.setRenderTarget(A); const n = 16; for (let i = 0; i < n; i++) { A.scissorTest = true; A.scissor.set(0, i * A.height / n, L, A.height / n); rendu.setRenderTarget(A); rendu.render(sc, cam); rendu.getContext().flush(); } A.scissorTest = false; // par bandes, pour ne pas figer la carte graphique
  // le même ciel, flou : couleur de la brume dans chaque direction
  const f = new THREE.ShaderMaterial({ uniforms: { t: { value: A.texture } }, vertexShader: VS, fragmentShader: 'varying vec2 v;uniform sampler2D t;void main(){vec3 c=vec3(0.);float w=0.;for(int y=0;y<5;y++)for(int x=-9;x<=9;x++){float k=exp(-float(x*x)*.028-float(y*y)*.12);vec2 p=vec2(v.x+float(x)*.011,max(v.y,.508)+float(y)*.007);c+=min(texture2D(t,p).rgb,vec3(2.3))*k;w+=k;}gl_FragColor=vec4(c/w,1.);}', depthTest: false, depthWrite: false }); pl.material = f; rendu.setRenderTarget(B); rendu.render(sc, cam); rendu.setRenderTarget(avant);
  // couleur du soleil : ce que l'atmosphère laisse passer à cette hauteur
  const am = 1 / (Math.sin(SOLEIL_HAUT) + .02), T = [5.6, 13, 31].map((b, i) => Math.exp(-(b * 1e-6 * 7000 + 9.5e-6 * 1.1 * 520 + [.65, 1.88, .085][i] * 1e-6 * 15000) * am)), k = 14.5 / T[0];
  m.dispose(); f.dispose(); return { ciel: A.texture, flou: B.texture, soleil: new THREE.Color(T[0] * k, T[1] * k * 1.02, T[2] * k * 1.08) };
}
