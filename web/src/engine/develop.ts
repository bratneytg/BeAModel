/** Revelado en GPU: todos los ajustes clásicos en una pasada, igual en la vista previa y en la exportación. */
import type { Adjust } from '@beamodel/shared';

const VS = '#version 300 es\nin vec2 p;out vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
const BLUR = '#version 300 es\nprecision highp float;in vec2 u;out vec4 o;uniform sampler2D t;uniform vec2 d;void main(){vec4 s=vec4(0.);float w=0.;for(int i=-9;i<=9;i++){float k=exp(-float(i*i)/40.);s+=texture(t,u+d*float(i))*k;w+=k;}o=s/w;}';
const FS = `#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform sampler2D t,b,lut;uniform vec2 px;uniform float A[18];uniform vec3 sS,sH;uniform float hue[8],sat[8];uniform float seed,smo,asp;
#define EXPO A[0]
#define CONT A[1]
#define HIGH A[2]
#define SHAD A[3]
#define WHIT A[4]
#define BLAC A[5]
#define TEMP A[6]
#define TINT A[7]
#define VIBR A[8]
#define SATU A[9]
#define CLAR A[10]
#define SHAR A[11]
#define FADE A[12]
#define GRAI A[13]
#define VIGN A[14]
#define MONO A[15]
#define GLOW A[16]
#define SPLI A[17]
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 enc(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float lu(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 hsv(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.),p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)),q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-6)),d/(q.x+1e-6),q.x);}
vec3 rgb(vec3 c){vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.);return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){vec4 T=texture(t,u);vec3 c=T.rgb;
 if(smo>0.){vec3 s=vec3(0.);float w=0.;for(int i=-3;i<=3;i++)for(int j=-3;j<=3;j++){vec2 e=vec2(i,j);vec3 q=texture(t,u+e*px*(1.+smo*1.4)).rgb;float k=exp(-dot(e,e)/9.-dot(q-c,q-c)*160.);s+=q*k;w+=k;}
  vec3 h=hsv(c);float sk=smoothstep(.14,.09,min(h.x,1.-h.x+.03))*smoothstep(.08,.2,h.y)*smoothstep(.15,.3,h.z);c=mix(c,s/w,smo*sk);}
 vec3 bl=texture(b,u).rgb;
 if(SHAR>0.){vec3 n=(texture(t,u+vec2(px.x,0)).rgb+texture(t,u-vec2(px.x,0)).rgb+texture(t,u+vec2(0,px.y)).rgb+texture(t,u-vec2(0,px.y)).rgb)*.25;c+=(c-n)*SHAR*2.2;}
 float mid=1.-pow(abs(lu(c)*2.-1.),2.);c+=(lu(c)-lu(bl))*CLAR*.75*mid;
 float gain=pow(2.,EXPO*2.);vec3 l=lin(clamp(c,0.,1.))*gain;l*=vec3(1.+TEMP*.3,1.-TINT*.18,1.-TEMP*.32)*vec3(1.+TINT*.07,1.,1.+TINT*.07);c=enc(l);
 float L=clamp(lu(enc(lin(bl)*gain))*.6+lu(c)*.4,0.,1.);c*=1.+SHAD*.9*pow(1.-L,3.)*smoothstep(0.,.12,L+.04);c=mix(c,1.-(1.-c)*(1.-HIGH*.6*-1.),0.);c+=HIGH*.35*smoothstep(.45,1.,L)*(HIGH<0.?c:(1.-c));
 c=(c-BLAC*-.12)/(1.-WHIT*.18-BLAC*-.12+1e-4)*(1.);c=clamp(c,0.,1.35);
 float k=CONT*(CONT>0.?1.5:.8);c=mix(c,c*c*(3.-2.*c),clamp(k,0.,1.));c=mix(c,vec3(.5)+(c-.5)*(1.+min(k,0.)*.75),step(k,0.));c=clamp(c,0.,1.);
 c=vec3(texture(lut,vec2(c.r*.99609+.00195,.5)).r,texture(lut,vec2(c.g*.99609+.00195,.5)).r,texture(lut,vec2(c.b*.99609+.00195,.5)).r);
 vec3 h=hsv(c);float cen[8]=float[8](0.,.083,.167,.333,.5,.62,.75,.9);float dh=0.,ds=0.;for(int i=0;i<8;i++){float d=abs(h.x-cen[i]);d=min(d,1.-d);float w=smoothstep(.13,.0,d);dh+=hue[i]*w*.08;ds+=sat[i]*w;}
 h.x=fract(h.x+dh+1.);float skin=smoothstep(.12,.05,abs(h.x-.06));h.y=clamp(h.y*(1.+ds)*(1.+SATU)*(1.+VIBR*(1.-h.y)*(1.-.45*skin)*1.3),0.,1.);c=rgb(h);
 float g=lu(c);c=mix(c,vec3(g),MONO);c=mix(c,c+(sS-.5)*(1.-g)*(1.-g)*.7+(sH-.5)*g*g*.6,SPLI);
 c+=GLOW*.75*pow(max(bl-.35,0.),vec3(1.3))*(1.-c);c=mix(c,c*.82+.11,FADE);
 vec2 v=(u-.5)*vec2(min(asp,1.),min(1./asp,1.));float r=length(v)*1.55;c*=1.+VIGN*(VIGN<0.?smoothstep(.25,1.05,r):smoothstep(.25,1.05,r)*.6);
 if(GRAI>0.){vec2 q=u*vec2(asp,1.)*900.;vec2 i=floor(q),f=fract(q);float n=mix(mix(h2(i+seed),h2(i+vec2(1,0)+seed),f.x),mix(h2(i+vec2(0,1)+seed),h2(i+vec2(1,1)+seed),f.x),f.y)-.5;c+=n*GRAI*.34*(1.-.55*abs(g*2.-1.));}
 o=vec4(clamp(c,0.,1.)*T.a,T.a);}`;

