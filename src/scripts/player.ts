export type SceneKind = "grid" | "villages" | "wealth" | "path";

type Row = Record<string, string>;

/** Agent and resource tables of one run, keyed by village name. */
interface Recording {
  villages: string[];
  agents: Map<string, Row[]>;
  resources: Map<string, Row[]>;
}

/**
 * A view of a recorded run. Scenes draw a position between two recorded steps, given as the index of the
 * earlier step and the fraction t from 0 to 1 of the way to the next one.
 */
interface Scene {
  steps: number[];
  /** Canvas height as a fraction of its width. */
  aspect: number;
  /** Returns the canvas height for a width, when it is not a fixed fraction of the width. */
  heightFor?(width: number): number;
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, index: number, t: number): void;
  caption(step: number): string;
  /** Draws a line chart of counts from the first step to the given position, when the scene has one. */
  chart?(ctx: CanvasRenderingContext2D, width: number, height: number, index: number, t: number): void;
}

const TEXT = "#59636e";
const FAINT = "#d0d7de";
const EMPTY = "#eef2f6";
const BLUE = "#2266b8";
const COLOURS = [BLUE, "#e09f3e", "#3d9970", "#d1495b", "#6a4c93"];
const GENDER: Record<string, string> = { female: "#d1495b", male: BLUE };

/**
 * Parses CSV text with a header row into records, handling quoted values.
 * @param text CSV text.
 * @return One record per data row, keyed by column name.
 */
function parseCsv(text: string): Row[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        value += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(value);
      value = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else {
      value += ch;
    }
  }
  if (value !== "" || row.length) {
    row.push(value);
    rows.push(row);
  }
  const [header, ...body] = rows;
  if (!header) return [];
  return body.filter((r) => r.length === header.length).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

/**
 * Groups records by their step column.
 * @param rows Records with a step column.
 * @return Records for each step.
 */
function byStep(rows: Row[]): Map<number, Row[]> {
  const steps = new Map<number, Row[]>();
  for (const row of rows) {
    const step = Number(row.step);
    if (!steps.has(step)) steps.set(step, []);
    steps.get(step)!.push(row);
  }
  return steps;
}

function sortedSteps(...groups: Map<number, Row[]>[]): number[] {
  const all = new Set<number>();
  for (const g of groups) for (const s of g.keys()) all.add(s);
  return [...all].filter(Number.isFinite).sort((a, b) => a - b);
}

function isAlive(row: Row): boolean {
  return row.alive === undefined || row.alive === "TRUE" || row.alive === "true";
}

/**
 * Returns the value a fraction t of the way from a to b.
 * @param a Start value.
 * @param b End value.
 * @param t Fraction from 0 to 1.
 */
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Returns t eased so that movement starts and ends slowly.
 * @param t Fraction from 0 to 1.
 */
function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign = "left",
): void {
  ctx.fillStyle = TEXT;
  ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, x, y);
}

/** Pixel-art sprites drawn on a low-resolution canvas that is scaled up without smoothing. */
class Pixel {
  static readonly TILE = 12;
  static readonly SICK_SKIN = "#b9d38a";
  static readonly SHIRTS = ["#8b7d6b", "#6b7b8c", "#7a8b6f", "#9a7b6a", "#5f6b73"];
  static readonly SKIN = ["#f1c27d", "#c68642", "#8d5524", "#ffdbac", "#e0ac69"];

  /**
   * Returns a stable number from 0 to 999 for a villager, used to vary skin and shirt colours.
   * @param id The villager's identifier.
   */
  static hash(id: string): number {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 1000;
    return h;
  }

  /**
   * Fills one tile with grass, alternating between two shades.
   * @param ctx Low-resolution drawing context.
   * @param x Left edge of the tile.
   * @param y Top edge of the tile.
   * @param parity Even and odd values give the two shades.
   */
  static grass(ctx: CanvasRenderingContext2D, x: number, y: number, parity: number): void {
    ctx.fillStyle = parity % 2 ? "#95c981" : "#9fd18b";
    ctx.fillRect(x, y, Pixel.TILE, Pixel.TILE);
  }

  /**
   * Draws one villager facing the viewer, inside a tile whose top-left corner is (x, y).
   * @param ctx Low-resolution drawing context.
   * @param x Left edge of the tile.
   * @param y Top edge of the tile.
   * @param hat Hat colour.
   * @param id The villager's identifier.
   * @param sick Whether the villager is drawn with a green face.
   * @param stride Walking frame. 0 and 1 lift alternate legs and raise the body by a pixel, -1 is standing.
   */
  static villager(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    hat: string,
    id: string,
    sick: boolean,
    stride: number,
  ): void {
    const h = Pixel.hash(id);
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    ctx.fillRect(x + 3, y + 11, 6, 1);
    ctx.fillStyle = "#2f3640";
    ctx.fillRect(x + 4, y + 9, 1, stride === 0 ? 1 : 2);
    ctx.fillRect(x + 7, y + 9, 1, stride === 1 ? 1 : 2);
    const lift = stride >= 0 ? 1 : 0;
    const px = (dx: number, dy: number, w: number, hh: number, colour: string) => {
      ctx.fillStyle = colour;
      ctx.fillRect(x + dx, y + dy - lift, w, hh);
    };
    px(3, 6, 6, 3, Pixel.SHIRTS[h % Pixel.SHIRTS.length]);
    px(4, 4, 4, 2, sick ? Pixel.SICK_SKIN : Pixel.SKIN[Math.floor(h / 7) % Pixel.SKIN.length]);
    px(5, 5, 1, 1, "#2f3640");
    px(6, 5, 1, 1, "#2f3640");
    px(2, 3, 8, 1, hat);
    px(4, 1, 4, 2, hat);
    px(4, 2, 4, 1, "rgba(0, 0, 0, 0.2)");
  }

