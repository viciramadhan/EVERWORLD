import type { WildlifeKind } from './blueprintModels';
import type { TerrainBiome } from '../engine/terrainEngine';

export const DAYS_PER_HUMAN_YEAR = 12;
export const SEASON_DAYS = 30;
export const YEAR_DAYS = 120;

export const ECO_GRID_COLS = 12;
export const ECO_GRID_ROWS = 12;
export const ECO_CELL_SIZE = 90;
export const ECO_WORLD_MIN = -540;

// ============================================================================
// PHASE 3: PLANT LIFE CYCLE MODELS
// ============================================================================

export enum PlantLifecycleStage {
  SEED = 'SEED',
  GERMINATING = 'GERMINATING',
  SEEDLING = 'SEEDLING',
  YOUNG = 'YOUNG',
  MATURE = 'MATURE',
  FLOWERING = 'FLOWERING',
  FRUITING = 'FRUITING',
  AGING = 'AGING',
  WILTING = 'WILTING',
  DEAD = 'DEAD',
  DECOMPOSING = 'DECOMPOSING',
}

export const PLANT_LIFECYCLE_DISPLAY: Record<PlantLifecycleStage, string> = {
  [PlantLifecycleStage.SEED]: 'Benih',
  [PlantLifecycleStage.GERMINATING]: 'Berkecambah',
  [PlantLifecycleStage.SEEDLING]: 'Bibit',
  [PlantLifecycleStage.YOUNG]: 'Tumbuh Muda',
  [PlantLifecycleStage.MATURE]: 'Dewasa',
  [PlantLifecycleStage.FLOWERING]: 'Berbunga',
  [PlantLifecycleStage.FRUITING]: 'Berbuah',
  [PlantLifecycleStage.AGING]: 'Menua',
  [PlantLifecycleStage.WILTING]: 'Layu',
  [PlantLifecycleStage.DEAD]: 'Mati',
  [PlantLifecycleStage.DECOMPOSING]: 'Membusuk',
};

export enum PlantSpeciesId {
  TREE_OAK = 'TREE_OAK',
  TREE_PINE = 'TREE_PINE',
  TREE_BIRCH = 'TREE_BIRCH',
  TREE_PALM = 'TREE_PALM',
  CROP_WHEAT = 'CROP_WHEAT',
  BUSH_BERRY = 'BUSH_BERRY',
  HERB_FLOWER = 'HERB_FLOWER',
  GRASS_PATCH = 'GRASS_PATCH',
}

export interface PlantSpeciesParams {
  id: PlantSpeciesId;
  displayName: string;
  growthRate: number; // relative growth units/day
  waterRequirement: number; // 0..1 optimal moisture
  lightRequirement: number; // 0..1 optimal sunlight
  nutrientRequirement: number; // 0..1 optimal soil fertility
  preferredTempC: number;
  tempToleranceC: number;
  preferredSeasons: string[];
  maxLifespanDays: number;
  reproductionAgeDays: number;
  seedProduction: number;
  diseaseResistance: number; // 0..1
  droughtTolerance: number; // 0..1
  habitats: TerrainBiome[];
  isCrop: boolean;
  isTree: boolean;
  requiresPollination: boolean;
  biomassMax: number;
}

export interface PlantEntity {
  id: string;
  speciesId: PlantSpeciesId;
  x: number;
  z: number;
  cellKey: string;
  stage: PlantLifecycleStage;
  ageDays: number;
  maturityProgress: number; // 0..1 toward mature size
  health: number; // 0..100
  hydration: number; // 0..1
  nutrients: number; // 0..1
  pollinationLevel: number; // 0..1
  fruitYield: number;
  seedBank: number;
  biomass: number;
  herbivoreDamage: number; // 0..100
  decomposedProgress: number; // 0..1
  diseaseState: DiseaseInstance | null;
  linkedNodeId: string | null;
  scale: number;
  generation: number;
}

export interface GrassPatchStats {
  cellKey: string;
  coverage: number; // 0..1
  biomass: number; // 0..100
  seedBank: number;
  moistureStress: number; // 0..1
  grazingPressure: number; // 0..1
}

// ============================================================================
// PHASE 4: ANIMAL LIFE CYCLE MODELS
// ============================================================================

export enum AnimalLifecycleStage {
  BORN = 'BORN',
  INFANT = 'INFANT',
  JUVENILE = 'JUVENILE',
  ADOLESCENT = 'ADOLESCENT',
  ADULT = 'ADULT',
  SENIOR = 'SENIOR',
  AGING = 'AGING',
  DEAD = 'DEAD',
  DECOMPOSING = 'DECOMPOSING',
}

