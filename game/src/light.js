/* Light over the battlefield: soft shadows, a warm sun with slow drifting cloud, a slight haze and the colour grade.
   Looks only, and WebGL only (on the plain 2D canvas the game draws as it did without it).

   How a frame goes (render.js calls these in this order):
     LIGHT.begin(c)          false when it can't or shouldn't run; the frame is then drawn straight to the screen
     LIGHT.shadows(c, list)  every ground shadow goes into one half-size mask. The darkest wins where they overlap
     LIGHT.scene(c)          from here on the world is drawn into a texture (smoothed edges, as on the screen)
     LIGHT.cast(c, blur)     the mask is blurred and laid on the ground
     LIGHT.end(c, view)      the texture goes to the screen through the grade; rings, icons and the HUD come after it

   The mask is drawn before the scene, never in the middle of it: phone GPUs pay dearly for leaving a picture half
   drawn and coming back. It works beside artkit's batcher (glcanvas.js), so it leaves the batcher's GL state as it
   found it: its own vertex array, the batcher's spare texture unit, and the program and blend mode put back. */
const LIGHT = (() => {
  /* the look; all of it by eye (standIn: CoH3 publishes none of this). Colours are 0..1.
     The ground art is warm already, so the sun is mostly brightness, and the warmth shows against the blue shade */
  const LOOK = {
    shade: [.045, .06, .115], shadeK: 1.2,      // shadow colour (sky-blue, against the warm sun) and strength over the baked one
    sun: [1.115, 1.085, 1.03], cloud: .06,      // tint of full sun; how much darker and cooler it is under thin cloud
    haze: [.93, .90, .80], hazeTop: .20,        // colour of the haze and how much of it lies at the top of the view
    contrast: .22, saturation: .97, vignette: .10
  };
  const VS = `#version 300 es
out vec2 vU;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vU=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
  /* two rings of taps round the pixel; the half-size mask's own filtering smooths between them */
  const FS_CAST = `#version 300 es
precision mediump float;uniform sampler2D uT;uniform vec2 uR;uniform vec3 uC;uniform float uK;in highp vec2 vU;out vec4 o;
void main(){float a=texture(uT,vU).a*2.;
a+=texture(uT,vU+uR*vec2(.5,0.)).a+texture(uT,vU+uR*vec2(-.5,0.)).a+texture(uT,vU+uR*vec2(0.,.5)).a+texture(uT,vU+uR*vec2(0.,-.5)).a;
a+=texture(uT,vU+uR*vec2(.7,.7)).a+texture(uT,vU+uR*vec2(-.7,.7)).a+texture(uT,vU+uR*vec2(.7,-.7)).a+texture(uT,vU+uR*vec2(-.7,-.7)).a;
a=min(a*.1*uK,.75);o=vec4(uC*a,a);}`;
  /* contrast works on brightness alone (per colour it turned the warm ground orange) and leaves the darkest part, the
     fog of war, as dark as it was */
  const FS_GRADE = `#version 300 es
precision highp float;uniform sampler2D uT,uN;uniform vec4 uV;uniform float uTime;
uniform vec3 uSun,uHaze;uniform float uCloud,uHazeTop,uCon,uSat,uVig;in vec2 vU;out vec4 o;
void main(){vec3 c=texture(uT,vU).rgb;
vec2 s=(vU-.5)*uV.zw;s.y=-s.y*2.;vec2 w=uV.xy+vec2(s.x+s.y,s.y-s.x)*.5;
float n=texture(uN,w/210.+uTime*vec2(.0052,.0021)).r*.65+texture(uN,w/83.+uTime*vec2(.0071,-.0018)).r*.35;
float lit=smoothstep(.36,.6,n);
c*=mix(vec3(1.-uCloud*1.15,1.-uCloud,1.-uCloud*.6),uSun,lit);
float l=dot(c,vec3(.299,.587,.114));
c*=1.+uCon*smoothstep(.08,.3,l)*(3.*l-2.*l*l-1.)*.9;
c=mix(vec3(l),c,uSat);
c+=vec3(-.008,.002,.022)*(1.-smoothstep(.05,.42,l))+vec3(.014,.008,-.010)*smoothstep(.45,.9,l);
float h=uHazeTop*smoothstep(.35,1.,vU.y)*(.8+.4*n);
c=mix(c,uHaze,h*(.25+.75*smoothstep(.03,.45,l)));
vec2 q=vU-.5;c*=1.-uVig*smoothstep(.25,.75,dot(q,q)*1.6);
c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
o=vec4(clamp(c,0.,1.),1.);}`;

  let S = null, dead = false, open = false;

  function program(gl, fs, names) {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader failed');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link failed');
    const u = {}; for (const n of names) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }
  function texture(gl, unit, w, h, data, wrap) {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    if (data) { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); }
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR);
    for (const f of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, f, wrap || gl.CLAMP_TO_EDGE);
    return t;
  }
  /* soft cloud: smoothed noise that repeats every 64 px, two sizes together */
  function cloud() {
    const N = 64, out = new Uint8Array(N * N), r = U.rng(41), layer = n => { const g = Array.from({ length: n * n }, () => r()), f = t => t * t * (3 - 2 * t);
      return (x, y) => { const X = x / N * n, Y = y / N * n, i = X | 0, j = Y | 0, u = f(X - i), v = f(Y - j), at = (a, b) => g[(b % n) * n + a % n]; return U.lerp(U.lerp(at(i, j), at(i + 1, j), u), U.lerp(at(i, j + 1), at(i + 1, j + 1), u), v); }; };
    const a = layer(4), b = layer(9);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) out[y * N + x] = 255 * (a(x, y) * .68 + b(x, y) * .32);
    return out;
  }
  function complete(gl) { if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('picture buffer refused'); }
  function free(gl) {
    for (const t of [S.sceneT, S.maskT]) if (t) gl.deleteTexture(t);
    for (const b of [S.color, S.depth]) if (b) gl.deleteRenderbuffer(b);
    for (const f of [S.msF, S.sceneF, S.maskF]) if (f) gl.deleteFramebuffer(f);
    S.w = S.h = 0;
  }
  function buffers(gl, unit, w, h) {
    if (S.w === w && S.h === h) return;
    free(gl);
    const FB = gl.FRAMEBUFFER;
    S.mw = Math.max(1, w >> 1); S.mh = Math.max(1, h >> 1);
    S.maskT = texture(gl, unit, S.mw, S.mh); S.maskF = gl.createFramebuffer(); gl.bindFramebuffer(FB, S.maskF);
    gl.framebufferTexture2D(FB, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, S.maskT, 0); complete(gl);
    S.sceneT = texture(gl, unit, w, h); S.sceneF = gl.createFramebuffer(); gl.bindFramebuffer(FB, S.sceneF);
    gl.framebufferTexture2D(FB, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, S.sceneT, 0); complete(gl);
    // the world is drawn here: smoothed edges, and the depth and stencil the batcher uses for see-through and hollow shapes
    S.msF = gl.createFramebuffer(); gl.bindFramebuffer(FB, S.msF);
    S.color = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, S.color); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, S.samples, gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(FB, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, S.color);
    S.depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, S.depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, S.samples, gl.DEPTH24_STENCIL8, w, h);
    gl.framebufferRenderbuffer(FB, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, S.depth); complete(gl);
    S.w = w; S.h = h;
  }

  function begin(c) {
    if (dead || !c.gl || !c.endFrame || c.lost) return false;
    const gl = c.gl;
    try {
      c.flush();
      if (!S || S.gen !== c.gen) {   // first frame, or the GPU dropped everything (context lost and restored)
        S = { gen: c.gen, w: 0, h: 0, samples: Math.min(4, gl.getParameter(gl.SAMPLES), gl.getParameter(gl.MAX_SAMPLES)), vao: gl.createVertexArray() };
        S.cast = program(gl, FS_CAST, ['uT', 'uR', 'uC', 'uK']);
        S.grade = program(gl, FS_GRADE, ['uT', 'uN', 'uV', 'uTime', 'uSun', 'uHaze', 'uCloud', 'uHazeTop', 'uCon', 'uSat', 'uVig']);
        S.noise = texture(gl, c.upUnit, 64, 64, cloud(), gl.REPEAT);
        c.prog = null;
      }
      buffers(gl, c.upUnit, c.canvas.width, c.canvas.height);
      open = true; return true;
    } catch (e) {
      console.warn('light: off, drawing without it:', e.message || e);
      dead = true; gl.bindFramebuffer(gl.FRAMEBUFFER, null); c.prog = null; return false;
    }
  }
  /* the batcher only sets the viewport when the canvas changes size, so tell it the size is known and set our own */
  function target(c, fb, w, h) {
    const gl = c.gl; c.vw = c.canvas.width; c.vh = c.canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h);
  }
  function shadows(c, list) {
    const gl = c.gl;
    target(c, S.maskF, S.mw, S.mh);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendEquation(gl.MAX);
    try { for (const f of list) f(); if (c.zrun) c._endZ(); c.flush(); } finally { gl.blendEquation(gl.FUNC_ADD); }
  }
  function scene(c) { target(c, S.msF, S.w, S.h); }
  /* one triangle over the whole view, then the batcher's own state back */
  function cover(c, P, tex, set) {
    const gl = c.gl;
    gl.useProgram(P.p); gl.bindVertexArray(S.vao);
    gl.activeTexture(gl.TEXTURE0 + c.upUnit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(P.u.uT, c.upUnit);
    set(gl, P.u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null); c.prog = null;
  }
  /* blur: how far a shadow's edge spreads, in canvas pixels */
  function cast(c, blur) {
    if (c.zrun) c._endZ();
    c.flush();
    c.globalCompositeOperation = 'source-over'; c._blend();
    cover(c, S.cast, S.maskT, (gl, u) => { gl.uniform2f(u.uR, blur / S.w, blur / S.h); gl.uniform3fv(u.uC, LOOK.shade); gl.uniform1f(u.uK, LOOK.shadeK); });
  }
  /* view: { x, y, across, down, t }: the middle of the view on the map, and the view's size in metres along the screen */
  function end(c, view) {
    const gl = c.gl;
    if (c.zrun) c._endZ();
    c.flush();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, S.msF); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, S.sceneF);
    gl.blitFramebuffer(0, 0, S.w, S.h, 0, 0, S.w, S.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_STENCIL_ATTACHMENT]);
    target(c, null, S.w, S.h); open = false;
    gl.disable(gl.BLEND);
    cover(c, S.grade, S.sceneT, (gl, u) => {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.noise); c.bound[0] = null; gl.uniform1i(u.uN, 0);
      gl.uniform4f(u.uV, view.x, view.y, view.across, view.down); gl.uniform1f(u.uTime, view.t % 100000);
      gl.uniform3fv(u.uSun, LOOK.sun); gl.uniform3fv(u.uHaze, LOOK.haze);
      gl.uniform1f(u.uCloud, LOOK.cloud); gl.uniform1f(u.uHazeTop, LOOK.hazeTop); gl.uniform1f(u.uCon, LOOK.contrast); gl.uniform1f(u.uSat, LOOK.saturation); gl.uniform1f(u.uVig, LOOK.vignette);
    });
    gl.enable(gl.BLEND);
  }
  /* a frame that broke off half way must not leave the next one drawing into the texture */
  function abort(c) { if (open && c.gl) { target(c, null, c.canvas.width, c.canvas.height); open = false; } }
  return { LOOK, begin, shadows, scene, cast, end, abort, works: () => !dead };
})();
