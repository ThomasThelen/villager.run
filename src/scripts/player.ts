export type SceneKind = "grid" | "villages" | "wealth" | "path";

type Row = Record<string, string>;

/** Agent and resource tables of one run, keyed by village name. */
interface Recording {
  villages: string[];
  agents: Map<string, Row[]>;
  resources: Map<string, Row[]>;
}

/** A view of a recorded run that can draw any recorded step. */
interface Scene {
  steps: number[];
  /** Canvas height as a fraction of its width. */
  aspect: number;
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, step: number): void;
  caption(step: number): string;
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

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign = "left"): void {
  ctx.fillStyle = TEXT;
  ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, x, y);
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
  static readonly SICK_SKIN = "#b9d38a";
  static readonly SHIRTS = ["#8b7d6b", "#6b7b8c", "#7a8b6f", "#9a7b6a", "#5f6b73"];
  static readonly SKIN = ["#f1c27d", "#c68642", "#8d5524", "#ffdbac", "#e0ac69"];

  steps: number[];
  aspect = 1;
  private frames: Map<number, Row[]>;
  private size: number;
  private column: string;
  private hatColours = new Map<string, string>();
  private low = document.createElement("canvas");

  constructor(rows: Row[]) {
    this.frames = byStep(rows.filter(isAlive));
    this.steps = sortedSteps(this.frames);
    this.size = Math.max(1, ...rows.map((r) => Math.max(Number(r.x) || 0, Number(r.y) || 0)));
    const columns = rows.length ? Object.keys(rows[0]) : [];
    this.column = ["hat", "status", "group"].find((c) => columns.includes(c)) ?? "group";
    const fallback = Object.values(GridScene.HATS);
    for (const r of rows) {
      const value = r[this.column] ?? "";
      if (this.hatColours.has(value)) continue;
      this.hatColours.set(value, GridScene.HATS[value.toLowerCase()] ?? fallback[this.hatColours.size % fallback.length]);
    }
    this.low.width = this.size * GridScene.TILE;
    this.low.height = this.size * GridScene.TILE;
  }

  static accepts(rows: Row[]): boolean {
    return rows.length > 0 && "x" in rows[0] && "y" in rows[0];
  }

  private cells(step: number): Map<string, Row> {
    return new Map((this.frames.get(step) ?? []).map((r) => [`${r.x},${r.y}`, r]));
  }

  /**
   * Returns a stable number from 0 to 999 for a villager, used to vary skin and shirt colours.
   * @param id The villager's identifier.
   */
  private static hash(id: string): number {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 1000;
    return h;
  }

  /**
   * Draws one villager facing the viewer, inside a tile whose top-left corner is (x, y).
   * @param ctx Low-resolution drawing context.
   * @param x Left edge of the tile.
   * @param y Top edge of the tile.
   * @param hat Hat colour.
   * @param id The villager's identifier.
   * @param sick Whether the villager is drawn with a green face.
   */
  private static villager(ctx: CanvasRenderingContext2D, x: number, y: number, hat: string, id: string, sick: boolean): void {
    const h = GridScene.hash(id);
    const px = (dx: number, dy: number, w: number, hh: number, colour: string) => {
      ctx.fillStyle = colour;
      ctx.fillRect(x + dx, y + dy, w, hh);
    };
    px(3, 11, 6, 1, "rgba(0, 0, 0, 0.18)");
    px(4, 9, 1, 2, "#2f3640");
    px(7, 9, 1, 2, "#2f3640");
    px(3, 6, 6, 3, GridScene.SHIRTS[h % GridScene.SHIRTS.length]);
    px(4, 4, 4, 2, sick ? GridScene.SICK_SKIN : GridScene.SKIN[Math.floor(h / 7) % GridScene.SKIN.length]);
    px(5, 5, 1, 1, "#2f3640");
    px(6, 5, 1, 1, "#2f3640");
    px(2, 3, 8, 1, hat);
    px(4, 1, 4, 2, hat);
    px(4, 2, 4, 1, "rgba(0, 0, 0, 0.2)");
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, step: number): void {
    const t = GridScene.TILE;
    const low = this.low.getContext("2d")!;
    const grid = this.cells(step);
    for (let x = 1; x <= this.size; x++) {
      for (let y = 1; y <= this.size; y++) {
        low.fillStyle = (x + y) % 2 ? "#95c981" : "#9fd18b";
        low.fillRect((x - 1) * t, (y - 1) * t, t, t);
        const r = grid.get(`${x},${y}`);
        if (r) {
          const value = r[this.column] ?? "";
          GridScene.villager(low, (x - 1) * t, (y - 1) * t, this.hatColours.get(value)!, r.identifier ?? "", value === "sick");
        }
      }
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
      const order = ["healthy", "sick", "recovered"];
      const keys = [...this.hatColours.keys()].sort((a, b) => (order.indexOf(a) + 1 || 9) - (order.indexOf(b) + 1 || 9));
      return keys.map((k) => `${k} ${counts.get(k) ?? 0}`).join(" · ");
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

/** Each village as a panel of agents, with bars for up to four resources. */
class VillageScene implements Scene {
  steps: number[];
  aspect: number;
  private agents = new Map<string, Map<number, Row[]>>();
  private resources = new Map<string, Map<number, Row[]>>();
  private resourceNames = new Map<string, string[]>();
  private order = new Map<string, number>();
  private capacity = 1;
  private resourceMax = 1;
  private byGender: boolean;

  constructor(private recording: Recording) {
    const all: Row[] = [];
    for (const v of recording.villages) {
      const rows = recording.agents.get(v) ?? [];
      all.push(...rows);
      const steps = byStep(rows);
      this.agents.set(v, steps);
      for (const list of steps.values()) this.capacity = Math.max(this.capacity, list.length);
      const resources = recording.resources.get(v) ?? [];
      const names = [...new Set(resources.map((r) => r.name))];
      if (names.length > 0 && names.length <= 4) {
        this.resourceNames.set(v, names);
        this.resources.set(v, byStep(resources));
        for (const r of resources) this.resourceMax = Math.max(this.resourceMax, Number(r.quantity) || 0);
      }
    }
    all.sort((a, b) => Number(a.step) - Number(b.step));
    for (const r of all) if (!this.order.has(r.identifier)) this.order.set(r.identifier, this.order.size);
    this.byGender = all.some((r) => r.gender in GENDER);
    this.steps = sortedSteps(...this.agents.values());
    this.aspect = recording.villages.length > 1 ? 0.62 : 0.7;
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, step: number): void {
    const n = this.recording.villages.length;
    const panel = width / n;
    const barSpace = this.resourceNames.size ? 26 * Math.max(...[...this.resourceNames.values()].map((v) => v.length)) : 0;
    const cols = Math.ceil(Math.sqrt(this.capacity * (panel / Math.max(1, height - 30 - barSpace))));
    const rows = Math.ceil(this.capacity / cols);
    const cell = Math.min((panel - 24) / cols, (height - 30 - barSpace) / rows);
    this.recording.villages.forEach((village, i) => {
      const x0 = i * panel + (panel - cell * cols) / 2;
      const list = (this.agents.get(village)?.get(step) ?? [])
        .slice()
        .sort((a, b) => (this.order.get(a.identifier) ?? 0) - (this.order.get(b.identifier) ?? 0));
      const living = list.filter(isAlive).length;
      label(ctx, `${village} · ${living} living`, i * panel + panel / 2, 14, "center");
      list.forEach((agent, k) => {
        const cx = x0 + (k % cols) * cell + cell / 2;
        const cy = 26 + Math.floor(k / cols) * cell + cell / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 0.36, 0, Math.PI * 2);
        if (isAlive(agent)) {
          const health = Number(agent.health);
          ctx.globalAlpha = Number.isFinite(health) ? 0.3 + 0.7 * Math.max(0, Math.min(1, health / 100)) : 1;
          ctx.fillStyle = this.byGender ? (GENDER[agent.gender] ?? BLUE) : BLUE;
        } else {
          ctx.fillStyle = FAINT;
        }
        ctx.fill();
        ctx.globalAlpha = 1;
      });
      const names = this.resourceNames.get(village) ?? [];
      const current = this.resources.get(village)?.get(step) ?? [];
      names.forEach((name, k) => {
        const quantity = Number(current.find((r) => r.name === name)?.quantity ?? 0);
        const y = height - barSpace + k * 26 + 6;
        const left = i * panel + 12;
        const full = panel - 24;
        ctx.fillStyle = EMPTY;
        ctx.fillRect(left, y + 4, full, 8);
        ctx.fillStyle = "#e09f3e";
        ctx.fillRect(left, y + 4, (full * Math.max(0, quantity)) / this.resourceMax, 8);
        label(ctx, `${name} ${quantity}`, left, y);
      });
    });
  }

  caption(step: number): string {
    const parts = this.recording.villages.map((v) => {
      const list = this.agents.get(v)?.get(step) ?? [];
      return `${v} ${list.filter(isAlive).length}`;
    });
    return `living: ${parts.join(", ")}`;
  }
}

/** The distribution of resource quantities, one bar per quantity. */
class WealthScene implements Scene {
  steps: number[];
  aspect = 0.6;
  private frames: Map<number, number[]>;
  private max: number;

  constructor(rows: Row[]) {
    const steps = byStep(rows);
    this.steps = sortedSteps(steps);
    this.frames = new Map([...steps].map(([s, list]) => [s, list.map((r) => Number(r.quantity) || 0)]));
    this.max = Math.max(1, ...rows.map((r) => Number(r.quantity) || 0));
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, step: number): void {
    const values = this.frames.get(step) ?? [];
    const counts = new Array(this.max + 1).fill(0);
    for (const v of values) counts[Math.max(0, Math.min(this.max, Math.round(v)))]++;
    const top = Math.max(...counts, 1);
    const base = height - 22;
    const bar = (width - 20) / counts.length;
    counts.forEach((c, i) => {
      const h = ((base - 10) * c) / top;
      ctx.fillStyle = BLUE;
      ctx.fillRect(10 + i * bar + bar * 0.1, base - h, bar * 0.8, h);
    });
    ctx.fillStyle = FAINT;
    ctx.fillRect(10, base, width - 20, 1);
    label(ctx, "0", 10, height - 6);
    label(ctx, String(this.max), width - 10, height - 6, "right");
    label(ctx, "quantity per resource", width / 2, height - 6, "center");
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
    this.steps = sortedSteps(byStep(rows));
  }

  static accepts(rows: Row[]): boolean {
    return rows.length > 0 && "latitude" in rows[0] && "longitude" in rows[0];
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, step: number): void {
    const b = this.bounds;
    const span = Math.max(b.maxLat - b.minLat, b.maxLon - b.minLon, 1e-9);
    const scale = (Math.min(width, height) - 30) / span;
    const cx = width / 2;
    const cy = height / 2;
    const midLon = (b.minLon + b.maxLon) / 2;
    const midLat = (b.minLat + b.maxLat) / 2;
    const at = (p: { lat: number; lon: number }): [number, number] => [cx + (p.lon - midLon) * scale, cy - (p.lat - midLat) * scale];
    let colour = 0;
    for (const trail of this.trails.values()) {
      const shown = trail.filter((p) => p.step <= step);
      if (!shown.length) continue;
      ctx.strokeStyle = COLOURS[colour++ % COLOURS.length];
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      shown.forEach((p, i) => (i ? ctx.lineTo(...at(p)) : ctx.moveTo(...at(p))));
      ctx.stroke();
      ctx.fillStyle = FAINT;
      ctx.beginPath();
      ctx.arc(...at(shown[0]), 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.arc(...at(shown[shown.length - 1]), 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  caption(step: number): string {
    const first = [...this.trails.values()][0];
    if (!first) return "";
    const shown = first.filter((p) => p.step <= step);
    const last = shown[shown.length - 1] ?? first[0];
    const km = Math.hypot((last.lat - first[0].lat) * 111, (last.lon - first[0].lon) * 111 * Math.cos((last.lat * Math.PI) / 180));
    return `${km.toFixed(2)} km from the start`;
  }
}

/** Replays a recorded run on a canvas with play, pause and a step slider. */
export class ModelPlayer {
  private canvas: HTMLCanvasElement;
  private playButton: HTMLButtonElement;
  private scrub: HTMLInputElement;
  private stats: HTMLElement;
  private start: HTMLButtonElement | null;
  private scene: Scene | null = null;
  private index = 0;
  private playing = false;
  private timer: number | undefined;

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
    this.scene = null;
    if (this.kind === "grid" && GridScene.accepts(firstAgents)) this.scene = new GridScene(firstAgents);
    if (this.kind === "path" && PathScene.accepts(firstAgents)) this.scene = new PathScene(firstAgents);
    if (this.kind === "wealth" && firstResources.length) this.scene = new WealthScene(firstResources);
    if (this.kind === "villages" && recording.agents.size) this.scene = new VillageScene(recording);
    if (!this.scene || this.scene.steps.length === 0) return false;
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
    if (this.index >= scene.steps.length - 1) this.show(0);
    this.playing = true;
    this.playButton.textContent = "Pause";
    // The replay takes about eight seconds whatever the number of steps.
    const perSecond = Math.max(2, Math.min(45, scene.steps.length / 8));
    this.timer = window.setInterval(() => {
      if (this.index >= scene.steps.length - 1) {
        this.pause();
        this.playButton.textContent = "Replay";
        return;
      }
      this.show(this.index + 1);
    }, 1000 / perSecond);
  }

  private pause(): void {
    window.clearInterval(this.timer);
    this.playing = false;
    this.playButton.textContent = "Play";
  }

  /**
   * Draws one recorded step and updates the caption.
   * @param index Position of the step in the list of recorded steps.
   */
  private show(index: number): void {
    const scene = this.scene;
    if (!scene) return;
    this.index = index;
    this.scrub.value = String(index);
    const step = scene.steps[index];
    const ratio = window.devicePixelRatio || 1;
    const width = this.canvas.clientWidth;
    const height = Math.round(width * scene.aspect);
    this.canvas.style.height = `${height}px`;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    const ctx = this.canvas.getContext("2d")!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    scene.draw(ctx, width, height, step);
    this.stats.textContent = `step ${step} of ${scene.steps[scene.steps.length - 1]} · ${scene.caption(step)}`;
  }
}
