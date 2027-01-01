/*
 * The service area as a relief chart: each ZIP code we cover is its own piece,
 * cut to its real boundary, with the real lakes, river and highways on top.
 *
 * Pieces lift under the pointer. Picking one (or typing a ZIP) raises it, and the
 * harbor light at Milford swings round to point at it.
 *
 * The distances to the shores and to the highways lie in brand/area-field, two greys under each other. The distance to the
 * borders is drawn from the pieces themselves when the map is built, which is free and exact. Some way out of view the
 * graphics context is given back (only that returns its memory) and the saved picture stands in until the map is near again.
 * Without live graphics (GlossTier 0) the saved picture stays. Names, pointing and picking work on it all the same.
 *
 *   const map = GlossMap.mount(host, { towns, onPick(zip) });
 *   map.select("48393");   // or null
 */
window.GlossMap = (function () {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
  const THICK = 0.55;

  const HEAD = `#version 300 es
precision highp float;precision highp int;
uniform mat4 uVP;uniform vec3 uEye;uniform float uLift,uGlow,uTime,uBeam,uReach;uniform vec4 uBox;uniform sampler2D uF,uE;
`;
  const VS = HEAD + `layout(location=0) in vec3 p;layout(location=1) in vec3 n;out vec3 vP,vN;uniform float uShadow;
void main(){vec3 q=p;q.z=p.z+(p.z>.001||uLift>.001?uLift:0.);if(uShadow>0.){q.z=${THICK.toFixed(2)}+.006;q.xy=p.xy+vec2(.62,-.42)*uLift*uShadow;}vP=q;vN=n;gl_Position=uVP*vec4(q,1.);}`;
  const FS = HEAD + `in vec3 vP,vN;out vec4 o;uniform int uKind;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float grey(vec2 q,float k){vec2 u=(q-uBox.xy)/uBox.z;return texture(uF,vec2(u.x,(clamp(1.-u.y,.0005,.9995)+k)*.5)).r;}
float rim(vec2 q){return texture(uE,(q-uBox.xy)/uBox.z).r;}
vec3 field(vec2 q){return vec3(grey(q,0.),grey(q,1.),rim(q));}
float line(float d,float w,float px){return smoothstep(w+px,w-px,abs(d));}
void main(){
  float shade=1.;
  if(uKind==2){o=vec4(0.,.012,.024,.42)*vec4(.42,.42,.42,1.);return;}
  vec3 L=normalize(vec3(-.55,.42,.62)),V=normalize(uEye-vP);
  float dM=length(vP.xy),an=atan(vP.y,vP.x);
  // the light: a soft wedge turning about Milford
  float da=abs(mod(an-uBeam+3.14159,6.28318)-3.14159);float beam=(exp(-da*da*70.)+exp(-da*da*9.)*.32)*smoothstep(.15,1.2,dM)*exp(-dM/uReach);
  if(uKind==1){ // cut edge
    float h=clamp((vP.z-uLift)/${THICK.toFixed(2)},0.,1.);float lit=.45+.55*max(dot(vN,normalize(vec3(-.35,-.8,.2))),0.);
    vec3 c=mix(vec3(.012,.040,.066),vec3(.070,.215,.310),h*h)*lit*1.5;c+=vec3(.55,.82,.95)*smoothstep(.90,1.,h)*.34;
    c=mix(c,vec3(1.,.70,.34)*(.25+.75*h),uGlow*.8);c+=vec3(1.,.80,.50)*beam*.25;o=vec4(pow(c,vec3(.4545)),1.);return;
  }
  vec3 f=field(vP.xy);float px=length(fwidth(vP.xy))*.6;
  float w=(f.r*255.-128.)*.36/127.,r=(1.-f.g)*.36,b=f.b*1.2;
  float top=uKind==0?1.:0.;
  float water=smoothstep(-px,px,w);
  // land
  float n=vn(vP.xy*.55+3.)*.6+vn(vP.xy*1.7)*.4;
  vec3 land=mix(vec3(.0125,.052,.086),vec3(.024,.086,.130),n);
  vec2 e=vec2(.05,0.);vec2 gb=vec2(rim(vP.xy+e.xy)-rim(vP.xy-e.xy),rim(vP.xy+e.yx)-rim(vP.xy-e.yx));
  float bev=dot(normalize(-gb+1e-5),L.xy)*smoothstep(.17,.02,b);land*=1.+bev*.75;land+=vec3(.03,.075,.10)*max(bev,0.)*.5;
  // shoreline terraces, like depth lines on a chart
  vec3 sea=mix(vec3(.130,.430,.560),vec3(.035,.170,.265),smoothstep(0.,.26,w));
  float dl=0.;for(int i=1;i<5;i++)dl+=line(w-.045*float(i)*(1.+.25*float(i)),.0025,px)*(1.-.16*float(i));sea+=vec3(.20,.46,.56)*dl*.42;
  vec2 rp=vP.xy*vec2(7.,11.);vec3 wn=normalize(vec3((vn(rp+uTime*.55)-vn(rp+vec2(1.7,0.)-uTime*.4))*.22,(vn(rp.yx*1.1+uTime*.5)-.5)*.22,1.));
  vec3 H=normalize(L+V);sea+=vec3(1.,.82,.55)*pow(max(dot(wn,H),0.),70.)*.42;
  sea+=vec3(1.,.82,.52)*beam*1.1*(.6+.8*vn(rp*.8+uTime));
  vec3 c=mix(land,sea,water);
  c+=vec3(.42,.74,.88)*line(w,.006,px)*.55;                                       // shore
  float rw=smoothstep(.040+px,.040-px,r),rc=smoothstep(.072+px,.072-px,r);c=mix(c,c*.45,rc*(1.-water*.5));c=mix(c,vec3(.66,.80,.86)*.62,rw); // highways
  if(uKind==0){
    c+=vec3(.52,.80,.92)*line(b,.012,px)*.30;
    c+=vec3(1.,.78,.46)*beam*mix(.34,.10,uGlow)*(1.-water);
    c=mix(c,c*2.0+vec3(.010,.030,.042),uGlow);c+=vec3(1.,.74,.36)*uGlow*(line(b,.034,px*1.5)*1.0+exp(-b*8.)*.13);
    // range rings at five and ten miles
    float tick=smoothstep(.40,.44,abs(fract(an*(dM<7.5?18.:36.)/3.14159)-.5));
    c+=vec3(1.,.80,.50)*((line(dM-5.,.010,px)+line(dM-10.,.010,px))*.26+(line(dM-4.92,.075,px)+line(dM-9.92,.075,px))*tick*.30);
    o=vec4(pow(c,vec3(.4545)),1.);
  }else{ // the rest of the county, under dark water
    float ao=1.-.72*exp(-b*2.6);vec2 q=(vP.xy-uBox.xy)/uBox.z*2.-1.;float edge=1.-smoothstep(.62,1.,length(q*vec2(1.,1.04)));
    c=(c*.42+vec3(.003,.014,.026))*ao+vec3(.0015,.008,.015);c+=vec3(.9,.80,.6)*beam*.05;
    o=vec4(pow(c,vec3(.4545)),1.)*edge;
  }
}`;

  // the distance to the nearest border, up to 1.2 miles: every stretch of border draws its surroundings, and the smallest value stays
  const RIM_V = `#version 300 es
layout(location=0) in vec4 s;uniform vec4 uBox;out vec2 q;flat out vec4 e;void main(){vec2 d=s.zw-s.xy;float l=length(d);d=l>0.?d/l:vec2(1,0);vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=mix(s.xy,s.zw,k.x*.5+.5)+(d*k.x+vec2(-d.y,d.x)*k.y)*1.22;e=s;gl_Position=vec4((q-uBox.xy)/uBox.z*2.-1.,0,1);}`, RIM_F = `#version 300 es
precision highp float;in vec2 q;flat in vec4 e;out vec4 o;void main(){vec2 d=e.zw-e.xy,p=q-e.xy;o=vec4(length(p-d*clamp(dot(p,d)/max(dot(d,d),1e-9),0.,1.))/1.2);}`;

  // nothing is built, unpacked or put on the graphics card while the page is moving (GlossStill, pace.js)
  const quiet = () => (window.GlossStill ? GlossStill() : Promise.resolve()), moving = () => !!window.GlossStill && GlossStill.moving;
  const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // Names on the chart. [text, x, y, kind]
  const NAMES = [["Highland", -0.9, 4.4, "t"], ["White Lake", 5.0, 4.6, "t"], ["Commerce", 5.0, -0.2, "t"], ["Wixom", 3.0, -4.6, "t"], ["Walled Lake", 6.6, -3.3, "t"], ["Novi", 5.4, -8.6, "t"], ["New Hudson", -0.6, -6.6, "t"], ["South Lyon", -2.8, -9.6, "t"], ["Brighton", -9.4, -4.6, "t"], ["Hartland", -6.0, 3.9, "t"],
    ["Kent Lake", -2.45, -4.0, "w"], ["96", -5.6, -4.75, "r"], ["23", -8.35, 0.9, "r"], ["59", 2.6, 3.55, "r"], ["5 mi", -4.6, -1.96, "k"], ["10 mi", -7.07, -7.07, "k"]];

  function mount(host, opt) {
    const geo = window.AREA_GEO, canvas = document.createElement("canvas"), layer = document.createElement("div"); canvas.className = "am-canvas"; canvas.setAttribute("aria-hidden", "true"); layer.className = "am-names"; layer.setAttribute("aria-hidden", "true");
    const tiers = window.GlossTier, weak = () => !!tiers && tiers.now < 2, dense = () => Math.min(window.devicePixelRatio || 1, weak() && host.clientWidth > 720 ? 1 : 2);
    let over = false, parked = false, lost = null, gl = null, lose = null, p = null, U = null, tex = null, rim = null, ready = false; 
    const begin = () => { gl = canvas.getContext("webgl2", { alpha: true, antialias: !weak(), premultipliedAlpha: true, preserveDrawingBuffer: !!opt.keep, powerPreference: "low-power" }); if (!gl) fail(); else lose = gl.getExtension("WEBGL_lose_context"); };
    /* The life of the drawing. It is built when it is in reach (700 points) and the page stands still, and never for someone who has passed by already.
       Out of reach for a while it gives its context back: only that returns its memory (measured: 69 MB on Intel graphics, deleting everything in it returns 4). */
    let near = false, coming = false, gone = null, bye = 0;
    const leave = () => { clearTimeout(bye); bye = setTimeout(async () => { bye = 0; await quiet(); if (near || !ready || !lose) return; ready = false; parked = true; host.classList.remove("live"); delete host.dataset.ready; gone = new Promise((ok) => (lost = ok)); lose.loseContext(); canvas.width = canvas.height = 1; }, 2500); };
    const again = () => new Promise((ok, no) => { canvas.addEventListener("webglcontextrestored", ok, { once: true }); lose.restoreContext(); setTimeout(no, 4000, new Error("the context did not come back")); });
    async function come() {
      clearTimeout(bye); bye = 0; if (over || coming || ready) return; coming = true;
      try {
        await gone; do { await quiet(); await new Promise((r) => setTimeout(r, 40)); } while (moving()); // a context asked for right after a picture waits for the graphics card (100 ms and more)
        if (!near || over) return; const job = (async () => { if (parked) { await again(); parked = false; } else if (!gl) begin(); if (!over) await make(); })(); if (tiers) tiers.busy(job); await job;
      } catch (e) { if (!gl || !gl.isContextLost()) console.warn(e); fail(); }
      finally { coming = false; if (!near && ready && !bye) leave(); }
    }
    // for good: the saved picture comes up, and everything that lies on the graphics card goes
    const fail = () => { if (over) return; over = true; ready = false; clearTimeout(bye); host.classList.remove("live"); host.classList.add("no-gl"); if (gl && lose && !gl.isContextLost()) lose.loseContext(); host.dataset.ready = ""; still(); };
    canvas.addEventListener("webglcontextlost", (e) => { if (over) return; if (parked) { e.preventDefault(); lost(); return; } fail(); if (tiers) tiers.drop("lost the graphics context", 0); }); if (tiers) tiers.on((now) => { if (!now) fail(); else if (ready && resize()) paint(); });
    // on the saved picture the chosen piece is drawn as an outline
    const lit = document.createElementNS("http://www.w3.org/2000/svg", "svg"), shape = document.createElementNS("http://www.w3.org/2000/svg", "path"); lit.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible"; shape.setAttribute("style", "fill:rgba(255,208,138,.2);stroke:#ffd08a;stroke-width:2;stroke-linejoin:round;transition:opacity .15s;opacity:0"); lit.append(shape);
    host.append(tiers && !tiers.now ? lit : canvas, layer);

    const mesh = ({ v, idx }) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindVertexArray(null); return { a, n: idx.length }; }, flat = (v, idx) => ({ v: new Float32Array(v), idx: new Uint16Array(idx) });
    const pieces = Object.keys(geo.zips).map((zip) => ({ zip, at: geo.zips[zip].at, polys: geo.zips[zip].rings.map((r) => { const l = []; for (let i = 0; i < r.p.length; i += 2) l.push([r.p[i], r.p[i + 1]]); return l; }), tops: null, sides: null, lift: 0, v: 0, glow: 0 }));
    function solid(q) { // the top and the walls of a piece
      const tv = [], ti = [], sv = [], si = [];
      geo.zips[q.zip].rings.forEach((r, m) => {
        const base = tv.length / 6, pts = q.polys[m], n = pts.length; for (const [x, y] of pts) tv.push(x, y, THICK, 0, 0, 1); r.t.forEach((k) => ti.push(k + base));
        for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, k = sv.length / 6; [[a, 0], [b, 0], [a, THICK], [b, THICK]].forEach(([p, h]) => sv.push(p[0], p[1], h, nx, ny, 0)); si.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      });
      q.tops = flat(tv, ti); q.sides = flat(sv, si);
    }
    const B = geo.box, sheet = flat([B.x0, B.y0, 0, 0, 0, 1, B.x0 + B.s, B.y0, 0, 0, 0, 1, B.x0, B.y0 + B.s, 0, 0, 0, 1, B.x0 + B.s, B.y0 + B.s, 0, 0, 0, 1], [0, 1, 2, 1, 3, 2]); let sea = null;
    // the distances, opened beside the page. AVIF, and WebP for browsers that do not know it
    const field = async () => { const get = async (kind) => { const r = await fetch(`/static/brand/area-field.${kind}?3`); if (!r.ok) throw new Error("no field"); return createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" }); }; try { return await get("avif"); } catch { return get("webp"); } };
    // everything that lies on the graphics card: the first time, and again each time the map comes back into reach. The page goes on while the card builds the program
    async function make() {
      await quiet(); if (gl.isContextLost()) return;
      const par = gl.getExtension("KHR_parallel_shader_compile"), build = async (v, f) => { const q = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(q, x); await quiet(); } gl.linkProgram(q); return q; }, prog = await build(VS, FS), rims = await build(RIM_V, RIM_F); if (gl.isContextLost()) return;
      const pic = await field(); await quiet(); for (const q of [prog, rims]) { while (par && !gl.isContextLost() && !gl.getProgramParameter(q, par.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 30)); if (gl.isContextLost()) return; if (!gl.getProgramParameter(q, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(q)); }
      p = prog; U = {}; ["uVP", "uEye", "uLift", "uGlow", "uTime", "uBeam", "uReach", "uBox", "uF", "uE", "uKind", "uShadow"].forEach((n) => (U[n] = gl.getUniformLocation(p, n))); sea = mesh(sheet); for (const [i, q] of pieces.entries()) { if (!q.tops) { solid(q); if (i % 3 === 2) { await quiet(); if (gl.isContextLost()) return; } } q.top = mesh(q.tops); q.side = mesh(q.sides); } await quiet(); if (gl.isContextLost()) return;
      const sheetOf = (put) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); put(); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((f) => gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR)); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((f) => gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE)); return t; };
      tex = sheetOf(() => { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, pic); }); pic.close(); await quiet(); if (gl.isContextLost()) return;
      // the borders
      const N = 1024, ends = pieces.flatMap((q) => q.polys.flatMap((r) => r.flatMap((a, i) => [...a, ...r[(i + 1) % r.length]]))), fb = gl.createFramebuffer(), va = gl.createVertexArray(), vb = gl.createBuffer(); rim = sheetOf(() => gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, N, N)); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rim, 0); gl.viewport(0, 0, N, N); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(rims); gl.uniform4f(gl.getUniformLocation(rims, "uBox"), B.x0, B.y0, B.s, 0); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ends), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(0, 1); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.MIN); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ends.length / 4);
      gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteVertexArray(va); gl.deleteBuffer(vb); gl.deleteProgram(rims); await quiet(); if (gl.isContextLost()) return;
      if (window.GlossFree) GlossFree.gl = gl; ready = true; resize(); host.dataset.ready = ""; paint(); setTimeout(() => { if (ready) host.classList.add("live"); }, 700); wake();
    }

    const tags = NAMES.map(([t, x, y, k]) => { const s = document.createElement("span"); s.className = "am-" + k; s.textContent = t; if (t === "59") s.classList.add("am-wide"); // no room for it on a phone
      layer.append(s); return { s, x, y, k }; });
    const home = document.createElement("span"); home.className = "am-home"; home.innerHTML = "<b></b>Milford"; layer.append(home);
    const flag = document.createElement("span"); flag.className = "am-flag"; layer.append(flag);

    let W = 0, H = 0, vp = null, eye = null, hot = null, sel = null, beam = 2.4, raf = 0, visible = false, busy = false, last = 0, scale = 1, nod = [0, 0], nodTo = [0, 0]; const pace = GlossPace();
    function camera() {
      const asp = W / H, wideView = W > 1060, yaw = (-7 + nod[0] * 2.4) * Math.PI / 180, pitch = (52 + nod[1] * 2) * Math.PI / 180, D = 60, at = [-2.65, -4.35, 0];
      eye = [at[0] + D * Math.cos(pitch) * Math.sin(yaw), at[1] - D * Math.cos(pitch) * Math.cos(yaw), D * Math.sin(pitch)];
      const f = unit([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]), s = unit(cross(f, [0, 0, 1])), u = cross(s, f);
      const view = new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]);
      const across = wideView ? Math.max(40, 23.4 * asp) : 25.4, t = (D * 2) / across, n = 20, fr = 110; vp = mul(new Float32Array([t, 0, 0, 0, 0, t * asp, 0, 0, wideView ? -0.34 : 0, 0, (fr + n) / (n - fr), -1, 0, 0, (2 * fr * n) / (n - fr), 0]), view);
    }
    const project = (x, y, z) => { const m = vp, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * H]; };
    const inside = (pc, x, y) => pc.polys.some((q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; });
    function pick(mx, my) { // screen point to miles, on the top of the pieces, by a few Newton steps
      let x = -2, y = -4; for (let k = 0; k < 8; k++) { const a = project(x, y, THICK), b = project(x + 0.01, y, THICK), c = project(x, y + 0.01, THICK), j = [(b[0] - a[0]) * 100, (c[0] - a[0]) * 100, (b[1] - a[1]) * 100, (c[1] - a[1]) * 100], det = j[0] * j[3] - j[1] * j[2], ex = mx - a[0], ey = my - a[1]; x += (ex * j[3] - ey * j[1]) / det; y += (ey * j[0] - ex * j[2]) / det; }
      return pieces.find((q) => inside(q, x, y)) || null;
    }
    function resize() { W = host.clientWidth; H = host.clientHeight; if (!W || !H || parked) return false; if (over) return true; const d = dense() * scale, w = Math.round(W * d), h = Math.round(H * d); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } return true; }
    function paint() {
      if (!W) return; camera(); if (!ready) return names(); // until it is built, the names stand on the saved picture
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.useProgram(p);
      gl.uniformMatrix4fv(U.uVP, false, vp); gl.uniform3fv(U.uEye, eye); gl.uniform1f(U.uTime, calm.matches ? 4 : last / 1000); gl.uniform1f(U.uBeam, beam); gl.uniform1f(U.uReach, sel ? 14 : 9); gl.uniform4f(U.uBox, B.x0, B.y0, B.s, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(U.uF, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, rim); gl.uniform1i(U.uE, 1);
      const go = (m, kind, lift, glow, shadow = 0) => { gl.uniform1i(U.uKind, kind); gl.uniform1f(U.uLift, lift); gl.uniform1f(U.uGlow, glow); gl.uniform1f(U.uShadow, shadow); gl.bindVertexArray(m.a); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); };
      gl.disable(gl.BLEND); go(sea, 3, 0, 0); for (const q of pieces) { go(q.side, 1, q.lift, q.glow); go(q.top, 0, q.lift, q.glow); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); for (const q of pieces) if (q.lift > 0.02) go(q.top, 2, q.lift, 0, 1); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null); names();
    }
    function names() {
      const rise = (x, y) => { const q = pieces.find((k) => k.lift > 0.02 && inside(k, x, y)); return THICK + (q ? q.lift : 0); };
      const put = (s, x, y, z) => { const a = project(x, y, z); s.style.transform = `translate(${a[0].toFixed(1)}px,${a[1].toFixed(1)}px) translate(-50%,-50%)`; };
      tags.forEach((t) => put(t.s, t.x, t.y, t.k === "k" ? THICK : rise(t.x, t.y))); put(home, 0, 0, rise(0, 0));
      const f = hot || (sel && pieces.find((q) => q.zip === sel)); if (f) { const top = project(f.at[0], f.at[1], THICK + f.lift); flag.style.transform = `translate(${clamp(top[0], 70, W - 70).toFixed(1)}px,${(top[1] - 30).toFixed(1)}px) translate(-50%,-100%)`; }
    }
    function step(dt) {
      let busy = false; for (const q of pieces) { const to = q.zip === sel ? 1.5 : q === hot ? 0.8 : 0, g = q.zip === sel ? 1 : q === hot ? 0.45 : 0; q.v += ((to - q.lift) * 120 - q.v * 15) * dt; q.lift = Math.max(0, q.lift + q.v * dt); q.glow += (g - q.glow) * Math.min(1, dt * 8); if (Math.abs(q.v) > 0.002 || Math.abs(g - q.glow) > 0.01) busy = true; }
      const s = sel && geo.zips[sel]; if (s && Math.hypot(...s.at) > 1.2) { const t = Math.atan2(s.at[1], s.at[0]); let d = ((t - beam + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; beam += d * Math.min(1, dt * 3.2); } else beam -= dt * 0.42;
      for (let i = 0; i < 2; i++) nod[i] += (nodTo[i] - nod[i]) * Math.min(1, dt * 3); return busy;
    }
    function frame(t) { raf = 0; if (!ready) return; if (!hot && (t - last < 13 || (weak() && !busy && moving()))) { /* on weaker devices the map rests while the page moves */ raf = requestAnimationFrame(frame); return; } const dt = Math.min(0.034, (t - last) / 1000 || 0.016), want = pace(t); last = t; if (want !== scale) { scale = want; resize(); } busy = step(dt); paint(); if (visible && !calm.matches) raf = requestAnimationFrame(frame); }
    const wake = () => { if (!raf && visible && ready) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    // the saved picture with the same names in the same places
    function still() { for (const q of pieces) q.lift = q.v = 0; nod = [0, 0]; if (canvas.parentNode) { host.insertBefore(lit, canvas); canvas.remove(); } if (W && resize()) { paint(); label(); } }
    const settle = () => { if (over) return paint(); for (let i = 0; i < 90; i++) step(0.03); paint(); };
    const label = () => { const q = hot || (sel && pieces.find((k) => k.zip === sel)); flag.classList.toggle("on", !!q); tags.forEach((t) => t.s.classList.toggle("am-under", !!q && t.k !== "r" && inside(q, t.x, t.y) && Math.hypot(t.x - q.at[0], t.y - q.at[1]) < 2.6)); if (over) { if (q) shape.setAttribute("d", q.polys.map((r) => "M" + r.map(([x, y]) => project(x, y, THICK).map((v) => v.toFixed(1)).join(" ")).join("L") + "Z").join("")); shape.style.opacity = q ? 1 : 0; } if (q) { const mi = Math.round(Math.hypot(...q.at)); flag.innerHTML = `<b>${q.zip}</b>${opt.towns[q.zip] || ""}${mi > 1 ? `, about ${mi} miles out` : ""}`; } };
    const point = (e) => { const b = host.getBoundingClientRect(); return pick(e.clientX - b.left, e.clientY - b.top); };
    host.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse" || !vp) return; const b = host.getBoundingClientRect(); nodTo = over ? [0, 0] : [((e.clientX - b.left) / b.width - 0.5) * 2, ((e.clientY - b.top) / b.height - 0.5) * 2]; const q = point(e); if (q !== hot) { hot = q; host.style.cursor = q ? "pointer" : ""; label(); if (over || calm.matches) settle(); } wake(); });
    host.addEventListener("pointerleave", () => { hot = null; nodTo = [0, 0]; label(); if (over || calm.matches) settle(); });
    host.addEventListener("click", (e) => { const q = vp && point(e); if (q) { opt.onPick(q.zip); } });
    if (tiers && !tiers.now) fail(); /* its size comes with the first report of the observer: asking for it here would make the browser lay out the whole page at once */ new ResizeObserver(() => { if (resize()) { paint(); if (over) label(); } }).observe(host);
    new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; if (visible && !calm.matches) wake(); }, { rootMargin: "60px" }).observe(host);
    // ready: built for the first time, or out of reach already, so nobody waits for it
    const first = new Promise((told) => new IntersectionObserver((e) => { near = e[e.length - 1].isIntersecting; if (near) come().then(told); else { told(); leave(); } }, { rootMargin: "700px 0px" }).observe(host));
    return { get ok() { return !over; }, ready: first, get state() { return { ready, parked, over, size: [canvas.width, canvas.height] }; }, select(zip) { sel = geo.zips[zip] ? zip : null; hot = null; busy = true; label(); if (over || calm.matches || document.hidden) settle(); else wake(); }, settle, paint };
  }
  return { mount };
})();