  /**
   * Draws a gravestone inside a tile whose top-left corner is (x, y).
   * @param ctx Low-resolution drawing context.
   * @param x Left edge of the tile.
   * @param y Top edge of the tile.
   */
  static grave(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    ctx.fillRect(x + 3, y + 11, 6, 1);
    ctx.fillStyle = "#9aa3ad";
    ctx.fillRect(x + 4, y + 4, 4, 7);
    ctx.fillRect(x + 5, y + 3, 2, 1);
    ctx.fillStyle = "#6e7781";
    ctx.fillRect(x + 5, y + 6, 2, 1);
    ctx.fillRect(x + 4, y + 10, 4, 1);
  }

  /**
   * Draws a stack of coins whose bottom-left corner is (x, y).
   * @param ctx Low-resolution drawing context.
   * @param x Left edge of the stack.
   * @param y Bottom edge of the stack.
   * @param height Height of the stack in pixels.
   */
  static coins(ctx: CanvasRenderingContext2D, x: number, y: number, height: number): void {
    for (let i = 0; i < height; i++) {
      ctx.fillStyle = i % 2 ? "#e0a526" : "#f2c14e";
      ctx.fillRect(x, y - 1 - i, 3, 1);
    }
  }

  /**
   * Draws a low-resolution canvas scaled up without smoothing, as large as fits the given box and centred in it.
   * @param ctx Drawing context of the visible canvas.
   * @param low The low-resolution canvas.
   * @param x Left edge of the box.
   * @param y Top edge of the box.
   * @param width Box width.
   * @param height Box height.
   */
  static blit(
    ctx: CanvasRenderingContext2D,
    low: HTMLCanvasElement,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    const scale = Math.min(width / low.width, height / low.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      low,
      x + (width - low.width * scale) / 2,
      y + (height - low.height * scale) / 2,
      low.width * scale,
      low.height * scale,
    );
  }
}

/** Villagers on a square grid of pixel-art tiles, with hats coloured by their hat, health status or group. */
class GridScene implements Scene {
  static readonly TILE = 12;
  static readonly HATS: Record<string, string> = {
    blue: BLUE,
    orange: "#e09f3e",
    red: "#d1495b",
    green: "#3d9970",
    purple: "#6a4c93",
    yellow: "#f2c14e",
    healthy: BLUE,
    sick: "#d1495b",
    recovered: "#f2c14e",
  };

  steps: number[];
  aspect = 1;
  private frames: Map<number, Row[]>;
  private size: number;
  private column: string;
  private hatColours = new Map<string, string>();
  private low = document.createElement("canvas");
  private counts = new Map<string, number[]>();
  private byId = new Map<number, Map<string, Row>>();
  chart?: (ctx: CanvasRenderingContext2D, width: number, height: number, index: number, t: number) => void;

  constructor(rows: Row[]) {
    this.frames = byStep(rows.filter(isAlive));
    this.steps = sortedSteps(this.frames);
    for (const [step, list] of this.frames)
      this.byId.set(step, new Map(list.map((r, i) => [r.identifier ?? `row ${i}`, r])));
    this.size = Math.max(1, ...rows.map((r) => Math.max(Number(r.x) || 0, Number(r.y) || 0)));
    const columns = rows.length ? Object.keys(rows[0]) : [];
    this.column = ["hat", "status", "group"].find((c) => columns.includes(c)) ?? "group";
    const fallback = Object.values(GridScene.HATS);
    for (const r of rows) {
      const value = r[this.column] ?? "";
      if (this.hatColours.has(value)) continue;
      this.hatColours.set(
        value,
        GridScene.HATS[value.toLowerCase()] ?? fallback[this.hatColours.size % fallback.length],
      );
    }
    this.low.width = this.size * GridScene.TILE;
    this.low.height = this.size * GridScene.TILE;
    if (this.column === "status") {
      for (const key of this.orderedKeys()) {
        this.counts.set(
          key,
          this.steps.map((s) => (this.frames.get(s) ?? []).filter((r) => r.status === key).length),
        );
      }
      this.chart = (ctx, width, height, index, t) => this.drawChart(ctx, width, height, index, t);
    }
  }

  /** Returns the category values in the order healthy, sick, recovered, then any others. */
  private orderedKeys(): string[] {
    const order = ["healthy", "sick", "recovered"];
    return [...this.hatColours.keys()].sort((a, b) => (order.indexOf(a) + 1 || 9) - (order.indexOf(b) + 1 || 9));
  }

