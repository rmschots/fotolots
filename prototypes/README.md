# Fotolots: 3D prototypes

Five alternative designs for fotolots.be, each built around interactive 3D. They are static sites without a build step and
don't touch the Angular app or Firebase.

| Folder               | Concept                                                                 |
|----------------------|-------------------------------------------------------------------------|
| `01-lens`            | Door de lens: a 3D camera lens you focus and an aperture that opens on each page |
| `02-fotoreis`        | Fotoreis: a scroll-driven camera flight through a space of floating photos |
| `03-fototafel`       | Fototafel: a tabletop of prints with physics that you toss, stack and flip |
| `04-herinneringen`   | Herinneringen: photos that dissolve into particles and form a constellation of memories |
| `05-fotoalbum`       | Fotoalbum: a 3D photo album with pages you turn by dragging             |

`shared/` holds the content (`content.json`, taken from the Firestore backup in `backups/firestore-2026-12-19`) and a
selection of the photos, downloaded from Cloud Storage. They are local because the Storage bucket sends no CORS headers,
and WebGL can't use images without them as textures.

## Running

Serve the `prototypes` folder, so each prototype can reach `../shared/`:

```sh
python3 -m http.server 8100 -d prototypes
```

Then open http://localhost:8100/01-lens/ (or another folder).
