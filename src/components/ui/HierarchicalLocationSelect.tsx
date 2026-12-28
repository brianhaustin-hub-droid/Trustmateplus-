import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X, MapPin } from 'lucide-react';
import { LocationNode } from '../../types';
import {
  getActiveCounties,
  getNeighbourhoodsByTownId,
  getTownsByCountyId,
  hasValidCoordinates,
  nodeMatchesQuery,
} from '../../services/locationService';

export interface HierarchicalLocationChange {
  countyId: string;
  countyName: string;
  townId: string;
  townName: string;
  neighbourhoodId: string;
  neighbourhoodName: string;
  selectedNode: LocationNode | null;
}

interface HierarchicalLocationSelectProps {
  locations: LocationNode[];
  countyId: string;
  townId: string;
  neighbourhoodId: string;
  onChange: (next: HierarchicalLocationChange) => void;
  showSearch?: boolean;
  compact?: boolean;
  allowAll?: boolean;
  requiredCounty?: boolean;
  publicOnly?: boolean;
  helperNote?: string;
}

interface SearchableOption {
  id: string;
  label: string;
  sublabel?: string;
  node: LocationNode;
}

const SearchableDropdown: React.FC<{
  label: string;
  placeholder: string;
  emptyText: string;
  allLabel: string;
  allowAll: boolean;
  value: string;
  disabled?: boolean;
  options: SearchableOption[];
  compact?: boolean;
  onSelect: (id: string) => void;
}> = ({
  label,
  placeholder,
  emptyText,
  allLabel,
  allowAll,
  value,
  disabled = false,
  options,
  compact = false,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  useEffect(() => {
    if (open && inputRef.current) {
      inputRef.current.focus();
    }
  }, [open]);

  const selected = useMemo(
    () => options.find((o) => o.id === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    if (!search.trim()) return options;
    return options.filter((o) => nodeMatchesQuery(o.node, search));
  }, [options, search]);

  const btnHeight = compact ? 'py-2 px-3 text-xs' : 'py-2.5 px-3 text-sm';

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-[11px] font-semibold text-[#262626] mb-1">
        {label}
      </label>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`w-full ${btnHeight} rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-left flex items-center justify-between gap-2 transition-colors hover:border-[#262626]/40 disabled:opacity-55 disabled:cursor-not-allowed`}
      >
        <span className={`truncate ${selected ? 'text-[#262626] font-medium' : 'text-[#737373]'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {selected && allowAll && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onSelect('');
                setSearch('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onSelect('');
                  setSearch('');
                }
              }}
              className="p-0.5 rounded hover:bg-[#DBDBDB]/60 text-[#737373]"
              aria-label={`Clear ${label}`}
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 text-[#737373] transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && !disabled && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white rounded-xl border border-[#DBDBDB] shadow-lg overflow-hidden">
          <div className="p-2 border-b border-[#DBDBDB] bg-[#FAFAFA]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#737373] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${label.toLowerCase()}…`}
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-[#DBDBDB] bg-white text-[#262626] focus:outline-none focus:border-[#E1306C]"
              />
            </div>
          </div>
          <ul className="max-h-56 overflow-y-auto py-1 divide-y divide-[#FAFAFA]">
            {allowAll && !search.trim() && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onSelect('');
                    setOpen(false);
                    setSearch('');
                  }}
                  className={`w-full px-3 py-2 text-left text-xs hover:bg-[#FAFAFA] ${
                    !value ? 'font-semibold text-[#E1306C] bg-[#E1306C]/5' : 'text-[#737373]'
                  }`}
                >
                  {allLabel}
                </button>
              </li>
            )}
            {filtered.length === 0 ? (
              <li className="px-3 py-3 text-xs text-[#737373] text-center">{emptyText}</li>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.id === value;
                return (
                  <li key={opt.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(opt.id);
                        setOpen(false);
                        setSearch('');
                      }}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-[#FAFAFA] ${
                        isSelected ? 'bg-[#E1306C]/8 text-[#E1306C] font-semibold' : 'text-[#262626]'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {opt.sublabel && (
                        <span className="text-[10px] text-[#737373] shrink-0 whitespace-nowrap">
                          {opt.sublabel}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
};

export const HierarchicalLocationSelect: React.FC<HierarchicalLocationSelectProps> = ({
  locations,
  countyId,
  townId,
  neighbourhoodId,
  onChange,
  compact = false,
  allowAll = true,
  requiredCounty = false,
  publicOnly = false,
  helperNote,
}) => {
  const counties = useMemo(
    () => getActiveCounties(locations, publicOnly),
    [locations, publicOnly]
  );

  const selectedCounty = useMemo(
    () => counties.find((c) => c.id === countyId) || null,
    [counties, countyId]
  );

  // Strictly scope towns by countyId so cross-county leakage is impossible
  const towns = useMemo(
    () =>
      selectedCounty
        ? getTownsByCountyId(locations, selectedCounty.id, { activeOnly: true, publicOnly })
        : [],
    [locations, selectedCounty, publicOnly]
  );

  const selectedTown = useMemo(
    () => towns.find((t) => t.id === townId) || null,
    [towns, townId]
  );

  // Strictly scope neighbourhoods by parent townId
  const neighbourhoods = useMemo(
    () =>
      selectedTown
        ? getNeighbourhoodsByTownId(locations, selectedTown.id, { activeOnly: true, publicOnly })
        : [],
    [locations, selectedTown, publicOnly]
  );

  const countyOptions: SearchableOption[] = useMemo(
    () =>
      counties.map((c) => {
        const townCount = getTownsByCountyId(locations, c.id, { activeOnly: true, publicOnly }).length;
        return {
          id: c.id,
          label: c.county,
          sublabel: townCount > 0 ? `${townCount} town${townCount === 1 ? '' : 's'}` : undefined,
          node: c,
        };
      }),
    [counties, locations, publicOnly]
  );

  const townOptions: SearchableOption[] = useMemo(
    () =>
      towns.map((t) => {
        const areaCount = getNeighbourhoodsByTownId(locations, t.id, { activeOnly: true, publicOnly }).length;
        const noPin = !hasValidCoordinates(t.latitude, t.longitude);
        return {
          id: t.id,
          label: t.name || t.town,
          sublabel:
            areaCount > 0
              ? `${areaCount} area${areaCount === 1 ? '' : 's'}${noPin ? ' · no pin' : ''}`
              : noPin
              ? 'no pin'
              : undefined,
          node: t,
        };
      }),
    [towns, locations, publicOnly]
  );

  const neighbourhoodOptions: SearchableOption[] = useMemo(
    () =>
      neighbourhoods.map((n) => ({
        id: n.id,
        label: n.name || n.neighbourhood,
        sublabel: hasValidCoordinates(n.latitude, n.longitude) ? 'pin ready' : 'no pin',
        node: n,
      })),
    [neighbourhoods]
  );

  return (
    <div className="space-y-2">
      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-3 gap-2' : 'sm:grid-cols-3 gap-3'}`}>
        <SearchableDropdown
          label={requiredCounty ? '1. County (Kenya) *' : 'County (Kenya)'}
          placeholder={allowAll ? `All counties (${counties.length})` : 'Select county'}
          allLabel={`All counties (${counties.length})`}
          emptyText="No matching county"
          allowAll={allowAll}
          value={selectedCounty?.id || ''}
          options={countyOptions}
          compact={compact}
          onSelect={(nextCountyId) => {
            const nextCounty = counties.find((c) => c.id === nextCountyId) || null;
            onChange({
              countyId: nextCounty?.id || '',
              countyName: nextCounty?.county || '',
              townId: '',
              townName: '',
              neighbourhoodId: '',
              neighbourhoodName: '',
              selectedNode: nextCounty,
            });
          }}
        />

        <SearchableDropdown
          label={requiredCounty ? '2. Town / City / Urban Centre' : 'Town / City'}
          placeholder={
            !selectedCounty
              ? 'Select county first'
              : towns.length === 0
              ? 'No towns added yet'
              : allowAll
              ? `All in ${selectedCounty.county}`
              : 'Select town or city'
          }
          allLabel={selectedCounty ? `All in ${selectedCounty.county}` : 'All towns'}
          emptyText="No matching town in this county"
          allowAll={allowAll}
          value={selectedTown?.id || ''}
          disabled={!selectedCounty || towns.length === 0}
          options={townOptions}
          compact={compact}
          onSelect={(nextTownId) => {
            const nextTown = towns.find((t) => t.id === nextTownId) || null;
            onChange({
              countyId: selectedCounty?.id || '',
              countyName: selectedCounty?.county || '',
              townId: nextTown?.id || '',
              townName: nextTown?.name || nextTown?.town || '',
              neighbourhoodId: '',
              neighbourhoodName: '',
              selectedNode: nextTown || selectedCounty,
            });
          }}
        />

        <SearchableDropdown
          label={requiredCounty ? '3. Neighbourhood / Estate / Area' : 'Area / Neighbourhood'}
          placeholder={
            !selectedTown
              ? selectedCounty
                ? towns.length === 0
                  ? 'No areas listed yet'
                  : 'Select town first'
                : 'Select county first'
              : neighbourhoods.length === 0
              ? 'No sub-areas listed'
              : allowAll
              ? `All ${selectedTown.name || selectedTown.town} areas`
              : 'Select area / estate'
          }
          allLabel={
            selectedTown
              ? `All ${selectedTown.name || selectedTown.town} areas`
              : 'All areas'
          }
          emptyText="No matching area in this town"
          allowAll={allowAll}
          value={neighbourhoodId && neighbourhoods.some((n) => n.id === neighbourhoodId) ? neighbourhoodId : ''}
          disabled={!selectedTown || neighbourhoods.length === 0}
          options={neighbourhoodOptions}
          compact={compact}
          onSelect={(nextNbhId) => {
            const nextNbh = neighbourhoods.find((n) => n.id === nextNbhId) || null;
            onChange({
              countyId: selectedCounty?.id || '',
              countyName: selectedCounty?.county || '',
              townId: selectedTown?.id || '',
              townName: selectedTown?.name || selectedTown?.town || '',
              neighbourhoodId: nextNbh?.id || '',
              neighbourhoodName: nextNbh?.name || nextNbh?.neighbourhood || '',
              selectedNode: nextNbh || selectedTown || selectedCounty,
            });
          }}
        />
      </div>

      {helperNote && (
        <p className="inline-flex items-center gap-1.5 text-[11px] text-[#737373]">
          <MapPin className="w-3 h-3 text-[#E1306C] shrink-0" />
          <span>{helperNote}</span>
        </p>
      )}
    </div>
  );
};