export enum FoodPreference {
  HERBIVORE = 'HERBIVORE',
  CARNIVORE = 'CARNIVORE',
  OMNIVORE = 'OMNIVORE',
  INSECTIVORE = 'INSECTIVORE',
  ARCANE = 'ARCANE',
}

export interface AnimalSpeciesParams {
  kind: WildlifeKind;
  biologicalLifespanDays: number;
  sexualMaturityDays: number;
  seniorAgeDays: number;
  reproductionSeasons: string[];
  gestationDays: number;
  litterMin: number;
  litterMax: number;
  birthIntervalDays: number;
  hungerDrainPerDay: number;
  waterDrainPerDay: number;
  foodPreference: FoodPreference;
  preferredBiomes: TerrainBiome[];
  territoryRadius: number;
  diseaseSusceptibility: number; // 0..1
  predators: WildlifeKind[];
  preyKinds: WildlifeKind[];
  naturalMortalityPerDay: number;
  biomassKg: number;
  carryingCapacityPerKm2: number;
}

export interface MicroOrganismPopulations {
  insects: number;
  pollinators: number;
  frogs: number;
  snakes: number;
  raptors: number;
  decomposers: number;
}

// ============================================================================
// PHASE 5 & LEGACY: HUMAN LIFE CYCLE MODELS
// ============================================================================

export enum HumanLifecycleStage {
  NEWBORN = 'NEWBORN',
  INFANT = 'INFANT',
  CHILD = 'CHILD',
  ADOLESCENT = 'ADOLESCENT',
  YOUNG_ADULT = 'YOUNG_ADULT',
  ADULT = 'ADULT',
  MIDDLE_AGED = 'MIDDLE_AGED',
  ELDERLY = 'ELDERLY',
  DECEASED = 'DECEASED',
}

export const HUMAN_LIFECYCLE_STAGE_DISPLAY: Record<HumanLifecycleStage, string> = {
  [HumanLifecycleStage.NEWBORN]: 'Bayi Baru Lahir',
  [HumanLifecycleStage.INFANT]: 'Balita',
  [HumanLifecycleStage.CHILD]: 'Anak-anak',
  [HumanLifecycleStage.ADOLESCENT]: 'Remaja',
  [HumanLifecycleStage.YOUNG_ADULT]: 'Dewasa Muda',
  [HumanLifecycleStage.ADULT]: 'Dewasa',
  [HumanLifecycleStage.MIDDLE_AGED]: 'Paruh Baya',
  [HumanLifecycleStage.ELDERLY]: 'Lansia',
  [HumanLifecycleStage.DECEASED]: 'Wafat',
};

export interface OccupationHistoryEntry {
  occupation: string;
  startYear: number;
  startDay: number;
  endYear?: number;
  endDay?: number;
}

export interface ResidenceHistoryEntry {
  buildingId: string;
  buildingName: string;
  regionId: string;
  moveYear: number;
  moveDay: number;
}

export interface GraveRecord {
  id: string;
  npcId: string;
  name: string;
  birthYear: number;
  birthDay: number;
  deathYear: number;
  deathDay: number;
  ageAtDeath: number;
  causeOfDeath: string;
  occupation: string;
  familySummary: string;
  cemeteryBuildingId: string;
  plotIndex: number;
  x: number;
  z: number;
  inscription: string;
}

export interface DeceasedCitizenRecord {
  id: string;
  name: string;
  birthYear: number;
  birthDay: number;
  deathYear: number;
  deathDay: number;
  ageAtDeath: number;
  causeOfDeath: string;
  lastOccupation: string;
  partnerId: string | null;
  parentIds: string[];
  childrenIds: string[];
  graveId: string;
}

export interface CemeteryState {
  cemeteryBuildingId: string;
  capacity: number;
  nextPlotIndex: number;
  graves: GraveRecord[];
  deceasedRecords: DeceasedCitizenRecord[];
}

// ============================================================================
// PHASE 6: DISEASE & HEALTH SIMULATION MODELS
// ============================================================================

export enum DiseaseId {
  RIVER_FEVER = 'RIVER_FEVER',
  SEASONAL_FLU = 'SEASONAL_FLU',
  WATERBORNE_CHOLERA = 'WATERBORNE_CHOLERA',
  WILD_RABIES = 'WILD_RABIES',
  HERD_ANTHRAX = 'HERD_ANTHRAX',
  LEAF_BLIGHT = 'LEAF_BLIGHT',
}

export enum DiseaseStage {
  EXPOSED = 'EXPOSED',
  INCUBATING = 'INCUBATING',
  INFECTED = 'INFECTED',
  RECOVERING = 'RECOVERING',
  IMMUNE = 'IMMUNE',
  DECEASED = 'DECEASED',
}

