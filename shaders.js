// Matériaux, atmosphère et traitement de l'image
import * as THREE from 'three';
import { PEINTURE } from './inscriptions.js';

export const GLSL = /* glsl */`
uniform sampler2D uCiel,uCielF,uBruit,uCanopee;uniform float uT;uniform vec3 uSoleil,uSolCoul;uniform vec4 uBoite,uOmbre;
vec2 versCiel(vec3 n){return vec2(fract(atan(n.z,n.x)*.1591549+.5),asin(clamp(n.y,-1.,1.))*.3183099+.5);}
vec3 cielPhoto(vec3 n){return texture2D(uCiel,versCiel(n)).rgb;}
vec3 soleilDisque(vec3 n){float d=dot(n,uSoleil);return uSolCoul*(smoothstep(.99990,.99996,d)*60.);}
// brume : le ciel flou près de l'horizon, dans la direction du regard ; fine en altitude, plus dense au fond des vallées
vec3 perspective(vec3 c,vec3 w){vec3 v=w-cameraPosition;float d=length(v);v/=d;float y0=max(cameraPosition.y,0.),q=(max(w.y,150.)-y0)/1300.,m=abs(q)<.01?exp(-y0/1300.):(exp(-y0/1300.)-exp(-(y0+q*1300.)/1300.))/q;
  vec3 t=exp(-(d/30000.*m+d/210000.)*vec3(.82,1.,1.28));vec3 h=textureLod(uCielF,versCiel(normalize(vec3(v.x,.02,v.z))),0.).rgb;h=mix(h*vec3(.62,.76,.98),h,smoothstep(4000.,45000.,d));return c*t+h*(1.-t);}
`;

// ombres des cyclistes et du public, recalculées à chaque image ; taches de soleil sous les arbres
const VIVANT = /* glsl */`
uniform highp sampler2DShadow uVive;uniform mat4 uViveM;
// bord d'ombre lissé par une courbe sur 3 x 3 mailles, pesée ici : le résultat est le même que la puce sache ou non interpoler une carte d'ombres
float douce(highp sampler2DShadow t,vec3 s,float n){vec2 p=s.xy*n-.5,b=floor(p+.5),f=p-b,a=.5*(.5-f)*(.5-f),m=.75-f*f,c=.5*(.5+f)*(.5+f);b=(b+.5)/n;float e=1./n;
  return a.y*(a.x*texture(t,vec3(b+vec2(-e,-e),s.z))+m.x*texture(t,vec3(b+vec2(0.,-e),s.z))+c.x*texture(t,vec3(b+vec2(e,-e),s.z)))+m.y*(a.x*texture(t,vec3(b+vec2(-e,0.),s.z))+m.x*texture(t,vec3(b,s.z))+c.x*texture(t,vec3(b+vec2(e,0.),s.z)))+c.y*(a.x*texture(t,vec3(b+vec2(-e,e),s.z))+m.x*texture(t,vec3(b+vec2(0.,e),s.z))+c.x*texture(t,vec3(b+vec2(e,e),s.z)));}
float vive(vec3 w){vec4 s=uViveM*vec4(w,1.);if(s.x<.01||s.x>.99||s.y<.01||s.y>.99||s.z>1.)return 1.;s.z-=.00055;return douce(uVive,s.xyz,2048.);}
float taches(vec3 w){vec2 p=w.xz-uSoleil.xz/uSoleil.y*w.y;vec2 v=vec2(sin(uT*.7+p.x*.05),cos(uT*.53+p.y*.06))*.05;float g=texture2D(uBruit,p*.017+.2).g;float a=texture2D(uBruit,(p+v)*.052).a,b=texture2D(uBruit,(p-v*1.7)*vec2(.031,.037)+.37).a;float t=smoothstep(.585,.70,a*.62+b*.42)+.55*smoothstep(.60,.75,b*.8+a*.2)*smoothstep(.45,.6,a);return clamp(t,0.,1.)*smoothstep(.30,.62,g+.12);}
`;
const OMBRES = (() => { const c = THREE.ShaderChunk.shadowmap_pars_fragment, a = c.indexOf('vec2 texelSize = vec2( 1.0 ) / shadowMapSize;'), z = c.indexOf(') * 0.2;', a); return a < 0 || z < 0 ? c : c.slice(0, a) + 'shadow=douce(shadowMap,shadowCoord.xyz,shadowMapSize.x);' + c.slice(z + 8); })();
const diffusLigne = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';

