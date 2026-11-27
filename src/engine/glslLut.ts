export interface GlslLutDef {
  id: string;
  label: string;
  labelBn: string;
  category: string;
  swatch: string;
  transform: (r: number, g: number, b: number) => [number, number, number];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function sCurve(v: number, strength = 0.25): number {
  const c = clamp01(v);
  const smooth = c * c * (3 - 2 * c);
  return clamp01(c * (1 - strength) + smooth * strength);
}

function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const GLSL_LUTS: GlslLutDef[] = [
  {
    id: 'none',
    label: 'Original (Bypass)',
    labelBn: 'অরিজিনাল (বাইপাস)',
    category: 'Neutral',
    swatch: 'from-slate-600 to-slate-800',
    transform: (r, g, b) => [r, g, b],
  },
  {
    id: 'kodak-2383',
    label: 'Kodak 2383 Print',
    labelBn: 'কোডাক ২৩৮৩ প্রিন্ট',
    category: 'Cinema Film',
    swatch: 'from-amber-500 via-rose-700 to-cyan-900',
    transform: (r, g, b) => {
      const y = luma(r, g, b);
      // Warm golden highlights, rich teal-cyan shadows, filmic S-curve
      const cr = sCurve(r * 1.04 + 0.02 * y - 0.015 * (1 - y), 0.32);
      const cg = sCurve(g * 0.99 + 0.01 * y, 0.28);
      const cb = sCurve(b * 0.92 + 0.05 * (1 - y) - 0.03 * y, 0.34);
      return [cr, cg, cb];
    },
  },
  {
    id: 'fuji-eterna',
    label: 'Fuji Eterna 35mm',
    labelBn: 'ফুজি ইটার্না ৩৫মিমি',
    category: 'Cinema Film',
    swatch: 'from-emerald-600 via-teal-700 to-amber-400',
    transform: (r, g, b) => {
      const y = luma(r, g, b);
      // Soft matte lifted blacks, organic emerald greens, muted skin highlights
      const lift = 0.035;
      const lr = lift + r * 0.94;
      const lg = lift + g * 0.97;
      const lb = lift + b * 0.95;
      const cr = sCurve(lr * 0.96 + y * 0.04, 0.18);
      const cg = sCurve(lg * 1.03 - 0.01 * r, 0.16);
      const cb = sCurve(lb * 0.98 + 0.025 * (1 - y), 0.2);
      return [cr, cg, cb];
    },
  },
  {
    id: 'teal-orange-3d',
    label: 'Blockbuster Teal',
    labelBn: 'ব্লকবাস্টার টিল-অরেঞ্জ',
    category: 'Cinema Film',
    swatch: 'from-cyan-500 to-orange-500',
    transform: (r, g, b) => {
      const y = luma(r, g, b);
      const shadowW = Math.pow(1 - y, 1.4);
      const highW = Math.pow(y, 1.3);
      const nr = sCurve(r + 0.12 * highW - 0.09 * shadowW, 0.3);
      const ng = sCurve(g + 0.02 * highW + 0.04 * shadowW, 0.25);
      const nb = sCurve(b - 0.11 * highW + 0.13 * shadowW, 0.3);
      return [nr, ng, nb];
    },
  },
  {
    id: 'bleach-bypass',
    label: 'Bleach Bypass',
    labelBn: 'ব্লিচ বাইপাস',
    category: 'Stylized',
    swatch: 'from-zinc-400 via-slate-600 to-zinc-900',
    transform: (r, g, b) => {
      const y = sCurve(luma(r, g, b), 0.55);
      const mix = 0.58;
      const nr = sCurve(r * (1 - mix) + y * mix, 0.45);
      const ng = sCurve(g * (1 - mix) + y * mix, 0.45);
      const nb = sCurve(b * (1 - mix) + y * mix, 0.45);
      return [nr, ng, nb];
    },
  },
  {
    id: 'technicolor-16',
    label: '16mm Technicolor',
    labelBn: '১৬মিমি টেকনিকালার',
    category: 'Vintage',
    swatch: 'from-rose-500 via-amber-400 to-sky-500',
    transform: (r, g, b) => {
      // Cross-channel saturation boost mimicking 2-strip/3-strip dye transfer
      const nr = sCurve(1.18 * r - 0.1 * g - 0.05 * b, 0.25);
      const ng = sCurve(-0.04 * r + 1.12 * g - 0.04 * b, 0.25);
      const nb = sCurve(-0.05 * r - 0.06 * g + 1.15 * b, 0.25);
      return [nr, ng, nb];
    },
  },
  {
    id: 'arctic-slate',
    label: 'Arctic Cyan',
    labelBn: 'আর্কটিক সায়ান',
    category: 'Moody',
    swatch: 'from-sky-400 to-indigo-900',
    transform: (r, g, b) => {
      const y = luma(r, g, b);
      const nr = sCurve(r * 0.86 + 0.02 * y, 0.26);
      const ng = sCurve(g * 0.98 + 0.02 * (1 - y), 0.22);
      const nb = sCurve(b * 1.12 + 0.06 * (1 - y), 0.24);
      return [nr, ng, nb];
    },
  },
  {
    id: 'amber-dusk',
    label: 'Amber Sunset',
    labelBn: 'অ্যাম্বার সানসেট',
    category: 'Warm',
    swatch: 'from-orange-400 to-purple-900',
    transform: (r, g, b) => {
      const y = luma(r, g, b);
      const nr = sCurve(r * 1.1 + 0.06 * y, 0.22);
      const ng = sCurve(g * 0.96 + 0.02 * y, 0.22);
      const nb = sCurve(b * 0.82 + 0.05 * (1 - y), 0.24);
      return [nr, ng, nb];
    },
  },
  {
    id: 'silver-noir',
    label: 'Silver Halide B&W',
    labelBn: 'সিলভার হ্যালাইড সাদাকালো',
    category: 'Monochrome',
    swatch: 'from-neutral-200 to-neutral-950',
    transform: (r, g, b) => {
      // Red-filtered panchromatic B&W curve
      const mono = clamp01(0.36 * r + 0.52 * g + 0.12 * b);
      const c = sCurve(mono, 0.48);
      return [c, c, c];
    },
  },
];

const VERTEX_SHADER = `
  attribute vec2 a_position;
  varying vec2 v_texCoord;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
    v_texCoord = vec2(a_position.x * 0.5 + 0.5, 0.5 - a_position.y * 0.5);
  }
`;

// Packed 16x16x16 3D LUT stored in a 256x16 2D texture with manual slice + bilinear interpolation
const FRAGMENT_SHADER = `
  precision mediump float;
  uniform sampler2D u_image;
  uniform sampler2D u_lut;
  uniform float u_intensity;
  varying vec2 v_texCoord;

  vec3 sampleLutSlice(float sliceIndex, vec2 rg) {
    float sliceWidth = 1.0 / 16.0;
    float u = (sliceIndex * sliceWidth) + ((rg.x * 15.0 + 0.5) / 256.0);
    float v = (rg.y * 15.0 + 0.5) / 16.0;
    return texture2D(u_lut, vec2(u, v)).rgb;
  }

  void main() {
    vec4 texel = texture2D(u_image, v_texCoord);
    vec3 baseColor = clamp(texel.rgb, 0.0, 1.0);

    float blueVal = baseColor.b * 15.0;
    float sliceLow = floor(blueVal);
    float sliceHigh = min(15.0, sliceLow + 1.0);
    float frac = blueVal - sliceLow;

    vec3 c1 = sampleLutSlice(sliceLow, baseColor.rg);
    vec3 c2 = sampleLutSlice(sliceHigh, baseColor.rg);
    vec3 lutColor = mix(c1, c2, frac);

    vec3 outColor = mix(baseColor, lutColor, clamp(u_intensity, 0.0, 1.0));
    gl_FragColor = vec4(outColor, texel.a);
  }
`;

function buildLutPixels(lut: GlslLutDef): Uint8Array {
  const size = 16;
  const width = size * size; // 256
  const height = size; // 16
  const pixels = new Uint8Array(width * height * 4);

  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const [or, og, ob] = lut.transform(r / 15, g / 15, b / 15);
        const x = b * size + r;
        const y = g;
        const idx = (y * width + x) * 4;
        pixels[idx] = Math.round(clamp01(or) * 255);
        pixels[idx + 1] = Math.round(clamp01(og) * 255);
        pixels[idx + 2] = Math.round(clamp01(ob) * 255);
        pixels[idx + 3] = 255;
      }
    }
  }
  return pixels;
}

