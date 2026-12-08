import { roomTypeOptions } from './attributes'
import { useEffect, useMemo, useState } from 'react'
import type { ReactElement } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Checkbox, RoomsButton, TextField } from '../../components'
import { t as translate, useI18n } from '../../shared/i18n'
import type { PublicFiltersView, PublicLocation } from './api'
import { filterSchemaFor } from './room-filters'
import type { FilterFormValues, PublicFilters } from './room-filters'
import { useSearchPresets } from './search-presets'
import './public.css'

export type { PublicFilters } from './room-filters'

// Filter form of /phong (FE-P2-15). No building select: buildingId only comes from the URL (D-1).
export function RoomFilters({ locations, catalog, values, onChange, onReset }: {
  locations: PublicLocation[]
  catalog: PublicFiltersView | undefined // from GET /public/filters; the two lists stay disabled until it loads (UI-03)
  values: PublicFilters
  onChange: (next: PublicFilters) => void
  onReset: () => void
}): ReactElement {
  const { lang, t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const schema = useMemo(() => filterSchemaFor((key, params) => translate(key, params, lang)), [lang])
  const { control, register, handleSubmit, reset, trigger, setValue, formState: { errors } } = useForm<FilterFormValues>({
    resolver: zodResolver(schema),
    defaultValues: values,
  })
  const sortOptions = [
    ['price', t('rooms.filters.lowestPrice')], ['-price', t('rooms.filters.highestPrice')],
    ['area', t('rooms.filters.smallestArea')], ['-area', t('rooms.filters.largestArea')],
    ['newest', t('rooms.filters.newest')],
  ] as const
  const { prices, areas } = useSearchPresets()
  const [minPrice, maxPrice, minArea, maxArea] = useWatch({ control, name: ['minPrice', 'maxPrice', 'minArea', 'maxArea'] })
  function preset(label: string, all: string, options: typeof prices, lower: 'minPrice' | 'minArea', upper: 'maxPrice' | 'maxArea', min: string, max: string) {
    const candidate = min ? min + '+' : max
    const custom = Boolean(min && max) || Boolean(candidate && !options.some(option => option.value === candidate))
    return <label className="rooms-field"><span className="rooms-field-label">{label}</span>
      <select className="rooms-field-input" value={custom ? 'custom' : candidate || ''} onChange={event => {
        const value = event.target.value
        setValue(lower, value.endsWith('+') ? value.slice(0, -1) : '')
        setValue(upper, value.endsWith('+') ? '' : value)
      }}>
        <option value="">{all}</option>
        {custom && <option value="custom">{min || 0} – {max || '∞'}</option>}
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  }
  const district = useWatch({ control, name: 'district' })

  // Every URL change (apply, reset, page, "Bỏ lọc tòa") replaces the form; a bad URL value shows its message at once.
  useEffect(() => {
    reset(values)
    void trigger()
  }, [reset, trigger, values])
  useEffect(() => { void trigger() }, [lang, trigger])

  // The ward list follows the chosen district; with no district it lists every ward once.
  const scope = district ? locations.filter(item => item.district === district) : locations
  const wards = [...new Set(scope.flatMap(item => item.wards.map(ward => ward.ward)))]

  const typeOptions = roomTypeOptions(catalog, values.roomType)
  const chips: { label: string; clear: Partial<PublicFilters> }[] = []
  const add = (label: string, clear: Partial<PublicFilters>) => chips.push({ label, clear })
  if (values.q) add(values.q, { q: '' })
  if (values.district) add(values.district, { district: '', ward: '' })
  if (values.ward) add(values.ward, { ward: '' })
  const optionLabel = (code: string, options: PublicFiltersView['amenities'] = []) => {
    const option = options.find(item => item.code === code)
    return (lang === 'en' && option?.labelEn) || option?.label || code
  }
  if (values.roomType) add(optionLabel(values.roomType, typeOptions), { roomType: '' })
  for (const key of ['minPrice', 'maxPrice', 'minArea', 'maxArea', 'minOccupants', 'floor'] as const) {
    if (values[key]) add(t(`rooms.filters.${key}`) + ' · ' + values[key], { [key]: '' })
  }
  for (const key of ['balcony', 'window', 'pets'] as const) {
    if (values[key]) add(t(`rooms.filters.${key}`), { [key]: false })
  }
  for (const code of values.amenities) add(optionLabel(code, catalog?.amenities), { amenities: values.amenities.filter(item => item !== code) })
  return <form className="public-filters" data-expanded={expanded || Object.keys(errors).length > 0} noValidate onSubmit={handleSubmit(data => { onChange({ ...values, ...data }); setExpanded(false) })}>
    <div className="catalog-primary-fields">
      <label className="rooms-field">
        <span className="rooms-field-label">{t('rooms.filters.roomType')}</span>
        <Controller control={control} name="roomType" render={({ field }) => (
          <select {...field} className="rooms-field-input" disabled={!catalog}>
            <option value="">{catalog ? t('rooms.filters.allTypes') : t('rooms.filters.loading')}</option>
            {typeOptions.map(item => <option key={item.code} value={item.code}>{lang === 'en' ? item.labelEn || item.label : item.label}</option>)}
          </select>
        )} />
      </label>
      {preset(t('home.search.budget'), t('home.search.allBudgets'), prices, 'minPrice', 'maxPrice', minPrice, maxPrice)}
      {preset(t('room.area'), t('rooms.filters.allAreas'), areas, 'minArea', 'maxArea', minArea, maxArea)}
      <label className="rooms-field">
        <span className="rooms-field-label">{t('rooms.filters.district')}</span>
        <Controller control={control} name="district" render={({ field }) => (
          <select {...field} className="rooms-field-input" onChange={event => {
            field.onChange(event.target.value)
            setValue('ward', '')
          }}>
            <option value="">{t('rooms.filters.allDistricts')}</option>
            {locations.map(item => <option key={item.district} value={item.district}>{item.district}</option>)}
          </select>
        )} />
      </label>
    </div>
    <details className="catalog-advanced" open={Boolean(values.ward || errors.minPrice || errors.maxPrice || values.minOccupants || values.floor
      || values.amenities.length || values.balcony || values.window || values.pets || errors.minArea || errors.maxArea || errors.floor || errors.minOccupants) || undefined}>
      <summary>{t('rooms.filters.advanced')}</summary>
      <div className="catalog-advanced-fields">
        <div className="public-filter-prices">
        <TextField type="number" inputMode="numeric" min="0" label={t('rooms.filters.minPrice')} placeholder={t('rooms.filters.noLimit')}
          error={errors.minPrice?.message} {...register('minPrice')} />
        <TextField type="number" inputMode="numeric" min="0" label={t('rooms.filters.maxPrice')} placeholder={t('rooms.filters.noLimit')}
          error={errors.maxPrice?.message} {...register('maxPrice')} />
      </div>
        <label className="rooms-field">
          <span className="rooms-field-label">{t('rooms.filters.ward')}</span>
          <Controller control={control} name="ward" render={({ field }) => (
            <select {...field} className="rooms-field-input">
              <option value="">{t('rooms.filters.allWards')}</option>
              {wards.map(ward => <option key={ward} value={ward}>{ward}</option>)}
            </select>
          )} />
        </label>
        <div className="public-filter-prices">
          <TextField type="number" inputMode="decimal" min="0" step="0.1" label={t('rooms.filters.minArea')} placeholder={t('rooms.filters.noLimit')}
            error={errors.minArea?.message} {...register('minArea')} />
          <TextField type="number" inputMode="decimal" min="0" step="0.1" label={t('rooms.filters.maxArea')} placeholder={t('rooms.filters.noLimit')}
            error={errors.maxArea?.message} {...register('maxArea')} />
        </div>
        <div className="public-filter-prices">
          <TextField type="number" inputMode="numeric" min="1" label={t('rooms.filters.minOccupants')} placeholder={t('rooms.filters.noLimit')}
            error={errors.minOccupants?.message} {...register('minOccupants')} />
          <TextField type="number" inputMode="numeric" min="1" label={t('rooms.filters.floor')} placeholder={t('rooms.filters.allFloors')}
            error={errors.floor?.message} {...register('floor')} />
        </div>
        <fieldset className="public-filter-group">
          <legend className="rooms-field-label">{t('rooms.filters.features')}</legend>
          <Checkbox label={t('rooms.filters.balcony')} {...register('balcony')} />
          <Checkbox label={t('rooms.filters.window')} {...register('window')} />
          <Checkbox label={t('rooms.filters.pets')} {...register('pets')} />
        </fieldset>
        <fieldset className="public-filter-group" disabled={!catalog}>
          <legend className="rooms-field-label">{t('rooms.filters.amenities')}{catalog ? '' : t('rooms.filters.loadingSuffix')}</legend>
          <Controller control={control} name="amenities" render={({ field }) => <>
            {catalog?.amenities.map(item => <Checkbox key={item.code} label={lang === 'en' ? item.labelEn || item.label : item.label} checked={field.value.includes(item.code)}
              onChange={event => field.onChange(event.target.checked ? [...field.value, item.code] : field.value.filter(code => code !== item.code))} />)}
          </>} />
        </fieldset>
      </div>
    </details>
    <div className="catalog-filter-toolbar">
      <div className="mobile-filter-toggle"><RoomsButton variant="outline" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{t('rooms.filters.toggle')}</RoomsButton></div>
      <Controller control={control} name="sort" render={({ field }) => (
        <div className="catalog-sort">
          <label className="catalog-sort-label"><span className="rooms-field-label" id="room-sort-label">{t('rooms.filters.sort')}</span>
          <select {...field} onChange={event => { field.onChange(event); if (window.matchMedia('(max-width: 700px)').matches && !expanded) void handleSubmit(data => onChange({ ...values, ...data }))() }} aria-labelledby="room-sort-label" className="rooms-field-input">
            {sortOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <div className="catalog-sort-options" role="group" aria-labelledby="room-sort-label">
            {sortOptions.map(([value, label]) => <button key={value} type="button" aria-pressed={field.value === value}
              onClick={() => field.onChange(value)}>{label}</button>)}
          </div>
        </div>
      )} />
      <div className="public-filter-actions">
        <RoomsButton type="submit">{t('rooms.filters.apply')}</RoomsButton>
        <RoomsButton variant="outline" onClick={() => { reset(); onReset() }}>{t('rooms.list.clear')}</RoomsButton>
      </div>
    </div>
    {chips.length > 0 && <div className="mobile-filter-chips">{chips.map(({ label, clear }) =>
      <button type="button" key={Object.keys(clear)[0] + label} aria-label={t('rooms.filters.remove', { label })} onClick={() => onChange({ ...values, ...clear })}>{label} ×</button>)}</div>}
  </form>
}
