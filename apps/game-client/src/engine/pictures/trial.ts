import type { Family, Kind } from './blocks';
import { HEAD, pack } from './pack';

/**
 * Lets the graphics card read squeezed pictures once and looks at what comes out, on a tiny canvas of its own.
 * A driver that gets it wrong is given plain pictures: they cost memory, but they are right.
 */
export function trial(family: Family): boolean {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 16;
  const gl = cv.getContext('webgl2', { antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) return false;
  try {
    if (!enable(gl, family)) return false;
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, shader(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0),0.0,1.0);}'));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;uniform sampler2D t;out vec4 o;void main(){o=texelFetch(t,ivec2(gl_FragCoord.xy),0);}'));
    gl.linkProgram(p);
    gl.useProgram(p);
    const got = new Uint8Array(1024);
    for (const kind of ['colour', 'alpha', 'normal'] as Kind[]) {
      const px = new Uint8Array(1024);
      for (let y = 0, i = 0; y < 16; y++)
        for (let x = 0; x < 16; x++, i += 4) {
          const v = 60 + x * 6 + y * 2 + ((x * 7 + y * 13) % 5) * 6;
          px[i] = v;
          px[i + 1] = kind === 'normal' ? 200 - y * 6 + ((x * 5 + y * 3) % 4) * 5 : v * 0.8 + 20;
          px[i + 2] = kind === 'normal' ? 230 : 210 - v * 0.6;
          px[i + 3] = kind === 'alpha' ? Math.max(0, Math.min(255, x * 40 - 160)) : 255;
        }
      const data = pack(px, 16, 16, kind, family), format = new Uint32Array(data.buffer)[1]!;
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, 16, 16);
      gl.compressedTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16, 16, format, data.subarray(HEAD, HEAD + 256));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, got);
      if (gl.getError()) return false;
      let off = 0;
      for (let i = 0; i < 1024; i += 4) {
        off += Math.abs(got[i]! - px[i]!) + Math.abs((kind === 'normal' && family === 'astc' ? got[i + 3]! : got[i + 1]!) - px[i + 1]!);
        if (kind === 'alpha') off += Math.abs(got[i + 3]! - px[i + 3]!);
      }
      // about 3 are lost on this picture when all is well
      if (off / 512 > 12) return false;
    }
    return true;
  } catch {
    return false;
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** Switches the formats on; false when the graphics card does not know them. */
export function enable(gl: WebGL2RenderingContext, family: Family): boolean {
  return family === 'astc' ? !!gl.getExtension('WEBGL_compressed_texture_astc') : !!gl.getExtension('EXT_texture_compression_bptc') && !!gl.getExtension('EXT_texture_compression_rgtc');
}
