import type { SalvageInventory } from './HeroKits';
import type { TimeOfDayKind, WeatherKind } from './simulation';
import type { CampaignWorldSnapshot } from './worldBuilder';

export const CAMPAIGN_STORAGE_KEY = 'frosthold.campaignSave.v2';

export interface CampaignSaveData {
  version: 2;
  savedAt: string;
  weather: WeatherKind;
  timeOfDay: TimeOfDayKind;
  temperatureC: number;
  torchesLit: boolean;
  mistEnabled: boolean;
  autoCycleWeather: boolean;
  autoCycleTime: boolean;
  sirenCycleCount: number;
  inventory: SalvageInventory;
  world: CampaignWorldSnapshot;
}

function getSafeStorage(storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  if (storageOverride) return storageOverride;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function serializeCampaignSave(data: CampaignSaveData): string {
  return JSON.stringify(data);
}

export function parseCampaignSave(raw: string | null | undefined): CampaignSaveData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CampaignSaveData>;
    if (!parsed || parsed.version !== 2 || !parsed.world || !parsed.inventory) {
      return null;
    }
    return parsed as CampaignSaveData;
  } catch {
    return null;
  }
}

export function loadCampaignSave(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): CampaignSaveData | null {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return null;
  try {
    return parseCampaignSave(storage.getItem(CAMPAIGN_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveCampaignState(
  data: CampaignSaveData,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): boolean {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return false;
  try {
    storage.setItem(CAMPAIGN_STORAGE_KEY, serializeCampaignSave(data));
    return true;
  } catch {
    return false;
  }
}

export function clearCampaignSave(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): boolean {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return false;
  try {
    storage.removeItem(CAMPAIGN_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