export enum TransmissionMethod {
  CONTACT = 'CONTACT',
  WATERBORNE = 'WATERBORNE',
  FOODBORNE = 'FOODBORNE',
  VECTOR = 'VECTOR',
  ENVIRONMENTAL = 'ENVIRONMENTAL',
}

export type HostKingdom = 'HUMAN' | 'ANIMAL' | 'PLANT';

export interface DiseaseDefinition {
  id: DiseaseId;
  displayName: string;
  hostKingdoms: HostKingdom[];
  transmissionMethods: TransmissionMethod[];
  incubationDays: number;
  infectiousDays: number;
  recoveryDays: number;
  immunityDays: number;
  baseContagiousness: number; // 0..1 per contact/day
  severity: number; // health damage/day
  mortalityRate: number; // 0..1 baseline fatality
  workAbilityPenalty: number; // 0..1
  clinicTreatmentBoost: number; // multiplier on recovery
}

export interface DiseaseInstance {
  diseaseId: DiseaseId;
  stage: DiseaseStage;
  transmissionMethod: TransmissionMethod;
  stageProgressDays: number;
  totalDays: number;
  severity: number; // 0..1
  treated: boolean;
  isolated: boolean;
}

// ============================================================================
// PHASE 8-10: ECOSYSTEM, HUMAN IMPACT & NATURAL DISASTERS
// ============================================================================

export interface EcosystemCell {
  key: string;
  gx: number;
  gz: number;
  centerX: number;
  centerZ: number;
  biome: TerrainBiome;
  elevation: number;
  slope: number;
  waterProximity: number; // 0..1 (1 = adjacent/water)
  vegetationDensity: number; // 0..1
  treeCanopy: number; // 0..1
  baselineCanopy: number; // 0..1
  soilFertility: number; // 0..1
  soilMoisture: number; // 0..1
  erosionRisk: number; // 0..1
  waterAvailability: number; // 0..1
  waterQuality: number; // 0..1
  biodiversityIndex: number; // 0..1
  organicMatter: number; // 0..100
  temperatureC: number;
  sunlightFactor: number; // 0..1
  humanDisturbance: number; // 0..1
  pollutionLevel: number; // 0..1
  carryingCapacity: number; // max fauna weight in cell
  fuelLoad: number; // 0..1 wildfire fuel
  rootStability: number; // 0..1
  localExtinctionSpecies: string[];
}

export interface HumanImpactState {
  loggingEvents: number;
  huntingEvents: number;
  miningEvents: number;
  overgrazingScore: number; // 0..1
  wasteLoad: number; // 0..1
  agriculturalIntensity: number; // 0..1
  habitatFragmentation: number; // 0..1
  waterContamination: number; // 0..1
  sedimentRunoff: number; // 0..1
  cumulativeDeforestation: number; // 0..1
}

export enum DisasterType {
  FLOOD = 'FLOOD',
  LANDSLIDE = 'LANDSLIDE',
  DROUGHT = 'DROUGHT',
  WILDFIRE = 'WILDFIRE',
  SEVERE_STORM = 'SEVERE_STORM',
}

export const DISASTER_DISPLAY: Record<DisasterType, string> = {
  [DisasterType.FLOOD]: 'Banjir Bandang',
  [DisasterType.LANDSLIDE]: 'Tanah Longsor',
  [DisasterType.DROUGHT]: 'Kekeringan Panjang',
  [DisasterType.WILDFIRE]: 'Kebakaran Hutan',
  [DisasterType.SEVERE_STORM]: 'Badai Ekstrem',
};

export interface ActiveDisaster {
  id: string;
  type: DisasterType;
  severity: number; // 0..1
  centerX: number;
  centerZ: number;
  radius: number;
  remainingDays: number;
  affectedCellKeys: string[];
  damageReport: string;
}

export type DisasterRiskSummary = Record<DisasterType, number>;

export interface LifeSimulationState {
  lastSimulatedGameMinutes: number;
  simSeed: number;
  tickCount: number;
  cells: EcosystemCell[];
  plants: PlantEntity[];
  grassPatches: GrassPatchStats[];
  microPopulations: MicroOrganismPopulations;
  cemetery: CemeteryState;
  humanImpact: HumanImpactState;
  activeDisasters: ActiveDisaster[];
  disasterRisks: DisasterRiskSummary;
  climateTemperatureC: number;
  rainfallMmPerDay: number;
  foodWebHealth: number; // 0..100
  biodiversityScore: number; // 0..100
  totalBirths: number;
  totalDeaths: number;
  totalAnimalBirths: number;
  totalAnimalDeaths: number;
  recentEcoEvents: string[];
}