class GlslLutEngine {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private srcTexture: WebGLTexture | null = null;
  private lutTextures = new Map<string, WebGLTexture>();
  private posLoc = -1;
  private uImageLoc: WebGLUniformLocation | null = null;
  private uLutLoc: WebGLUniformLocation | null = null;
  private uIntensityLoc: WebGLUniformLocation | null = null;
  private initialized = false;
  private failed = false;

  private ensureInit(): boolean {
    if (this.initialized) return true;
    if (this.failed || typeof document === 'undefined') return false;

    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
      });
      if (!gl) {
        this.failed = true;
        return false;
      }

      const compile = (type: number, src: string) => {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          console.warn('GLSL shader error:', gl.getShaderInfoLog(shader));
          gl.deleteShader(shader);
          return null;
        }
        return shader;
      };

      const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      if (!vs || !fs) {
        this.failed = true;
        return false;
      }

      const program = gl.createProgram();
      if (!program) {
        this.failed = true;
        return false;
      }
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        this.failed = true;
        return false;
      }

      gl.useProgram(program);

      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );

      this.posLoc = gl.getAttribLocation(program, 'a_position');
      gl.enableVertexAttribArray(this.posLoc);
      gl.vertexAttribPointer(this.posLoc, 2, gl.FLOAT, false, 0, 0);

      this.uImageLoc = gl.getUniformLocation(program, 'u_image');
      this.uLutLoc = gl.getUniformLocation(program, 'u_lut');
      this.uIntensityLoc = gl.getUniformLocation(program, 'u_intensity');

      const srcTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      this.canvas = canvas;
      this.gl = gl;
      this.program = program;
      this.srcTexture = srcTex;
      this.initialized = true;
      return true;
    } catch {
      this.failed = true;
      return false;
    }
  }

  private getLutTexture(lutId: string): WebGLTexture | null {
    if (!this.gl) return null;
    const existing = this.lutTextures.get(lutId);
    if (existing) return existing;

    const lutDef = GLSL_LUTS.find((l) => l.id === lutId) ?? GLSL_LUTS[0];
    const pixels = buildLutPixels(lutDef);
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) return null;

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

    this.lutTextures.set(lutId, tex);
    return tex;
  }

  processFrame(
    source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement,
    width: number,
    height: number,
    lutId: string,
    intensityPercent: number
  ): HTMLCanvasElement | null {
    if (!lutId || lutId === 'none' || intensityPercent <= 0) return null;
    if (!this.ensureInit() || !this.gl || !this.canvas || !this.program || !this.srcTexture) {
      return null;
    }

    const gl = this.gl;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    const lutTex = this.getLutTexture(lutId);
    if (!lutTex) return null;

    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.uniform1i(this.uImageLoc, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, lutTex);
    gl.uniform1i(this.uLutLoc, 1);

    gl.uniform1f(this.uIntensityLoc, clamp01(intensityPercent / 100));
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    return this.canvas;
  }
}

export const glslLutEngine = new GlslLutEngine();