  /**
   * Draws one line per status from the first step to the given position, in the status's hat colour.
   * @param ctx Drawing context of the chart canvas.
   * @param width Chart width in CSS pixels.
   * @param height Chart height in CSS pixels.
   * @param index Index of the current step.
   * @param t Fraction of the way to the next step.
   */
  private drawChart(ctx: CanvasRenderingContext2D, width: number, height: number, index: number, t: number): void {
    const left = 34;
    const right = 10;
    const top = 30;
    const bottom = height - 26;
    const last = this.steps.length - 1;
    if (last === 0) {
      ctx.fillStyle = FAINT;
      ctx.fillRect(left, bottom, width - left - right, 1);
      ctx.fillRect(left, top, 1, bottom - top);
      label(ctx, "Counts appear after a run", (left + width - right) / 2, (top + bottom) / 2, "center");
      return;
    }
    const next = Math.min(last, index + 1);
    const max = Math.max(1, ...[...this.counts.values()].flat());
    const x = (i: number) => left + ((width - left - right) * i) / Math.max(1, last);
    const y = (v: number) => bottom - ((bottom - top) * v) / max;
    ctx.fillStyle = FAINT;
    ctx.fillRect(left, bottom, width - left - right, 1);
    ctx.fillRect(left, top, 1, bottom - top);
    label(ctx, "0", left - 6, bottom + 4, "right");
    label(ctx, String(max), left - 6, top + 8, "right");
    label(ctx, "step", (left + width - right) / 2, height - 6, "center");
    label(ctx, String(this.steps[0]), left, height - 6);
    label(ctx, String(this.steps[last]), width - right, height - 6, "right");
    let legend = left;
    for (const [key, values] of this.counts) {
      const colour = this.hatColours.get(key)!;
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let i = 0; i <= index; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, x(i), y(values[i]));
      const headX = lerp(x(index), x(next), t);
      const headY = lerp(y(values[index]), y(values[next]), t);
      ctx.lineTo(headX, headY);
      ctx.stroke();
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(headX, headY, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(legend, 8, 12, 4);
      const text = `${key} ${values[t < 0.5 ? index : next]}`;
      label(ctx, text, legend + 16, 14);
      legend += 16 + ctx.measureText(text).width + 14;
    }
  }

  static accepts(rows: Row[]): boolean {
    return rows.length > 0 && "x" in rows[0] && "y" in rows[0];
  }

  private cells(step: number): Map<string, Row> {
    return new Map((this.frames.get(step) ?? []).map((r) => [`${r.x},${r.y}`, r]));
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, index: number, t: number): void {
    const tile = GridScene.TILE;
    const low = this.low.getContext("2d")!;
    for (let x = 1; x <= this.size; x++) {
      for (let y = 1; y <= this.size; y++) {
        Pixel.grass(low, (x - 1) * tile, (y - 1) * tile, x + y);
      }
    }
    // Each villager is drawn on the way from its cell at this step to its cell at the next step.
    // Its hat changes colour halfway, and a villager present at only one of the two steps is drawn for that half.
    const from = this.byId.get(this.steps[index]) ?? new Map<string, Row>();
    const to = this.byId.get(this.steps[Math.min(index + 1, this.steps.length - 1)]) ?? from;
    const e = ease(t);
    const sprites: { x: number; y: number; row: Row; id: string; stride: number }[] = [];
    for (const id of new Set([...from.keys(), ...to.keys()])) {
      const start = from.get(id);
      const end = to.get(id);
      if ((!start && t < 0.5) || (!end && t >= 0.5)) continue;
      const a = start ?? end!;
      const b = end ?? start!;
      const moving = a.x !== b.x || a.y !== b.y;
      sprites.push({
        x: Math.round((lerp(Number(a.x), Number(b.x), e) - 1) * tile),
        y: Math.round((lerp(Number(a.y), Number(b.y), e) - 1) * tile),
        row: t < 0.5 ? a : b,
        id,
        stride: moving && t > 0 && t < 1 ? Math.floor(t * 4) % 2 : -1,
      });
    }
    sprites.sort((p, q) => p.y - q.y);
    for (const sprite of sprites) {
      const value = sprite.row[this.column] ?? "";
      Pixel.villager(low, sprite.x, sprite.y, this.hatColours.get(value)!, sprite.id, value === "sick", sprite.stride);
    }
    const side = Math.min(width, height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.low, (width - side) / 2, 0, side, side);
  }

  caption(step: number): string {
    const grid = this.cells(step);
    if (this.column === "status") {
      const counts = new Map<string, number>();
      for (const row of grid.values()) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
      return this.orderedKeys()
        .map((k) => `${k} ${counts.get(k) ?? 0}`)
        .join(" · ");
    }
    let shares = 0;
    let counted = 0;
    for (const [key, row] of grid) {
      const group = row[this.column];
      const [x, y] = key.split(",").map(Number);
      let same = 0;
      let other = 0;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const g = dx || dy ? grid.get(`${x + dx},${y + dy}`)?.[this.column] : undefined;
          if (g === undefined) continue;
          if (g === group) same++;
          else other++;
        }
      }
      if (same + other) {
        shares += same / (same + other);
        counted++;
      }
    }
    return `neighbours with the same hat ${counted ? Math.round((shares / counted) * 100) : 0}%`;
  }
}

/**
 * Each village as a field of villagers on grass, with bars for up to four resources. Each villager keeps its place
 * in its village, walks to a free place when it moves to another village and becomes a gravestone when it dies.
 */
/** Where a villager is drawn at one step. An agent in transit is absent from the recording at that step. */
interface Place {
  village: number;
  slot: number;
  row: Row;
  transit: boolean;
}

class VillageScene implements Scene {
  static readonly HEADER = 22;
  static readonly BAR = 26;
  steps: number[];
  aspect: number;
  private places = new Map<number, Map<string, Place>>();
  private resources = new Map<string, Map<number, Row[]>>();
  private resourceNames = new Map<string, string[]>();
  private resourceMax = 1;
  private byGender: boolean;
  private cols: number;
  private low = document.createElement("canvas");

