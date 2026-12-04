// EarthEngine: a thin, framework-free wrapper around a Cesium Viewer.
// The React UI calls these methods; nothing here touches React state.
import { readPrefs } from '@/lib/prefs/prefs';
import { google3dAllowed } from '@/lib/site/config';
import type * as CesiumNS from 'cesium';

type CesiumModule = typeof CesiumNS;
export type Basemap = 'satellite' | 'hybrid' | 'road';
export type Quality = 'auto' | 'high' | 'saver';
export type View = { lat: number; lon: number; height: number; heading: number; pitch: number };
export type Cursor = { lat: number; lon: number; elev: number | null } | null;
export type Target = { lat: number; lon: number; kind: 'city' | 'country' | 'place'; bbox?: [number, number, number, number]; label?: string };
export type GeoResult = { name: string; lat: number; lon: number; bbox?: [number, number, number, number] };

export type EngineEvents = {
  onView?: (v: View) => void;
  onCursor?: (c: Cursor) => void;
  /** area_m2 is only reported in area mode (closed polygon, ≥3 points) */
  onMeasure?: (meters: number, points: number, areaM2?: number) => void;
  onWarn?: (code: 'noToken' | 'ionError' | 'photoUnavailable' | 'geoDenied') => void;
  /** map click (not while measuring): coordinates and the picked object's id, if any */
  onClick?: (p: { lat: number; lon: number; id?: unknown }) => void;
};

