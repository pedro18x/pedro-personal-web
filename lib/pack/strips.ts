import * as THREE from "three";
import { idle, stripRows } from "./idle";

/**
 * Lays a picture into a texture that is on the graphics card already, a strip
 * at a time, each in a frame of its own. In one piece it held a slow phone
 * for 60 to 80 ms, in the middle of whatever moved. `from` is the first row
 * that is new, counted from the top. Resolves to whether all of it is there.
 */
export async function layInStrips(
  gl: THREE.WebGLRenderer,
  texture: THREE.Texture,
  picture: HTMLCanvasElement | HTMLImageElement | ImageBitmap,
  wanted: () => boolean,
  from = 0,
): Promise<boolean> {
  const { width, height } = picture;
  const tall = stripRows(width, height);
  const strip = document.createElement("canvas");
  strip.width = width;
  strip.height = tall;
  const ctx = strip.getContext("2d");
  if (!ctx) return false;
  ctx.globalCompositeOperation = "copy";
  const source = new THREE.CanvasTexture(strip);
  const place = new THREE.Vector2();
  const smaller = texture.generateMipmaps;
  for (let top = Math.max(0, Math.floor(from)); top < height; top += tall) {
    await idle();
    if (!wanted()) return false;
    // The last strip ends with the picture: it goes over a few rows twice.
    const at = Math.min(top, height - tall);
    ctx.drawImage(picture, 0, at, width, tall, 0, 0, width, tall);
    // The sizes for further away are made once, from all of it.
    texture.generateMipmaps = smaller && top + tall >= height;
    gl.copyTextureToTexture(source, texture, null, place.set(0, height - at - tall));
    texture.generateMipmaps = smaller;
  }
  return true;
}
