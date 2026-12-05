/**
 * card.js – Home Assistant-card `woning-3d-card`: toont het 3D-model (GLB uit de editor op genapp.nl/model)
 * als plattegrond met een knop per gekoppelde lamp. Gebouwd tot public/assets/woning-3d-card.js (`npm run build`).
 *
 * Gebruik in Home Assistant: kopieer het bestand en het GLB naar /config/www, voeg de card toe als resource
 * (type JavaScript-module, /local/woning-3d-card.js) en zet in een dashboard:
 *
 *   type: custom:woning-3d-card
 *   model: /local/woning.glb
 *
 * Opties: punt (grootte van de lampstippen in pixels), stijl (aquarel | gewoon), lijnkleur_dag, lijnkleur_nacht, maan_richting (graden), maan_sterkte, hoek (kanteling plattegrond),
 * modus (auto | dag | avond), schaduw (auto | true | false), verberg (namen van onderdelen die in
 * het bovenaanzicht verdwijnen, standaard ["dak", "plafond"]), hoogte (pixels of CSS-waarde), achtergrond (hex).
 *
 * De lampen en hun `entity_id` staan in het GLB (userData.entity_id). De card gebruikt het `hass`-object van
 * Home Assistant zelf: geen token, geen koppeling met genapp.nl.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Vorm van het lamp-icoon (Material Design Icons "lightbulb").
const LAMP_ICOON = 'M12,2A7,7 0 0,0 5,9C5,11.38 6.19,13.47 8,14.74V17A1,1 0 0,0 9,18H15A1,1 0 0,0 16,17V14.74C17.81,13.47 19,11.38 19,9A7,7 0 0,0 12,2M9,21A1,1 0 0,0 10,22H14A1,1 0 0,0 15,21V20H9V21Z';

//KLEINE VASTE WILLEKEURIGE REEKS (ZELFDE PATROON BIJ ELKE START)
const maak_rng = (zaad) => { let s = zaad >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

//GROENE AQUARELVLEKKEN ROND HET HUIS (CANVAS-TEXTURE OP EEN VLAK ONDER DE VLOER)
function maak_tuin() {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const ctx = c.getContext('2d'); const rnd = maak_rng(7);
    for (let i = 0; i < 160; i++) {
        const a = rnd() * 6.283; const r = 120 + rnd() * 330;
        const x = 512 + Math.cos(a) * r * (0.9 + rnd() * 0.2); const y = 512 + Math.sin(a) * r * (0.9 + rnd() * 0.2);
        const g = ctx.createRadialGradient(x, y, 0, x, y, 60 + rnd() * 90);
        const kleur = [`96,140,${70 + (rnd() * 40 | 0)}`, `70,120,${80 + (rnd() * 40 | 0)}`, `150,175,${90 + (rnd() * 30 | 0)}`][i % 3];
        g.addColorStop(0, `rgba(${kleur},0.14)`); g.addColorStop(1, `rgba(${kleur},0)`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 1024);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const vlak = new THREE.Mesh(new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    vlak.position.y = -0.04; vlak.renderOrder = -1;
    return vlak;
}

//SHADER DIE DE SCENE (KLEUR + DIEPTE) OMZET IN EEN HANDGETEKENDE AQUAREL: LIJNEN OP DIEPTESPRONGEN, PIGMENT, PAPIERKORREL
function maak_aquarel_materiaal(lijn_dag, lijn_nacht) {
    return new THREE.ShaderMaterial({
        uniforms: { tKleur: { value: null }, tDiepte: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uNacht: { value: 0 }, uLijnDag: { value: new THREE.Color(lijn_dag) }, uLijnNacht: { value: new THREE.Color(lijn_nacht) } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `
            uniform sampler2D tKleur; uniform sampler2D tDiepte; uniform vec2 uRes; uniform float uNear; uniform float uFar; uniform float uNacht; uniform vec3 uLijnDag; uniform vec3 uLijnNacht;
            varying vec2 vUv;
            float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float ruis(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
                return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
            float fbm(vec2 p) { return 0.5 * ruis(p) + 0.25 * ruis(p * 2.03) + 0.125 * ruis(p * 4.1) + 0.0625 * ruis(p * 8.3); }
            float lin(vec2 uv) { float d = texture2D(tDiepte, uv).x; return (uNear * uFar) / (uFar - d * (uFar - uNear)); }
            void main() {
                vec2 px = gl_FragCoord.xy;
                float schaal = uRes.y / 800.0;
                vec2 wiebel = (vec2(fbm(px / (28.0 * schaal)), fbm(px / (28.0 * schaal) + 17.3)) - 0.5) * 3.2 * schaal / uRes;
                vec2 uv = vUv + wiebel;
                vec2 o = vec2(2.2 * schaal) / uRes;
                float zc = lin(uv);
                float lap = abs(lin(uv + vec2(o.x, 0.0)) + lin(uv - vec2(o.x, 0.0)) - 2.0 * zc) + abs(lin(uv + vec2(0.0, o.y)) + lin(uv - vec2(0.0, o.y)) - 2.0 * zc);
                float rand = smoothstep(0.006, 0.02, lap / zc);
                rand *= 0.75 + 0.25 * ruis(px / (6.0 * schaal));
                vec3 c = texture2D(tKleur, uv).rgb;
                float lum = dot(c, vec3(0.299, 0.587, 0.114));
                c = mix(vec3(lum), c, 1.05);
                c = mix(c, floor(c * 8.0 + 0.5) / 8.0, 0.3);
                c *= 0.9 + 0.2 * fbm(px / (55.0 * schaal));
                c *= vec3(1.02, 1.0, 0.95);
                c *= 0.95 + 0.07 * ruis(px / (0.9 * schaal)) + 0.03 * ruis(px / (3.0 * schaal));
                vec3 lijn = mix(uLijnDag, uLijnNacht, uNacht);
                c = mix(c, lijn, clamp(rand, 0.0, 1.0) * 0.95);
                gl_FragColor = vec4(c, 1.0);
                #include <colorspace_fragment>
            }`,
        depthTest: false, depthWrite: false,
    });
}

//ONZICHTBAAR MAAR LICHT-TEGENHOUDEND (PLAFOND): MESHES TEKENEN NIETS, WERPEN WEL SCHADUW (userData.plafond uit de editor)
function pas_plafond_toe(wortel) {
    wortel.traverse((o) => {
        if (!o.userData.plafond) return;
        o.traverse((m) => {
            if (!m.isMesh) return;
            m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
            [].concat(m.material).forEach((mt) => { mt.colorWrite = false; mt.depthWrite = false; mt.shadowSide = THREE.DoubleSide; });
            m.castShadow = true;
        });
    });
}

const CSS = `
:host { display: block; }
ha-card { display: block; overflow: hidden; position: relative; }
.vak { position: relative; width: 100%; }
.canvas { position: absolute; inset: 0; }
.canvas canvas { display: block; width: 100%; height: 100%; }
.knoppen { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.lamp { position: absolute; width: 26px; height: 26px; margin: -13px 0 0 -13px; padding: 0; border: 0; background: none; cursor: pointer; pointer-events: auto;
  touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.lamp::before { content: ''; position: absolute; left: 50%; top: 50%; width: var(--punt, 11px); height: var(--punt, 11px); margin: calc(var(--punt, 11px) / -2) 0 0 calc(var(--punt, 11px) / -2);
  border-radius: 50%; background: #3a3f48; border: 1.5px solid rgba(255, 255, 255, .85); box-sizing: border-box; box-shadow: 0 0 3px rgba(0, 0, 0, .5); }
.lamp.aan::before { background: #ffd54a; border-color: #fff; box-shadow: 0 0 8px 2px rgba(255, 200, 80, .95); }
.lamp.onbekend { opacity: .45; }
.lamp.weg { display: none; }
.balk { position: absolute; right: 8px; bottom: 8px; display: flex; gap: 6px; }
.balk button { min-width: 36px; height: 32px; border: 0; border-radius: 16px; padding: 0 10px; background: rgba(40, 44, 52, .72); color: #fff; font: 600 13px sans-serif; cursor: pointer; }
.melding { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; padding: 16px; color: #888; font: 14px sans-serif; pointer-events: none; }
`;

class Woning3DCard extends HTMLElement {
    //MAKEN VAN DE CARD MET EEN SHADOW DOM (STIJL EN STRUCTUUR BLIJVEN BUITEN HOME ASSISTANT'S PAGINA)
    constructor() {
        super();
        this.attachShadow({ mode: 'open' });
        this._config = null;
        this._hass = null;
        this._lampen = [];
        this._actief = false;
        this._drie_d = false;
        this._modus_keuze = null; // handmatig gekozen dag/avond (overschrijft 'auto')
    }

    //ONTVANGEN VAN DE CONFIGURATIE UIT HET DASHBOARD (YAML)
    setConfig(config) {
        if (!config || !config.model) throw new Error('Zet bij "model" het pad naar het GLB-bestand, bijvoorbeeld /local/woning.glb');
        this._config = { modus: 'auto', schaduw: 'auto', stijl: 'aquarel', verberg: ['dak', 'plafond'], hoogte: 420, hoek: 12, punt: 11, lijnkleur_dag: '#1a2133', lijnkleur_nacht: '#6b7488', maan_richting: 220, maan_sterkte: 1, ...config };
        if (this.isConnected) this._start();
    }

    //ONTVANGEN VAN HET HASS-OBJECT (ELKE KEER ALS EEN STAND VERANDERT); WERKT LICHTEN EN KNOPPEN BIJ
    set hass(hass) {
        this._hass = hass;
        if (this._actief) this._ververs_standen();
    }

    //GROOTTE VOOR DE LAYOUT VAN HOME ASSISTANT (IN RIJEN VAN 50 PIXELS)
    getCardSize() { return 8; }

    //STANDAARDCONFIGURATIE VOOR DE KAARTKEUZE IN HOME ASSISTANT
    static getStubConfig() { return { model: '/local/woning.glb' }; }

    //AANGEROEPEN ALS DE CARD IN DE PAGINA KOMT; DE 3D-OMGEVING WORDT DAN OPGEBOUWD
    connectedCallback() { if (this._config) this._start(); }

    //AANGEROEPEN ALS DE CARD UIT DE PAGINA GAAT; ALLES WORDT OPGERUIMD (WEBGL-CONTEXTEN ZIJN SCHAARS)
    disconnectedCallback() { this._stop(); }

    // ---- Opbouw ----

    //OPBOUWEN VAN DE VAK-STRUCTUUR, DE 3D-OMGEVING EN HET LADEN VAN HET MODEL
    async _start() {
        this._stop();
        const cfg = this._config;
        const hoogte = typeof cfg.hoogte === 'number' ? cfg.hoogte + 'px' : String(cfg.hoogte);
        this.shadowRoot.innerHTML = `<style>${CSS}</style>
            <ha-card><div class="vak" style="height:${hoogte}; --punt:${Number(cfg.punt ?? 11)}px">
                <div class="canvas"></div><div class="knoppen"></div>
                <div class="melding">Model laden…</div>
                <div class="balk"><button data-actie="beeld" title="Wissel tussen plattegrond en 3D">3D</button><button data-actie="modus" title="Dag of avond">☾</button></div>
            </div></ha-card>`;
        this._el = {
            vak: this.shadowRoot.querySelector('.vak'), canvas: this.shadowRoot.querySelector('.canvas'),
            knoppen: this.shadowRoot.querySelector('.knoppen'), melding: this.shadowRoot.querySelector('.melding'),
        };
        this.shadowRoot.querySelector('.balk').addEventListener('click', (e) => {
            const actie = e.target.closest('button')?.dataset.actie;
            if (actie === 'beeld') this._zet_beeld(!this._drie_d);
            if (actie === 'modus') { this._modus_keuze = this._avond ? 'dag' : 'avond'; this._pas_modus_toe(); }
        });
        this._actief = true;

        // Touchscreens en smalle vensters: lichter renderen (geen schaduw, lagere resolutie).
        const mobiel = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 700;
        this._schaduw = cfg.schaduw === 'auto' ? !mobiel : !!cfg.schaduw;
        const renderer = new THREE.WebGLRenderer({ antialias: !mobiel, powerPreference: 'default' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobiel ? 1.5 : 2));
        renderer.shadowMap.enabled = this._schaduw;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this._el.canvas.appendChild(renderer.domElement);
        this._renderer = renderer;

        this._scene = new THREE.Scene();
        this._hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f98, 0.6);
        this._zon = new THREE.DirectionalLight(0xffffff, 2.2);
        this._zon.position.set(-7, 11, 8);
        this._zon.castShadow = this._schaduw;
        this._zon.shadow.mapSize.set(2048, 2048); this._zon.shadow.bias = -0.0005; this._zon.shadow.normalBias = 0.03;
        this._scene.add(this._hemi, this._zon, this._zon.target);
        this._maan = new THREE.DirectionalLight(0x8fa9ff, Number(cfg.maan_sterkte));
        this._maan.castShadow = this._schaduw;
        this._maan.shadow.mapSize.set(2048, 2048); this._maan.shadow.bias = -0.0005; this._maan.shadow.normalBias = 0.03;
        this._maan.visible = false;
        this._scene.add(this._maan, this._maan.target);
        this._aquarel = cfg.stijl !== 'gewoon';
        this._tuin = maak_tuin(); this._tuin.visible = this._aquarel;
        this._scene.add(this._tuin);
        if (this._aquarel) {
            this._aq_mat = maak_aquarel_materiaal(cfg.lijnkleur_dag, cfg.lijnkleur_nacht);
            this._aq_scene = new THREE.Scene();
            this._aq_scene.add(Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this._aq_mat), { frustumCulled: false }));
            this._aq_cam = new THREE.Camera();
            this._mobiel = mobiel;
        }
        this._cam_top = new THREE.PerspectiveCamera(30, 1, 0.1, 1000); // plattegrond: bijna van boven, licht gekanteld zodat muren en meubels diepte krijgen
        this._cam_3d = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
        this._orbit = new OrbitControls(this._cam_3d, renderer.domElement);
        this._orbit.enabled = false;
        this._orbit.addEventListener('change', () => this._vraag_teken());

        this._waarnemer = new ResizeObserver(() => this._pas_formaat_aan());
        this._waarnemer.observe(this._el.vak);
        this._zet_beeld(false);
        this._pas_modus_toe();
        await this._laad_model(cfg.model);
    }

    //OPRUIMEN VAN RENDERER, WAARNEMER EN GEPLANDE TEKENOPDRACHT
    _stop() {
        this._actief = false;
        if (this._raf) cancelAnimationFrame(this._raf);
        this._raf = 0;
        this._waarnemer?.disconnect();
        this._orbit?.dispose();
        this._rt?.dispose(); this._rt = null;
        if (this._renderer) { this._renderer.dispose(); this._renderer.forceContextLoss(); this._renderer.domElement.remove(); }
        this._renderer = null; this._scene = null; this._model = null; this._lampen = [];
    }

    //LADEN VAN HET GLB-BESTAND, LAMPEN EN SCHADUW INSTELLEN, ONDERDELEN VERBERGEN EN DE CAMERA OP HET MODEL RICHTEN
    async _laad_model(url) {
        try {
            const gltf = await new GLTFLoader().loadAsync(url);
            if (!this._actief) return;
            const bron = gltf.scene.getObjectByName('woning') ?? gltf.scene;
            const verberg = (this._config.verberg ?? []).map((v) => String(v).toLowerCase());
            bron.children.forEach((kind) => { if (verberg.some((v) => kind.name.toLowerCase().includes(v))) kind.visible = false; });
            bron.traverse((c) => { if (c.isMesh) { c.castShadow = this._schaduw; c.receiveShadow = this._schaduw; [].concat(c.material).forEach((m) => { if (m) m.shadowSide = THREE.DoubleSide; }); } });
            pas_plafond_toe(bron);
            this._scene.add(gltf.scene);
            this._model = bron;
            this._maak_lampen(gltf.scene);
            this._pas_cameras_aan();
            this._el.melding.remove();
            this._ververs_standen();
            this._vraag_teken();
        } catch (fout) {
            console.error('woning-3d-card:', fout);
            if (this._el?.melding) this._el.melding.textContent = 'Model laden mislukt: ' + (fout?.message ?? fout) + ' (' + url + ')';
        }
    }

    //MAKEN VAN KNOPPEN EN GLOW VOOR ELKE LAMP MET EEN ENTITY_ID; LAMPEN ZONDER KOPPELING BLIJVEN GEWOON AAN
    _maak_lampen(wortel) {
        const lampen = [];
        wortel.traverse((c) => { if (c.isLight) lampen.push(c); });
        this._lampen = lampen.filter((l) => l.userData.entity_id).map((l) => {
            const eid = String(l.userData.entity_id);
            const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow_textuur(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }));
            glow.scale.setScalar(0.6 + Math.sqrt(l.intensity) * 0.12);
            l.add(glow);
            this._stel_schaduw_in(l);
            const knop = document.createElement('button');
            knop.className = 'lamp onbekend';
            this._koppel_knop(knop, eid);
            this._el.knoppen.appendChild(knop);
            return { licht: l, eid, knop, glow, basis: l.intensity, kleur: l.color.clone(), wereld: l.getWorldPosition(new THREE.Vector3()) };
        });
        lampen.filter((l) => !l.userData.entity_id).forEach((l) => this._stel_schaduw_in(l));
        // Elke schaduwlamp kost een texture-plek in de shader; boven het maximum van de grafische kaart verdwijnt het hele beeld.
        // Houd daarom ruimte over voor materiaaltextures en laat de rest zonder schaduw.
        const ruimte = Math.max(0, this._renderer.capabilities.maxTextures - 6);
        lampen.filter((l) => l.castShadow).slice(ruimte).forEach((l) => { l.castShadow = false; });
    }

    //SCHADUW VAN EEN LAMP AAN OF UIT, MET INSTELLINGEN DIE SCHADUWSPIKKELS (ACNE) VOORKOMEN
    _stel_schaduw_in(l) {
        l.castShadow = this._schaduw && !!l.userData.schaduw;
        l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0005; l.shadow.normalBias = 0.03;
    }

    //KORT TIKKEN SCHAKELT DE LAMP, LANG INDRUKKEN (OF RECHTERMUISKNOP) OPENT HOME ASSISTANT'S EIGEN VENSTER MET DIMMER EN KLEUR
    _koppel_knop(knop, eid) {
        let timer = null; let lang = false;
        const meer_info = () => this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: eid } }));
        knop.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return; 
            lang = false; timer = setTimeout(() => { lang = true; meer_info(); }, 500); });
        const klaar = () => { clearTimeout(timer); };
        knop.addEventListener('pointerleave', klaar);
        knop.addEventListener('pointercancel', klaar);
        knop.addEventListener('pointerup', (e) => {
            if (e.button !== 0) return;
            clearTimeout(timer);
            if (!lang && this._hass) this._hass.callService('light', 'toggle', { entity_id: eid });
        });
        knop.addEventListener('contextmenu', (e) => { e.preventDefault(); clearTimeout(timer); meer_info(); });
    }

    // ---- Standen, modus en camera ----

    //LICHT, GLOW EN KNOP VAN ELKE LAMP BIJWERKEN NAAR DE STAND IN HOME ASSISTANT (AAN/UIT, HELDERHEID, KLEUR)
    _ververs_standen() {
        if (!this._hass) return;
        this._lampen.forEach((l) => {
            const st = this._hass.states[l.eid];
            const aan = st?.state === 'on';
            const helderheid = aan ? 1 : 0; // visueel altijd vol aan; de ingestelde dimstand van de echte lamp telt niet mee
            l.licht.intensity = l.basis * helderheid;
            const rgb = st?.attributes?.rgb_color;
            if (aan && Array.isArray(rgb)) l.licht.color.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace); else l.licht.color.copy(l.kleur);
            l.glow.material.color.copy(l.licht.color);
            l.glow.material.opacity = 0.75 * helderheid;
            l.knop.className = 'lamp ' + (aan ? 'aan' : (!st || st.state === 'unavailable' || st.state === 'unknown' ? 'onbekend' : ''));
            l.knop.title = (st?.attributes?.friendly_name ?? l.eid) + ': ' + (st?.state ?? 'niet gevonden');
        });
        this._pas_modus_toe();
        this._vraag_teken();
    }

    //DAG OF AVOND ZETTEN: 'auto' VOLGT DE ZON (sun.sun), TENZIJ DE GEBRUIKER HANDMATIG KIEST
    _pas_modus_toe() {
        if (!this._scene) return;
        const keuze = this._modus_keuze ?? this._config.modus;
        const zon = this._hass?.states?.['sun.sun']?.state;
        this._avond = keuze === 'avond' || (keuze === 'auto' && zon === 'below_horizon');
        this._hemi.intensity = this._avond ? 0.12 : 0.6;
        this._zon.visible = !this._avond;
        this._maan.visible = this._avond;
        if (this._tuin) this._tuin.material.opacity = this._avond ? 0.1 : 1;
        const papier = this._avond ? '#262431' : '#f4ecd8';
        const gewoon = this._avond ? '#14171d' : '#e9edf2';
        const achtergrond = this._config.achtergrond ?? (this._aquarel ? papier : gewoon);
        this._scene.background = new THREE.Color(achtergrond);
        const knop = this.shadowRoot.querySelector('[data-actie="modus"]');
        if (knop) knop.textContent = this._avond ? '☀' : '☾';
        this._vraag_teken();
    }

    //WISSELEN TUSSEN PLATTEGROND (VAN BOVEN, PAGINA BLIJFT SCROLLEN) EN 3D (DRAAIEN MET VINGER OF MUIS)
    _zet_beeld(drie_d) {
        this._drie_d = drie_d;
        this._orbit.enabled = drie_d;
        this._renderer.domElement.style.touchAction = drie_d ? 'none' : 'pan-y';
        const knop = this.shadowRoot.querySelector('[data-actie="beeld"]');
        if (knop) knop.textContent = drie_d ? '2D' : '3D';
        this._vraag_teken();
    }

    //CAMERA'S RICHTEN OP HET ZICHTBARE DEEL VAN HET MODEL (ZONDER VERBORGEN ONDERDELEN ZOALS HET DAK)
    _pas_cameras_aan() {
        if (!this._model) return;
        const box = new THREE.Box3();
        this._model.children.forEach((kind) => { if (kind.visible && !kind.isLight) box.expandByObject(kind); });
        if (box.isEmpty()) box.set(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 2, 3));
        const midden = box.getCenter(new THREE.Vector3());
        const maat = box.getSize(new THREE.Vector3());
        const b = this._el.vak.clientWidth || 1; const h = this._el.vak.clientHeight || 1;
        const aspect = b / h;
        // Plattegrond: noord boven (-Z), bijna van boven maar `hoek` graden gekanteld (standaard 20) voor diepte; het hele model past met een kleine marge.
        const hoek = THREE.MathUtils.degToRad(Number(this._config.hoek ?? 12));
        const tan = Math.tan(THREE.MathUtils.degToRad(this._cam_top.fov / 2));
        this._cam_top.aspect = aspect;
        const afst_nodig = Math.max((maat.z * Math.cos(hoek) + maat.y * Math.sin(hoek)) / 2 / tan, maat.x / 2 / tan / aspect) * 1.12;
        this._cam_top.up.set(0, 0, -1);
        this._cam_top.position.set(midden.x, midden.y + Math.cos(hoek) * (afst_nodig + maat.y / 2), midden.z + Math.sin(hoek) * (afst_nodig + maat.y / 2));
        this._cam_top.lookAt(midden);
        this._cam_top.updateProjectionMatrix();
        // Schaduwbereik van de zon op het model afstemmen.
        const r = maat.length() / 2 + 1;
        Object.assign(this._zon.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: r * 6 + 20 });
        this._zon.position.copy(midden).add(new THREE.Vector3(-0.5, 0.8, 0.6).normalize().multiplyScalar(r * 2 + 5));
        this._zon.target.position.copy(midden); this._zon.target.updateMatrixWorld();
        this._zon.shadow.camera.updateProjectionMatrix();
        const az = THREE.MathUtils.degToRad(Number(this._config.maan_richting)); const el = THREE.MathUtils.degToRad(38);
        Object.assign(this._maan.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: r * 6 + 20 });
        this._maan.position.copy(midden).add(new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).multiplyScalar(r * 2 + 5));
        this._maan.target.position.copy(midden); this._maan.target.updateMatrixWorld();
        this._maan.shadow.camera.updateProjectionMatrix();
        this._midden = midden;
        this._cam_3d.aspect = aspect;
        const afstand = Math.max(maat.length(), 2) * 1.2;
        this._cam_3d.position.copy(midden).add(new THREE.Vector3(0.7, 0.8, 0.9).normalize().multiplyScalar(afstand));
        this._cam_3d.updateProjectionMatrix();
        this._orbit.target.copy(midden);
        this._orbit.update();
    }

    //RENDERER EN CAMERA'S AANPASSEN AAN HET FORMAAT VAN DE CARD
    _pas_formaat_aan() {
        if (!this._renderer) return;
        const b = this._el.vak.clientWidth; const h = this._el.vak.clientHeight;
        if (!b || !h) return;
        this._renderer.setSize(b, h);
        this._pas_cameras_aan();
        this._vraag_teken();
    }

    //TEKENEN PLANNEN (HOOGUIT ÉÉN KEER PER BEELD, EN ALLEEN ALS ER IETS VERANDERD IS: SPAART ACCU OP TELEFOON EN TABLET)
    _vraag_teken() {
        if (this._raf || !this._renderer) return;
        this._raf = requestAnimationFrame(() => { this._raf = 0; this._teken(); });
    }

    //SCENE NAAR EEN TEXTURE (MET DIEPTE) TEKENEN EN DAARNA VIA DE AQUAREL-SHADER OP HET SCHERM ZETTEN
    _teken_aquarel(cam) {
        const r = this._renderer;
        const g = r.getDrawingBufferSize(new THREE.Vector2());
        if (!this._rt || this._rt.width !== g.x || this._rt.height !== g.y) {
            this._rt?.dispose();
            this._rt = new THREE.WebGLRenderTarget(Math.max(1, g.x), Math.max(1, g.y), { samples: this._mobiel ? 0 : 4, depthTexture: new THREE.DepthTexture(Math.max(1, g.x), Math.max(1, g.y)) });
            this._aq_mat.uniforms.uRes.value.set(g.x, g.y);
            this._aq_mat.uniforms.tKleur.value = this._rt.texture; this._aq_mat.uniforms.tDiepte.value = this._rt.depthTexture;
        }
        // Meer diepteprecisie: nabij- en ver-vlak passend bij de afstand tot het model.
        const doel = this._drie_d ? this._orbit.target : (this._midden ?? new THREE.Vector3());
        const af = cam.position.distanceTo(doel);
        const oud_near = cam.near; const oud_far = cam.far;
        cam.near = Math.max(0.1, af * 0.05); cam.far = af * 8 + 60; cam.updateProjectionMatrix();
        this._aq_mat.uniforms.uNear.value = cam.near; this._aq_mat.uniforms.uFar.value = cam.far;
        this._aq_mat.uniforms.uNacht.value = this._avond ? 1 : 0;
        r.setRenderTarget(this._rt); r.render(this._scene, cam); r.setRenderTarget(null);
        r.render(this._aq_scene, this._aq_cam);
        cam.near = oud_near; cam.far = oud_far; cam.updateProjectionMatrix();
    }

    //DAADWERKELIJK TEKENEN VAN DE SCENE EN DE KNOPPEN OP HUN SCHERMPOSITIE PLAATSEN
    _teken() {
        if (!this._renderer || !this._scene) return;
        const cam = this._drie_d ? this._cam_3d : this._cam_top;
        try {
            if (this._aquarel) this._teken_aquarel(cam); else this._renderer.render(this._scene, cam);
        } catch (fout) {
            console.error('woning-3d-card: tekenen mislukt', fout);
            if (!this._fout_getoond) { this._fout_getoond = true; this.shadowRoot.querySelector('.vak')?.insertAdjacentHTML('beforeend', `<div class="melding">Tekenen mislukt: ${String(fout?.message ?? fout).slice(0, 160)}</div>`); }
            return;
        }
        const b = this._el.vak.clientWidth; const h = this._el.vak.clientHeight;
        const v = new THREE.Vector3();
        this._lampen.forEach((l) => {
            v.copy(l.wereld).project(cam);
            const zichtbaar = v.z > -1 && v.z < 1;
            l.knop.classList.toggle('weg', !zichtbaar);
            l.knop.style.left = ((v.x * 0.5 + 0.5) * b) + 'px';
            l.knop.style.top = ((-v.y * 0.5 + 0.5) * h) + 'px';
        });
    }
}

//ZACHTE, RONDE GLOEDTEXTUUR VOOR HET GLOW-EFFECT (EENMAAL GEMAAKT, DAARNA HERGEBRUIKT)
let _gloed = null;
function glow_textuur() {
    if (_gloed) return _gloed;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.45)'); g.addColorStop(0.55, 'rgba(255,255,255,0.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    _gloed = new THREE.CanvasTexture(c);
    return _gloed;
}

if (!customElements.get('woning-3d-card')) customElements.define('woning-3d-card', Woning3DCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'woning-3d-card', name: 'Woning 3D', description: 'Plattegrond in 3D met bediening van je lampen (model uit genapp.nl/model).' });
