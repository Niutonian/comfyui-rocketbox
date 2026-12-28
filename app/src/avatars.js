// Avatar catalog, filtering and metadata management for Rocketbox Studio

export const LOD_LEVELS = [
  { id: 'full', label: 'Full (175 Shapes)', desc: 'All facial blendshapes, ARKit & Action Units' },
  { id: 'high', label: 'High (Detailed)', desc: 'Highest resolution mesh and textures' },
  { id: 'mid', label: 'Mid (Balanced)', desc: 'Optimized balance of detail and performance' },
  { id: 'low', label: 'Low (Lightweight)', desc: 'Fast loading low-poly mesh' },
];

export const DEFAULT_LOD = 'full';

export const displayName = (id) => id.replace(/_/g, ' ');

export function guessMetadata(id) {
  const lower = id.toLowerCase();
  const gender = /(^|_)female(_|$)/.test(lower) ? 'female' : /(^|_)male(_|$)/.test(lower) ? 'male' : 'neutral';
  const age = /(^|_)child(_|$)/.test(lower) ? 'child' : 'adult';
  let profession = null;
  const parts = id.split('_');
  if (parts.length > 2 && parts[0] !== 'Female' && parts[0] !== 'Male') {
    profession = parts[0].toLowerCase();
  }
  return {
    id,
    name: displayName(id),
    gender,
    age,
    profession,
    category: profession ? 'professions' : age === 'child' ? 'children' : 'adults',
  };
}

export function getAllAvatars(catalogList = [], report = null) {
  const reportMap = new Map((report?.avatars ?? []).map((a) => [a.name, a]));
  return catalogList.map((item) => {
    const reportData = reportMap.get(item.id);
    const lods = item.lods ?? (reportData?.lods ? Object.keys(reportData.lods) : ['full', 'high', 'mid', 'low']);
    return {
      ...guessMetadata(item.id),
      ...item,
      name: displayName(item.id),
      lods,
      report: reportData,
    };
  });
}

export function filterAvatars(avatars, query, filters = {}) {
  const q = (query ?? '').toLowerCase().trim();
  return avatars.filter((a) => {
    if (filters.gender && filters.gender !== 'all' && a.gender !== filters.gender) return false;
    if (filters.age && filters.age !== 'all' && a.age !== filters.age) return false;
    if (filters.profession && filters.profession !== 'all') {
      if (filters.profession === 'none' && a.profession) return false;
      if (filters.profession !== 'none' && a.profession !== filters.profession) return false;
    }
    if (q) {
      const haystack = `${a.id} ${a.name} ${a.gender} ${a.age} ${a.profession ?? ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function getProfessions(avatars) {
  const set = new Set();
  for (const a of avatars) {
    if (a.profession) set.add(a.profession);
  }
  return [...set].sort();
}