function commun(m, U, tete, apres, opt) {
  m.alphaToCoverage = m.alphaTest > 0;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, opt.uniformes || {});
    s.vertexShader = 'varying vec3 vW;uniform float uT;' + (opt.route ? 'attribute vec2 aR;attribute vec3 aI;varying vec2 vR;varying vec3 vI;' : '') + '\n' + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (opt.vent ? `{vec3 o=vec3(0.);
        #ifdef USE_INSTANCING
        o=instanceMatrix[3].xyz;
        #endif
        float a=${opt.vent > 1 ? 'uv.y*uv.y*.035' : opt.arbre ? '.012+.0022*position.y' : '.012'};float f=uT*1.3+o.x*.35+o.z*.27;transformed.x+=a*(sin(f+position.y*.7)+.5*sin(f*2.7+position.x*3.));transformed.z+=a*(cos(f*.83+position.y*.6)+.4*sin(f*3.1+position.z*3.));}` : ''))
      .replace('#include <project_vertex>', `#include <project_vertex>
        {vec4 w=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        w=instanceMatrix*w;
        #endif
        vW=(modelMatrix*w).xyz;}` + (opt.route ? 'vR=aR;vI=aI;' : ''));
    let f = GLSL + VIVANT + 'varying vec3 vW;' + (opt.relief ? 'uniform sampler2D tRelief;float gTr=1.;uniform vec3 uMoi;' : '') + (opt.route ? 'varying vec2 vR;varying vec3 vI;' : '') + tete + '\n' + s.fragmentShader;
    if (!opt.feuille) f = f.replace('#include <shadowmap_pars_fragment>', OMBRES); // sol, route, coureurs, mobilier ; le feuillage garde le filtre d'origine, moins coûteux
    // lumière : transmission à travers les feuilles, ombre de canopée hors de la carte d'ombres
    f = f.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(diffusLigne, `{vec2 cu=(vW.xz-uBoite.xy)*uBoite.zw;float hors=smoothstep(uOmbre.z-14.,uOmbre.z-2.,max(abs(vW.x-uOmbre.x),abs(vW.z-uOmbre.y))*1.12);float lo=mix(1.,${opt.arbre ? '.5' : 'texture2D(uCanopee,cu).g'},hors)*vive(vW${opt.tissu ? '+uSoleil*.35' : ''});
      reflectedLight.directDiffuse+=lo*irradiance*diffuseBRDF*(1.-F);reflectedLight.directSpecular*=lo;
      ${opt.feuille ? `float tr=pow(saturate(dot(-geometryNormal,directLight.direction)*.55+.45),1.5)*(.42+1.25*pow(saturate(dot(geometryViewDir,-directLight.direction)),4.));reflectedLight.directDiffuse+=lo*directLight.color*tr*${opt.relief ? 'gTr*' : ''}${opt.feuille.toFixed(2)}*material.diffuseColor*vec3(1.02,1.02,.42)*.3183;` : ''}}`));
    if (opt.relief) f = f.replace('#include <map_fragment>', `#include <map_fragment>
      {vec3 ng=normalize(cross(dFdx(vW),dFdy(vW)));float ra=abs(dot(ng,normalize(cameraPosition-vW)));diffuseColor.a*=smoothstep(${opt.arbre ? '.10,.40' : '.02,.14'},ra); // une carte vue par la tranche s'efface au lieu de s'étirer
      vec2 tx=vMapUv*${opt.relief}.;float lod=max(0.,.5*log2(max(dot(dFdx(tx),dFdx(tx)),dot(dFdy(tx),dFdy(tx)))));diffuseColor.a*=1.+min(lod,4.)*.24;${opt.arbre ? '{vec3 am=uMoi-cameraPosition,ap=vW-cameraPosition;float lm=max(length(am),.01),tm=clamp(dot(ap,am)/(lm*lm),0.,1.15);float dm=length(ap-am*tm);float gm=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(lm<60.&&dm<mix(1.1,2.5,1.-tm*.6)+gm*.35)discard;}' : ''} // au loin, le feuillage garde sa densité
      float te=texture2D(uBruit,vW.xz*.23+vW.yy*.19).g;diffuseColor.rgb*=mix(vec3(.80,.90,.82),vec3(1.24,1.10,.80),te);}`);
    if (opt.feuille) f = f.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', opt.relief ? `{vec3 dx=dFdx(vW),dy=dFdy(vW),ng=normalize(cross(dx,dy));if(dot(ng,cameraPosition-vW)<0.)ng=-ng;vec2 a=dFdx(vMapUv),c=dFdy(vMapUv);float dt=a.x*c.y-a.y*c.x;vec3 r=texture2D(tRelief,vMapUv).xyz;gTr=r.z;
      if(abs(dt)>1e-14){float sg=sign(dt);vec3 t=normalize((dx*c.y-dy*a.y)*sg),b=normalize((dy*a.x-dx*c.x)*sg);vec2 q=(r.xy*2.-1.)*sign(dot(cross(t,b),ng));q*=min(1.,.96/max(length(q),.001));vec3 nl=normalize(t*q.x+b*q.y+ng*sqrt(1.-dot(q,q)));normal=normalize(mix(normal,(viewMatrix*vec4(nl,0.)).xyz,${opt.arbre ? '.60' : '.55'}));}}` : `{vec3 q=texture2D(uBruit,${opt.arbre ? 'vMapUv*3.1' : 'vW.xz*2.3'}+vW.yy*.21).rga-.5;normal=normalize(normal+q*${opt.arbre ? '1.7' : '.5'});}`));
    f = f.replace('#include <aomap_fragment>', `{vec2 cu=(vW.xz-uBoite.xy)*uBoite.zw;float ca=texture2D(uCanopee,cu).r;ca=mix(.44,1.,ca);${opt.arbre ? 'ca=mix(ca,1.,.35);' : ''}reflectedLight.indirectDiffuse*=ca*mix(vec3(1.22,1.12,.72),vec3(1.05,1.,.92),ca);reflectedLight.indirectSpecular*=ca*ca*${opt.feuille ? '.22' : '1.'};${opt.feuille ? 'reflectedLight.directSpecular*=.14;reflectedLight.indirectDiffuse*=1.38;' : ''}
      ${opt.arbre || opt.feuille ? '' : `float cs=texture2D(uCanopee,cu).g,sous=smoothstep(.93,.42,cs)*(.35+.65*smoothstep(.02,.30,cs));if(sous>.01){float nl=saturate(dot(normal,directionalLights[0].direction));sous*=smoothstep(.10,.50,nl);reflectedLight.directDiffuse=max(reflectedLight.directDiffuse,uSolCoul*vec3(1.,.96,.84)*nl*.3183*material.diffuseColor*taches(vW)*sous*.72*vive(vW));}`}}` + (apres.ao || ''));
    f = f.replace('#include <fog_fragment>', 'gl_FragColor.rgb=perspective(gl_FragColor.rgb,vW);');
    for (const [a, b] of apres.rempl || []) { if (!f.includes(a)) throw Error('fragment absent : ' + a); f = f.replace(a, b); }
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => JSON.stringify(opt, (k, v) => k === 'uniformes' ? 0 : v) + m.name; return m;
}

// lointain : même sol peint que la vue du sommet (route, Rhône, lacs, Alpes), éclairé une fois pour toutes
export const PANO = /* glsl */`
uniform sampler2D uPano,uPanoM;uniform float uPanoOk;
vec4 lirePano(sampler2D t,vec2 u,vec2 x,vec2 y){x.x-=floor(x.x+.5);y.x-=floor(y.x+.5);return textureGrad(t,u,x,y);}
vec2 uvPano(vec2 p){vec2 q=vec2(.283335*p.x+.959022*p.y,.959022*p.x-.283335*p.y);float r=length(q),a=mod(degrees(atan(q.x,q.y))+360.,360.);float u=(a+1.4*(clamp(a,15.,175.)-15.))/584.;float v=r<30.?r/30.*.012:r<22000.?.012+.573*log(r/30.)/6.597508:.585+.415*(-.62+sqrt(.3844+1.52*(r-22000.)/113000.))/.76;return vec2(u,1.-v);}
vec3 solPano(vec3 w,vec2 u,vec3 e,float d){vec2 x=dFdx(u),y=dFdy(u);vec3 a=pow(lirePano(uPano,u,x,y).rgb,vec3(2.2))*3.35;vec4 k=lirePano(uPanoM,u,x,y);float n=texture2D(uBruit,w.xz*.013).a*.5+texture2D(uBruit,w.xz*.061).a*.5;a*=1.+(n-.5)*.75*smoothstep(3500.,300.,d);
  float g=texture2D(uBruit,w.xz*.021).a*.55+texture2D(uBruit,w.xz*.0071+.3).b*.45;a*=1.+(g-.5)*(.35+.95*k.b)*smoothstep(26000.,6000.,d);
  if(k.r>.18){vec2 o=(texture2D(uBruit,w.xz*.0045+uT*.0011).rg+texture2D(uBruit,w.xz*.013-uT*.0017).ba-1.)*.045*exp(-d*.00004);vec3 r=reflect(e,normalize(vec3(o.x,1.,o.y)));r.y=max(abs(r.y),.02);float f=.04+.96*pow(1.-max(0.,-e.y),5.);
    vec3 b=mix(vec3(.045,.125,.115),vec3(.075,.19,.165),n)*(.4+.6*k.g);b=mix(b,min(cielPhoto(r),vec3(3.))*vec3(.95,.98,.92),clamp(f*1.5+.12,0.,1.));b+=uSolCoul*.3*pow(max(0.,dot(r,uSoleil)),300.)*k.g;a=mix(a,b,smoothstep(.18,.5,k.r));}return a;}
