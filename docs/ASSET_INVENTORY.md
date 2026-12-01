# Project asset inventory

## Main directories

- `img/lg/` - large card portraits and faction art
- `img/sm/` - compact card portraits
- `img/icons/` - board, deck, faction and UI icons
- `img/logos/` - franchise logos
- `sfx/` - gameplay and interface effects
- `music/` - local background music
- `svg/` - interface vector icons
- `tools/` - local server and validation utilities

## Exact duplicate aliases audited

| Group | Referenced variant | Unreferenced duplicate | Result |
| --- | --- | --- | --- |
| Muamar Reyes art | `img/lg/nc_neutral_muamar_reyes.jpg` - generated dynamically from the exact card name | `img/lg/nc_neutral_mumar_reyes.jpg` - no text or dynamic reference | Removed |
| Johnny Silverhand small art | `img/sm/nc_crew_johnny_silverhand.jpg` - mapped explicitly in `nightcity.js` | `img/sm/nc_crew_johny_silverhand.jpg` - no text or dynamic reference | Removed |
| Night City deck backs | `img/icons/deck_back_nc_*.png` - referenced by `ncFactionAssets` | `img/icons/deck_back_nc_*.jpg` - no direct or dynamic reference | Removed for crew, edgerunners, corps, gangs and legends |

The following byte-identical assets are retained because both names have independent runtime roles:

| Group | Paths | Reason |
| --- | --- | --- |
| SFX duplicate | `sfx/bond.mp3`, `sfx/morale.mp3` | Both are loaded through independent `bond` and `morale` audio keys in `gwent.js`. |
| Witcher backs | The `.jpg` faction backs such as `deck_back_realms.jpg`, plus `img/icons/deck_back_brothel.png` | Classic Witcher factions use `deck_back_<faction>.jpg`; Brothel uses its dedicated PNG back. |

## Missing/uncertain assets

- `img/lg/faction_arasaka.jpg` is absent. Legacy faction data no longer references it directly and no substitute artwork was invented.
- `img/lg/nc_neutral_${name}.jpg` is a dynamic Night City neutral-art fallback pattern; exact files are validated against the data module rather than assumed.

No uncertain duplicate or missing asset was deleted.
