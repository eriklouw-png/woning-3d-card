# Woning 3D Card

Home Assistant-card die een 3D-model van je woning toont als plattegrond, met een knop op elke lamp. Tikken schakelt de lamp, lang indrukken opent het detailvenster met dimmer en kleur. Het licht in het model volgt de echte stand, helderheid en kleur, met een dag- en avondstand.

De card draait in Home Assistant zelf en gebruikt het eigen `hass`-object: geen token en geen externe verbinding. Het model maak je met de 3D-editor op genapp.nl/model; elke lamp krijgt daar een `entity_id` en dat zit in het GLB-bestand.

## Installeren met HACS

1. HACS → ⋮ → **Custom repositories** (of *Add from link*): `https://github.com/eriklouw-png/woning-3d-card`, type **Dashboard**.
2. Installeer **Woning 3D Card**. HACS voegt de resource zelf toe; herlaad daarna de browser (Ctrl+F5).
3. Zet je model in `/config/www/woning.glb` (export uit de editor, nadat elke lamp een Home Assistant-lamp heeft).
4. Voeg een card toe (Handmatig):

```yaml
type: custom:woning-3d-card
model: /local/woning.glb?v=1
```

Handmatig installeren kan ook: kopieer `dist/woning-3d-card.js` naar `/config/www/` en voeg `/local/woning-3d-card.js` toe als resource (type *JavaScript-module*).

## Opties

| Optie | Standaard | Betekenis |
|---|---|---|
| `model` | verplicht | Pad naar het GLB, bijv. `/local/woning.glb`. Zet `?v=2` erachter na een nieuw model. |
| `modus` | `auto` | `auto` volgt `sun.sun` (avond als de zon onder is), of `dag` / `avond`. De knop in de card overschrijft dit tijdelijk. |
| `schaduw` | `auto` | `auto` = alleen op apparaten met muis/groot scherm; `true` / `false` forceert. Schaduw is zwaar op telefoons. |
| `stijl` | `aquarel` | `aquarel` = dezelfde tekenstijl als in de editor (lijnen, papier, tuin, maanlicht), `gewoon` = gewone 3D-weergave (lichter voor oude apparaten). |
| `lijnkleur_dag` / `lijnkleur_nacht` | `#1a2133` / `#6b7488` | Kleur van de contourlijnen (alleen bij aquarel). |
| `maan_richting` / `maan_sterkte` | `220` / `1` | Richting (graden) en sterkte van het maanlicht 's avonds; komt alleen via ramen en openingen binnen. |
| `punt` | `11` | Grootte van de lampstippen in pixels. Het aanraakvlak blijft groter (26 px), dus bedienen blijft makkelijk. |
| `hoek` | `12` | Kanteling van de plattegrond in graden vanaf recht van boven. `0` = precies van boven (plat), `35` = meer schuin met zichtbare muren. |
| `verberg` | `["dak", "plafond"]` | Onderdelen waarvan de naam dit bevat, verdwijnen (anders zie je alleen het dak). Leeg = niets verbergen. |
| `hoogte` | `420` | Hoogte in pixels, of een CSS-waarde zoals `60vh`. |
| `achtergrond` | dag `#e9edf2`, avond `#14171d` | Achtergrondkleur (hex). |

## Bediening

- Tik op een lamp: aan/uit (`light.toggle`). Lang indrukken of rechtsklik: Home Assistant's eigen venster met dimmer en kleur.
- **3D/2D**: wissel tussen plattegrond (de pagina blijft scrollen) en 3D (draaien met vinger of muis).
- **☾/☀**: dag of avond.
- Een niet-bereikbare lamp is gedimd.

De card tekent alleen als er iets verandert en zet schaduw standaard uit op touchscreens, zodat hij ook op telefoon en tablet kan draaien. Veel lampen met schaduw tegelijk zijn zwaar voor oudere toestellen.

## Bouwen

```bash
npm install
npm run build   # schrijft dist/woning-3d-card.js
```

Het gebouwde bestand staat in git (`dist/`), zodat HACS het direct kan installeren. Verhoog na een wijziging `version` in `package.json`, bouw opnieuw en maak een release (tag `vX.Y.Z`).
