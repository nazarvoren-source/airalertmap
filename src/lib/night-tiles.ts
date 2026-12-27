import L from "leaflet";

/** Raster tiles recoloured once per tile. A live CSS filter would be re-rendered on every frame. */
export function tileLayer(url: string, options: L.TileLayerOptions, filter: string | null): L.TileLayer {
  const layer = L.tileLayer(url, { ...options, keepBuffer: 4, updateWhenZooming: false });
  if (!filter) return layer;
  const custom = layer as L.TileLayer & { createTile: (coords: L.Coords, done: L.DoneCallback) => HTMLElement };
  custom.createTile = (coords, done) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const image = new Image();
    image.onload = () => {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        if ("filter" in ctx) { ctx.filter = filter; ctx.drawImage(image, 0, 0, 256, 256); }
        else {
          const plain = ctx as CanvasRenderingContext2D;
          plain.drawImage(image, 0, 0, 256, 256);
          plain.globalCompositeOperation = "difference"; plain.fillStyle = "#fff"; plain.fillRect(0, 0, 256, 256);
          plain.globalCompositeOperation = "source-over"; plain.fillStyle = "rgba(20,24,30,.45)"; plain.fillRect(0, 0, 256, 256);
        }
      }
      done(undefined, canvas);
    };
    image.onerror = () => done(new Error("tile"), canvas);
    image.src = layer.getTileUrl(coords);
    return canvas;
  };
  return layer;
}
export const NIGHT = "invert(.93) hue-rotate(180deg) saturate(.45) brightness(.9) contrast(.85)";
export const MONO = "grayscale(1) invert(.93) brightness(.72) contrast(.85)";
