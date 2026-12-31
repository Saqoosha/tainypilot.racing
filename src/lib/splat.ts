// A small viewer for 3D Gaussian splats (WebGL2, no library). It is made for one small object, not for a room.
// File: 18 bytes a splat, little endian: position 3 x u16 over -0.8 to 0.8 m, log of the three sizes 3 x u8 over -10 to -1, opacity u8, rotation w x y z 4 x i8, colour 3 x u8, kind u8 (0 object, 1 floor, 2 ground under the floor).
const VS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D tex; uniform mat3 view; uniform float dist, focal, px;
in vec2 corner; in uint index;
out vec2 uv; out vec4 col;
vec4 get(int k) { int i = int(index) * 4 + k; return texelFetch(tex, ivec2(i & 1023, i >> 10), 0); }
void main() {
  vec4 a = get(0), s = get(1), q = get(2); col = get(3);
  vec3 c = view * a.xyz; c.z -= dist;
  mat3 R = mat3(1. - 2. * (q.z * q.z + q.w * q.w), 2. * (q.y * q.z + q.x * q.w), 2. * (q.y * q.w - q.x * q.z),
    2. * (q.y * q.z - q.x * q.w), 1. - 2. * (q.y * q.y + q.w * q.w), 2. * (q.z * q.w + q.x * q.y),
    2. * (q.y * q.w + q.x * q.z), 2. * (q.z * q.w - q.x * q.y), 1. - 2. * (q.y * q.y + q.z * q.z));
  mat3 m = view * R; m[0] *= s.x; m[1] *= s.y; m[2] *= s.z;
  mat3 C = m * transpose(m); float f = focal / -c.z;
  vec3 jx = vec3(f, 0., f * c.x / -c.z), jy = vec3(0., f, f * c.y / -c.z);
  float A = dot(jx, C * jx) + px * px * .3, B = dot(jx, C * jy), D = dot(jy, C * jy) + px * px * .3;
  float h = (A + D) * .5, r = sqrt(max((A - D) * (A - D) * .25 + B * B, 1e-14)), l1 = h + r, l2 = max(h - r, 1e-10);
  vec2 e = abs(B) > 1e-12 ? normalize(vec2(B, l1 - A)) : (A >= D ? vec2(1., 0.) : vec2(0., 1.));
  uv = corner * 2.8; gl_Position = vec4(c.xy * f + (uv.x * sqrt(l1)) * e + (uv.y * sqrt(l2)) * vec2(-e.y, e.x), 0., 1.);
}`;
const FS = `#version 300 es
precision highp float; in vec2 uv; in vec4 col; out vec4 o;
void main() { float r = dot(uv, uv); if (r > 7.84) discard; float a = col.a * exp(-.5 * r); o = vec4(col.rgb * a, a); }`;

export function splats(canvas: HTMLCanvasElement, file: ArrayBuffer) {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return;
  const d = new DataView(file), n = Math.floor(file.byteLength / 18), rows = Math.ceil((n * 4) / 1024), t = new Float32Array(1024 * rows * 4), kind = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const b = i * 18, o = i * 16;
    for (let k = 0; k < 3; k++) { t[o + k] = (d.getUint16(b + 2 * k, true) / 65535) * 1.6 - 0.8; t[o + 4 + k] = Math.exp((d.getUint8(b + 6 + k) / 255) * 9 - 10); t[o + 12 + k] = d.getUint8(b + 14 + k) / 255; }
    const q = [0, 1, 2, 3].map((k) => d.getInt8(b + 10 + k)), l = Math.hypot(...q) || 1; q.forEach((x, k) => (t[o + 8 + k] = x / l));
    kind[i] = d.getUint8(b + 17); t[o + 15] = d.getUint8(b + 9) / 255;
  }
  const p = gl.createProgram()!;
  for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const h = gl.createShader(k)!; gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
  gl.useProgram(p);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, rows, 0, gl.RGBA, gl.FLOAT, t);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  const buf = (name: string, data: BufferSource) => { const l = gl.getAttribLocation(p, name), b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(l); return l; };
  gl.vertexAttribPointer(buf("corner", new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), 2, gl.FLOAT, false, 0, 0);
  const order = new Uint32Array(n).map((_, i) => i), li = buf("index", order); gl.vertexAttribIPointer(li, 1, gl.UNSIGNED_INT, 0, 0); gl.vertexAttribDivisor(li, 1);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
  // Counting sort by depth, far to near: fast enough for every frame.
  const bin = new Uint16Array(n), count = new Uint32Array(4097);
  const sort = () => {
    count.fill(0);
    // The eye is always above the floor: ground first, then the carpet, then the object.
    for (let i = 0; i < n; i++) { const z = Math.min(2046, Math.max(0, Math.floor((depth[i] + 1.2) * 853))); count[(bin[i] = kind[i] === 2 ? 0 : kind[i] ? 1 + z : 2048 + z) + 1]++; }
    for (let k = 1; k < 4097; k++) count[k] += count[k - 1];
    for (let i = 0; i < n; i++) order[count[bin[i]]++] = i;
  };
  const u = (s: string) => gl.getUniformLocation(p, s), depth = new Float32Array(n);
  /** az and el as in figure.ts: az 0 looks at the start side, el is the height of the eye. */
  return (az: number, el: number) => {
    const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el), eye = [-sa * ce, -ca * ce, se];
    for (let i = 0; i < n; i++) depth[i] = t[i * 16] * eye[0] + t[i * 16 + 1] * eye[1] + t[i * 16 + 2] * eye[2];
    sort(); gl.bufferSubData(gl.ARRAY_BUFFER, 0, order);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniformMatrix3fv(u("view"), false, [ca, sa * se, eye[0], -sa, ca * se, eye[1], 0, ce, eye[2]]);
    gl.uniform1f(u("dist"), 3.4); gl.uniform1f(u("focal"), 4.3); gl.uniform1f(u("px"), 2 / canvas.width);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  };
}
