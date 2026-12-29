// Thin helpers over WebGL2.

/** The setter for each type of uniform that is not a texture. */
const SETTERS = { FLOAT: 'uniform1fv', FLOAT_VEC2: 'uniform2fv', FLOAT_VEC3: 'uniform3fv', FLOAT_VEC4: 'uniform4fv', INT: 'uniform1iv', INT_VEC2: 'uniform2iv', INT_VEC3: 'uniform3iv' };

/**
 * Builds a program. `units` says which texture unit each sampler reads. The
 * result's `use(values)` switches to it and sets uniforms by name, a number or
 * a list each; names the program has not are passed over.
 */
export function program(gl, vertex, fragment, name, units) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getProgramInfoLog(p)}`);
  gl.useProgram(p);
  const setters = new Map(), n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) {
    const u = gl.getActiveUniform(p, i), at = gl.getUniformLocation(p, u.name);
    const type = Object.keys(SETTERS).find((k) => gl[k] === u.type);
    if (type) setters.set(u.name, (v) => gl[SETTERS[type]](at, typeof v === 'number' ? [v] : v));
    else gl.uniform1i(at, units[u.name]);
  }
  return {
    use(values) {
      gl.useProgram(p);
      for (const [k, v] of Object.entries(values)) setters.get(k)?.(v);
    },
  };
}

export function texture(gl, target, filter = gl.NEAREST) {
  const t = gl.createTexture();
  gl.bindTexture(target, t);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  return t;
}

/** A colour target, with a depth buffer if asked. */
export class Target {
  constructor(gl, filter, depth) {
    this.gl = gl;
    this.filter = filter;
    this.depth = depth;
    this.w = 0;
    this.h = 0;
  }

  size(w, h) {
    const { gl } = this;
    if (w === this.w && h === this.h) return;
    this.free();
    this.w = w;
    this.h = h;
    this.tex = texture(gl, gl.TEXTURE_2D, this.filter);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    if (this.depth) {
      this.buf = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.buf);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.buf);
    }
  }

  free() {
    const { gl } = this;
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.tex) gl.deleteTexture(this.tex);
    if (this.buf) gl.deleteRenderbuffer(this.buf);
  }
}

export const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