  constructor(private recording: Recording) {
    const agents = recording.villages.map((v) => byStep(recording.agents.get(v) ?? []));
    this.steps = sortedSteps(...agents);
    const transit = this.bridgeGaps(agents);
    this.byGender = recording.villages.some((v) => (recording.agents.get(v) ?? []).some((r) => r.gender in GENDER));
    for (const v of recording.villages) {
      const resources = recording.resources.get(v) ?? [];
      const names = [...new Set(resources.map((r) => r.name))];
      if (names.length > 0 && names.length <= 4) {
        this.resourceNames.set(v, names);
        this.resources.set(v, byStep(resources));
        for (const r of resources) this.resourceMax = Math.max(this.resourceMax, Number(r.quantity) || 0);
      }
    }
    // A villager keeps its slot while it stays in a village. Arrivals take the lowest free slot.
    const slots = recording.villages.map(() => new Map<string, number>());
    let capacity = 1;
    for (const step of this.steps) {
      const here = new Map<string, Place>();
      agents.forEach((steps, village) => {
        const list = steps.get(step) ?? [];
        const present = new Set(list.map((r) => r.identifier));
        const taken = slots[village];
        for (const id of [...taken.keys()]) if (!present.has(id)) taken.delete(id);
        const used = new Set(taken.values());
        for (const row of list) {
          if (!taken.has(row.identifier)) {
            let slot = 0;
            while (used.has(slot)) slot++;
            used.add(slot);
            taken.set(row.identifier, slot);
          }
          const slot = taken.get(row.identifier)!;
          capacity = Math.max(capacity, slot + 1);
          here.set(row.identifier, { village, slot, row, transit: transit.has(row) });
        }
      });
      this.places.set(step, here);
    }
    const n = recording.villages.length;
    this.cols = Math.max(4, Math.ceil(Math.sqrt(capacity * (n > 1 ? 1 : 1.8))));
    const rows = Math.ceil(capacity / this.cols);
    this.low.width = (n * (this.cols + 1) - 1) * Pixel.TILE;
    this.low.height = rows * Pixel.TILE;
    this.aspect = this.low.height / this.low.width;
  }

  /**
   * Adds a copy of an agent's last row to its last village at each step where the agent is absent from every village
   * but appears again later. Without the copies an agent that moves to a village whose state was already written
   * that step disappears for a step.
   * @param agents Agent rows of each village, keyed by step. The copies are added to these maps.
   * @return The added rows.
   */
  private bridgeGaps(agents: Map<number, Row[]>[]): Set<Row> {
    const seen = new Map<string, number[]>();
    this.steps.forEach((step, i) =>
      agents.forEach((steps) => {
        for (const row of steps.get(step) ?? []) {
          if (!seen.has(row.identifier)) seen.set(row.identifier, []);
          seen.get(row.identifier)!.push(i);
        }
      }),
    );
    const added = new Set<Row>();
    for (const [id, indices] of seen) {
      for (let k = 1; k < indices.length; k++) {
        for (let i = indices[k - 1] + 1; i < indices[k]; i++) {
          const before = this.steps[indices[k - 1]];
          const village = agents.findIndex((steps) => (steps.get(before) ?? []).some((r) => r.identifier === id));
          const row = agents[village].get(before)!.find((r) => r.identifier === id)!;
          const copy = { ...row, step: String(this.steps[i]) };
          if (!agents[village].has(this.steps[i])) agents[village].set(this.steps[i], []);
          agents[village].get(this.steps[i])!.push(copy);
          added.add(copy);
        }
      }
    }
    return added;
  }

  /**
   * Returns the canvas height that fits the field at the given width plus the village names and resource bars.
   * @param width Canvas width in CSS pixels.
   */
  heightFor(width: number): number {
    return Math.round(width * this.aspect) + VillageScene.HEADER + this.barSpace() + 8;
  }

  /** Returns the height of the resource bars below the field. */
  private barSpace(): number {
    return this.resourceNames.size
      ? VillageScene.BAR * Math.max(...[...this.resourceNames.values()].map((v) => v.length))
      : 0;
  }