const BUILDING_MAX_HEIGHT = 30_000;
const isSmall = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches;
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class EarthEngine {
  C!: CesiumModule;
  v!: CesiumNS.Viewer;
  private ev: EngineEvents;
  private extra: EngineEvents[] = [];
  private token?: string;
  private googleKey?: string;
  ionOk = false;
  private basemap: Basemap = 'hybrid';
  private quality: Quality = 'auto';
  private osm: CesiumNS.Cesium3DTileset | null = null;
  private google: CesiumNS.Cesium3DTileset | null = null;
  private buildingsOn = true;
  photoOn = false;
  private handler: CesiumNS.ScreenSpaceEventHandler | null = null;
  private measuring = false;
  private measurePts: CesiumNS.Cartesian3[] = [];
  private measureEntities: CesiumNS.Entity[] = [];
  private measureMode: 'distance' | 'area' = 'distance';
  private overlay: CesiumNS.ImageryLayer | null = null;
  private orbitStop: (() => void) | null = null;
  private cleanup: (() => void)[] = [];
  private lastCursor = 0;
  private googleGeocoder: CesiumNS.IonGeocoderService | null = null;
  /** 저사양·데이터 절약 모드 (표시 설정): 2D map, no terrain / 3D buildings / photorealistic tiles / atmosphere */
  lite = false;

  private constructor(ev: EngineEvents) {
    this.ev = ev;
  }

  static async create(
    el: HTMLElement,
    opts: { token?: string; googleKey?: string; basemap: Basemap; quality: Quality; view?: View | null } & EngineEvents,
  ) {
    const e = new EarthEngine(opts);
    await e.init(el, opts);
    return e;
  }

  private async init(el: HTMLElement, opts: { token?: string; googleKey?: string; basemap: Basemap; quality: Quality; view?: View | null }) {
    (window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = '/cesium/';
    const Cesium = await import('cesium');
    this.C = Cesium;
    this.token = opts.token && opts.token.length > 20 ? opts.token : undefined;
    this.googleKey = opts.googleKey || undefined;
    if (this.token) {
      Cesium.Ion.defaultAccessToken = this.token;
      this.ionOk = true;
    } else this.emit('onWarn', 'noToken');
    if (this.googleKey) Cesium.GoogleMaps.defaultApiKey = this.googleKey;

    const small = isSmall();
    this.lite = readPrefs().lowData;
    const lite = this.lite;
    const v = new Cesium.Viewer(el, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      baseLayer: false,
      terrain: this.token && !lite ? Cesium.Terrain.fromWorldTerrain({ requestVertexNormals: true, requestWaterMask: !small }) : undefined,
      requestRenderMode: true,
      maximumRenderTimeChange: Infinity,
      msaaSamples: small || lite ? 1 : 4,
      ...(lite ? { sceneMode: Cesium.SceneMode.SCENE2D, mapMode2D: Cesium.MapMode2D.INFINITE_SCROLL, skyBox: false as const, skyAtmosphere: false as const } : {}),
    });
    this.v = v;
    const scene = v.scene;
    // exposed for the low-data e2e check and for support: which scene mode actually started
    v.container.setAttribute('data-scene-mode', scene.mode === Cesium.SceneMode.SCENE2D ? '2d' : '3d');
    scene.globe.depthTestAgainstTerrain = !lite;
    scene.globe.showGroundAtmosphere = !lite;
    scene.postProcessStages.fxaa.enabled = !lite;
    if (lite) {
      scene.fog.enabled = false;
      if (scene.sun) scene.sun.show = false;
      if (scene.moon) scene.moon.show = false;
    }
    // WHITE AEGIS 3.0: light sky behind the globe (no dark star field); the atmosphere rim is kept
    scene.backgroundColor = Cesium.Color.fromCssColorString('#eef3fa');
    if (scene.skyBox) scene.skyBox.show = false;
    if (scene.skyAtmosphere) {
      scene.skyAtmosphere.hueShift = -0.02;
      scene.skyAtmosphere.saturationShift = 0.12;
      scene.skyAtmosphere.brightnessShift = 0.06;
    }
    // let users get down to street level (metres above ground) — Google Earth-like close-up
    scene.screenSpaceCameraController.minimumZoomDistance = 2;
    scene.screenSpaceCameraController.maximumZoomDistance = 45_000_000;
    scene.screenSpaceCameraController.enableCollisionDetection = true;
    v.clock.shouldAnimate = false;
    // Cesium's default double-click "track entity" behaviour is confusing on a map
    v.cesiumWidget.screenSpaceEventHandler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

    this.setQuality(lite ? 'saver' : opts.quality);
    await this.setBasemap(opts.basemap);

    if (opts.view) this.setView(opts.view, 0);
    else v.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(127.5, 28, 20_000_000) });

    // OSM 3D buildings (global, where OpenStreetMap has footprints)
    if (this.token && !lite) {
      Cesium.createOsmBuildingsAsync()
        .then((ts) => {
          if (v.isDestroyed()) return;
          ts.show = false;
          ts.maximumScreenSpaceError = this.tilesetSse();
          scene.primitives.add(ts);
          this.osm = ts;
          this.syncBuildings();
        })
        .catch(() => {});
    }

    // camera → UI
    v.camera.percentageChanged = 0.01;
    const onCam = () => {
      this.syncBuildings();
      this.emit('onView', this.getView());
    };
    this.cleanup.push(v.camera.changed.addEventListener(onCam));
    this.cleanup.push(v.camera.moveEnd.addEventListener(onCam));

    // cursor readout + measuring
    const h = new Cesium.ScreenSpaceEventHandler(scene.canvas);
    this.handler = h;
    h.setInputAction((m: CesiumNS.ScreenSpaceEventHandler.MotionEvent) => {
      const now = performance.now();
      if (now - this.lastCursor < 80) return;
      this.lastCursor = now;
      const c = this.pickCarto(m.endPosition);
      this.emit('onCursor', c ? { lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude), elev: Number.isFinite(c.height) ? c.height : null } : null);
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    h.setInputAction((c: CesiumNS.ScreenSpaceEventHandler.PositionedEvent) => {
      if (!this.measuring) {
        if (!this.ev.onClick && !this.extra.some((x) => x.onClick)) return;
        const picked = scene.pick(c.position) as { id?: unknown } | undefined;
        const cc = this.pickCarto(c.position);
        if (cc) this.emit('onClick', { lat: Cesium.Math.toDegrees(cc.latitude), lon: Cesium.Math.toDegrees(cc.longitude), id: picked?.id });
        return;
      }
      const p = this.pickCartesian(c.position);
      if (!p) return;
      this.measurePts.push(p);
      this.drawMeasure();
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  }

  destroy() {
    this.stopOrbit();
    this.cleanup.forEach((f) => f());
    this.handler?.destroy();
    if (this.v && !this.v.isDestroyed()) this.v.destroy();
  }

  /* ---------------- imagery, 3D, quality ---------------- */
  async setBasemap(b: Basemap) {
    const { C, v } = this;
    this.basemap = b;
    const fallback = () => C.ImageryLayer.fromProviderAsync(C.TileMapServiceImageryProvider.fromUrl(C.buildModuleUrl('Assets/Textures/NaturalEarthII')));
    let layer: CesiumNS.ImageryLayer;
    if (this.ionOk) {
      const style = b === 'satellite' ? C.IonWorldImageryStyle.AERIAL : b === 'road' ? C.IonWorldImageryStyle.ROAD : C.IonWorldImageryStyle.AERIAL_WITH_LABELS;
      layer = C.ImageryLayer.fromProviderAsync(C.createWorldImageryAsync({ style }));
      layer.errorEvent.addEventListener(() => {
        if (v.isDestroyed() || !this.ionOk) return;
        this.ionOk = false;
        v.imageryLayers.removeAll();
        v.imageryLayers.add(fallback());
        v.scene.setTerrain(new C.Terrain(Promise.resolve(new C.EllipsoidTerrainProvider())));
        this.emit('onWarn', 'ionError');
      });
    } else layer = fallback();
    v.imageryLayers.removeAll();
    v.imageryLayers.add(layer);
    v.scene.requestRender();
  }

  setQuality(q: Quality) {
    const { v } = this;
    if (this.lite) q = 'saver';
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    const small = isSmall();
    // useBrowserRecommendedResolution=false renders at the full device pixel ratio (sharp text & edges)
    v.useBrowserRecommendedResolution = false;
    const cap = q === 'high' ? Math.min(dpr, 2) : q === 'saver' ? 1 : Math.min(dpr, small ? 1.5 : 2);
    v.resolutionScale = cap / dpr;
    // lower screen-space error = more detailed tiles = sharper imagery when zoomed in
    v.scene.globe.maximumScreenSpaceError = q === 'high' ? 1.25 : q === 'saver' ? 4 : small ? 2.5 : 1.75;
    v.scene.globe.tileCacheSize = q === 'saver' ? 100 : q === 'high' ? 1000 : 400;
    v.scene.globe.preloadSiblings = q !== 'saver';
    v.scene.msaaSamples = q === 'saver' || small ? 1 : 4;
    const sse = this.tilesetSse();
    if (this.osm) this.osm.maximumScreenSpaceError = sse;
    if (this.google) this.google.maximumScreenSpaceError = sse;
    v.scene.requestRender();
  }
  private tilesetSse() {
    return this.quality === 'high' ? 6 : this.quality === 'saver' ? 32 : isSmall() ? 20 : 12;
  }

  get osmTileset() {
    return this.osm;
  }
  get googleTileset() {
    return this.google;
  }
  setEvents(ev: EngineEvents) {
    Object.assign(this.ev, ev);
  }
  /** Additional subscribers (modules sharing one viewer). Returns an unsubscribe function. */
  addListener(ev: EngineEvents): () => void {
    this.extra.push(ev);
    return () => {
      this.extra = this.extra.filter((x) => x !== ev);
    };
  }
  private emit<K extends keyof EngineEvents>(k: K, ...args: Parameters<NonNullable<EngineEvents[K]>>) {
    const call = (h: EngineEvents) => (h[k] as ((...a: unknown[]) => void) | undefined)?.(...args);
    call(this.ev);
    for (const h of this.extra) call(h);
  }

  /** Data attribution of what is currently drawn (imagery, terrain, 3D tiles) as plain text. */
  attributions(): string[] {
    const out = new Set<string>();
    const strip = (h?: string) => (h ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    const v = this.v;
    for (let i = 0; i < v.imageryLayers.length; i++) {
      const l = v.imageryLayers.get(i);
      if (!l.show) continue;
      const cr = strip((l.imageryProvider as unknown as { credit?: { html?: string } }).credit?.html);
      if (cr) out.add(cr);
    }
    if (this.token) out.add('Cesium ion · Cesium World Terrain');
    if (this.osm?.show) out.add('Cesium OSM Buildings · © OpenStreetMap contributors');
    if (this.google?.show) out.add('Google Photorealistic 3D Tiles · © Google');
    if (!out.size) out.add('CesiumJS 기본 지구 이미지');
    return [...out];
  }

  /** What the report should say about the 3D scene. */
  sceneInfo() {
    return {
      basemap: this.photoOn ? 'Google Photorealistic 3D Tiles' : this.basemap,
      terrain: this.token ? 'Cesium World Terrain (Cesium ion)' : '지형 없음 (타원체)',
      buildings: this.google?.show ? 'Google Photorealistic 3D Tiles' : this.osm?.show ? 'Cesium OSM Buildings (© OpenStreetMap)' : '표시 안 함 (고도가 높거나 꺼짐)',
    };
  }

  /**
   * Snapshot of the current view for reports: waits (≤ 6 s) for visible tiles, renders one frame and copies the WebGL
   * canvas in the same task (no preserveDrawingBuffer needed). Throws if a non-CORS tile tainted the canvas.
   * `target` is projected to pixel coordinates of the returned canvas (null when off-screen).
   */
  async capture(o: { maxWidth?: number; target?: { lat: number; lon: number; height?: number } } = {}) {
    const { C, v } = this;
    const t0 = performance.now();
    while (!v.scene.globe.tilesLoaded && performance.now() - t0 < 6000) await new Promise((r) => setTimeout(r, 200));
    v.render();
    const src = v.scene.canvas;
    const s = Math.min(1, (o.maxWidth ?? 2000) / src.width);
    const out = document.createElement('canvas');
    out.width = Math.round(src.width * s);
    out.height = Math.round(src.height * s);
    out.getContext('2d')!.drawImage(src, 0, 0, out.width, out.height);
    let target: { x: number; y: number } | null = null;
    if (o.target) {
      const w = C.SceneTransforms.worldToWindowCoordinates(v.scene, C.Cartesian3.fromDegrees(o.target.lon, o.target.lat, o.target.height ?? 0));
      if (w) {
        const k = (src.width / Math.max(1, src.clientWidth)) * s;
        const x = w.x * k, y = w.y * k;
        if (x >= 0 && y >= 0 && x <= out.width && y <= out.height) target = { x, y };
      }
    }
    const c = v.camera.positionCartographic;
    return {
      canvas: out, target,
      camera: { lat: C.Math.toDegrees(c.latitude), lon: C.Math.toDegrees(c.longitude), height_m: c.height, heading: C.Math.toDegrees(v.camera.heading), pitch: C.Math.toDegrees(v.camera.pitch) },
      attribution: this.attributions(), ...this.sceneInfo(),
    };
  }

  setBuildings(on: boolean) {
    this.buildingsOn = on;
    this.syncBuildings();
  }
  private syncBuildings() {
    if (!this.osm || this.v.isDestroyed()) return;
    const want = this.buildingsOn && !this.photoOn && this.v.camera.positionCartographic.height < BUILDING_MAX_HEIGHT;
    if (this.osm.show !== want) {
      this.osm.show = want;
      this.v.scene.requestRender();
    }
  }

  /** Google Photorealistic 3D Tiles — the same 3D city/landscape data shown in Google Earth. */
  async setPhoto(on: boolean): Promise<boolean> {
    const { C, v } = this;
    if (!on) {
      if (this.google) this.google.show = false;
      v.scene.globe.show = true;
      this.photoOn = false;
      this.syncBuildings();
      v.scene.requestRender();
      return true;
    }
    // ZERO COST MODE: Google Photorealistic 3D Tiles are billed per request (directly or through ion) — blocked
    // unless an admin turned paid APIs and Google 3D on (aegis-config.js policy). See docs/ZERO-COST-OPERATIONS.md.
    if (this.lite || !google3dAllowed() || (!this.ionOk && !this.googleKey)) {
      this.emit('onWarn', 'photoUnavailable');
      return false;
    }
    try {
      if (!this.google) {
        const ts = await C.createGooglePhotorealistic3DTileset(
          { key: this.googleKey, onlyUsingWithGoogleGeocoder: true },
          { maximumScreenSpaceError: this.tilesetSse(), showCreditsOnScreen: true },
        );
        v.scene.primitives.add(ts);
        this.google = ts;
      }
      this.google.show = true;
      v.scene.globe.show = false; // the tiles carry their own terrain + imagery
      this.photoOn = true;
      this.syncBuildings();
      v.scene.requestRender();
      return true;
    } catch {
      this.emit('onWarn', 'photoUnavailable');
      return false;
    }
  }

  /** Real sun position for the chosen time (day/night shading, like Google Earth's sun tool). */
  setLighting(on: boolean, date: Date) {
    const { C, v } = this;
    v.scene.globe.enableLighting = on;
    v.clock.currentTime = C.JulianDate.fromDate(on ? date : new Date());
    if (v.scene.skyAtmosphere) v.scene.skyAtmosphere.show = true;
    v.scene.requestRender();
  }

  /* ---------------- camera ---------------- */
  getView(): View {
    const { C, v } = this;
    const c = v.camera.positionCartographic;
    return {
      lat: C.Math.toDegrees(c.latitude),
      lon: C.Math.toDegrees(c.longitude),
      height: c.height,
      heading: C.Math.toDegrees(v.camera.heading),
      pitch: C.Math.toDegrees(v.camera.pitch),
    };
  }

  setView(view: View, duration = 2) {
    const { C, v } = this;
    v.camera.flyTo({
      destination: C.Cartesian3.fromDegrees(view.lon, view.lat, view.height),
      orientation: { heading: C.Math.toRadians(view.heading), pitch: C.Math.toRadians(view.pitch), roll: 0 },
      duration: reducedMotion() ? 0 : duration,
      easingFunction: C.EasingFunction.QUADRATIC_IN_OUT,
    });
  }

  private async groundHeight(lat: number, lon: number): Promise<number> {
    const { C, v } = this;
    const carto = [C.Cartographic.fromDegrees(lon, lat)];
    const timeout = <T,>(p: Promise<T>) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), 2500))]);
    try {
      if (this.photoOn) {
        const s = await timeout(v.scene.sampleHeightMostDetailed(carto));
        const h0 = s?.[0]?.height;
        if (h0 !== undefined && Number.isFinite(h0)) return h0;
      }
      if (this.ionOk) {
        const s = await timeout(C.sampleTerrainMostDetailed(v.terrainProvider, carto));
        if (s && Number.isFinite(s[0]?.height)) return s[0].height;
      }
    } catch {
      /* sea level */
    }
    return 0;
  }

  /** Smooth Google Earth-style flight: arc up, rotate the globe, then descend to an oblique close-up. */
  async flyTo(t: Target, opts: { range?: number; pitch?: number; heading?: number } = {}): Promise<void> {
    const { C, v } = this;
    this.stopOrbit();
    v.entities.removeById('target');
    v.entities.add({
      id: 'target',
      position: C.Cartesian3.fromDegrees(t.lon, t.lat),
      point: {
        pixelSize: 11,
        color: C.Color.fromCssColorString('#ff5a5f'),
        outlineColor: C.Color.WHITE,
        outlineWidth: 2,
        heightReference: C.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: t.label
        ? {
            text: t.label,
            font: '600 15px sans-serif',
            fillColor: C.Color.WHITE,
            outlineColor: C.Color.BLACK,
            outlineWidth: 3,
            style: C.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new C.Cartesian2(0, -28),
            heightReference: C.HeightReference.CLAMP_TO_GROUND,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          }
        : undefined,
    });
    const from = v.camera.positionCartographic;
    const dist = C.Cartesian3.distance(C.Cartesian3.fromRadians(from.longitude, from.latitude, 0), C.Cartesian3.fromDegrees(t.lon, t.lat, 0));
    const duration = reducedMotion() ? 0 : Math.min(6, 2.4 + dist / 3_500_000);
    const maximumHeight = dist > 1_500_000 ? Math.min(14_000_000, dist * 0.9) : undefined;
    const easingFunction = C.EasingFunction.QUADRATIC_IN_OUT;

    const span = t.bbox ? Math.max(t.bbox[1] - t.bbox[0], (t.bbox[3] - t.bbox[2]) * Math.cos((t.lat * Math.PI) / 180)) : 0;
    if ((t.kind === 'country' || span > 1.5) && t.bbox && !opts.range) {
      const [s, n, w, e] = t.bbox;
      await new Promise<void>((res) => v.camera.flyTo({ destination: C.Rectangle.fromDegrees(w, s, e, n), duration, maximumHeight, easingFunction, complete: res, cancel: res }));
      return;
    }
    const ground = await this.groundHeight(t.lat, t.lon);
    // close-up range: buildings/landmarks ~700 m, neighbourhoods by bbox, cities ~9 km
    let range = opts.range ?? (t.kind === 'place' ? 700 : 9000);
    if (!opts.range && t.bbox && span > 0) range = Math.max(t.kind === 'place' ? 400 : 2500, Math.min(80_000, span * 111_000 * 1.25));
    await new Promise<void>((res) =>
      v.camera.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(t.lon, t.lat, ground), 50), {
        offset: new C.HeadingPitchRange(C.Math.toRadians(opts.heading ?? 0), C.Math.toRadians(opts.pitch ?? -35), range),
        duration,
        maximumHeight,
        easingFunction,
        complete: res,
        cancel: res,
      }),
    );
  }

  home() {
    this.stopOrbit();
    this.v.entities.removeById('target');
    this.setView({ lat: 28, lon: 127.5, height: 20_000_000, heading: 0, pitch: -90 }, 2.5);
  }

  zoom(factor: number) {
    const { v } = this;
    const h = Math.max(5, v.camera.positionCartographic.height);
    if (factor > 0) v.camera.zoomIn(h * factor);
    else v.camera.zoomOut(h * -factor);
    v.scene.requestRender();
  }

  private centerPoint(): CesiumNS.Cartesian3 | undefined {
    const { C, v } = this;
    const c = new C.Cartesian2(v.scene.canvas.clientWidth / 2, v.scene.canvas.clientHeight / 2);
    return this.pickCartesian(c);
  }

  /** Re-orient around the screen centre (north-up, tilt). */
  private reorient(heading: number, pitch: number) {
    const { C, v } = this;
    const center = this.centerPoint();
    if (!center) {
      const view = this.getView();
      this.setView({ ...view, heading, pitch }, 0.8);
      return;
    }
    const range = C.Cartesian3.distance(v.camera.positionWC, center);
    v.camera.flyToBoundingSphere(new C.BoundingSphere(center, 1), {
      offset: new C.HeadingPitchRange(C.Math.toRadians(heading), C.Math.toRadians(pitch), range),
      duration: reducedMotion() ? 0 : 0.9,
    });
  }
  northUp() {
    this.reorient(0, this.getView().pitch);
  }
  toggleTilt(): boolean {
    const view = this.getView();
    const toTop = view.pitch < -75 ? false : true;
    this.reorient(view.heading, toTop ? -89.9 : -40);
    return !toTop;
  }

  /** 360° orbit around the point in the middle of the screen. */
  startOrbit() {
    const { C, v } = this;
    this.stopOrbit();
    const center = this.centerPoint();
    if (!center) return false;
    const range = C.Cartesian3.distance(v.camera.positionWC, center);
    let heading = v.camera.heading;
    const pitch = Math.min(v.camera.pitch, C.Math.toRadians(-20));
    let last = performance.now();
    let raf = 0;
    const step = (now: number) => {
      heading += ((now - last) / 1000) * C.Math.toRadians(6);
      last = now;
      v.camera.lookAt(center, new C.HeadingPitchRange(heading, pitch, range));
      v.scene.requestRender();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const stopOnInput = () => this.stopOrbit();
    v.scene.canvas.addEventListener('pointerdown', stopOnInput, { once: true });
    v.scene.canvas.addEventListener('wheel', stopOnInput, { once: true });
    this.orbitStop = () => {
      cancelAnimationFrame(raf);
      v.scene.canvas.removeEventListener('pointerdown', stopOnInput);
      v.scene.canvas.removeEventListener('wheel', stopOnInput);
      if (!v.isDestroyed()) v.camera.lookAtTransform(C.Matrix4.IDENTITY);
    };
    return true;
  }
  stopOrbit() {
    this.orbitStop?.();
    this.orbitStop = null;
  }
  get orbiting() {
    return !!this.orbitStop;
  }

  /* ---------------- picking ---------------- */
  private pickCartesian(pos: CesiumNS.Cartesian2): CesiumNS.Cartesian3 | undefined {
    const { v } = this;
    const scene = v.scene;
    if (scene.pickPositionSupported) {
      const p = scene.pickPosition(pos);
      if (p) return p;
    }
    const ray = v.camera.getPickRay(pos);
    if (!ray) return undefined;
    return scene.globe.pick(ray, scene) ?? v.camera.pickEllipsoid(pos) ?? undefined;
  }
  private pickCarto(pos: CesiumNS.Cartesian2) {
    const p = this.pickCartesian(pos);
    return p ? this.C.Cartographic.fromCartesian(p) : undefined;
  }
  centerLatLon(): { lat: number; lon: number } | null {
    const p = this.centerPoint();
    if (!p) {
      const v = this.getView();
      return { lat: v.lat, lon: v.lon };
    }
    const c = this.C.Cartographic.fromCartesian(p);
    return { lat: this.C.Math.toDegrees(c.latitude), lon: this.C.Math.toDegrees(c.longitude) };
  }

  /* ---------------- measuring ---------------- */
  setMeasuring(on: boolean) {
    this.measuring = on;
    if (!on) this.clearMeasure();
    this.v.scene.canvas.style.cursor = on ? 'crosshair' : '';
  }
  clearMeasure() {
    this.measurePts = [];
    this.measureEntities.forEach((e) => this.v.entities.remove(e));
    this.measureEntities = [];
    this.emit('onMeasure', 0, 0);
    this.v.scene.requestRender();
  }
  private drawMeasure() {
    const { C, v } = this;
    this.measureEntities.forEach((e) => v.entities.remove(e));
    this.measureEntities = [];
    let total = 0;
    for (let i = 1; i < this.measurePts.length; i++) {
      const a = C.Cartographic.fromCartesian(this.measurePts[i - 1]);
      const b = C.Cartographic.fromCartesian(this.measurePts[i]);
      total += new C.EllipsoidGeodesic(a, b).surfaceDistance;
    }
    this.measurePts.forEach((p) =>
      this.measureEntities.push(
        v.entities.add({ position: p, point: { pixelSize: 8, color: C.Color.YELLOW, outlineColor: C.Color.BLACK, outlineWidth: 1, disableDepthTestDistance: Number.POSITIVE_INFINITY } }),
      ),
    );
    if (this.measurePts.length > 1) {
      this.measureEntities.push(
        v.entities.add({
          polyline: { positions: this.measurePts.slice(), width: 3, material: C.Color.YELLOW, clampToGround: !this.photoOn, arcType: C.ArcType.GEODESIC },
        }),
      );
      const lastPt = this.measurePts[this.measurePts.length - 1];
      this.measureEntities.push(
        v.entities.add({
          position: lastPt,
          label: {
            text: total >= 1000 ? `${(total / 1000).toFixed(2)} km` : `${total.toFixed(0)} m`,
            font: '600 14px sans-serif',
            fillColor: C.Color.YELLOW,
            outlineColor: C.Color.BLACK,
            outlineWidth: 3,
            style: C.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new C.Cartesian2(0, -20),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        }),
      );
    }
    let area: number | undefined;
    if (this.measureMode === 'area' && this.measurePts.length >= 3) {
      const ll = this.measurePts.map((p) => C.Cartographic.fromCartesian(p));
      area = sphericalPolygonArea(ll.map((c) => [c.latitude, c.longitude] as [number, number]));
      this.measureEntities.push(
        v.entities.add({
          polygon: { hierarchy: new C.PolygonHierarchy(this.measurePts.slice()), material: C.Color.YELLOW.withAlpha(0.18), outline: false, classificationType: C.ClassificationType.BOTH },
        }),
      );
    }
    this.emit('onMeasure', total, this.measurePts.length, area);
    v.scene.requestRender();
  }

  /** distance (polyline) or area (polygon) measuring */
  setMeasureMode(mode: 'distance' | 'area') {
    this.measureMode = mode;
    if (this.measurePts.length) this.drawMeasure();
  }

  /**
   * Extra imagery on top of the basemap. 'night' = city lights (Cesium ion Earth at Night when available,
   * NASA GIBS VIIRS Black Marble otherwise); 'gibs' = NASA GIBS MODIS true colour for a given UTC date (YYYY-MM-DD).
   */
  setOverlay(kind: 'none' | 'night' | 'gibs', date?: string) {
    const { C, v } = this;
    if (this.overlay) {
      v.imageryLayers.remove(this.overlay, true);
      this.overlay = null;
    }
    if (kind === 'none') return void v.scene.requestRender();
    let layer: CesiumNS.ImageryLayer;
    if (kind === 'night' && this.ionOk) {
      layer = C.ImageryLayer.fromProviderAsync(C.IonImageryProvider.fromAssetId(3812));
    } else if (kind === 'night') {
      layer = new C.ImageryLayer(
        new C.UrlTemplateImageryProvider({
          url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png',
          maximumLevel: 8,
          credit: 'NASA GIBS / VIIRS Black Marble',
        }),
      );
    } else {
      const d = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
      layer = new C.ImageryLayer(
        new C.UrlTemplateImageryProvider({
          url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${d}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
          maximumLevel: 9,
          credit: `NASA GIBS / MODIS Terra ${d}`,
        }),
      );
    }
    this.overlay = layer;
    v.imageryLayers.add(layer);
    v.scene.requestRender();
  }

  /* ---------------- extras ---------------- */
  screenshot(): Promise<string> {
    const { v } = this;
    return new Promise((resolve) => {
      const remove = v.scene.postRender.addEventListener(() => {
        remove();
        resolve(v.scene.canvas.toDataURL('image/jpeg', 0.92));
      });
      v.scene.requestRender();
    });
  }

  myLocation(): Promise<{ lat: number; lon: number } | null> {
    return new Promise((resolve) => {
      if (!('geolocation' in navigator)) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        async (p) => {
          const t = { lat: p.coords.latitude, lon: p.coords.longitude };
          await this.flyTo({ ...t, kind: 'place' }, { range: 1500, pitch: -45 });
          resolve(t);
        },
        () => {
          this.emit('onWarn', 'geoDenied');
          resolve(null);
        },
        { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
      );
    });
  }

  /** Google geocoder through Cesium ion — required while Google Photorealistic 3D Tiles are shown. */
  async googleGeocode(query: string): Promise<GeoResult[]> {
    const { C, v } = this;
    if (!this.googleGeocoder) this.googleGeocoder = new C.IonGeocoderService({ scene: v.scene, geocodeProviderType: C.IonGeocodeProviderType.GOOGLE });
    const res = await this.googleGeocoder.geocode(query);
    return res.slice(0, 8).map((r) => {
      if (r.destination instanceof C.Rectangle) {
        const rc = r.destination;
        const center = C.Rectangle.center(rc);
        return {
          name: r.displayName,
          lat: C.Math.toDegrees(center.latitude),
          lon: C.Math.toDegrees(center.longitude),
          bbox: [C.Math.toDegrees(rc.south), C.Math.toDegrees(rc.north), C.Math.toDegrees(rc.west), C.Math.toDegrees(rc.east)] as [number, number, number, number],
        };
      }
      const c = C.Cartographic.fromCartesian(r.destination);
      return { name: r.displayName, lat: C.Math.toDegrees(c.latitude), lon: C.Math.toDegrees(c.longitude) };
    });
  }
}

/* ---------------- share links: #@lat,lon,{h}a,{heading}h,{pitch}t (same idea as earth.google.com URLs) ---------------- */
export function viewToHash(v: View) {
  return `#@${v.lat.toFixed(6)},${v.lon.toFixed(6)},${Math.round(v.height)}a,${Math.round(((v.heading % 360) + 360) % 360)}h,${Math.round(v.pitch)}t`;
}
export function hashToView(hash: string): View | null {
  const m = hash.match(/^#@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?)a(?:,(-?\d+(?:\.\d+)?)h)?(?:,(-?\d+(?:\.\d+)?)t)?/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  const height = Number(m[3]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || !(height > 0) || height > 50_000_000) return null;
  return { lat, lon, height, heading: Number(m[4] ?? 0), pitch: Math.max(-90, Math.min(0, Number(m[5] ?? -90))) };
}

/** Area of a spherical polygon (radians) on the WGS84 mean sphere, m². */
export function sphericalPolygonArea(pts: [number, number][]): number {
  const R = 6371008.8;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [la1, lo1] = pts[i];
    const [la2, lo2] = pts[(i + 1) % pts.length];
    sum += (lo2 - lo1) * (2 + Math.sin(la1) + Math.sin(la2));
  }
  return Math.abs((sum * R * R) / 2);
}
