# Winter map tiles (tiles/winter)

Built once on 2026-12-30, offline, with Python (numpy, Pillow, pyproj, scipy, tifffile). Run in a scratch folder, in order:

1. `bands.py`: reads only the needed window of Sentinel-2 L2A bands B04/B03/B02 (10 m) for scene
   `S2C_32TNT_20250306_0_L2A` (6 Mar 2025, 0.03% cloud, full snow) from the open AWS bucket (`sentinel-cogs`, found with
   the Element84 earth-search STAC API) by HTTP range requests -> `rgb16.npy`. TCI (the ready-made true colour) clips
   snow to flat white (80% of pixels at 255), hence the raw bands. Values carry the +1000 offset (baseline 05.11).
2. `dem.py`: AWS Terrain Tiles (terrarium PNG, z13) -> `dem.npy`.
3. `render.py [sun_az k gamma]` (used: `160.3 0.6 0.5`): reprojects to Web Mercator z14, tone curve (reflectance/1.1)^0.5,
   multiplies by a hillshade (35% real sun 160°/35°, 65% classic NW 315°/45°, strength 0.6) -> `winter_z14_rgba.png`.
4. `tiles.py`: cuts WebP tiles z10-14 into `C:/Repos/Ischgl/tiles/winter` (422 tiles, 3.8 MB).

Box: 46.86-47.10 N, 10.08-10.44 E (east edge = the Sentinel tile's edge). Paths and the window (c0, r0, ...) are
hard-coded at the top of each script. A different scene: change `base` in bands.py and the sun azimuth.