  /**
   * Returns the top-left corner of a slot on the low-resolution canvas.
   * @param village Index of the village.
   * @param slot Index of the slot in the village.
   */
  private corner(village: number, slot: number): [number, number] {
    return [(village * (this.cols + 1) + (slot % this.cols)) * Pixel.TILE, Math.floor(slot / this.cols) * Pixel.TILE];
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, index: number, t: number): void {
    const tile = Pixel.TILE;
    const n = this.recording.villages.length;
    const low = this.low.getContext("2d")!;
    const rows = this.low.height / tile;
    for (let v = 0; v < n; v++) {
      for (let c = 0; c < this.cols; c++) {
        for (let r = 0; r < rows; r++) Pixel.grass(low, (v * (this.cols + 1) + c) * tile, r * tile, c + r);
      }
      if (v > 0) {
        low.fillStyle = "#d9c79e";
        low.fillRect((v * (this.cols + 1) - 1) * tile, 0, tile, this.low.height);
      }
    }
    const nextIndex = Math.min(index + 1, this.steps.length - 1);
    const from = this.places.get(this.steps[index]) ?? new Map();
    const to = this.places.get(this.steps[nextIndex]) ?? from;
    const e = ease(t);
    const sprites: { x: number; y: number; row: Row; id: string; stride: number }[] = [];
    for (const id of new Set([...from.keys(), ...to.keys()])) {
      const start = from.get(id);
      const end = to.get(id);
      if ((!start && t < 0.5) || (!end && t >= 0.5)) continue;
      const a = start ?? end!;
      const b = end ?? start!;
      const [ax, ay] = this.corner(a.village, a.slot);
      const [bx, by] = this.corner(b.village, b.slot);
      const moving = ax !== bx || ay !== by;
      sprites.push({
        x: Math.round(lerp(ax, bx, e)),
        y: Math.round(lerp(ay, by, e)),
        row: t < 0.5 ? a.row : b.row,
        id,
        stride: moving && t > 0 && t < 1 ? Math.floor(t * 6) % 2 : -1,
      });
    }
    sprites.sort((p, q) => p.y - q.y);
    for (const { x, y, row, id, stride } of sprites) {
      if (!isAlive(row)) {
        Pixel.grave(low, x, y);
        continue;
      }
      const hat = this.byGender ? (GENDER[row.gender] ?? BLUE) : BLUE;
      const health = Number(row.health);
      Pixel.villager(low, x, y, hat, id, Number.isFinite(health) && health < 50, stride);
    }

    const header = VillageScene.HEADER;
    const bars = this.barSpace();
    const scale = Math.min(width / this.low.width, (height - header - bars - 8) / this.low.height);
    const left = (width - this.low.width * scale) / 2;
    Pixel.blit(ctx, this.low, left, header, this.low.width * scale, this.low.height * scale);
    const panel = this.cols * tile * scale;
    this.recording.villages.forEach((village, v) => {
      const x0 = left + v * (this.cols + 1) * tile * scale;
      const living = [...(t < 0.5 ? from : to).values()].filter(
        (p) => p.village === v && !p.transit && isAlive(p.row),
      ).length;
      label(ctx, `${village} · ${living} living`, x0 + panel / 2, 15, "center");
      const names = this.resourceNames.get(village) ?? [];
      const before = this.resources.get(village)?.get(this.steps[index]) ?? [];
      const after = this.resources.get(village)?.get(this.steps[nextIndex]) ?? before;
      names.forEach((name, k) => {
        const amount = (list: Row[]) => Number(list.find((r) => r.name === name)?.quantity ?? 0);
        const quantity = lerp(amount(before), amount(after), t);
        const y = header + this.low.height * scale + 8 + k * VillageScene.BAR;
        ctx.fillStyle = EMPTY;
        ctx.fillRect(x0, y + 8, panel, 8);
        ctx.fillStyle = "#e09f3e";
        ctx.fillRect(x0, y + 8, (panel * Math.max(0, quantity)) / this.resourceMax, 8);
        label(ctx, `${name} ${Math.round(quantity)}`, x0, y + 4);
      });
    });
  }

  caption(step: number): string {
    const here = [...(this.places.get(step)?.values() ?? [])];
    const parts = this.recording.villages.map(
      (v, i) => `${v} ${here.filter((p) => p.village === i && !p.transit && isAlive(p.row)).length}`,
    );
    return `living: ${parts.join(", ")}`;
  }
}

/** Villagers in a market, each with a stack of coins as tall as their wealth. */
class MarketScene implements Scene {
  static readonly CELL_W = 17;
  static readonly CELL_H = 22;
  steps: number[];
  aspect: number;
  private ids: string[];
  private wealth: Map<number, Map<string, number>>;
  private frames: Map<number, number[]>;
  private max: number;
  private cols: number;
  private low = document.createElement("canvas");

  constructor(agents: Row[], resources: Row[]) {
    const steps = byStep(resources);
    this.steps = sortedSteps(steps);
    this.wealth = new Map(
      [...steps].map(([s, list]) => [s, new Map(list.map((r) => [r.name, Number(r.quantity) || 0]))]),
    );
    this.frames = new Map([...steps].map(([s, list]) => [s, list.map((r) => Number(r.quantity) || 0)]));
    this.max = Math.max(1, ...resources.map((r) => Number(r.quantity) || 0));
    const first = byStep(agents).get(sortedSteps(byStep(agents))[0]) ?? [];
    this.ids = first.length ? first.map((r) => r.identifier) : [...new Set(resources.map((r) => r.name))];
    this.cols = Math.max(4, Math.ceil(Math.sqrt(this.ids.length * 2)));
    const rows = Math.ceil(this.ids.length / this.cols);
    this.low.width = this.cols * MarketScene.CELL_W + 2;
    this.low.height = rows * MarketScene.CELL_H + 2;
    this.aspect = this.low.height / this.low.width;
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, index: number, t: number): void {
    const low = this.low.getContext("2d")!;
    low.fillStyle = "#d9c79e";
    low.fillRect(0, 0, this.low.width, this.low.height);
    for (let x = 0; x < this.low.width; x += 6) {
      for (let y = (x / 6) % 2 ? 3 : 0; y < this.low.height; y += 6) {
        low.fillStyle = "#cfbb8f";
        low.fillRect(x, y, 2, 1);
      }
    }
    const before = this.wealth.get(this.steps[index]) ?? new Map();
    const after = this.wealth.get(this.steps[Math.min(index + 1, this.steps.length - 1)]) ?? before;
    const tallest = MarketScene.CELL_H - 3;
    this.ids.forEach((id, i) => {
      const x = 1 + (i % this.cols) * MarketScene.CELL_W;
      const y = 1 + Math.floor(i / this.cols) * MarketScene.CELL_H;
      const money = lerp(before.get(id) ?? 0, after.get(id) ?? 0, ease(t));
      Pixel.villager(low, x, y + MarketScene.CELL_H - 13, BLUE, id, false, -1);
      Pixel.coins(low, x + 12, y + MarketScene.CELL_H - 2, Math.round((tallest * money) / this.max));
    });
    Pixel.blit(ctx, this.low, 0, 0, width, height);
  }

