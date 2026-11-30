import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Dices,
  Globe2,
  Play,
  ScrollText,
  Settings,
  Sparkles,
} from 'lucide-react';
import {
  CIVILIZATION_TIER_META,
  CivilizationTier,
  ENVIRONMENT_PRESET_META,
  EnvironmentPreset,
  GRAPHICS_QUALITY_META,
  GraphicsQualityPreset,
  HERO_ATTIRE_META,
  HERO_BACKGROUND_META,
  HERO_BODY_META,
  HERO_FACE_DISPLAY,
  HERO_GENDER_DISPLAY,
  HERO_HAIR_DISPLAY,
  HERO_PROFESSION_META,
  HERO_TRAIT_META,
  HeroAttireStyle,
  HeroBackground,
  HeroBodyBuild,
  HeroFacePreset,
  HeroGender,
  HeroHairStyle,
  HeroProfession,
  HeroProfile,
  HeroTrait,
  MAGIC_INTENSITY_META,
  MagicIntensity,
  WEATHER_INTENSITY_DISPLAY,
  WORLD_EVOLUTION_ERA_META,
  WORLD_TYPE_META,
  WeatherIntensity,
  WorldConfig,
  WorldEvolutionEra,
  WorldType,
} from '../../model/blueprintModels';
import { getEnvironmentPreviewSpec } from '../../assets/assetManifests';
import { EverworldUiState, RESOURCE_ITEM_META, hexToCss } from '../../model/worldModels';
import { HeroPreviewViewport } from '../world/HeroPreviewViewport';
import { WorldBiomePreviewViewport } from '../world/ModelPreviewViewport';

const FLOW_STEPS = ['Menu', 'Dunia', 'Karakter', 'Hidup', 'Evolusi'];

const FlowBreadcrumbStrip: React.FC<{ activeIndex: number }> = ({ activeIndex }) => (
  <div className="flex flex-wrap items-center gap-1.5 w-full">
    {FLOW_STEPS.map((label, idx) => {
      const active = idx === activeIndex;
      return (
        <div
          key={label}
          className={`rounded-xl px-2.5 py-1 text-xs font-medium border ${
            active
              ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
              : 'bg-[#141D24]/80 border-[#3B4D5C]/50 text-[#AAB8C2]'
          }`}
        >
          {idx + 1}. {label}
        </div>
      );
    })}
  </div>
);

const SelectableOptionCard: React.FC<{
  title: string;
  subtitle: string;
  selected: boolean;
  onClick: () => void;
}> = ({ title, subtitle, selected, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`w-full text-left rounded-xl p-3 border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
      selected
        ? 'bg-[#423217]/80 border-[#D9AD5B] text-[#F2ECE0]'
        : 'bg-[#1B2730]/90 border-[#3B4D5C]/60 hover:border-[#D9AD5B]/60 text-[#F2ECE0]'
    }`}
  >
    <div className="space-y-0.5 flex-1">
      <div className="text-sm font-semibold text-[#F2ECE0]">{title}</div>
      <div className="text-xs text-[#AAB8C2]">{subtitle}</div>
    </div>
    {selected && <CheckCircle2 className="w-5 h-5 text-[#D9AD5B] shrink-0" />}
  </button>
);

const ColorSwatchRow: React.FC<{
  swatches: number[];
  selectedHex: number;
  onSelect: (hex: number) => void;
}> = ({ swatches, selectedHex, onSelect }) => (
  <div className="flex flex-wrap gap-2.5">
    {swatches.map((hex) => {
      const selected = hex === selectedHex;
      return (
        <button
          key={hex}
          type="button"
          onClick={() => onSelect(hex)}
          style={{ backgroundColor: hexToCss(hex) }}
          className={`w-10 h-10 rounded-full cursor-pointer transition-transform ${
            selected
              ? 'ring-2 ring-[#D9AD5B] ring-offset-2 ring-offset-[#141D24] scale-105'
              : 'border border-white/40 hover:scale-105'
          }`}
          aria-label={`Warna ${hexToCss(hex)}`}
        />
      );
    })}
  </div>
);

interface TitleMenuOverlayProps {
  state: EverworldUiState;
  onNewWorldSetup: () => void;
  onContinue: () => void;
  onQuickStart: () => void;
  onToggleAudio: () => void;
  onSetSimSpeed: (speed: number) => void;
  onSelectQuality: (preset: GraphicsQualityPreset) => void;
  onSetCameraSensitivity: (sens: number) => void;
}

