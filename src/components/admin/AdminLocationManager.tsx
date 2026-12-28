import React, { useMemo, useState } from 'react';
import {
  MapPin,
  Plus,
  Search,
  Edit3,
  Trash2,
  Download,
  Upload,
  CheckCircle2,
  EyeOff,
  Eye,
  Settings,
  Info,
  GitMerge,
  FolderInput,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  CoordinateSource,
  LocationLevel,
  LocationNode,
  LocationSourceClassification,
} from '../../types';
import {
  exportLocationsToCsv,
  exportLocationsToGeoJson,
  getAllCounties,
  getBoundaryReviewLocations,
  getCountyCoverageSummary,
  getProviderCountsByLocationId,
  getTownsByCountyId,
  hasValidCoordinates,
  parseLocationsFromCsv,
  parseLocationsFromGeoJson,
  searchLocations,
} from '../../services/locationService';
import {
  DEFAULT_MAP_TILE_CONFIG,
  isPriorityCounty,
  slugifyLoc,
} from '../../data/kenyaLocations';
import { LOCATION_REFERENCE_LINKS } from '../../data/kenyaLocationsPhase2';
import { LocationPickerMap } from '../map/LocationPickerMap';
import { Modal } from '../ui/Modal';

type AdminLocView = 'directory' | 'coverage' | 'boundary_review' | 'empty_areas';
type SortOption = 'county_asc' | 'name_asc' | 'level' | 'providers_desc' | 'updated_desc';

const SOURCE_LABELS: Record<LocationSourceClassification, string> = {
  KNBS_CENSUS_2019: 'KNBS Census 2019',
  COUNTY_DOCUMENT: 'County Document',
  CURATED_SUPPLEMENTAL: 'Curated Supplemental',
  ADMIN_REVIEW_REQUIRED: 'Review Required',
};

