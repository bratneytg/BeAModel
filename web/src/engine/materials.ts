import * as THREE from 'three';

const PATTERN: Record<string, number> = { liso: 0, rayas: 1, cuadros: 2, lunares: 3, punto: 4, vaquero: 5 };
export type FabricOpts = { color: string; accent: string; pattern: string; rough?: number; sheen?: number; leather?: boolean; weave?: number };
/** Tejido procedural: trama, estampado y relieve sin necesidad de texturas. */
export function fabric(o: FabricOpts): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: o.color, roughness: o.leather ? 0.42 : (o.rough ?? 0.86), sheen: o.leather ? 0 : (o.sheen ?? 0.35), sheenRoughness: 0.55, sheenColor: new THREE.Color(o.color).lerp(new THREE.Color('#fff'), 0.35), clearcoat: o.leather ? 0.25 : 0, clearcoatRoughness: 0.45, side: THREE.DoubleSide });
  m.userData.key = `fab${o.pattern}${o.leather}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uAcc = { value: new THREE.Color(o.accent) }; s.uniforms.uPat = { value: PATTERN[o.pattern] ?? 0 }; s.uniforms.uLea = { value: o.leather ? 1 : 0 }; s.uniforms.uWeave = { value: o.weave ?? 1 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aLocal;varying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=aLocal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vL;uniform vec3 uAcc;uniform float uPat,uLea,uWeave;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
vec2 cyl(){float a=atan(vL.x,vL.z);return vec2(a*9.,vL.y);}
float hgt(vec2 q){ if(uLea>.5) return .35*vn(q*7.)+.2*vn(q*15.);
 if(uPat>3.5&&uPat<4.5){vec2 k=vec2(q.x*1.5,q.y*1.5+abs(fract(q.x*1.5)-.5)*1.1);return .55*(1.-pow(abs(fract(k.y)-.5)*2.,2.))*(1.-pow(abs(fract(k.x)-.5)*2.,3.));}
 if(uPat>4.5) return .12*sin((q.x+q.y)*22.)+.12*vn(q*9.); return .05*(sin(q.x*26.)*sin(q.y*26.))*uWeave+.06*vn(q*5.);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{vec2 q=cyl();float fw=max(fwidth(q.y),.0001);
 if(uPat>.5&&uPat<1.5){float s=abs(fract(q.y/4.2)-.5)*2.;diffuseColor.rgb=mix(diffuseColor.rgb,uAcc,smoothstep(.55-fw,.55+fw,s));}
 else if(uPat<2.5&&uPat>1.5){float a=step(.5,fract(q.x/5.))*.5,b=step(.5,fract(q.y/5.))*.5;float l=smoothstep(.06,.03,abs(fract(q.x/5.+.25)-.5))+smoothstep(.06,.03,abs(fract(q.y/5.+.25)-.5));diffuseColor.rgb=mix(diffuseColor.rgb,uAcc,(a+b)*.42);diffuseColor.rgb=mix(diffuseColor.rgb,uAcc*1.15,clamp(l,0.,1.)*.35);}
 else if(uPat<3.5&&uPat>2.5){vec2 c=q/4.;c.x+=.5*mod(floor(c.y),2.);vec2 f=fract(c)-.5;diffuseColor.rgb=mix(diffuseColor.rgb,uAcc,smoothstep(.2+fw*.3,.2-fw*.3,length(f)));}
 else if(uPat>4.5){diffuseColor.rgb*=.8+.32*vn(q*vec2(9.,2.5))+.14*vn(q*.35);}
 else diffuseColor.rgb*=.94+.1*vn(q*.6);}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{vec2 q=cyl();float hh=hgt(q);float fade=1.-smoothstep(.04,.35,fwidth(q.y));vec2 dH=vec2(dFdx(hh),dFdy(hh))*fade*(uLea>.5?.09:.16);dH=clamp(dH,-.03,.03);
 vec3 sx=dFdx(-vViewPosition)*100.,sy=dFdy(-vViewPosition)*100.;vec3 R1=cross(sy,normal),R2=cross(normal,sx);float dt=dot(sx,R1);
 if(abs(dt)>1e-9){vec3 g=sign(dt)*(dH.x*R1+dH.y*R2);normal=normalize(abs(dt)*normal-g*3.);}}`);
  };
  m.customProgramCacheKey = () => 'fabric-v1';
  return m;
}

export const skinMaterial = (color: string, map?: THREE.Texture) => {
  const m = new THREE.MeshPhysicalMaterial({ color: map ? '#ffffff' : color, map: map ?? null, roughness: 0.56, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ff7a5c'), 0.45), specularIntensity: 0.42, vertexColors: !!map });
  // Dispersión falsa: la frontera luz/sombra se tiñe de rojo, como en piel real
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n{float l=dot(reflectedLight.directDiffuse,vec3(.333))/max(.001,dot(diffuseColor.rgb,vec3(.333)));float k=smoothstep(0.,.12,l)*(1.-smoothstep(.12,.55,l));reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.055,.012,.0)*k;}'); };
  m.customProgramCacheKey = () => 'skin-v1' + !!map; return m;
};
export const hairMaterial = (color = '#3a2a20') => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, sheen: 0.25, sheenRoughness: 0.35, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#c9a27a'), 0.25), specularIntensity: 0.35, envMapIntensity: 0.55 });
