/** TSL without its very strict types: shader graphs are checked by the WGSL compiler instead. */
import * as raw from 'three/tsl';
const T = raw as any;
export default T;
export const { Fn, If, Loop, Discard, Break, float, int, uint, bool, vec2, vec3, vec4, uvec2, uvec4, ivec2, mat3, mat4, uniform, uniformArray, storage, texture, texture3D, varying, attribute,
  instanceIndex, vertexIndex, positionGeometry, select, mix, smoothstep, clamp, saturate, sin, cos, exp, log2, pow, sqrt, abs, max, min, floor, fract, round, sign, normalize, dot, cross, length, reflect, mod, step, atan, acos,
  dFdx, dFdy, fwidth, bitcast, unpackSnorm2x16, unpackUnorm4x8, unpackSnorm4x8, outputStruct, uv, screenCoordinate, screenUV, atomicAdd, atomicStore, atomicLoad, frontFacing, renderGroup, luminance, hash, textureSize, output, vertexStage, unpackHalf2x16, refract, texture3D: tex3 } = T;
