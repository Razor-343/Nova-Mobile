// Shared GLSL snippets. Everything is procedural: no texture files anywhere in the render layer.

/** Hash, 3D value noise and fbm. Include once per shader. */
export const NOISE_GLSL = /* glsl */`
float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p, int oct){
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 7; i++) { if (i >= oct) break; s += a * vnoise(p); n += a; p = p * 2.03 + 11.7; a *= 0.5; }
  return s / n;
}
// Level-of-detail fbm: the first base octaves always, octaves up to full faded in by k (0..1). A faded octave is replaced by its
// mean (0.5) and its noise is not evaluated at k = 0, while the normalisation stays that of all full octaves: shapes do not shift as k moves.
float fbmLod(vec3 p, int base, int full, float k){
  float a = 0.5, s = 0.0, n = 0.0;
  int top = k > 0.0 ? full : base; // octaves that sample noise; the rest add only their mean, in a loop with no noise call to flatten
  for (int i = 0; i < 7; i++) { if (i >= top) break; float v = vnoise(p); s += a * (i < base ? v : mix(0.5, v, k)); n += a; p = p * 2.03 + 11.7; a *= 0.5; }
  for (int i = 0; i < 7; i++) { if (i >= full - top) break; s += a * 0.5; n += a; a *= 0.5; }
  return s / n;
}
`;

/**
 * The renderer runs a logarithmic depth buffer (huge, planet-sized scenes), so every custom 3D shader must write depth the same way
 * as the built-in materials or it would sort wrongly against them. Splice these into ShaderMaterial sources.
 */
export const LOGDEPTH_VS_PARS = '#include <common>\n#include <logdepthbuf_pars_vertex>';
export const LOGDEPTH_VS_MAIN = '#include <logdepthbuf_vertex>';
export const LOGDEPTH_FS_PARS = '#include <common>\n#include <logdepthbuf_pars_fragment>';
export const LOGDEPTH_FS_MAIN = '#include <logdepthbuf_fragment>';