export const TitleMenuOverlay: React.FC<TitleMenuOverlayProps> = ({
  state,
  onNewWorldSetup,
  onContinue,
  onQuickStart,
  onToggleAudio,
  onSetSimSpeed,
  onSelectQuality,
  onSetCameraSensitivity,
}) => {
  const [showSystemsDialog, setShowSystemsDialog] = useState(false);
  const [showSettingsDialog, setShowSettingsDialog] = useState(false);

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col items-center justify-between p-4 md:p-6"
      style={{
        background:
          'linear-gradient(180deg, rgba(6,11,14,0.86) 0%, rgba(14,24,32,0.62) 50%, rgba(6,10,14,0.92) 100%)',
      }}
    >
      <div className="w-full max-w-[600px] h-full flex flex-col justify-between items-center gap-4">
        <FlowBreadcrumbStrip activeIndex={0} />

        <div className="w-full rounded-2xl bg-[#141D24]/92 border-[1.5px] border-[#D9AD5B]/75 p-5 md:p-6 shadow-2xl flex flex-col items-center gap-3">
          <div className="flex items-center gap-2.5">
            <Globe2 className="w-8 h-8 text-[#D9AD5B]" />
            <h1 className="font-display text-3xl md:text-4xl font-bold tracking-wider text-[#D9AD5B]">
              EVERWORLD
            </h1>
          </div>
          <p className="text-base font-semibold text-[#56C27D] text-center">
            Dunia yang Tak Pernah Berhenti Hidup
          </p>
          <p className="text-sm text-[#AAB8C2] text-center leading-relaxed">
            Ciptakan duniamu, bentuk karakter 3D-mu, dan saksikan peradaban NPC otonom, ekologi
            satwa liar, ekonomi karavan, dan AI World Architect berevolusi dari desa kecil hingga
            kota jaya.
          </p>

          <div className="w-full space-y-2.5 pt-2">
            <button
              type="button"
              onClick={onNewWorldSetup}
              className="w-full h-12 rounded-xl bg-[#D9AD5B] hover:bg-[#e4bb6e] text-[#0D1318] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Globe2 className="w-4 h-4" />
              Dunia Baru (Kustomisasi Lengkap)
            </button>

            {state.hasExistingSave ? (
              <button
                type="button"
                onClick={onContinue}
                className="w-full h-12 rounded-xl bg-[#56C27D] hover:bg-[#6ad190] text-[#0D1318] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Play className="w-4 h-4" />
                Lanjutkan Dunia Tersimpan
              </button>
            ) : (
              <button
                type="button"
                onClick={onQuickStart}
                className="w-full h-11 rounded-xl border border-[#D9AD5B]/60 hover:bg-[#D9AD5B]/10 text-[#F2ECE0] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Play className="w-4 h-4 text-[#D9AD5B]" />
                Masuk Cepat ke Desa Everdale
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowSystemsDialog(true)}
                className="h-11 rounded-xl border border-[#3B4D5C] hover:border-[#D9AD5B]/70 bg-[#1B2730]/80 text-[#F2ECE0] font-medium text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ScrollText className="w-4 h-4 text-[#D9AD5B]" />
                Sistem & Evolusi
              </button>
              <button
                type="button"
                onClick={() => setShowSettingsDialog(true)}
                className="h-11 rounded-xl border border-[#3B4D5C] hover:border-[#D9AD5B]/70 bg-[#1B2730]/80 text-[#F2ECE0] font-medium text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-4 h-4 text-[#D9AD5B]" />
                Pengaturan
              </button>
            </div>
          </div>
        </div>

        <div className="w-full rounded-2xl bg-[#141D24]/85 border border-[#3B4D5C]/60 px-3 py-2.5 flex flex-wrap items-center justify-evenly gap-2">
          {['Mesin Hidup', 'Ekonomi Dunia', 'Ekologi 3D', 'Kronik Abadi'].map((label) => (
            <div key={label} className="flex items-center gap-1 text-xs text-[#F2ECE0]">
              <Sparkles className="w-3.5 h-3.5 text-[#D9AD5B]" />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Systems Blueprint Dialog */}
      {showSystemsDialog && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setShowSystemsDialog(false)}
        >
          <div
            className="w-full max-w-lg max-h-[82vh] overflow-y-auto everworld-scroll rounded-2xl bg-[#141D24] border border-[#D9AD5B]/70 p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-lg font-bold text-[#D9AD5B]">
              Sistem Inti & Evolusi EVERWORLD
            </h2>
            <div className="space-y-1.5 text-sm text-[#F2ECE0]">
              <div className="font-semibold text-[#D9AD5B]">8 Mesin Simulasi Aktif:</div>
              <p>1. Life Engine: NPC dengan kebutuhan, penuaan, pernikahan, kelahiran, & A*.</p>
              <p>2. World Economy: Harga pasar dinamis & karavan dagang antarwilayah.</p>
              <p>3. Living Ecology: Cuaca, musim, dan satwa liar 3D (rusa, rubah, babi hutan, wisp).</p>
              <p>4. Society & Politics: Dekrit kebijakan dewan, pajak, & harmoni wilayah.</p>
              <p>5. Building & Crafting: Konstruksi pemain, perbaikan, & AI World Architect.</p>
              <p>6. Technology & Magic: Riset irigasi, baja, lentera kristal, hingga Menara Aetherion.</p>
              <p>7. World Chronicle: Catatan sejarah abadi tiap tahun dan hari.</p>
              <p>8. Persistent World: Simulasi tetap berjalan saat offline.</p>
            </div>
            <hr className="border-[#3B4D5C]/60" />
            <div className="space-y-1.5 text-sm">
              <div className="font-semibold text-[#56C27D]">Tahap Evolusi Dunia:</div>
              {Object.values(WorldEvolutionEra).map((era) => {
                const m = WORLD_EVOLUTION_ERA_META[era];
                return (
                  <p key={era} className="text-[#AAB8C2]">
                    • <strong className="text-[#F2ECE0]">{m.title}</strong>: {m.subtitle}
                  </p>
                );
              })}
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowSystemsDialog(false)}
                className="px-4 py-2 rounded-xl bg-[#D9AD5B] text-[#0D1318] font-semibold text-sm cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Title Settings Dialog */}
      {showSettingsDialog && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setShowSettingsDialog(false)}
        >
          <div
            className="w-full max-w-md max-h-[82vh] overflow-y-auto everworld-scroll rounded-2xl bg-[#141D24] border border-[#D9AD5B]/70 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-lg font-bold text-[#D9AD5B]">Pengaturan EVERWORLD</h2>

            <div className="flex items-center justify-between">
              <span className="text-sm text-[#F2ECE0]">Suara & Efek Audio</span>
              <button
                type="button"
                onClick={onToggleAudio}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  !state.audioMuted
                    ? 'bg-[#56C27D] text-[#0D1318]'
                    : 'bg-[#1B2730] text-[#AAB8C2] border border-[#3B4D5C]'
                }`}
              >
                {!state.audioMuted ? 'Aktif' : 'Dibisukan'}
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#D9AD5B]">Kualitas Grafis 3D</div>
              <div className="flex flex-wrap gap-1.5">
                {Object.values(GraphicsQualityPreset).map((preset) => {
                  const selected = state.graphicsQuality === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onSelectQuality(preset)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                        selected
                          ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                          : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
                      }`}
                    >
                      {GRAPHICS_QUALITY_META[preset].displayName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#F2ECE0]">Kecepatan Simulasi Waktu</div>
              <div className="flex gap-2">
                {[
                  [1, '1x Normal'],
                  [2, '2x Cepat'],
                  [3, '3x Evolusi'],
                ].map(([spd, label]) => {
                  const selected = state.worldConfig.simulationSpeed === spd;
                  return (
                    <button
                      key={String(spd)}
                      type="button"
                      onClick={() => onSetSimSpeed(Number(spd))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                        selected
                          ? 'bg-[#56C27D] border-[#56C27D] text-[#0D1318] font-semibold'
                          : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#F2ECE0]">Sensitivitas Kamera</span>
                <span className="font-mono-tabular text-[#D9AD5B]">
                  {state.cameraSensitivity.toFixed(1)}x
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={state.cameraSensitivity}
                onChange={(e) => onSetCameraSensitivity(parseFloat(e.target.value))}
                className="w-full accent-[#D9AD5B]"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowSettingsDialog(false)}
                className="px-4 py-2 rounded-xl bg-[#D9AD5B] text-[#0D1318] font-semibold text-sm cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface WorldCreationScreenProps {
  config: WorldConfig;
  onUpdateConfig: (config: WorldConfig) => void;
  onBack: () => void;
  onNextCharacter: () => void;
}

export const WorldCreationScreen: React.FC<WorldCreationScreenProps> = ({
  config,
  onUpdateConfig,
  onBack,
  onNextCharacter,
}) => {
  const [tab, setTab] = useState(0);

  return (
    <div
      className="fixed inset-0 z-20 flex justify-center p-3.5 md:p-5"
      style={{
        background:
          'linear-gradient(180deg, rgba(7,12,16,0.92) 0%, rgba(16,26,33,0.86) 50%, rgba(7,12,16,0.94) 100%)',
      }}
    >
      <div className="w-full max-w-[620px] h-full flex flex-col gap-2.5">
        <FlowBreadcrumbStrip activeIndex={1} />

        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl md:text-2xl font-bold text-[#D9AD5B]">
            Ciptakan Duniamu
          </h2>
          <span className="text-xs font-medium text-[#56C27D]">
            {WORLD_TYPE_META[config.worldType].displayName}
          </span>
        </div>

        <div className="rounded-xl bg-[#141D24]/92 border border-[#3B4D5C]/70 p-3 flex items-center gap-3">
          <WorldBiomePreviewViewport
            preset={config.environmentPreset}
            className="w-32 h-24 shrink-0"
          />
          <div className="flex-1 space-y-1.5 min-w-0">
            <label className="block text-xs text-[#AAB8C2]">Nama Dunia</label>
            <input
              type="text"
              value={config.worldName}
              maxLength={26}
              onChange={(e) => onUpdateConfig({ ...config, worldName: e.target.value })}
              className="w-full rounded-lg bg-[#0D1318] border border-[#3B4D5C] focus:border-[#D9AD5B] px-3 py-2 text-sm text-[#F2ECE0] outline-none"
              placeholder="My Everworld"
            />
            <div className="text-[11px] text-[#56C27D] truncate">
              {ENVIRONMENT_PRESET_META[config.environmentPreset].displayName} • Magis{' '}
              {MAGIC_INTENSITY_META[config.magicRule].displayName}
            </div>
            <div className="text-[10px] text-[#AAB8C2] line-clamp-2">
              {getEnvironmentPreviewSpec(config.environmentPreset).summary}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[#3B4D5C]/60 overflow-x-auto">
          {['Tipe Dunia', 'Peradaban', 'Lingkungan', 'Aturan Magis'].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setTab(idx)}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium whitespace-nowrap border-b-2 cursor-pointer transition-colors ${
                tab === idx
                  ? 'border-[#D9AD5B] text-[#D9AD5B]'
                  : 'border-transparent text-[#AAB8C2] hover:text-[#F2ECE0]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto everworld-scroll space-y-2 pr-1">
          {tab === 0 &&
            Object.values(WorldType).map((wt) => (
              <SelectableOptionCard
                key={wt}
                title={WORLD_TYPE_META[wt].displayName}
                subtitle={WORLD_TYPE_META[wt].subtitle}
                selected={config.worldType === wt}
                onClick={() => onUpdateConfig({ ...config, worldType: wt })}
              />
            ))}

          {tab === 1 &&
            Object.values(CivilizationTier).map((civ) => (
              <SelectableOptionCard
                key={civ}
                title={CIVILIZATION_TIER_META[civ].displayName}
                subtitle={CIVILIZATION_TIER_META[civ].subtitle}
                selected={config.civilizationTier === civ}
                onClick={() => onUpdateConfig({ ...config, civilizationTier: civ })}
              />
            ))}

          {tab === 2 &&
            Object.values(EnvironmentPreset).map((env) => (
              <SelectableOptionCard
                key={env}
                title={ENVIRONMENT_PRESET_META[env].displayName}
                subtitle={ENVIRONMENT_PRESET_META[env].subtitle}
                selected={config.environmentPreset === env}
                onClick={() => onUpdateConfig({ ...config, environmentPreset: env })}
              />
            ))}

          {tab === 3 && (
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#D9AD5B]">
                Intensitas Mana & Kristal Aether
              </div>
              {Object.values(MagicIntensity).map((mag) => (
                <SelectableOptionCard
                  key={mag}
                  title={`Energi Aether: ${MAGIC_INTENSITY_META[mag].displayName}`}
                  subtitle={`Pengali titik kristal mana & kemunculan spirit hutan (${MAGIC_INTENSITY_META[mag].multiplier}x).`}
                  selected={config.magicRule === mag}
                  onClick={() => onUpdateConfig({ ...config, magicRule: mag })}
                />
              ))}
              <div className="text-xs font-semibold text-[#D9AD5B] pt-2">
                Dinamika Cuaca Dunia
              </div>
              {Object.values(WeatherIntensity).map((wi) => (
                <SelectableOptionCard
                  key={wi}
                  title={`Cuaca: ${WEATHER_INTENSITY_DISPLAY[wi]}`}
                  subtitle="Mengatur frekuensi hujan dan badai petir yang memengaruhi keausan bangunan."
                  selected={config.weatherIntensity === wi}
                  onClick={() => onUpdateConfig({ ...config, weatherIntensity: wi })}
                />
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onBack}
            className="flex-1 h-12 rounded-xl border border-[#3B4D5C] bg-[#141D24] hover:border-[#D9AD5B] text-[#F2ECE0] font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Menu
          </button>
          <button
            type="button"
            onClick={onNextCharacter}
            className="flex-[1.6] h-12 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            Buat Karakter
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

interface CharacterCreationScreenProps {
  profile: HeroProfile;
  worldConfig: WorldConfig;
  onUpdateProfile: (profile: HeroProfile) => void;
  onBack: () => void;
  onEnterWorld: () => void;
}

const SKIN_SWATCHES = [0xf3cfaf, 0xe6ba95, 0xd29b6e, 0xb87a4b, 0x8c5832];
const HAIR_SWATCHES = [0x1f1a17, 0x4a2e20, 0x8a5629, 0xd6a84e, 0xc7c7c7, 0x28587b];
const EYE_SWATCHES = [0x3e6e8c, 0x4e8c54, 0x7d5836, 0x8e6fc8, 0xd49a3a, 0x3a434d];
const CLOAK_SWATCHES = [0x286b72, 0x3e6b42, 0x7d3434, 0x364f7b, 0x6b4278, 0x8b622a];

export const CharacterCreationScreen: React.FC<CharacterCreationScreenProps> = ({
  profile,
  worldConfig,
  onUpdateProfile,
  onBack,
  onEnterWorld,
}) => {
  const [tab, setTab] = useState(0);

  const handleRandomize = () => {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    onUpdateProfile({
      ...profile,
      gender: pick(Object.values(HeroGender)),
      skinToneHex: pick(SKIN_SWATCHES),
      hairColorHex: pick(HAIR_SWATCHES),
      eyeColorHex: pick(EYE_SWATCHES),
      cloakColorHex: pick(CLOAK_SWATCHES),
      facePreset: pick(Object.values(HeroFacePreset)),
      hairStyle: pick(Object.values(HeroHairStyle)),
      bodyBuild: pick(Object.values(HeroBodyBuild)),
      attireStyle: pick(Object.values(HeroAttireStyle)),
    });
  };

  const origins: Array<[string, string, string]> = [
    [
      'reg_everdale',
      'Desa Everdale (Pusat Lembah)',
      'Lembah subur dengan Pasar, Ladang, & AI World Architect.',
    ],
    [
      'reg_oakhaven',
      'Pelabuhan Oakhaven (Sungai Barat)',
      'Permukiman tepi sungai yang kaya kayu dan perikanan.',
    ],
    [
      'reg_ironcrest',
      'Pos Tambang Ironcrest (Timur)',
      'Pos pegunungan mineral dengan pandai besi dan tambang bijih.',
    ],
  ];
  if (
    worldConfig.worldType !== WorldType.REALISTIC ||
    worldConfig.civilizationTier === CivilizationTier.ANCIENT_REALMS
  ) {
    origins.push([
      'reg_aetherion',
      'Sanctuary Aetherion (Utara)',
      'Menara Kristal & pusat studi energi aether di lereng utara.',
    ]);
  }

  return (
    <div
      className="fixed inset-0 z-20 flex justify-center p-3.5 md:p-5"
      style={{
        background:
          'linear-gradient(180deg, rgba(7,12,16,0.93) 0%, rgba(17,26,34,0.88) 50%, rgba(7,12,16,0.95) 100%)',
      }}
    >
      <div className="w-full max-w-[640px] h-full flex flex-col gap-2.5">
        <FlowBreadcrumbStrip activeIndex={2} />

        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl md:text-2xl font-bold text-[#D9AD5B]">
            Ciptakan Karaktermu
          </h2>
          <button
            type="button"
            onClick={handleRandomize}
            className="px-3 py-1.5 rounded-xl border border-[#3B4D5C] hover:border-[#D9AD5B] bg-[#141D24] text-xs font-medium text-[#F2ECE0] flex items-center gap-1.5 cursor-pointer"
          >
            <Dices className="w-4 h-4 text-[#D9AD5B]" />
            Acak
          </button>
        </div>

        {/* Live 3D Hero Preview Card */}
        <div className="rounded-xl bg-[#141D24]/92 border border-[#3B4D5C]/70 p-3 flex items-center gap-3">
          <div className="flex flex-col items-center shrink-0">
            <HeroPreviewViewport profile={profile} className="w-[116px] h-[136px]" />
            <span className="text-[11px] text-[#AAB8C2] mt-1">Geser untuk putar 3D</span>
          </div>

          <div className="flex-1 space-y-2">
            <div>
              <label className="block text-xs text-[#AAB8C2] mb-1">Nama Pahlawan</label>
              <input
                type="text"
                value={profile.name}
                maxLength={20}
                onChange={(e) => onUpdateProfile({ ...profile, name: e.target.value })}
                className="w-full rounded-lg bg-[#0D1318] border border-[#3B4D5C] focus:border-[#D9AD5B] px-3 py-1.5 text-sm text-[#F2ECE0] outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {Object.values(HeroGender).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => onUpdateProfile({ ...profile, gender: g })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                    profile.gender === g
                      ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                      : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
                  }`}
                >
                  {HERO_GENDER_DISPLAY[g]}
                </button>
              ))}
            </div>

            <div className="text-xs text-[#D9AD5B]">
              {HERO_PROFESSION_META[profile.profession].displayName} •{' '}
              {HERO_ATTIRE_META[profile.attireStyle].displayName}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[#3B4D5C]/60 overflow-x-auto">
          {[
            'Penampilan',
            'Latar & Profesi',
            `Sifat (${profile.traits.length}/2)`,
            'Wilayah Asal',
          ].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setTab(idx)}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium whitespace-nowrap border-b-2 cursor-pointer transition-colors ${
                tab === idx
                  ? 'border-[#D9AD5B] text-[#D9AD5B]'
                  : 'border-transparent text-[#AAB8C2] hover:text-[#F2ECE0]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto everworld-scroll space-y-3 pr-1">
          {tab === 0 && (
            <>
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#F2ECE0]">Bentuk Wajah & Postur</div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.values(HeroFacePreset).map((fp) => (
                    <button
                      key={fp}
                      type="button"
                      onClick={() => onUpdateProfile({ ...profile, facePreset: fp })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                        profile.facePreset === fp
                          ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                          : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
                      }`}
                    >
                      {HERO_FACE_DISPLAY[fp]}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {Object.values(HeroBodyBuild).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => onUpdateProfile({ ...profile, bodyBuild: b })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                        profile.bodyBuild === b
                          ? 'bg-[#56C27D] border-[#56C27D] text-[#0D1318] font-semibold'
                          : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
                      }`}
                    >
                      Postur {HERO_BODY_META[b].displayName}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#F2ECE0]">Gaya Rambut</div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.values(HeroHairStyle).map((hs) => (
                    <button
                      key={hs}
                      type="button"
                      onClick={() => onUpdateProfile({ ...profile, hairStyle: hs })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                        profile.hairStyle === hs
                          ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                          : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
                      }`}
                    >
                      {HERO_HAIR_DISPLAY[hs]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#F2ECE0]">Busana & Zirah 3D</div>
                <div className="space-y-1.5">
                  {Object.values(HeroAttireStyle).map((attire) => (
                    <SelectableOptionCard
                      key={attire}
                      title={HERO_ATTIRE_META[attire].displayName}
                      subtitle={HERO_ATTIRE_META[attire].subtitle}
                      selected={profile.attireStyle === attire}
                      onClick={() => onUpdateProfile({ ...profile, attireStyle: attire })}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#F2ECE0]">Warna Kulit</div>
                <ColorSwatchRow
                  swatches={SKIN_SWATCHES}
                  selectedHex={profile.skinToneHex}
                  onSelect={(hex) => onUpdateProfile({ ...profile, skinToneHex: hex })}
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#F2ECE0]">Warna Rambut</div>
                <ColorSwatchRow
                  swatches={HAIR_SWATCHES}
                  selectedHex={profile.hairColorHex}
                  onSelect={(hex) => onUpdateProfile({ ...profile, hairColorHex: hex })}
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#F2ECE0]">Warna Mata</div>
                <ColorSwatchRow
                  swatches={EYE_SWATCHES}
                  selectedHex={profile.eyeColorHex}
                  onSelect={(hex) => onUpdateProfile({ ...profile, eyeColorHex: hex })}
                />
              </div>

              <div className="space-y-1.5 pb-2">
                <div className="text-xs font-semibold text-[#F2ECE0]">Warna Jubah Petualang 3D</div>
                <ColorSwatchRow
                  swatches={CLOAK_SWATCHES}
                  selectedHex={profile.cloakColorHex}
                  onSelect={(hex) => onUpdateProfile({ ...profile, cloakColorHex: hex })}
                />
              </div>
            </>
          )}

          {tab === 1 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#D9AD5B]">Latar Belakang</div>
              {Object.values(HeroBackground).map((bg) => (
                <SelectableOptionCard
                  key={bg}
                  title={HERO_BACKGROUND_META[bg].displayName}
                  subtitle={HERO_BACKGROUND_META[bg].bonusLabel}
                  selected={profile.background === bg}
                  onClick={() => onUpdateProfile({ ...profile, background: bg })}
                />
              ))}
              <div className="text-xs font-semibold text-[#D9AD5B] pt-2">Profesi Awal</div>
              {Object.values(HeroProfession).map((prof) => {
                const pm = HERO_PROFESSION_META[prof];
                return (
                  <SelectableOptionCard
                    key={prof}
                    title={pm.displayName}
                    subtitle={`Alat awal: ${RESOURCE_ITEM_META[pm.starterTool].displayName}`}
                    selected={profile.profession === prof}
                    onClick={() =>
                      onUpdateProfile({
                        ...profile,
                        profession: prof,
                        cloakColorHex: pm.cloakHex,
                      })
                    }
                  />
                );
              })}
            </div>
          )}

          {tab === 2 && (
            <div className="space-y-2">
              <div className="text-xs text-[#56C27D]">Pilih hingga 2 Sifat Unggulan:</div>
              {Object.values(HeroTrait).map((trait) => {
                const picked = profile.traits.includes(trait);
                return (
                  <SelectableOptionCard
                    key={trait}
                    title={HERO_TRAIT_META[trait].displayName}
                    subtitle={HERO_TRAIT_META[trait].effectSummary}
                    selected={picked}
                    onClick={() => {
                      const next = picked
                        ? profile.traits.filter((t) => t !== trait)
                        : profile.traits.length < 2
                          ? [...profile.traits, trait]
                          : [...profile.traits.slice(1), trait];
                      onUpdateProfile({ ...profile, traits: next });
                    }}
                  />
                );
              })}
            </div>
          )}

          {tab === 3 && (
            <div className="space-y-2">
              {origins.map(([id, title, desc]) => (
                <SelectableOptionCard
                  key={id}
                  title={title}
                  subtitle={desc}
                  selected={profile.originRegionId === id}
                  onClick={() => onUpdateProfile({ ...profile, originRegionId: id })}
                />
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onBack}
            className="flex-1 h-12 rounded-xl border border-[#3B4D5C] bg-[#141D24] hover:border-[#D9AD5B] text-[#F2ECE0] font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Dunia
          </button>
          <button
            type="button"
            onClick={onEnterWorld}
            className="flex-[1.7] h-12 rounded-xl bg-[#56C27D] hover:bg-[#6ad190] text-[#0D1318] font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Masuk ke Dunia Hidup
          </button>
        </div>
      </div>
    </div>
  );
};
