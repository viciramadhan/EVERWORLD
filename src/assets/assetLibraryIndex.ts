/**
 * Typed folder registry and path helpers for the organized `assets_library/` 3D model archive.
 * Mirrors the on-disk folder hierarchy and `assets_library/asset_library_manifest.json`.
 */

export const ASSET_LIBRARY_FOLDERS = {
  buildings: {
    aero_sky_station: 'assets_library/buildings/aero_sky_station',
    extra: 'assets_library/buildings/extra',
    holo_zen_dome: 'assets_library/buildings/holo_zen_dome',
    japanese_shrine: 'assets_library/buildings/japanese_shrine',
    medieval_village_modular: 'assets_library/buildings/medieval_village_modular',
    retro_vaporwave: 'assets_library/buildings/retro_vaporwave',
    ruins_greek: 'assets_library/buildings/ruins_greek',
    scifi_desert_ruins: 'assets_library/buildings/scifi_desert_ruins',
    scifi_kiosk_lab: 'assets_library/buildings/scifi_kiosk_lab',
    stage_studio: 'assets_library/buildings/stage_studio',
    temple_egyptian: 'assets_library/buildings/temple_egyptian',
    tower_station: 'assets_library/buildings/tower_station',
    winter_cabin: 'assets_library/buildings/winter_cabin',
  },
  characters: {
    extra: 'assets_library/characters/extra',
  },
  creatures: {
    extra: 'assets_library/creatures/extra',
    polygonal_monsters: 'assets_library/creatures/polygonal_monsters',
    wildlife_fantasy: 'assets_library/creatures/wildlife_fantasy',
  },
  nature: {
    extra: 'assets_library/nature/extra',
    holo_sakura: 'assets_library/nature/holo_sakura',
    rocks_terrain: 'assets_library/nature/rocks_terrain',
    trees_foliage: 'assets_library/nature/trees_foliage',
    water_fx: 'assets_library/nature/water_fx',
  },
  props: {
    extra: 'assets_library/props/extra',
    food: 'assets_library/props/food',
    furniture_interior: 'assets_library/props/furniture_interior',
    graveyard: 'assets_library/props/graveyard',
    icons_vfx: 'assets_library/props/icons_vfx',
    retro_vaporwave: 'assets_library/props/retro_vaporwave',
    scifi_tech: 'assets_library/props/scifi_tech',
    signs_ads: 'assets_library/props/signs_ads',
    temple_dungeon: 'assets_library/props/temple_dungeon',
    winter_holiday: 'assets_library/props/winter_holiday',
  },
  weapons: {
    extra: 'assets_library/weapons/extra',
  },
} as const;

export type AssetLibraryCategory = keyof typeof ASSET_LIBRARY_FOLDERS;

export type AssetLibraryPack<C extends AssetLibraryCategory> =
  keyof (typeof ASSET_LIBRARY_FOLDERS)[C];

export function getAssetLibraryFolder<
  C extends AssetLibraryCategory,
  P extends AssetLibraryPack<C>,
>(category: C, pack: P): string {
  return ASSET_LIBRARY_FOLDERS[category][pack] as string;
}

export function getAssetLibraryPath<
  C extends AssetLibraryCategory,
  P extends AssetLibraryPack<C>,
>(category: C, pack: P, fileName: string): string {
  const cleanFile = fileName.replace(/^\/+/, '');
  return `${getAssetLibraryFolder(category, pack)}/${cleanFile}`;
}