/** Curva monótona por puntos → tabla de 256. */
export function curveLUT(pts: [number, number][]): Uint8Array {
  const p = [...pts].sort((a, b) => a[0] - b[0]), n = p.length, d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1]![1] - p[i]![1]) / Math.max(1e-4, p[i + 1]![0] - p[i]![0])); m.push(d[0]!); for (let i = 1; i < n - 1; i++) m.push(d[i - 1]! * d[i]! <= 0 ? 0 : (2 * d[i - 1]! * d[i]!) / (d[i - 1]! + d[i]!)); m.push(d[n - 2]!);
  return Uint8Array.from({ length: 256 }, (_, i) => { const x = i / 255; if (x <= p[0]![0]) return p[0]![1] * 255; if (x >= p[n - 1]![0]) return p[n - 1]![1] * 255; let k = 0; while (x > p[k + 1]![0]) k++; const h = p[k + 1]![0] - p[k]![0], t = (x - p[k]![0]) / h, t2 = t * t, t3 = t2 * t; return Math.max(0, Math.min(255, 255 * ((2 * t3 - 3 * t2 + 1) * p[k]![1] + (t3 - 2 * t2 + t) * h * m[k]! + (-2 * t3 + 3 * t2) * p[k + 1]![1] + (t3 - t2) * h * m[k + 1]!))); });
}
const rgbOf = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export class Developer {
  private gl: WebGL2RenderingContext; private main: WebGLProgram; private blur: WebGLProgram; private src: WebGLTexture; private lut: WebGLTexture; private fb: { t: WebGLTexture; f: WebGLFramebuffer }[] = []; private w = 0; private h = 0; private bw = 0; private bh = 0; private dirty = true;
  constructor(public canvas: HTMLCanvasElement = document.createElement('canvas')) {
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: true, alpha: true })!; if (!gl) throw new Error('Este dispositivo no admite WebGL 2.'); this.gl = gl;
    const prog = (fs: string) => { const p = gl.createProgram()!; for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as [number, string][]) { const sh = gl.createShader(t)!; gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader'); gl.attachShader(p, sh); } gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); return p; };
    this.main = prog(FS); this.blur = prog(BLUR); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.src = this.tex(); this.lut = this.tex(); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }
  private tex() { const gl = this.gl, t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as [number, number][]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
  setImage(img: HTMLCanvasElement | HTMLImageElement | ImageBitmap) {
    const gl = this.gl; this.w = img.width; this.h = img.height; this.canvas.width = this.w; this.canvas.height = this.h; gl.bindTexture(gl.TEXTURE_2D, this.src); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const k = Math.min(1, 320 / Math.max(this.w, this.h)); this.bw = Math.max(2, Math.round(this.w * k)); this.bh = Math.max(2, Math.round(this.h * k));
    this.fb.forEach((x) => { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); }); this.fb = [0, 1].map(() => { const t = this.tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.bw, this.bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); const f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; }); this.dirty = true;
  }
  render(a: Adjust, smooth = 0, seed = 3) {
    const gl = this.gl; if (!this.w) return;
    if (this.dirty) { gl.useProgram(this.blur); gl.viewport(0, 0, this.bw, this.bh); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(gl.getUniformLocation(this.blur, 't'), 0); [[this.src, 0, 1.1 / this.bw, 0], [this.fb[0]!.t, 1, 0, 1.1 / this.bh]].forEach(([t, f, x, y]) => { gl.bindTexture(gl.TEXTURE_2D, t as WebGLTexture); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[f as number]!.f); gl.uniform2f(gl.getUniformLocation(this.blur, 'd'), x as number, y as number); gl.drawArrays(gl.TRIANGLES, 0, 3); }); this.dirty = false; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); const p = this.main, U = (n: string) => gl.getUniformLocation(p, n); gl.useProgram(p); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.lut); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 1, 0, gl.RED, gl.UNSIGNED_BYTE, curveLUT(a.curve)); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.fb[1]!.t); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.src);
    gl.uniform1i(U('t'), 0); gl.uniform1i(U('b'), 1); gl.uniform1i(U('lut'), 2); gl.uniform2f(U('px'), 1 / this.w, 1 / this.h);
    gl.uniform1fv(U('A[0]'), new Float32Array([a.exposure, a.contrast, a.highlights, a.shadows, a.whites, a.blacks, a.temperature, a.tint, a.vibrance, a.saturation, a.clarity, a.sharpness, a.fade, a.grain, a.vignette, a.mono, a.glow, a.splitAmount].map((v) => v / 100)));
    gl.uniform3fv(U('sS'), rgbOf(a.splitShadow)); gl.uniform3fv(U('sH'), rgbOf(a.splitHighlight)); gl.uniform1fv(U('hue[0]'), a.hue.map((v) => v / 100)); gl.uniform1fv(U('sat[0]'), a.sat.map((v) => v / 100)); gl.uniform1f(U('seed'), seed); gl.uniform1f(U('smo'), smooth / 100); gl.uniform1f(U('asp'), this.w / this.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