`;

export function habille(m, U, o = {}) { return commun(m, U, '', {}, o); }

export function materiauSol(U, T, R, ruban) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); m.name = ruban ? 'route' : 'sol';
  const un = {}; for (const k of ['sol0', 'sol1', 'sol2', 'bitume', 'sol0_nr', 'sol1_nr', 'sol2_nr', 'bitume_n', 'peint']) un['t_' + k] = { value: T[k] };
  const tete = Object.keys(un).map(k => `uniform sampler2D ${k};`).join('') + /* glsl */`
  struct Mat{vec3 c;vec3 n;float r;};
  vec3 gN;float gR;
  Mat lire(sampler2D c,sampler2D n,vec2 p,float e,float q){vec2 u=p/e,v=mat2(.788,.616,-.616,.788)*p/(e*1.37)+.37;vec4 a=texture2D(n,u),b=texture2D(n,v);Mat m;m.c=mix(texture2D(c,u).rgb,texture2D(c,v).rgb,q);vec4 k=mix(a,b,q);m.n=k.xyz*2.-1.;m.r=k.a;return m;}
  Mat mel(Mat a,Mat b,float t){a.c=mix(a.c,b.c,t);a.n=mix(a.n,b.n,t);a.r=mix(a.r,b.r,t);return a;}
  float hac(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  Mat sol(vec2 p,vec3 ng){vec4 a=texture2D(uBruit,p*.021),b=texture2D(uBruit,p*.13),d=texture2D(uBruit,p*.61);float q=smoothstep(.42,.58,texture2D(uBruit,p*.077+.3).g);
    Mat l=lire(t_sol0,t_sol0_nr,p,2.1,q),t=lire(t_sol1,t_sol1_nr,p,1.9,q);l.c*=vec3(.56,.56,.52);t.c*=vec3(.62,.60,.55);
    float pente=smoothstep(.93,.80,ng.y);float w=smoothstep(.52,.70,b.r*.6+a.g*.4+pente*.35);Mat m=mel(l,t,w);
    float mou=smoothstep(.38,.58,b.b*.45+a.r*.4+d.a*.18);float lm=dot(m.c,vec3(.3,.6,.1));m.c=mix(m.c,lm*vec3(.62,.92,.24)*(.7+.6*d.g),mou*.85);m.r=mix(m.r,.95,mou);m.c*=.62+.62*b.g;return m;}
  // sur les talus, la matière est projetée de côté : elle ne coule plus dans la pente
  Mat solP(vec3 w,vec3 ng){Mat m=sol(w.xz,ng);float k=smoothstep(.90,.72,ng.y);if(k<.01)return m;vec2 q=abs(ng.xz);q*=q*q;q/=q.x+q.y+1e-4;vec2 pa=q.x>.5?w.zy:w.xy,pb=q.x>.5?w.xy:w.zy;Mat t=sol(pa+3.7,ng);float f=min(q.x,q.y);if(f>.12)t=mel(t,sol(pb+3.7,ng),smoothstep(.12,.5,f)*.5);return mel(m,t,k);}
  `;
  const corps = ruban ? /* glsl */`
    float d=vR.x,s=vR.y,ad=abs(d);vec2 p=vW.xz;vec4 a=texture2D(uBruit,p*.045),b=texture2D(uBruit,p*.31),f=texture2D(uBruit,p*1.35);
    vec3 ng=normalize(cross(dFdx(vW),dFdy(vW)));if(ng.y<0.)ng=-ng;
    Mat so=solP(vW,ng);Mat gr=lire(t_sol2,t_sol2_nr,p,1.35,.0);gr.c*=.72;
    float bord=2.46+(b.r-.5)*.34+(f.a-.5)*.13;
    // bitume
    vec2 u=vec2(d,s);vec4 B1=texture2D(t_bitume,p/1.15),B2=texture2D(t_bitume,(mat2(.8,.6,-.6,.8)*p)/3.1+.2);Mat e;e.c=mix(B1.rgb,B2.rgb,.35);e.r=mix(B1.a,B2.a,.3);e.n=texture2D(t_bitume_n,p/1.15).xyz*2.-1.;e.n.xy*=1.15;
    float gris=dot(e.c,vec3(.33));e.c=mix(e.c,vec3(gris),.62)*vec3(.88,.86,.82);e.c*=.98+.42*(a.g-.5)+.26*(b.b-.5);float gz=texture2D(uBruit,p*7.3).a,gl2=smoothstep(.62,.80,gz);e.c=mix(e.c,e.c*1.75+.012,gl2*.55*smoothstep(26.,4.,length(vW-cameraPosition)));e.r=mix(e.r,.62,gl2*.4);
    float roue=exp(-pow((ad-1.18)/.36,2.));e.c*=1.-.17*roue;e.r-=.10*roue;e.c*=1.+.10*smoothstep(.5,.0,ad);
    // reprises d'enrobé
    vec2 ce=vec2(floor((s+3.)/17.),0.);float hx=hac(ce+3.1);if(hx>.45){float s0=ce.x*17.-3.+3.+5.*hac(ce+.7),ln=2.5+7.*hac(ce+1.9),cx=(hac(ce+5.3)-.5)*3.2,lg=.45+1.*hac(ce+8.1);vec2 z=vec2(abs(d-cx)-lg,abs(s-s0-ln*.5)-ln*.5)+(f.a-.5)*.05;float r=max(z.x,z.y);float in_=smoothstep(.015,-.015,r);e.c=mix(e.c,e.c*.66+vec3(.004),in_);e.r=mix(e.r,e.r*.92,in_);e.c*=1.-.6*smoothstep(.035,.0,abs(r))*(.5+.5*b.g);}
    // fissures
    vec2 w=p+(vec2(b.r,b.g)-.5)*.55;float c1=abs(texture2D(uBruit,w*.085).r-.5),c2=abs(texture2D(uBruit,w*.19+.4).b-.5);float ou=smoothstep(.50,.66,a.b*.6+a.r*.4);float ra=smoothstep(.46,.62,texture2D(uBruit,p*.0093+.17).g);float fi=max(smoothstep(.0042,.0,c1)*.75*ra,smoothstep(.0045,.0,c2)*ou*.8);float faien=smoothstep(.013,.002,abs(f.g-.5))*smoothstep(.60,.72,a.b*.55+b.r*.45)*smoothstep(.6,1.6,ad);fi=max(fi,faien*.5*ra);
    e.c*=1.-.80*fi;e.r=mix(e.r,1.,fi);
    // peinture au sol
    vec2 up=vec2(d/${PEINTURE.LARGE.toFixed(2)}+.5,vI.y),gx=dFdx(up)*vec2(1./${PEINTURE.COL.toFixed(1)},1.),gy=dFdy(up)*vec2(1./${PEINTURE.COL.toFixed(1)},1.);if(vI.x>.5&&up.x>.004&&up.x<.996){vec4 k=textureGrad(t_peint,vec2((floor(vI.x+.5)-1.+up.x)/${PEINTURE.COL.toFixed(1)},up.y),gx,gy);if(k.a>.01){vec3 co=pow(min(k.rgb/k.a,vec3(1.)),vec3(2.2));float us=vI.z,t=smoothstep(.06,.62,k.a)*smoothstep(.20+.20*us,.50+.20*us,B1.r*1.4+f.r*.45+b.g*.25)*(.95-.20*us)*(1.-.30*roue*us)*(1.-.75*fi);e.c=mix(e.c,co*.74*(.76+.5*B1.r),t);e.r=mix(e.r,.60,t);}}
    // aiguilles et terre sur les bords
    float de=smoothstep(1.35,2.6,ad)*.75+smoothstep(.34,.0,ad)*.16;float lit=smoothstep(.62,.80,de*.62+f.r*.36+b.a*.26);e.c=mix(e.c,so.c*vec3(1.02,.92,.80),lit*.88);e.n=mix(e.n,so.n,lit);e.r=mix(e.r,so.r,lit);
    float po=smoothstep(1.7,2.5,ad)*.5*(.4+b.r);e.c=mix(e.c,vec3(.155,.125,.09),po*.55);
    float ga=smoothstep(bord+.05,bord+.16,ad);float g2=smoothstep(.10,.42,(ad-bord)+(f.b-.5)*.40+(b.a-.5)*.35);{float he=smoothstep(.30,.55,a.r*.5+b.g*.35+f.a*.2)*smoothstep(3.6,2.7,ad)*smoothstep(.93,.98,ng.y);float hl=dot(so.c,vec3(.3,.6,.1));so.c=mix(so.c,hl*vec3(.80,1.10,.26)*(.8+.5*f.g),he*.8);}Mat x=mel(gr,so,g2);x.c*=1.-.45*smoothstep(.22,.0,ad-bord)*(1.-g2);
    x=mel(e,x,ga);x.c*=1.-.45*smoothstep(.07,.0,abs(ad-bord-.05));` : /* glsl */`
    vec3 ng=normalize(cross(dFdx(vW),dFdy(vW)));if(ng.y<0.)ng=-ng;Mat x=solP(vW,ng);`;
  return commun(m, U, tete, { rempl: [['#include <map_fragment>', corps + 'diffuseColor.rgb=x.c;gN=x.n;gR=x.r;'], ['#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(gR,.35,1.);'],
    ['#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(gN.x,0.,gN.y,0.)).xyz*' + (ruban ? '.85' : '1.1') + ');']] }, { uniformes: un, route: ruban });
}

// ---------------------------------------------------------------- image finale
export function post(rendu, U, soleil, Q) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene(), pl = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); pl.frustumCulled = false; sc.add(pl);
  const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const mat = (u, f) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: 'varying vec2 v;' + f, depthTest: false, depthWrite: false });
  const cible = (s = 0) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: s, depthBuffer: s > 0 });
  const A = cible(4); A.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType); const D1 = cible(), D2 = cible(), B = [0, 1, 2, 3].map(() => [cible(), cible()]);
  const cl = new THREE.Color(), iP = new THREE.Matrix4(), iV = new THREE.Matrix4(), tS = { value: null };
  const mD = mat({ tP: { value: A.depthTexture }, iP: { value: iP }, iV: { value: iV }, pr: { value: new THREE.Matrix4() }, tS, mS: { value: soleil.shadow.matrix }, uSoleil: U.uSoleil, uOmbre: U.uOmbre, px: { value: new THREE.Vector2() }, ok: { value: 0 }, uBruit: U.uBruit, cp: { value: new THREE.Vector3() }, uT: U.uT }, /* glsl */`
    precision highp sampler2DShadow;uniform sampler2D tP,uBruit;uniform sampler2DShadow tS;uniform mat4 iP,iV,mS,pr;uniform vec3 uSoleil,cp;uniform vec4 uOmbre;uniform vec2 px;uniform float ok,uT;
    vec3 vue(vec2 u){vec4 p=iP*vec4(vec3(u,texture2D(tP,u).x)*2.-1.,1.);return p.xyz/p.w;}
    float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
    void main(){vec3 P=vue(v);float dist=length(P);vec3 w=(iV*vec4(P,1.)).xyz,r=(w-cp)/dist;float j=ign(gl_FragCoord.xy);
      // rais de lumière : marche dans la carte d'ombres
      float L=min(dist,62.),acc=0.;const int N=14;for(int i=0;i<N;i++){float t=(float(i)+j)/float(N);t=t*t;float dt=(2.*(float(i)+j)/float(N))/float(N)*L;vec3 q=cp+r*t*L;float l=1.;if(ok>.5){vec4 s=mS*vec4(q,1.);s.z-=.0008;l=(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.)?texture(tS,s.xyz):.4;}float de=.55+.9*texture2D(uBruit,q.xz*.018+vec2(uT*.004,0.)+q.y*.02).r;acc+=l*dt*de;}
      float c=dot(r,uSoleil),g=.70,ph=(1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.0796+.010;acc*=ph;
      // occlusion ambiante
      float ao=0.;if(dist<60.){vec3 n=normalize(cross(dFdx(P),dFdy(P)));float R=.55,rs=min(R*pr[1][1]/(-P.z)*.5,.22);float a=j*6.2832;for(int i=0;i<8;i++){float k=(float(i)+.5)/8.;a+=2.39996;vec2 o=vec2(cos(a)*px.y/px.x,sin(a))*rs*k;vec3 q=vue(v+o)-P;float d=length(q);ao+=max(0.,dot(q/d,n)-.12)*smoothstep(R*1.6,R*.3,d);}ao=clamp(1.-ao/8.*2.1,0.,1.);ao=mix(ao,1.,smoothstep(25.,60.,dist));}else ao=1.;
      gl_FragColor=vec4(acc,ao,min(dist,2000.),1.);}`);
  const mF = mat({ t: { value: null }, d: { value: new THREE.Vector2() } }, `uniform sampler2D t;uniform vec2 d;void main(){vec3 c=texture2D(t,v).xyz;vec2 s=c.xy;float w=1.;for(int i=-4;i<=4;i++){if(i==0)continue;vec3 q=texture2D(t,v+d*float(i)).xyz;float k=exp(-float(i*i)*.09)*exp(-abs(q.z-c.z)/(c.z*.05+.05));s+=q.xy*k;w+=k;}gl_FragColor=vec4(s/w,c.z,1.);}`);
  const mR = mat({ t: { value: null }, px: { value: new THREE.Vector2() }, s: { value: 0 } }, `uniform sampler2D t;uniform vec2 px;uniform float s;void main(){vec3 c=vec3(0.);for(int y=0;y<2;y++)for(int x=0;x<2;x++)c+=clamp(texture2D(t,v+(vec2(x,y)-.5)*px).rgb,0.,12.);gl_FragColor=vec4(c*.25,1.);}`);
  const mG = mat({ t: { value: null }, d: { value: new THREE.Vector2() } }, `uniform sampler2D t;uniform vec2 d;void main(){vec3 c=texture2D(t,v).rgb*.227;c+=(texture2D(t,v+d*1.385).rgb+texture2D(t,v-d*1.385).rgb)*.316;c+=(texture2D(t,v+d*3.231).rgb+texture2D(t,v-d*3.231).rgb)*.0703;gl_FragColor=vec4(c,1.);}`);
  const mC = mat({ t: { value: A.texture }, d: { value: D1.texture }, b0: { value: B[0][0].texture }, b1: { value: B[1][0].texture }, b2: { value: B[2][0].texture }, b3: { value: B[3][0].texture }, sc: U.uSolCoul, ex: U.uExpo ??= { value: +Q.get('ex') || 1.45 }, uT: U.uT, px: { value: new THREE.Vector2() }, mode: { value: +Q.get('mode') || 0 }, tP: { value: A.depthTexture }, iP: { value: iP }, sim: { value: 0 }, uAces: U.uAces ??= { value: 1 } }, /* glsl */`
    uniform sampler2D t,d,b0,b1,b2,b3,tP;uniform mat4 iP;uniform vec3 sc;uniform float ex,uT,mode,uAces,sim;uniform vec2 px;
    vec3 aces(vec3 c){const mat3 I=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777),O=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);c=I*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(O*c,0.,1.);}
    vec3 agx(vec3 c){const mat3 A=mat3(.856627153315983,.137318972929847,.11189821299995,.0951212405381588,.761241990602591,.0767994186031903,.0482516061458583,.101439036467562,.811302368396859);const mat3 I=mat3(1.1271005818144368,-.1413297634984383,-.14132976349843826,-.11060664309660323,1.157823702216272,-.11060664309660294,-.016493938717834573,-.016493938717834257,1.2519364065950405);
      const mat3 E=mat3(.6274,.0691,.0164,.3293,.9195,.0880,.0433,.0113,.8956),F=mat3(1.6605,-.1246,-.0182,-.5876,1.1329,-.1006,-.0728,-.0083,1.1187);
      c=A*(E*c);c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.,1.);vec3 x=c*c,y=x*x;c=15.5*y*x-40.14*y*c+31.96*y-6.868*x*c+.4298*x+.1191*c-.00232;
      c=pow(max(c,0.),vec3(1.12));c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.24);c=I*c;c=pow(max(vec3(0.),c),vec3(2.2));return clamp(F*c,0.,1.);}
    // ombrage calculé à demi-définition : chaque point prend les voisins qui sont à sa distance, sinon le contour des objets garde des marches de deux pixels
    vec4 ombrage(){if(sim>.5)return texture2D(d,v);vec4 p=iP*vec4(vec3(v,texture2D(tP,v).x)*2.-1.,1.);float l=min(length(p.xyz/p.w),2000.);ivec2 n=textureSize(d,0)-1;vec2 h=v*vec2(n+1)-.5,f=fract(h);ivec2 i=ivec2(floor(h));vec4 r=vec4(0.);float w=0.;for(int y=0;y<2;y++)for(int x=0;x<2;x++){vec4 q=texelFetch(d,clamp(i+ivec2(x,y),ivec2(0),n),0);float k=(x>0?f.x:1.-f.x)*(y>0?f.y:1.-f.y)*(exp(-abs(q.z-l)/(l*.03+.03))+.002);r+=q*k;w+=k;}return r/max(w,1e-6);}
    void main(){vec4 z=ombrage();vec2 q=v-.5;vec3 c=texture2D(t,v).rgb;
      c*=mix(mix(.24,.72,smoothstep(.35,1.5,dot(c,vec3(.3,.6,.1)))),1.,z.y);float s=z.x*.0021;c=c*(1.-min(.5,s*.35))+sc*vec3(1.,.95,.86)*s;
      vec3 g=texture2D(b0,v).rgb*.32+texture2D(b1,v).rgb*.28+texture2D(b2,v).rgb*.24+texture2D(b3,v).rgb*.16;c=mix(c,g,.045);
      if(mode>.5&&mode<1.5){gl_FragColor=vec4(vec3(z.y),1.);return;}if(mode>1.5){gl_FragColor=vec4(vec3(z.x*.3),1.);return;}
      c*=ex*(1.-.42*dot(q,q));{float lu=dot(c,vec3(.25,.65,.1));c*=mix(vec3(.97,.995,1.04),vec3(1.03,1.,.96),smoothstep(.05,.9,lu));}if(uAces>.5)c=aces(c*.86);else{c=agx(c);c=max(c-.006,0.);c=mix(c,c*c*(3.-2.*c),.30);}c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
      float n=fract(sin(dot(gl_FragCoord.xy+fract(uT)*61.,vec2(12.9898,78.233)))*43758.5453)-.5;c+=n*.012;gl_FragColor=vec4(c,1.);}`);
  // contours : lissage des arêtes après l'étalonnage (méthode FXAA de T. Lottes), accentuation réservée aux surfaces
  const ldr = () => { const c = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); c.texture.generateMipmaps = false; return c; }, L1 = ldr(), L2 = ldr();
  const mL = mat({ t: { value: L1.texture }, px: { value: new THREE.Vector2() } }, /* glsl */`uniform sampler2D t;uniform vec2 px;
    float lu(vec3 c){return dot(c,vec3(.299,.587,.114));}float L(vec2 u){return lu(texture2D(t,u).rgb);}
    void main(){vec3 c=texture2D(t,v).rgb,cn=texture2D(t,v+vec2(0.,px.y)).rgb,cs=texture2D(t,v-vec2(0.,px.y)).rgb,ce=texture2D(t,v+vec2(px.x,0.)).rgb,cw=texture2D(t,v-vec2(px.x,0.)).rgb;
      float M=lu(c),N=lu(cn),S=lu(cs),E=lu(ce),W=lu(cw),hi=max(M,max(max(N,S),max(E,W))),lo=min(M,min(min(N,S),min(E,W))),R=hi-lo;
      vec3 net=c+clamp((c-(cn+cs+ce+cw)*.25)*.55,-.05,.05);if(R<max(.045,hi*.14)){gl_FragColor=vec4(net,1.);return;}
      float NE=L(v+px),NW=L(v+vec2(-px.x,px.y)),SE=L(v+vec2(px.x,-px.y)),SW=L(v-px);
      float eh=abs(NW+SW-2.*W)+2.*abs(N+S-2.*M)+abs(NE+SE-2.*E),ev=abs(NW+NE-2.*N)+2.*abs(W+E-2.*M)+abs(SW+SE-2.*S);bool h=eh>=ev;
      float sub=clamp(abs((2.*(N+S+E+W)+NE+NW+SE+SW)/12.-M)/R,0.,1.);sub=sub*sub*(3.-2.*sub);sub=sub*sub*.6;
      float a=h?S:W,b=h?N:E,ga=abs(a-M),gb=abs(b-M),pas=h?px.y:px.x,g=max(ga,gb)*.25,m;if(ga>=gb){pas=-pas;m=.5*(a+M);}else m=.5*(b+M);
      vec2 u=v,o=h?vec2(px.x,0.):vec2(0.,px.y);if(h)u.y+=pas*.5;else u.x+=pas*.5;
      vec2 p=u-o,q=u+o;float lp=L(p)-m,lq=L(q)-m;bool fp=abs(lp)>=g,fq=abs(lq)>=g;
      for(int i=0;i<9;i++){if(fp&&fq)break;float k=i<1?1.:i<2?1.5:i<6?2.:i<7?4.:8.;if(!fp){p-=o*k;lp=L(p)-m;fp=abs(lp)>=g;}if(!fq){q+=o*k;lq=L(q)-m;fq=abs(lq)>=g;}}
      float dp=h?v.x-p.x:v.y-p.y,dq=h?q.x-v.x:q.y-v.y;bool pr=dp<dq;float f=((pr?lp:lq)<0.)!=(M-m<0.)?.5-min(dp,dq)/(dp+dq):0.;f=max(f,sub);
      vec2 w=v;if(h)w.y+=f*pas;else w.x+=f*pas;gl_FragColor=vec4(mix(texture2D(t,w).rgb,net,.25*(1.-smoothstep(.0,.25,f))),1.);}`);
  // agrandissement jusqu'à la définition de l'écran en suivant les contours (méthode EASU, AMD FidelityFX FSR 1, licence MIT)
  const mE = mat({ t: { value: L2.texture }, r: { value: new THREE.Vector2() } }, /* glsl */`uniform sampler2D t;uniform vec2 r;
    void tap(inout vec3 C,inout float W,vec2 o,vec2 d,vec2 l,float lob,float cl,vec3 c){vec2 q=vec2(dot(o,d),dot(o,vec2(-d.y,d.x)))*l;float e=min(dot(q,q),cl),b=.4*e-1.,a=lob*e-1.;b*=b;a*=a;b=1.5625*b-.5625;a*=b;C+=c*a;W+=a;}
    void cote(inout vec2 d,inout float l,float w,float A,float B,float C,float D,float E){float m=max(abs(D-C),abs(C-B)),x=D-B;d.x+=x*w;x=clamp(abs(x)/max(m,1e-5),0.,1.);l+=x*x*w;m=max(abs(E-C),abs(C-A));x=E-A;d.y+=x*w;x=clamp(abs(x)/max(m,1e-5),0.,1.);l+=x*x*w;}
    float Y(vec3 c){return c.r*.5+c.g+c.b*.5;}
    void main(){ivec2 n=textureSize(t,0)-1;vec2 p=gl_FragCoord.xy*r-.5,F=floor(p);p-=F;ivec2 i=ivec2(F);
      #define X(a,b) texelFetch(t,clamp(i+ivec2(a,b),ivec2(0),n),0).rgb
      vec3 b=X(0,-1),c=X(1,-1),e=X(-1,0),f=X(0,0),g=X(1,0),h=X(2,0),ii=X(-1,1),j=X(0,1),k=X(1,1),l=X(2,1),nn=X(0,2),o=X(1,2);float fL=Y(f),gL=Y(g),jL=Y(j),kL=Y(k);
      vec2 d=vec2(0.);float s=0.;cote(d,s,(1.-p.x)*(1.-p.y),Y(b),Y(e),fL,gL,jL);cote(d,s,p.x*(1.-p.y),Y(c),fL,gL,Y(h),kL);cote(d,s,(1.-p.x)*p.y,fL,Y(ii),jL,kL,Y(nn));cote(d,s,p.x*p.y,gL,jL,kL,Y(l),Y(o));
      float q=dot(d,d);if(q<1./32768.)d=vec2(1.,0.);else d*=inversesqrt(q);s*=.5;s*=s;float et=1./max(abs(d.x),abs(d.y));vec2 z=vec2(1.+(et-1.)*s,1.-.5*s);float lob=.5-.29*s,cl=1./lob;
      vec3 C=vec3(0.);float W=0.;tap(C,W,vec2(0.,-1.)-p,d,z,lob,cl,b);tap(C,W,vec2(1.,-1.)-p,d,z,lob,cl,c);tap(C,W,vec2(-1.,1.)-p,d,z,lob,cl,ii);tap(C,W,vec2(0.,1.)-p,d,z,lob,cl,j);tap(C,W,-p,d,z,lob,cl,f);tap(C,W,vec2(-1.,0.)-p,d,z,lob,cl,e);
      tap(C,W,vec2(1.,1.)-p,d,z,lob,cl,k);tap(C,W,vec2(2.,1.)-p,d,z,lob,cl,l);tap(C,W,vec2(2.,0.)-p,d,z,lob,cl,h);tap(C,W,vec2(1.,0.)-p,d,z,lob,cl,g);tap(C,W,vec2(1.,2.)-p,d,z,lob,cl,o);tap(C,W,vec2(0.,2.)-p,d,z,lob,cl,nn);
      gl_FragColor=vec4(clamp(C/W,min(min(f,g),min(j,k)),max(max(f,g),max(j,k))),1.);}`); let agrandi = false;
  const passe = (m, c) => { pl.material = m; rendu.setRenderTarget(c); rendu.render(sc, cam); };
  return {
    taille(l, h, q, o = q) { // q : définition calculée, o : définition affichée
      const w = Math.max(2, l * q | 0), k = Math.max(2, h * q | 0); agrandi = o > q * 1.02; const W = agrandi ? l * o | 0 : w, H = agrandi ? h * o | 0 : k; rendu.setSize(W, H, false); L1.setSize(w, k); if (agrandi) L2.setSize(w, k); mL.uniforms.px.value.set(1 / w, 1 / k); mE.uniforms.r.value.set(w / W, k / H); A.setSize(w, k); D1.setSize(w >> 1, k >> 1); D2.setSize(w >> 1, k >> 1); B.forEach((b, i) => b.forEach(x => x.setSize(Math.max(2, w >> (i + 2)), Math.max(2, k >> (i + 2))))); mD.uniforms.px.value.set(w, k); mC.uniforms.px.value.set(1 / w, 1 / k); },
    rend(scene, camera, simple) { // simple : ni rais de lumière ni occlusion (vue du sommet)
      rendu.info.autoReset = false; rendu.info.reset(); rendu.setRenderTarget(A); rendu.render(scene, camera);
      if (simple) { rendu.getClearColor(cl); const al = rendu.getClearAlpha(); rendu.setRenderTarget(D1); rendu.setClearColor(0x00ff00, 1); rendu.clear(true, false, false); rendu.setClearColor(cl, al); } else {
      iP.copy(camera.projectionMatrixInverse); iV.copy(camera.matrixWorld); mD.uniforms.pr.value.copy(camera.projectionMatrix); mD.uniforms.cp.value.copy(camera.position); if (soleil.shadow.map) { tS.value = soleil.shadow.map.depthTexture; mD.uniforms.ok.value = 1; }
      passe(mD, D1); mF.uniforms.t.value = D1.texture; mF.uniforms.d.value.set(1 / D1.width, 0); passe(mF, D2); mF.uniforms.t.value = D2.texture; mF.uniforms.d.value.set(0, 1 / D1.height); passe(mF, D1); }
      let src = A; B.forEach(b => { mR.uniforms.t.value = src.texture; mR.uniforms.px.value.set(2 / src.width, 2 / src.height); passe(mR, b[0]); mG.uniforms.t.value = b[0].texture; mG.uniforms.d.value.set(1 / b[0].width, 0); passe(mG, b[1]); mG.uniforms.t.value = b[1].texture; mG.uniforms.d.value.set(0, 1 / b[0].height); passe(mG, b[0]); src = b[0]; });
      mC.uniforms.sim.value = simple ? 1 : 0; passe(mC, L1); passe(mL, agrandi ? L2 : null); if (agrandi) passe(mE, null);
    }
  };
}