export const AdminLocationManager: React.FC = () => {
  const {
    db,
    addLocation,
    updateLocation,
    deleteLocation,
    mergeLocations,
    moveLocationParent,
    resolveBoundaryReview,
    toggleLocationActive,
    importLocations,
    updateMapTileConfig,
    pushToast,
  } = useApp();

  const [view, setView] = useState<AdminLocView>('directory');
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<'' | LocationLevel>('');
  const [countyFilter, setCountyFilter] = useState('');
  const [coordFilter, setCoordFilter] = useState<'all' | 'with_coords' | 'no_coords'>('all');
  const [sourceFilter, setSourceFilter] = useState<'' | LocationSourceClassification>('');
  const [providerFilter, setProviderFilter] = useState<'all' | 'assigned' | 'unassigned'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('county_asc');
  const [coverageFilter, setCoverageFilter] = useState<'all' | 'priority' | 'other'>('all');
  const [expandedCountyId, setExpandedCountyId] = useState<string | null>('loc-county-nairobi');

  // Boundary review resolution modal state
  const [reviewingLoc, setReviewingLoc] = useState<LocationNode | null>(null);
  const [reviewCountyId, setReviewCountyId] = useState('');
  const [reviewEvidence, setReviewEvidence] = useState('');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<LocationNode | null>(null);
  const [tileSettingsOpen, setTileSettingsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<LocationNode | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState('');

  // Merge modal state
  const [mergeSource, setMergeSource] = useState<LocationNode | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState('');

  // Move parent modal state
  const [moveTarget, setMoveTarget] = useState<LocationNode | null>(null);
  const [newParentId, setNewParentId] = useState('');

  // Form state
  const [country, setCountry] = useState('Kenya');
  const [level, setLevel] = useState<LocationLevel>('neighbourhood');
  const [selectedCountyId, setSelectedCountyId] = useState('loc-county-nairobi');
  const [selectedTownId, setSelectedTownId] = useState('loc-town-nairobi-nairobi');
  const [countyNameInput, setCountyNameInput] = useState('Nairobi');
  const [townNameInput, setTownNameInput] = useState('Nairobi City');
  const [neighbourhoodInput, setNeighbourhoodInput] = useState('');
  const [altNamesInput, setAltNamesInput] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [publicDisplay, setPublicDisplay] = useState(true);
  const [mapVisible, setMapVisible] = useState(false);
  const [coordinateSource, setCoordinateSource] = useState<CoordinateSource>('unset');

  // Tile provider editor
  const [tileName, setTileName] = useState(db.mapTileConfig.providerName);
  const [tileUrl, setTileUrl] = useState(db.mapTileConfig.tileUrlTemplate);
  const [tileAttr, setTileAttr] = useState(db.mapTileConfig.attribution);
  const [tileMaxZoom, setTileMaxZoom] = useState(db.mapTileConfig.maxZoom);

  const counties = useMemo(() => getAllCounties(db.locations), [db.locations]);
  const coverageRows = useMemo(
    () => getCountyCoverageSummary(db.locations, db.providers),
    [db.locations, db.providers]
  );
  const providerCounts = useMemo(
    () => getProviderCountsByLocationId(db.locations, db.providers),
    [db.locations, db.providers]
  );

  const townCount = useMemo(
    () =>
      db.locations.filter((l) => l.level === 'town' && l.reviewStatus !== 'boundary_review').length,
    [db.locations]
  );
  const neighbourhoodCount = useMemo(
    () => db.locations.filter((l) => l.level === 'neighbourhood').length,
    [db.locations]
  );
  const pinnedCount = useMemo(
    () => db.locations.filter((l) => hasValidCoordinates(l.latitude, l.longitude)).length,
    [db.locations]
  );
  const awaitingCoordsCount = db.locations.length - pinnedCount;
  const boundaryReviewList = useMemo(
    () => getBoundaryReviewLocations(db.locations),
    [db.locations]
  );
  const unresolvedBoundaryCount = useMemo(
    () => boundaryReviewList.filter((l) => l.reviewStatus === 'boundary_review').length,
    [boundaryReviewList]
  );
  const populatedCountiesCount = useMemo(
    () => coverageRows.filter((r) => r.townCount > 0 || r.neighbourhoodCount > 0).length,
    [coverageRows]
  );

  const filteredCoverage = useMemo(
    () =>
      coverageRows.filter((r) => {
        if (coverageFilter === 'priority' && !r.isPriority) return false;
        if (coverageFilter === 'other' && r.isPriority) return false;
        if (query.trim() && !r.county.toLowerCase().includes(query.trim().toLowerCase())) {
          return false;
        }
        return true;
      }),
    [coverageRows, coverageFilter, query]
  );

  const filtered = useMemo(() => {
    const base = searchLocations(db.locations, query, {
      level: levelFilter,
      countyId: countyFilter || undefined,
    });
    const list = base.filter((l) => {
      if (l.reviewStatus === 'boundary_review') return false;
      if (view === 'empty_areas') {
        if (l.level === 'county') return false;
        if ((providerCounts[l.id] || 0) > 0) return false;
      }
      if (coordFilter === 'with_coords' && !hasValidCoordinates(l.latitude, l.longitude)) return false;
      if (coordFilter === 'no_coords' && hasValidCoordinates(l.latitude, l.longitude)) return false;
      if (sourceFilter && (l.sourceClassification || 'CURATED_SUPPLEMENTAL') !== sourceFilter) {
        return false;
      }
      if (providerFilter === 'assigned' && (providerCounts[l.id] || 0) === 0) return false;
      if (providerFilter === 'unassigned' && (providerCounts[l.id] || 0) > 0) return false;
      return true;
    });

    const rank: Record<LocationLevel, number> = { county: 0, town: 1, neighbourhood: 2 };
    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return (a.name || a.county).localeCompare(b.name || b.county);
      if (sortBy === 'level') {
        if (rank[a.level] !== rank[b.level]) return rank[a.level] - rank[b.level];
        return (a.name || a.county).localeCompare(b.name || b.county);
      }
      if (sortBy === 'providers_desc') {
        return (providerCounts[b.id] || 0) - (providerCounts[a.id] || 0);
      }
      if (sortBy === 'updated_desc') {
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      }
      if (a.county !== b.county) return a.county.localeCompare(b.county);
      if (rank[a.level] !== rank[b.level]) return rank[a.level] - rank[b.level];
      return (a.name || a.neighbourhood || a.town || a.county).localeCompare(
        b.name || b.neighbourhood || b.town || b.county
      );
    });
  }, [db.locations, query, levelFilter, countyFilter, coordFilter, sourceFilter, providerFilter, sortBy, view, providerCounts]);

  const editorTowns = useMemo(
    () => getTownsByCountyId(db.locations, selectedCountyId, { activeOnly: false }),
    [db.locations, selectedCountyId]
  );

  const openCreateModal = (
    presetLevel: LocationLevel = 'neighbourhood',
    presetCountyId?: string,
    presetTownId?: string
  ) => {
    setEditingLoc(null);
    setCountry('Kenya');
    setLevel(presetLevel);

    const cid = presetCountyId || countyFilter || 'loc-county-nairobi';
    const cNode = counties.find((c) => c.id === cid) || counties[0];
    setSelectedCountyId(cNode?.id || '');
    setCountyNameInput(cNode?.county || '');

    const cTowns = cNode ? getTownsByCountyId(db.locations, cNode.id, { activeOnly: false }) : [];
    const tNode =
      (presetTownId && cTowns.find((t) => t.id === presetTownId)) || cTowns[0] || null;
    setSelectedTownId(presetLevel === 'county' ? '' : tNode?.id || '');
    setTownNameInput(presetLevel === 'county' ? '' : tNode?.name || tNode?.town || '');

    setNeighbourhoodInput('');
    setAltNamesInput('');
    setLatitude(null);
    setLongitude(null);
    setDescription('');
    setIsActive(true);
    setPublicDisplay(true);
    setMapVisible(false);
    setCoordinateSource('unset');
    setEditorOpen(true);
  };

  const openEditModal = (loc: LocationNode) => {
    setEditingLoc(loc);
    setCountry(loc.country);
    setLevel(loc.level);
    setSelectedCountyId(loc.countyId);
    setCountyNameInput(loc.county);
    setSelectedTownId(loc.level === 'neighbourhood' ? loc.parentId || '' : loc.level === 'town' ? loc.id : '');
    setTownNameInput(loc.town);
    setNeighbourhoodInput(loc.neighbourhood);
    setAltNamesInput((loc.alternateNames || []).join(', '));
    setLatitude(loc.latitude);
    setLongitude(loc.longitude);
    setDescription(loc.description || '');
    setIsActive(loc.isActive);
    setPublicDisplay(loc.publicDisplay !== false);
    setMapVisible(loc.mapVisible);
    setCoordinateSource(loc.coordinateSource);
    setEditorOpen(true);
  };

  const handleSaveLocation = (e: React.FormEvent) => {
    e.preventDefault();
    const countyObj = counties.find((c) => c.id === selectedCountyId);
    const resolvedCounty = (level === 'county' ? countyNameInput : countyObj?.county || countyNameInput).trim();
    if (!resolvedCounty) {
      pushToast('error', 'County is required');
      return;
    }

    const parentTownObj = editorTowns.find((t) => t.id === selectedTownId);
    const resolvedTown =
      level === 'county'
        ? ''
        : level === 'town'
        ? townNameInput.trim()
        : (parentTownObj?.name || parentTownObj?.town || townNameInput).trim();

    if (level === 'town' && !resolvedTown) {
      pushToast('error', 'City or town name is required');
      return;
    }
    if (level === 'neighbourhood' && !neighbourhoodInput.trim()) {
      pushToast('error', 'Neighbourhood / estate name is required');
      return;
    }

    const hasCoords = hasValidCoordinates(latitude, longitude);
    const resolvedCoordinateSource: CoordinateSource = hasCoords
      ? coordinateSource === 'unset'
        ? 'admin_map_picker'
        : coordinateSource
      : 'unset';
    const alternateNames = altNamesInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const countyId =
      level === 'county'
        ? editingLoc?.id || `loc-county-${slugifyLoc(resolvedCounty)}`
        : selectedCountyId || `loc-county-${slugifyLoc(resolvedCounty)}`;
    const parentId =
      level === 'county'
        ? null
        : level === 'town'
        ? countyId
        : parentTownObj?.id || `loc-town-${slugifyLoc(resolvedCounty)}-${slugifyLoc(resolvedTown)}`;

    const payload: Partial<LocationNode> & { county: string; level: LocationLevel } = {
      country: country.trim() || 'Kenya',
      county: resolvedCounty,
      countyId,
      parentId,
      town: resolvedTown,
      neighbourhood: level === 'neighbourhood' ? neighbourhoodInput.trim() : '',
      name:
        level === 'neighbourhood'
          ? neighbourhoodInput.trim()
          : level === 'town'
          ? resolvedTown
          : resolvedCounty,
      level,
      alternateNames,
      latitude: hasCoords ? latitude : null,
      longitude: hasCoords ? longitude : null,
      coordinateSource: resolvedCoordinateSource,
      approximateLocation: true,
      description: description.trim() || undefined,
      mapVisible: hasCoords ? mapVisible : false,
      publicDisplay,
      isActive,
    };

    if (editingLoc) {
      updateLocation(editingLoc.id, payload);
    } else {
      const id =
        level === 'county'
          ? `loc-county-${slugifyLoc(resolvedCounty)}`
          : level === 'town'
          ? `loc-town-${slugifyLoc(resolvedCounty)}-${slugifyLoc(resolvedTown)}`
          : `loc-nbh-${slugifyLoc(resolvedCounty)}-${slugifyLoc(resolvedTown)}-${slugifyLoc(
              neighbourhoodInput.trim()
            )}`;
      addLocation({ ...payload, id });
    }
    setEditorOpen(false);
  };

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const parsed =
        lower.endsWith('.geojson') || lower.endsWith('.json')
          ? parseLocationsFromGeoJson(text)
          : parseLocationsFromCsv(text);
      if (parsed.length === 0) {
        pushToast(
          'error',
          'No valid locations found',
          'Ensure CSV headers include county, town, neighbourhood, latitude, longitude.'
        );
      } else {
        importLocations(parsed);
      }
    } catch {
      pushToast('error', 'Could not read file', 'Please provide a valid CSV or GeoJSON file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveTileConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tileUrl.includes('{z}') || !tileUrl.includes('{x}') || !tileUrl.includes('{y}')) {
      pushToast('error', 'Tile URL must contain {z}, {x}, and {y} placeholders');
      return;
    }
    updateMapTileConfig({
      providerName: tileName.trim() || 'OpenStreetMap',
      tileUrlTemplate: tileUrl.trim(),
      attribution: tileAttr.trim() || DEFAULT_MAP_TILE_CONFIG.attribution,
      maxZoom: Number(tileMaxZoom) || 18,
    });
    setTileSettingsOpen(false);
  };

  const deleteChildrenCount = useMemo(
    () =>
      confirmDelete ? db.locations.filter((l) => l.parentId === confirmDelete.id).length : 0,
    [confirmDelete, db.locations]
  );
  const deleteProviderCount = confirmDelete ? providerCounts[confirmDelete.id] || 0 : 0;
  const reassignOptions = useMemo(() => {
    if (!confirmDelete) return [];
    return db.locations
      .filter((l) => l.level === confirmDelete.level && l.id !== confirmDelete.id)
      .sort((a, b) =>
        `${a.county} ${a.name}`.localeCompare(`${b.county} ${b.name}`)
      );
  }, [confirmDelete, db.locations]);

  const mergeCandidates = useMemo(() => {
    if (!mergeSource) return [];
    return db.locations
      .filter((l) => l.level === mergeSource.level && l.id !== mergeSource.id)
      .sort((a, b) => {
        if (a.countyId === mergeSource.countyId && b.countyId !== mergeSource.countyId) return -1;
        if (b.countyId === mergeSource.countyId && a.countyId !== mergeSource.countyId) return 1;
        return `${a.county} ${a.name}`.localeCompare(`${b.county} ${b.name}`);
      });
  }, [mergeSource, db.locations]);

  const moveParentOptions = useMemo(() => {
    if (!moveTarget) return [];
    if (moveTarget.level === 'town') {
      return counties.filter((c) => c.id !== moveTarget.parentId);
    }
    if (moveTarget.level === 'neighbourhood') {
      return db.locations
        .filter((l) => l.level === 'town' && l.id !== moveTarget.parentId)
        .sort((a, b) => `${a.county} ${a.name}`.localeCompare(`${b.county} ${b.name}`));
    }
    return [];
  }, [moveTarget, counties, db.locations]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#262626]">
            Kenya Location Directory — All 47 Counties
          </h2>
          <p className="text-sm text-[#737373] mt-0.5">
            Country → County → Town / City / Urban Centre → Neighbourhood / Estate / Locality.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openCreateModal('county')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626] hover:bg-[#FAFAFA]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add county</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('town')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626] hover:bg-[#FAFAFA]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add town</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('neighbourhood')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ig-gradient text-white hover:brightness-95"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add locality</span>
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Counties populated', value: `${populatedCountiesCount} / ${counties.length}` },
          { label: 'Towns / centres', value: townCount },
          { label: 'Localities / areas', value: neighbourhoodCount },
          { label: 'Verified map pins', value: pinnedCount },
          { label: 'Awaiting coords', value: awaitingCoordsCount },
          { label: 'Boundary review', value: unresolvedBoundaryCount },
        ].map((stat) => (
          <div key={stat.label} className="bg-white rounded-xl border border-[#DBDBDB] p-4">
            <p className="text-[11px] text-[#737373] font-medium">{stat.label}</p>
            <p className="font-mono-num text-xl font-bold text-[#262626] mt-1">{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Source & Scope Disclosure */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] px-4 py-3 flex items-start gap-2.5 text-xs text-[#737373]">
        <Info className="w-4 h-4 text-[#5B51D8] shrink-0 mt-0.5" />
        <div className="space-y-1.5 leading-relaxed">
          <p>
            Phase 1 retains the initial 15 priority counties selected using{' '}
            <strong className="text-[#262626]">KNBS urban-population data</strong> (not measured
            TrustMatePlus demand). Phase 2 extends coverage to all remaining 32 counties with zero
            fabricated coordinates; supplemental localities are labeled separately from official
            census urban centres, and unresolved cross-county centres stay in Boundary Review.
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {LOCATION_REFERENCE_LINKS.map((ref) => (
              <a
                key={ref.url}
                href={ref.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#5B51D8] font-medium hover:underline"
              >
                <span>{ref.label}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* View tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#DBDBDB] pb-3">
        {[
          {
            id: 'directory' as AdminLocView,
            label: `All locations (${db.locations.length - unresolvedBoundaryCount})`,
          },
          { id: 'coverage' as AdminLocView, label: `County coverage (${counties.length})` },
          {
            id: 'boundary_review' as AdminLocView,
            label: `Boundary review (${boundaryReviewList.length})`,
          },
          {
            id: 'empty_areas' as AdminLocView,
            label: `Areas with 0 providers (${
              db.locations.filter(
                (l) =>
                  l.level !== 'county' &&
                  l.reviewStatus !== 'boundary_review' &&
                  (providerCounts[l.id] || 0) === 0
              ).length
            })`,
          },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setView(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              view === t.id
                ? 'bg-[#262626] text-white'
                : 'bg-white border border-[#DBDBDB] text-[#262626] hover:bg-[#FAFAFA]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Import / Export / Tile bar */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:bg-[#EFEFEF]">
            <Upload className="w-3.5 h-3.5" />
            <span>Import CSV / GeoJSON</span>
            <input
              type="file"
              accept=".csv,.geojson,.json"
              className="hidden"
              onChange={handleImportFile}
            />
          </label>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                'trustmateplus-kenya-locations.csv',
                exportLocationsToCsv(db.locations),
                'text/csv'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:bg-[#EFEFEF]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                'trustmateplus-kenya-locations.geojson',
                exportLocationsToGeoJson(db.locations),
                'application/geo+json'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:bg-[#EFEFEF]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export GeoJSON</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setTileName(db.mapTileConfig.providerName);
            setTileUrl(db.mapTileConfig.tileUrlTemplate);
            setTileAttr(db.mapTileConfig.attribution);
            setTileMaxZoom(db.mapTileConfig.maxZoom);
            setTileSettingsOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#5B51D8] border border-[#5B51D8]/30 bg-[#5B51D8]/5 hover:bg-[#5B51D8]/10"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Tile provider: {db.mapTileConfig.providerName}</span>
        </button>
      </div>

      {/* COUNTY COVERAGE TABLE */}
      {view === 'coverage' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter counties…"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div className="flex items-center gap-2">
              {(['all', 'priority', 'other'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCoverageFilter(k)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    coverageFilter === k
                      ? 'bg-[#262626] border-[#262626] text-white'
                      : 'bg-[#FAFAFA] border-[#DBDBDB] text-[#262626]'
                  }`}
                >
                  {k === 'all' ? 'All 47' : k === 'priority' ? 'Phase 1 (15)' : 'Phase 2 (32)'}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm min-w-[760px]">
                <thead className="bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wide text-[#737373] border-b border-[#DBDBDB]">
                  <tr>
                    <th className="px-4 py-3">County</th>
                    <th className="px-4 py-3 text-right">Towns</th>
                    <th className="px-4 py-3 text-right">Neighbourhoods</th>
                    <th className="px-4 py-3 text-right">Active listings</th>
                    <th className="px-4 py-3 text-right">Pins / Awaiting</th>
                    <th className="px-4 py-3">Coverage status</th>
                    <th className="px-4 py-3 text-right">Expand</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DBDBDB]">
                  {filteredCoverage.map((row) => {
                    const isOpen = expandedCountyId === row.countyId;
                    const countyTowns = isOpen
                      ? getTownsByCountyId(db.locations, row.countyId, { activeOnly: false })
                      : [];
                    return (
                      <React.Fragment key={row.countyId}>
                        <tr
                          onClick={() => setExpandedCountyId(isOpen ? null : row.countyId)}
                          className="hover:bg-[#FAFAFA] cursor-pointer"
                        >
                          <td className="px-4 py-3 font-semibold text-[#262626]">
                            <span className="inline-flex items-center gap-2">
                              {isOpen ? (
                                <ChevronDown className="w-4 h-4 text-[#E1306C]" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-[#737373]" />
                              )}
                              <span>{row.county}</span>
                              <span
                                className={`text-[10px] font-semibold ${
                                  row.isPriority ? 'text-[#833AB4]' : 'text-[#737373]'
                                }`}
                              >
                                {row.phaseLabel}
                              </span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num text-[#262626]">
                            {row.townCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num text-[#262626]">
                            {row.neighbourhoodCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num text-[#262626]">
                            {row.activeListings}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num text-xs">
                            <span className="text-[#262626]">{row.verifiedPins}</span>
                            <span className="text-[#737373]"> / {row.awaitingCoords}</span>
                          </td>
                          <td className="px-4 py-3 text-xs font-medium">
                            <span
                              className={
                                row.coverageStatus === 'Deeply populated'
                                  ? 'text-[#5B51D8]'
                                  : row.coverageStatus === 'Populated'
                                  ? 'text-[#833AB4]'
                                  : row.coverageStatus === 'Initial coverage'
                                  ? 'text-[#E1306C]'
                                  : 'text-[#737373]'
                              }
                            >
                              {row.coverageStatus}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCreateModal('town', row.countyId);
                              }}
                              className="text-xs font-semibold text-[#E1306C] hover:underline"
                            >
                              + Add town
                            </button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-[#FAFAFA]">
                            <td colSpan={7} className="px-6 py-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-[#262626]">
                                  Towns &amp; localities in {row.county} County
                                </p>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openCreateModal('town', row.countyId)}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
                                  >
                                    + Town
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openCreateModal('neighbourhood', row.countyId)}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold ig-gradient text-white"
                                  >
                                    + Locality
                                  </button>
                                </div>
                              </div>
                              {countyTowns.length === 0 ? (
                                <p className="text-xs text-[#737373]">
                                  No towns added under {row.county} yet. Click “+ Town” to expand this county.
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                  {countyTowns.map((t) => {
                                    const areas = db.locations
                                      .filter((l) => l.level === 'neighbourhood' && l.parentId === t.id)
                                      .sort((a, b) => a.name.localeCompare(b.name));
                                    return (
                                      <div
                                        key={t.id}
                                        className="bg-white rounded-lg border border-[#DBDBDB] p-3 space-y-2"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <p className="text-xs font-bold text-[#262626]">
                                            {t.name}{' '}
                                            <span className="font-mono-num font-normal text-[#737373]">
                                              ({areas.length})
                                            </span>
                                          </p>
                                          <button
                                            type="button"
                                            onClick={() => openCreateModal('neighbourhood', row.countyId, t.id)}
                                            className="text-[11px] font-semibold text-[#5B51D8] hover:underline"
                                          >
                                            + Area
                                          </button>
                                        </div>
                                        {areas.length > 0 ? (
                                          <p className="text-[11px] text-[#737373] leading-relaxed">
                                            {areas.map((a) => a.name).join(' · ')}
                                          </p>
                                        ) : (
                                          <p className="text-[11px] text-[#737373]/80 italic">
                                            No sub-areas added yet.
                                          </p>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* BOUNDARY REVIEW QUEUE */}
      {view === 'boundary_review' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 flex items-start gap-3 text-xs text-[#737373]">
            <ShieldAlert className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Cross-county urban centres from KNBS census reporting are held here to prevent
              duplicate records or incorrect county assignments. Unresolved entries have{' '}
              <strong className="text-[#262626]">publicDisplay = false</strong> so they stay out of
              county-specific public filters until confirmed with trusted administrative evidence.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm min-w-[760px]">
                <thead className="bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wide text-[#737373] border-b border-[#DBDBDB]">
                  <tr>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Candidate counties</th>
                    <th className="px-4 py-3">Current parent</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Notes</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DBDBDB]">
                  {boundaryReviewList.map((loc) => {
                    const unresolved = loc.reviewStatus === 'boundary_review';
                    const resolved = Boolean(loc.boundaryReview?.resolvedAt);
                    return (
                      <tr key={loc.id} className="hover:bg-[#FAFAFA] align-top">
                        <td className="px-4 py-3.5 font-semibold text-[#262626] whitespace-nowrap">
                          {loc.name}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#262626] whitespace-nowrap">
                          {(loc.boundaryReview?.candidateCounties || []).join(' / ') || '—'}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#737373] whitespace-nowrap">
                          {unresolved ? 'Unassigned (hidden publicly)' : `${loc.county} County`}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold whitespace-nowrap">
                          {unresolved ? (
                            <span className="text-[#E1306C]">Awaiting confirmation</span>
                          ) : resolved ? (
                            <span className="text-[#5B51D8]">Confirmed</span>
                          ) : (
                            <span className="text-[#833AB4]">Retained · Flagged</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#737373] max-w-md leading-relaxed">
                          <p>{loc.boundaryReview?.reason}</p>
                          {loc.boundaryReview?.evidenceNote && (
                            <p className="mt-1 text-[#262626]">
                              <strong>Evidence:</strong> {loc.boundaryReview.evidenceNote}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setReviewingLoc(loc);
                              const firstCand = loc.boundaryReview?.candidateCounties?.[0];
                              const candMatch = firstCand
                                ? counties.find(
                                    (c) => c.county.toLowerCase() === firstCand.toLowerCase()
                                  )
                                : null;
                              setReviewCountyId(
                                unresolved
                                  ? candMatch?.id || ''
                                  : loc.countyId !== 'loc-boundary-review'
                                  ? loc.countyId
                                  : candMatch?.id || ''
                              );
                              setReviewEvidence(loc.boundaryReview?.evidenceNote || '');
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626] hover:bg-[#FAFAFA]"
                          >
                            {unresolved ? 'Confirm county' : 'Update decision'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DIRECTORY & EMPTY AREAS TABLE */}
      {(view === 'directory' || view === 'empty_areas') && (
        <>
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, county, alternate spelling…"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as '' | LocationLevel)}
              className="px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="">All levels</option>
              <option value="county">Counties</option>
              <option value="town">Towns / cities</option>
              <option value="neighbourhood">Neighbourhoods</option>
            </select>
            <select
              value={countyFilter}
              onChange={(e) => setCountyFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="">All counties ({counties.length})</option>
              {counties.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.county}
                  {isPriorityCounty(c.county) ? ' ★' : ''}
                </option>
              ))}
            </select>
            <select
              value={coordFilter}
              onChange={(e) => setCoordFilter(e.target.value as typeof coordFilter)}
              className="px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="all">All coordinates</option>
              <option value="with_coords">With verified pin</option>
              <option value="no_coords">Awaiting coords</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="county_asc">Sort: County</option>
              <option value="name_asc">Sort: Name A–Z</option>
              <option value="level">Sort: Level</option>
              <option value="providers_desc">Sort: Providers</option>
              <option value="updated_desc">Sort: Recently updated</option>
            </select>
          </div>

          {view === 'directory' && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[#737373]">Provider coverage:</span>
                {(['all', 'assigned', 'unassigned'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setProviderFilter(k)}
                    className={`px-3 py-1 rounded-lg font-semibold border ${
                      providerFilter === k
                        ? 'bg-[#262626] border-[#262626] text-white'
                        : 'bg-white border-[#DBDBDB] text-[#262626]'
                    }`}
                  >
                    {k === 'all' ? 'All' : k === 'assigned' ? 'With providers' : 'No providers yet'}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[#737373]">Source:</span>
                <select
                  value={sourceFilter}
                  onChange={(e) =>
                    setSourceFilter(e.target.value as '' | LocationSourceClassification)
                  }
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DBDBDB] bg-white text-[#262626]"
                >
                  <option value="">All sources</option>
                  <option value="KNBS_CENSUS_2019">KNBS Census 2019</option>
                  <option value="COUNTY_DOCUMENT">County Document</option>
                  <option value="CURATED_SUPPLEMENTAL">Curated Supplemental</option>
                  <option value="ADMIN_REVIEW_REQUIRED">Review Required</option>
                </select>
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DBDBDB] flex flex-wrap items-center justify-between gap-2 text-xs text-[#737373]">
              <span>Showing {filtered.length} locations</span>
              <span>Structured for Supabase / PostGIS · Idempotent seed</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm min-w-[880px]">
                <thead className="bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wide text-[#737373] border-b border-[#DBDBDB]">
                  <tr>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Level</th>
                    <th className="px-4 py-3">Parent / County</th>
                    <th className="px-4 py-3 text-right">Providers</th>
                    <th className="px-4 py-3">Approx. Coordinates</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DBDBDB]">
                  {filtered.slice(0, 150).map((loc) => {
                    const pinned = hasValidCoordinates(loc.latitude, loc.longitude);
                    const provCount = providerCounts[loc.id] || 0;
                    return (
                      <tr key={loc.id} className="hover:bg-[#FAFAFA]">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#262626]">{loc.name}</p>
                          <p className="text-[11px] text-[#737373] line-clamp-1">
                            {SOURCE_LABELS[loc.sourceClassification || 'CURATED_SUPPLEMENTAL']}
                            {loc.alternateNames && loc.alternateNames.length > 0
                              ? ` · Also: ${loc.alternateNames.join(', ')}`
                              : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 capitalize text-xs text-[#737373]">
                          {(loc.locationType || loc.level).replace(/_/g, ' ')}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#262626]">
                          {loc.level === 'county'
                            ? 'Kenya'
                            : loc.level === 'town'
                            ? `${loc.county} County`
                            : `${loc.town}, ${loc.county}`}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num text-xs">
                          <span className={provCount > 0 ? 'font-bold text-[#262626]' : 'text-[#737373]'}>
                            {provCount}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono-num text-xs">
                          {pinned ? (
                            <span className="inline-flex items-center gap-1 text-[#262626]">
                              <MapPin className="w-3.5 h-3.5 text-[#E1306C]" />
                              {loc.latitude?.toFixed(4)}, {loc.longitude?.toFixed(4)}
                            </span>
                          ) : (
                            <span className="text-[#737373]">Awaiting coords</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {loc.isActive ? (
                            <span className="inline-flex items-center gap-1 text-[#262626] font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#5B51D8]" />
                              {loc.publicDisplay ? 'Active' : 'Hidden'}
                            </span>
                          ) : (
                            <span className="text-[#737373]">Inactive</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => toggleLocationActive(loc.id)}
                              title={loc.isActive ? 'Deactivate' : 'Activate'}
                              className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#262626] hover:bg-[#FAFAFA]"
                            >
                              {loc.isActive ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                            {loc.level !== 'county' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMoveTarget(loc);
                                  setNewParentId('');
                                }}
                                title="Move to another parent"
                                className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#5B51D8] hover:bg-[#5B51D8]/5"
                              >
                                <FolderInput className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setMergeSource(loc);
                                setMergeTargetId('');
                              }}
                              title="Merge duplicate into another record"
                              className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#833AB4] hover:bg-[#833AB4]/5"
                            >
                              <GitMerge className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(loc)}
                              title="Edit location & pin"
                              className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#262626] hover:bg-[#FAFAFA]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDelete(loc);
                                setReassignTargetId('');
                              }}
                              title="Delete location"
                              className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#E1306C] hover:bg-[#E1306C]/5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filtered.length > 150 && (
                <p className="px-4 py-3 text-xs text-[#737373] border-t border-[#DBDBDB]">
                  Showing first 150 of {filtered.length} matching records. Use the search or county
                  filter to narrow results.
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {/* Create / Edit Location Modal */}
      <Modal
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingLoc ? `Edit location: ${editingLoc.name}` : 'Add location to Kenya directory'}
        subtitle="Use consistent parent-child assignments. Leave coordinates blank if unverified."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveLocation} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Country</label>
              <input
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Level</label>
              <select
                value={level}
                disabled={Boolean(editingLoc)}
                onChange={(e) => {
                  const nextLevel = e.target.value as LocationLevel;
                  setLevel(nextLevel);
                  if (nextLevel === 'town') setTownNameInput('');
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] disabled:opacity-60"
              >
                <option value="county">County</option>
                <option value="town">Town / City / Urban Centre</option>
                <option value="neighbourhood">Neighbourhood / Estate / Locality</option>
              </select>
            </div>

            {level === 'county' ? (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#262626] mb-1">
                  County name *
                </label>
                <input
                  required
                  value={countyNameInput}
                  onChange={(e) => setCountyNameInput(e.target.value)}
                  placeholder="e.g. Nairobi"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#262626] mb-1">
                  Parent County *
                </label>
                <select
                  required
                  value={selectedCountyId}
                  onChange={(e) => {
                    const nextCid = e.target.value;
                    setSelectedCountyId(nextCid);
                    const c = counties.find((x) => x.id === nextCid);
                    setCountyNameInput(c?.county || '');
                    const towns = getTownsByCountyId(db.locations, nextCid, { activeOnly: false });
                    setSelectedTownId(towns[0]?.id || '');
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                >
                  {counties.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.county}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {level === 'town' && (
              <div>
                <label className="block text-xs font-semibold text-[#262626] mb-1">
                  Town / City Name *
                </label>
                <input
                  required
                  value={townNameInput}
                  onChange={(e) => setTownNameInput(e.target.value)}
                  placeholder="e.g. Ruiru, Eldoret, Molo"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                />
              </div>
            )}

            {level === 'neighbourhood' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#262626] mb-1">
                    Parent Town / City *
                  </label>
                  <select
                    required
                    value={selectedTownId}
                    onChange={(e) => {
                      setSelectedTownId(e.target.value);
                      const t = editorTowns.find((x) => x.id === e.target.value);
                      setTownNameInput(t?.name || t?.town || '');
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                  >
                    <option value="">Select parent town</option>
                    {editorTowns.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#262626] mb-1">
                    Neighbourhood / Estate / Locality *
                  </label>
                  <input
                    required
                    value={neighbourhoodInput}
                    onChange={(e) => setNeighbourhoodInput(e.target.value)}
                    placeholder="e.g. Karen, Membley, Nyali"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                  />
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">
                Alternative names / spellings (comma separated)
              </label>
              <input
                value={altNamesInput}
                onChange={(e) => setAltNamesInput(e.target.value)}
                placeholder="e.g. Langata, Lang'ata Estate"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">
                Description (optional)
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief public area description"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">
                Latitude (optional)
              </label>
              <input
                type="number"
                step="0.0001"
                value={latitude ?? ''}
                onChange={(e) => setLatitude(e.target.value === '' ? null : Number(e.target.value))}
                placeholder="Leave blank if unverified"
                className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">
                Longitude (optional)
              </label>
              <input
                type="number"
                step="0.0001"
                value={longitude ?? ''}
                onChange={(e) =>
                  setLongitude(e.target.value === '' ? null : Number(e.target.value))
                }
                placeholder="Leave blank if unverified"
                className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">
                Coordinate source
              </label>
              <select
                value={coordinateSource}
                onChange={(e) => setCoordinateSource(e.target.value as CoordinateSource)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              >
                <option value="unset">Not verified / unset</option>
                <option value="admin_map_picker">Admin map picker</option>
                <option value="verified_public">Verified public data</option>
                <option value="imported">Imported CSV / GeoJSON</option>
              </select>
            </div>
          </div>

          <LocationPickerMap
            latitude={latitude}
            longitude={longitude}
            onChange={(lat, lng) => {
              setLatitude(lat);
              setLongitude(lng);
              setCoordinateSource(lat !== null && lng !== null ? 'admin_map_picker' : 'unset');
              setMapVisible(lat !== null && lng !== null);
            }}
            heightClass="h-52"
          />

          <div className="flex flex-wrap items-center gap-6 text-xs text-[#262626]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-[#E1306C]"
              />
              <span>Active</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={publicDisplay}
                onChange={(e) => setPublicDisplay(e.target.checked)}
                className="accent-[#E1306C]"
              />
              <span>Public display</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={mapVisible}
                onChange={(e) => setMapVisible(e.target.checked)}
                className="accent-[#E1306C]"
              />
              <span>Visible on public map</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#DBDBDB]">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#737373]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
            >
              {editingLoc ? 'Save changes' : 'Add location'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Merge Duplicate Modal */}
      <Modal
        isOpen={Boolean(mergeSource)}
        onClose={() => setMergeSource(null)}
        title="Merge duplicate location"
        subtitle="Combine alternate names, move child areas, and preserve all provider assignments."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#737373]">
            Merging <strong className="text-[#262626]">{mergeSource?.name}</strong> (
            {mergeSource?.county}, {mergeSource?.level}) into:
          </p>
          <select
            value={mergeTargetId}
            onChange={(e) => setMergeTargetId(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          >
            <option value="">Select canonical target location…</option>
            {mergeCandidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.level === 'neighbourhood' ? `${c.town}, ` : ''}
                {c.county}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMergeSource(null)}
              className="px-4 py-2 text-sm text-[#737373]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!mergeTargetId}
              onClick={() => {
                if (mergeSource && mergeTargetId) {
                  mergeLocations(mergeSource.id, mergeTargetId);
                }
                setMergeSource(null);
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#833AB4] text-white disabled:opacity-50"
            >
              Merge records
            </button>
          </div>
        </div>
      </Modal>

      {/* Move Parent Modal */}
      <Modal
        isOpen={Boolean(moveTarget)}
        onClose={() => setMoveTarget(null)}
        title="Move location to correct parent"
        subtitle="Reassigns county/town relationships and updates linked providers automatically."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#737373]">
            Move <strong className="text-[#262626]">{moveTarget?.name}</strong> (currently under{' '}
            {moveTarget?.level === 'neighbourhood' ? `${moveTarget.town}, ` : ''}
            {moveTarget?.county}) to:
          </p>
          <select
            value={newParentId}
            onChange={(e) => setNewParentId(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          >
            <option value="">
              {moveTarget?.level === 'town' ? 'Select new county…' : 'Select new parent town…'}
            </option>
            {moveParentOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.level === 'county' ? `${p.county} County` : `${p.name} (${p.county} County)`}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMoveTarget(null)}
              className="px-4 py-2 text-sm text-[#737373]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!newParentId}
              onClick={() => {
                if (moveTarget && newParentId) {
                  moveLocationParent(moveTarget.id, newParentId);
                }
                setMoveTarget(null);
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#5B51D8] text-white disabled:opacity-50"
            >
              Move location
            </button>
          </div>
        </div>
      </Modal>

      {/* Tile Provider Config Modal */}
      <Modal
        isOpen={tileSettingsOpen}
        onClose={() => setTileSettingsOpen(false)}
        title="Configure OpenStreetMap Tile Provider"
        subtitle="Substitute a commercial OSM-derived or self-hosted tile server without rewriting the map."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveTileConfig} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Provider name</label>
            <input
              value={tileName}
              onChange={(e) => setTileName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              HTTPS Tile URL template
            </label>
            <input
              value={tileUrl}
              onChange={(e) => setTileUrl(e.target.value)}
              placeholder="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              className="w-full px-3 py-2 font-mono-num text-xs rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Attribution HTML
            </label>
            <input
              value={tileAttr}
              onChange={(e) => setTileAttr(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Max zoom</label>
            <input
              type="number"
              min={6}
              max={20}
              value={tileMaxZoom}
              onChange={(e) => setTileMaxZoom(Number(e.target.value))}
              className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div className="flex justify-between items-center pt-3 border-t border-[#DBDBDB]">
            <button
              type="button"
              onClick={() => {
                setTileName(DEFAULT_MAP_TILE_CONFIG.providerName);
                setTileUrl(DEFAULT_MAP_TILE_CONFIG.tileUrlTemplate);
                setTileAttr(DEFAULT_MAP_TILE_CONFIG.attribution);
                setTileMaxZoom(DEFAULT_MAP_TILE_CONFIG.maxZoom);
              }}
              className="text-xs font-semibold text-[#737373] hover:text-[#262626]"
            >
              Reset to OSM default
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
            >
              Save tile config
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation modal with reassignment protection */}
      <Modal
        isOpen={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete location"
        subtitle="Protect child areas and existing provider assignments before removal."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-[#262626]">
            Remove <strong>{confirmDelete?.name}</strong> ({confirmDelete?.county})?
          </p>

          {(deleteChildrenCount > 0 || deleteProviderCount > 0) && (
            <div className="p-3 rounded-lg bg-[#FCAF45]/15 border border-[#F77737]/40 text-xs text-[#262626] space-y-2">
              <p className="font-semibold inline-flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-[#F77737]" />
                <span>Linked records detected</span>
              </p>
              <p>
                This location has <strong>{deleteChildrenCount}</strong> child area(s) and{' '}
                <strong>{deleteProviderCount}</strong> provider link(s). Select a replacement
                location below to reassign them safely (otherwise providers keep their text labels
                and lose only the ID link).
              </p>
              <select
                value={reassignTargetId}
                onChange={(e) => setReassignTargetId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#DBDBDB] bg-white"
              >
                <option value="">Leave unassigned (keep provider text label)</option>
                {reassignOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} — {o.county}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#737373]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirmDelete) deleteLocation(confirmDelete.id, reassignTargetId || undefined);
                setConfirmDelete(null);
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#E1306C] text-white"
            >
              Confirm delete
            </button>
          </div>
        </div>
      </Modal>

      {/* Boundary Review Confirmation Modal */}
      <Modal
        isOpen={Boolean(reviewingLoc)}
        onClose={() => setReviewingLoc(null)}
        title={`Confirm parent county: ${reviewingLoc?.name || ''}`}
        subtitle="Use trusted KNBS, IEBC, or county boundary evidence before publishing to county-specific filters."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#737373] leading-relaxed">
            Candidate counties:{' '}
            <strong className="text-[#262626]">
              {(reviewingLoc?.boundaryReview?.candidateCounties || []).join(' / ')}
            </strong>
          </p>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Confirmed county *
            </label>
            <select
              value={reviewCountyId}
              onChange={(e) => setReviewCountyId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="">Select confirmed county…</option>
              {counties.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.county}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Evidence / reference note (optional)
            </label>
            <input
              value={reviewEvidence}
              onChange={(e) => setReviewEvidence(e.target.value)}
              placeholder="e.g. Verified against County Integrated Development Plan"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReviewingLoc(null)}
              className="px-4 py-2 text-sm text-[#737373]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!reviewCountyId}
              onClick={() => {
                if (reviewingLoc && reviewCountyId) {
                  resolveBoundaryReview(reviewingLoc.id, reviewCountyId, reviewEvidence);
                }
                setReviewingLoc(null);
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold ig-gradient text-white disabled:opacity-50"
            >
              Confirm &amp; approve
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