  caption(step: number): string {
    const values = (this.frames.get(step) ?? []).slice().sort((a, b) => a - b);
    const total = values.reduce((a, b) => a + b, 0);
    const n = values.length;
    const weighted = values.reduce((acc, v, i) => acc + (i + 1) * v, 0);
    const gini = total > 0 ? (2 * weighted) / (n * total) - (n + 1) / n : 0;
    return `Gini ${gini.toFixed(2)}`;
  }
}

/** The trail of every agent's latitude and longitude up to the current step. */
class PathScene implements Scene {
  steps: number[];
  aspect = 0.75;
  private trails = new Map<string, { step: number; lat: number; lon: number }[]>();
  private bounds = { minLat: Infinity, maxLat: -Infinity, minLon: Infinity, maxLon: -Infinity };
  private sprite = document.createElement("canvas");

  constructor(rows: Row[]) {
    for (const r of rows) {
      const lat = Number(r.latitude);
      const lon = Number(r.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (!this.trails.has(r.identifier)) this.trails.set(r.identifier, []);
      this.trails.get(r.identifier)!.push({ step: Number(r.step), lat, lon });
      this.bounds.minLat = Math.min(this.bounds.minLat, lat);
      this.bounds.maxLat = Math.max(this.bounds.maxLat, lat);
      this.bounds.minLon = Math.min(this.bounds.minLon, lon);
      this.bounds.maxLon = Math.max(this.bounds.maxLon, lon);
    }
    for (const t of this.trails.values()) t.sort((a, b) => a.step - b.step);
    this.sprite.width = Pixel.TILE;
    this.sprite.height = Pixel.TILE;
    this.steps = sortedSteps(byStep(rows));
  }

  static accepts(rows: Row[]): boolean {
    return rows.length > 0 && "latitude" in rows[0] && "longitude" in rows[0];
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, index: number, t: number): void {
    const step = this.steps[index];
    const nextStep = this.steps[Math.min(index + 1, this.steps.length - 1)];
    const b = this.bounds;
    const span = Math.max(b.maxLat - b.minLat, b.maxLon - b.minLon, 1e-9);
    const scale = (Math.min(width, height) - 30) / span;
    const cx = width / 2;
    const cy = height / 2;
    const midLon = (b.minLon + b.maxLon) / 2;
    const midLat = (b.minLat + b.maxLat) / 2;
    const at = (p: { lat: number; lon: number }): [number, number] => [
      cx + (p.lon - midLon) * scale,
      cy - (p.lat - midLat) * scale,
    ];
    ctx.fillStyle = "#eef6e8";
    ctx.fillRect(0, 0, width, height);
    let colour = 0;
    for (const [id, trail] of this.trails) {
      const shown = trail.filter((p) => p.step <= step);
      if (!shown.length) continue;
      const ahead = trail.find((p) => p.step > step && p.step <= nextStep);
      if (ahead) {
        const last = shown[shown.length - 1];
        shown.push({ step, lat: lerp(last.lat, ahead.lat, ease(t)), lon: lerp(last.lon, ahead.lon, ease(t)) });
      }
      ctx.strokeStyle = COLOURS[colour++ % COLOURS.length];
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      shown.forEach((p, i) => (i ? ctx.lineTo(...at(p)) : ctx.moveTo(...at(p))));
      ctx.stroke();
      ctx.fillStyle = FAINT;
      ctx.beginPath();
      ctx.arc(...at(shown[0]), 4, 0, Math.PI * 2);
      ctx.fill();
      const [hx, hy] = at(shown[shown.length - 1]);
      const sprite = this.sprite.getContext("2d")!;
      sprite.clearRect(0, 0, Pixel.TILE, Pixel.TILE);
      Pixel.villager(
        sprite,
        0,
        0,
        COLOURS[(colour - 1) % COLOURS.length],
        id,
        false,
        ahead && t > 0 && t < 1 ? Math.floor(t * 4) % 2 : -1,
      );
      const size = Pixel.TILE * 4;
      Pixel.blit(ctx, this.sprite, hx - size / 2, hy - size + 4, size, size);
    }
  }

  caption(step: number): string {
    const first = [...this.trails.values()][0];
    if (!first) return "";
    const shown = first.filter((p) => p.step <= step);
    const last = shown[shown.length - 1] ?? first[0];
    const km = Math.hypot(
      (last.lat - first[0].lat) * 111,
      (last.lon - first[0].lon) * 111 * Math.cos((last.lat * Math.PI) / 180),
    );
    return `${km.toFixed(2)} km from the start`;
  }
}

/**
 * Builds a view of a run from its CSV files.
 * @param kind The view to build.
 * @param files CSV text keyed by path, where each path ends in village/agents.csv or village/resources.csv.
 * @return The view, or null when the files contain nothing it can show.
 */
function buildScene(kind: SceneKind, files: Map<string, string>): Scene | null {
  const recording: Recording = { villages: [], agents: new Map(), resources: new Map() };
  for (const [path, text] of files) {
    const parts = path.split("/");
    const village = parts[parts.length - 2];
    const table = parts[parts.length - 1];
    if (!recording.villages.includes(village)) recording.villages.push(village);
    if (table === "agents.csv") recording.agents.set(village, parseCsv(text));
    if (table === "resources.csv") recording.resources.set(village, parseCsv(text));
  }
  recording.villages.sort();
  const firstAgents = recording.agents.get(recording.villages[0]) ?? [];
  const firstResources = recording.resources.get(recording.villages[0]) ?? [];
  let scene: Scene | null = null;
  if (kind === "grid" && GridScene.accepts(firstAgents)) scene = new GridScene(firstAgents);
  if (kind === "path" && PathScene.accepts(firstAgents)) scene = new PathScene(firstAgents);
  if (kind === "wealth" && firstResources.length) scene = new MarketScene(firstAgents, firstResources);
  if (kind === "villages" && recording.agents.size) scene = new VillageScene(recording);
  return scene && scene.steps.length ? scene : null;
}

/**
 * Sizes a canvas for its displayed size and the device pixel ratio, and returns its cleared drawing context.
 * The canvas is only resized when its size changes, because resizing reallocates its pixels on every frame.
 * @param canvas The canvas to draw on.
 * @param width Displayed width in CSS pixels.
 * @param height Displayed height in CSS pixels.
 * @param setWidth Whether to set the displayed width, for a canvas whose width CSS does not set.
 */
function prepareCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  setWidth = false,
): CanvasRenderingContext2D {
  const ratio = window.devicePixelRatio || 1;
  if (setWidth && canvas.style.width !== `${width}px`) canvas.style.width = `${width}px`;
  if (canvas.style.height !== `${height}px`) canvas.style.height = `${height}px`;
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

/** Plays a recorded run once on a canvas that fits inside its parent element, without controls. */
export class Reel {
  private scene: Scene | null = null;
  private frame: number | undefined;
  private position = 0;
  private reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /**
   * @param canvas The canvas to draw on. It is drawn as large as fits its parent element.
   * @param caption The element that shows the step and the scene's caption.
   * @param onDraw Called after each draw with the position as a fraction of the run, from 0 to 1.
   */
  constructor(
    private canvas: HTMLCanvasElement,
    private caption: HTMLElement,
    private onDraw: (progress: number) => void = () => undefined,
  ) {}

  /** Whether the last step is drawn. */
  get ended(): boolean {
    return this.scene !== null && this.position >= this.scene.steps.length - 1;
  }

  /** Removes the current view and shows a message in its place. */
  clear(message: string): void {
    this.pause();
    this.scene = null;
    this.position = 0;
    this.draw();
    this.caption.textContent = message;
  }

  /**
   * Builds the view from the CSV files of a run and draws its first step.
   * @param kind The view to draw.
   * @param files CSV text keyed by path, as for buildScene.
   * @return False when the files contain nothing this view can show.
   */
  load(kind: SceneKind, files: Map<string, string>): boolean {
    this.pause();
    this.scene = buildScene(kind, files);
    this.position = 0;
    this.draw();
    return this.scene !== null;
  }

  /**
   * Plays from the current position to the last step.
   * @param seconds The time the whole run takes to play.
   * @param ended Called when the last step is drawn.
   */
  play(seconds: number, ended: () => void): void {
    const scene = this.scene;
    if (!scene) return;
    this.pause();
    const last = scene.steps.length - 1;
    if (this.position >= last) this.position = 0;
    const perSecond = Math.max(1, last / seconds);
    let previous = performance.now();
    const tick = (now: number) => {
      // The elapsed time is capped so that returning to a hidden tab does not skip ahead.
      const elapsed = Math.max(0, Math.min(0.1, (now - previous) / 1000));
      previous = now;
      this.position = Math.min(last, this.position + elapsed * perSecond);
      this.draw();
      if (this.position >= last) {
        this.frame = undefined;
        ended();
        return;
      }
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Stops playback at the current position. */
  pause(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
  }

  /** Draws the current position again, for when the parent element changes size. */
  draw(): void {
    const scene = this.scene;
    const box = this.canvas.parentElement!;
    if (!scene) {
      prepareCanvas(this.canvas, box.clientWidth, box.clientHeight, true);
      this.caption.textContent = "";
      this.onDraw(0);
      return;
    }
    const drawn = this.reduceMotion ? Math.floor(this.position) : this.position;
    const index = Math.floor(drawn);
    // The canvas keeps the scene's shape and is as large as fits the parent element.
    const aspect =
      (scene.heightFor ? scene.heightFor(box.clientWidth) : box.clientWidth * scene.aspect) /
      Math.max(1, box.clientWidth);
    const width = Math.floor(Math.min(box.clientWidth, box.clientHeight / aspect));
    const height = scene.heightFor ? scene.heightFor(width) : Math.round(width * scene.aspect);
    scene.draw(prepareCanvas(this.canvas, width, height, true), width, height, index, drawn - index);
    const step = scene.steps[Math.round(this.position)];
    this.caption.textContent = `step ${step} of ${scene.steps[scene.steps.length - 1]} · ${scene.caption(step)}`;
    this.onDraw(scene.steps.length > 1 ? this.position / (scene.steps.length - 1) : 1);
  }
}

/** Replays a recorded run on a canvas with play, pause and a step slider. */
export class ModelPlayer {
  private canvas: HTMLCanvasElement;
  private playButton: HTMLButtonElement;
  private scrub: HTMLInputElement;
  private stats: HTMLElement;
  private start: HTMLButtonElement | null;
  private chartWrap: HTMLElement;
  private chartCanvas: HTMLCanvasElement;
  private scene: Scene | null = null;
  /** Current position as a fractional index into the recorded steps. */
  private position = 0;
  private shownIndex = -1;
  private playing = false;
  private frame: number | undefined;
  private reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /**
   * Connects the player to its canvas and controls.
   * @param root The element with the data-player attribute.
   * @param kind The view to draw.
   */
  constructor(
    private root: HTMLElement,
    private kind: SceneKind,
  ) {
    this.canvas = root.querySelector("[data-board]")!;
    this.playButton = root.querySelector("[data-play]")!;
    this.scrub = root.querySelector("[data-scrub]")!;
    this.stats = root.querySelector("[data-player-stats]")!;
    this.start = root.querySelector("[data-start]");
    this.chartWrap = root.querySelector("[data-chart-wrap]")!;
    this.chartCanvas = root.querySelector("[data-chart]")!;
    this.playButton.addEventListener("click", () => (this.playing ? this.pause() : this.play()));
    this.scrub.addEventListener("input", () => {
      this.pause();
      this.show(Number(this.scrub.value));
    });
  }

  /**
   * Builds the view from the CSV files of a run and starts playing from the first step.
   * @param files CSV text keyed by path, where each path ends in village/agents.csv or village/resources.csv.
   * @return False when the files contain nothing this view can show.
   */
  load(files: Map<string, string>): boolean {
    if (!this.build(files)) return false;
    this.root.classList.remove("preview");
    if (this.start) this.start.hidden = true;
    this.play();
    return true;
  }

  /**
   * Draws the first step of a run without playing it, with the start button over it.
   * @param files CSV text keyed by path, as for load.
   */
  preview(files: Map<string, string>): void {
    if (!this.build(files)) return;
    this.root.classList.add("preview");
    if (this.start) this.start.hidden = false;
    this.show(0);
  }

  /** Hides the start button while a run is in progress. */
  busy(): void {
    if (this.start) this.start.hidden = true;
  }

  /**
   * Builds the view from the CSV files of a run and draws its first step.
   * @param files CSV text keyed by path.
   * @return False when the files contain nothing this view can show.
   */
  private build(files: Map<string, string>): boolean {
    this.stop();
    this.scene = buildScene(this.kind, files);
    if (!this.scene) return false;
    this.root.hidden = false;
    this.scrub.max = String(this.scene.steps.length - 1);
    this.show(0);
    return true;
  }

  /** Stops playback and hides the player. */
  stop(): void {
    this.pause();
    this.root.hidden = true;
  }

  private play(): void {
    const scene = this.scene;
    if (!scene) return;
    const last = scene.steps.length - 1;
    if (this.position >= last) this.show(0);
    this.playing = true;
    this.playButton.textContent = "Pause";
    // The replay takes about eight seconds whatever the number of steps.
    const perSecond = Math.max(2, Math.min(45, scene.steps.length / 8));
    let previous = performance.now();
    const tick = (now: number) => {
      // The elapsed time is capped so that returning to a hidden tab does not skip ahead.
      const seconds = Math.max(0, Math.min(0.1, (now - previous) / 1000));
      previous = now;
      const position = Math.min(last, this.position + seconds * perSecond);
      this.render(this.reduceMotion ? Math.floor(position) : position, position);
      if (position >= last) {
        this.pause();
        this.playButton.textContent = "Replay";
        return;
      }
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private pause(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.playing = false;
    this.playButton.textContent = "Play";
  }

  /**
   * Draws one recorded step.
   * @param index Position of the step in the list of recorded steps.
   */
  private show(index: number): void {
    this.shownIndex = -1;
    this.render(index, index);
  }

  /**
   * Draws the scene at a fractional position between recorded steps, and updates the slider and caption
   * when the nearest step changes.
   * @param drawn The position to draw.
   * @param position The playback position, which differs from drawn only when motion is reduced.
   */
  private render(drawn: number, position: number): void {
    const scene = this.scene;
    if (!scene) return;
    this.position = position;
    const index = Math.floor(drawn);
    const t = drawn - index;
    const width = this.canvas.clientWidth;
    const height = scene.heightFor ? scene.heightFor(width) : Math.round(width * scene.aspect);
    scene.draw(prepareCanvas(this.canvas, width, height), width, height, index, t);
    this.chartWrap.hidden = !scene.chart;
    if (scene.chart) {
      const chartWidth = this.chartCanvas.clientWidth;
      const chartHeight = Math.min(height, Math.round(chartWidth * 0.8));
      scene.chart(prepareCanvas(this.chartCanvas, chartWidth, chartHeight), chartWidth, chartHeight, index, t);
    }
    const nearest = Math.round(position);
    if (nearest !== this.shownIndex) {
      this.shownIndex = nearest;
      this.scrub.value = String(nearest);
      const step = scene.steps[nearest];
      const where = this.root.classList.contains("preview")
        ? "starting state"
        : `step ${step} of ${scene.steps[scene.steps.length - 1]}`;
      this.stats.textContent = `${where} · ${scene.caption(step)}`;
    }
  }
}
