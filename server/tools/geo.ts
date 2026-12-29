import { config, USER_AGENT } from '../config.ts'
import { errText, log } from '../log.ts'
import type { Loc, Place } from '../types.ts'

const cache = new Map<string, { at: number; v: unknown }>()
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const c = cache.get(key)
  if (c && Date.now() - c.at < ttlMs) return c.v as T
  const v = await fn()
  if (cache.size > 2000) cache.delete(cache.keys().next().value!)
  cache.set(key, { at: Date.now(), v })
  return v
}
const get = async (url: string, ms = 12_000) => {
  const r = await fetch(url, { headers: { 'user-agent': USER_AGENT, 'accept-language': 'en' }, signal: AbortSignal.timeout(ms) })
  if (!r.ok) throw new Error(`${new URL(url).hostname} returned ${r.status}`)
  return r.json() as Promise<any>
}

// Nominatim's usage policy allows one request per second.
let gate: Promise<unknown> = Promise.resolve()
const nominatim = (url: string) => { const p = gate.then(() => get(url)); gate = p.catch(() => {}).then(() => new Promise(r => setTimeout(r, 1000))); return p }

export const geocode = (query: string) => cached<Loc | null>('g:' + query.toLowerCase(), 864e5, async () => {
  const j = await nominatim(`${config.nominatimUrl}/search?${new URLSearchParams({ q: query, format: 'jsonv2', limit: '1', countrycodes: 'in' })}`)
  return j[0] ? { lat: +j[0].lat, lon: +j[0].lon, label: j[0].display_name.split(', ').slice(0, 4).join(', ') } : null
})
export const reverse = (lat: number, lon: number) => cached<string>(`r:${lat.toFixed(3)},${lon.toFixed(3)}`, 864e5, async () => {
  const j = await nominatim(`${config.nominatimUrl}/reverse?lat=${lat}&lon=${lon}&format=jsonv2&zoom=16`)
  return j.display_name ? j.display_name.split(', ').slice(0, 4).join(', ') : `${lat.toFixed(4)}, ${lon.toFixed(4)}`
})
export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

/** category -> OSM filters and the phrase used for Google Places */
export const CATEGORIES: Record<string, { osm: string[]; q: string }> = {
  hospital: { osm: ['["amenity"="hospital"]'], q: 'hospital' }, clinic: { osm: ['["amenity"~"^(clinic|doctors)$"]'], q: 'clinic doctor' },
  pharmacy: { osm: ['["amenity"="pharmacy"]'], q: 'pharmacy medical store' }, ambulance: { osm: ['["emergency"="ambulance_station"]'], q: 'ambulance service' },
  blood_bank: { osm: ['["healthcare"="blood_donation"]', '["amenity"="blood_bank"]'], q: 'blood bank' },
  real_estate_broker: { osm: ['["office"="estate_agent"]'], q: 'real estate agent property dealer' }, lawyer: { osm: ['["office"="lawyer"]'], q: 'lawyer advocate' },
  court: { osm: ['["amenity"="courthouse"]'], q: 'district court legal services authority' }, mechanic: { osm: ['["shop"~"^(car_repair|motorcycle_repair)$"]'], q: 'car bike mechanic garage' },
  roadside_assistance: { osm: ['["shop"="car_repair"]'], q: 'roadside assistance towing service' }, tyre_shop: { osm: ['["shop"="tyres"]'], q: 'tyre puncture repair' },
  petrol_pump: { osm: ['["amenity"="fuel"]'], q: 'petrol pump' }, ev_charging: { osm: ['["amenity"="charging_station"]'], q: 'EV charging station' },
  pg_hostel: { osm: ['["tourism"~"^(hostel|guest_house)$"]', '["amenity"="student_accommodation"]', '["building"="dormitory"]["name"]'], q: 'PG paying guest hostel' },
  hotel: { osm: ['["tourism"~"^(hotel|guest_house|hostel)$"]'], q: 'hotel' }, restaurant: { osm: ['["amenity"="restaurant"]'], q: 'restaurant' }, cafe: { osm: ['["amenity"="cafe"]'], q: 'cafe' },
  attraction: { osm: ['["tourism"~"^(attraction|museum|viewpoint|gallery)$"]', '["historic"~"^(monument|fort|ruins|memorial)$"]'], q: 'tourist attraction' }, park: { osm: ['["leisure"="park"]["name"]'], q: 'park' },
  school: { osm: ['["amenity"="school"]'], q: 'school' }, college: { osm: ['["amenity"~"^(college|university)$"]'], q: 'college university' }, coaching: { osm: ['["amenity"="training"]', '["office"="educational_institution"]'], q: 'coaching institute' },
  government_office: { osm: ['["office"="government"]', '["amenity"="townhall"]'], q: 'government office common service centre' }, police: { osm: ['["amenity"="police"]'], q: 'police station' }, post_office: { osm: ['["amenity"="post_office"]'], q: 'post office' },
  bank: { osm: ['["amenity"="bank"]'], q: 'bank' }, atm: { osm: ['["amenity"="atm"]'], q: 'ATM' }, agriculture_store: { osm: ['["shop"~"^(agrarian|farm)$"]'], q: 'fertilizer seed pesticide shop krishi kendra' },
  mandi: { osm: ['["amenity"="marketplace"]'], q: 'krishi mandi agricultural market' }, veterinary: { osm: ['["amenity"="veterinary"]'], q: 'veterinary hospital' },
  metro_station: { osm: ['["station"="subway"]'], q: 'metro station' }, railway_station: { osm: ['["railway"="station"]["station"!="subway"]'], q: 'railway station' }, bus_station: { osm: ['["amenity"="bus_station"]'], q: 'bus stand' },
  supermarket: { osm: ['["shop"~"^(supermarket|convenience|mall)$"]'], q: 'supermarket' }, electrician: { osm: ['["craft"="electrician"]'], q: 'electrician' }, plumber: { osm: ['["craft"="plumber"]'], q: 'plumber' },
  grocery: { osm: ['["shop"~"^(supermarket|convenience|greengrocer|general)$"]'], q: 'grocery store kirana' },
  bakery: { osm: ['["shop"~"^(bakery|confectionery|pastry)$"]'], q: 'bakery sweet shop' },
  clothing: { osm: ['["shop"~"^(clothes|boutique|tailor|shoes)$"]'], q: 'clothing store' },
  electronics: { osm: ['["shop"~"^(electronics|computer|mobile_phone)$"]'], q: 'electronics store' },
  hardware: { osm: ['["shop"~"^(hardware|doityourself|paint|electrical)$"]'], q: 'hardware store' },
  furniture: { osm: ['["shop"="furniture"]'], q: 'furniture store' },
  books: { osm: ['["shop"~"^(books|stationery)$"]'], q: 'book stationery shop' },
  laundry: { osm: ['["shop"~"^(laundry|dry_cleaning)$"]'], q: 'laundry dry cleaner' },
  carpenter: { osm: ['["craft"="carpenter"]'], q: 'carpenter' },
  ac_repair: { osm: ['["craft"="hvac"]'], q: 'AC repair service' },
  dentist: { osm: ['["amenity"="dentist"]'], q: 'dentist' },
  diagnostic_lab: { osm: ['["healthcare"="laboratory"]'], q: 'diagnostic lab blood test' },
  cinema: { osm: ['["amenity"="cinema"]'], q: 'cinema' },
  temple: { osm: ['["amenity"="place_of_worship"]'], q: 'temple mosque church gurudwara' },
  parking: { osm: ['["amenity"="parking"]["name"]'], q: 'parking' },
  vehicle_rental: { osm: ['["amenity"~"^(car_rental|motorcycle_rental|bicycle_rental|taxi)$"]'], q: 'car bike rental taxi' },
  event_venue: { osm: ['["amenity"~"^(events_venue|community_centre)$"]'], q: 'banquet hall event venue' },
  pet_shop: { osm: ['["shop"~"^(pet|pet_grooming)$"]'], q: 'pet shop' },
  florist: { osm: ['["shop"="florist"]'], q: 'florist' },
  caterer: { osm: ['["craft"="caterer"]'], q: 'catering service' },
  toilet: { osm: ['["amenity"="toilets"]'], q: 'public toilet' },
  salon: { osm: ['["shop"~"^(hairdresser|beauty)$"]'], q: 'salon' }, gym: { osm: ['["leisure"="fitness_centre"]'], q: 'gym' }, courier: { osm: ['["amenity"="post_office"]', '["office"="courier"]'], q: 'courier service' },
}

/** Normalises Indian numbers to +91…; keeps short codes and 1800 numbers as they are. */
export function normPhone(raw?: string): string | undefined {
  if (!raw) return
  const first = raw.split(/[;,/]/)[0].trim()
  let d = first.replace(/\D/g, '')
  if (/^(1800|1860)\d{6,7}$/.test(d)) return d
  if (d.startsWith('0091')) d = d.slice(4); else if (d.startsWith('91') && d.length >= 12) d = d.slice(2)
  d = d.replace(/^0+/, '')
  if (d.length === 10) return '+91' + d
  if (d.length >= 3 && d.length <= 6) return d
  return
}

const TAG = /^(amenity|shop|office|craft|healthcare|leisure|tourism|sport|cuisine|emergency|railway|station|historic|club|social_facility)=([a-z0-9_]{2,40})$/
/** Turns "shop=florist" into a map filter. Anything that isn't a plain tag is dropped, so nothing else can reach the query. */
export const tagFilters = (tags: string[] = []) => tags.map(t => t.trim().toLowerCase().match(TAG)).filter(m => !!m).slice(0, 4).map(m => `["${m![1]}"="${m![2]}"]`)
const COMMON = new Set(['near', 'best', 'good', 'shop', 'store', 'service', 'services', 'place', 'places', 'with', 'for', 'and', 'the', 'open', 'nearby', 'cheap'])
/** Last resort on the free map: businesses with the word in their name. */
const nameFilters = (query = '') => { const w = query.toLowerCase().match(/[\p{L}\p{M}]{4,}/gu)?.filter(x => !COMMON.has(x)).slice(0, 3) ?? []; return w.length ? [`[~"^(shop|craft|office|amenity|healthcare|leisure|tourism)$"~"."]["name"~"(^|[ (-])(${w.join('|')})",i]`] : [] }
/** A 5.0 from 3 people shouldn't beat a 4.6 from 2,000. */
const rank = (p: Place) => p.rating ? (p.rating * (p.ratings ?? 1) + 3.9 * 30) / ((p.ratings ?? 1) + 30) : 0

/** Finds any kind of place. `category` is a shortcut for common kinds; `query` and `osm` cover everything else. */
export async function findPlaces(category: string, near: Loc, o: { query?: string; /** OpenStreetMap tags, e.g. "shop=florist". */ osm?: string[]; sort?: 'distance' | 'rating'; openNow?: boolean; radiusKm?: number; limit?: number; /** Puts places with a phone number ahead of nearer ones without. */ phoneFirst?: boolean } = {}): Promise<{ places: Place[]; source: string; note?: string }> {
  const cat = CATEGORIES[category] as (typeof CATEGORIES)[string] | undefined, limit = o.limit ?? 6, radius = Math.min(o.radiusKm ?? 8, 40) * 1000
  const key = `p:${category}|${o.query ?? ''}|${near.lat.toFixed(3)},${near.lon.toFixed(3)}|${radius}|${limit}|${!!o.phoneFirst}|${o.osm ?? ''}|${o.sort}|${!!o.openNow}`
  return cached(key, 6e5, async () => {
    let note: string | undefined
    if (config.googleKey) {
      try { const places = await google(o.query || cat?.q || category, category || o.query || '', near, radius, limit, o); if (places.length) return { places, source: 'Google Places' } }
      catch (e) { log('warn', 'places.google', { e: errText(e) }); note = 'Google Places failed, so these are from OpenStreetMap.' }
    }
    const kind = category || o.query || 'place', tags = [...cat?.osm ?? [], ...(cat ? [] : tagFilters(o.osm))], names = nameFilters(o.query)
    if (!tags.length && !names.length) throw new Error('Say what kind of place to look for.')
    let places = tags.length ? await overpass(kind, tags, near, radius, limit, o.phoneFirst) : [], byName = false
    if (!places.length && names.length) { places = await overpass(kind, names, near, radius, limit, o.phoneFirst); byName = places.length > 0 }
    return { places, source: 'OpenStreetMap', note: [note, 'OpenStreetMap often has no phone number for a place. Do not guess one.', 'It has no ratings, so do not call any of these the best.', o.query && tags.length && !byName ? `It cannot check for "${o.query}". Say these are nearby places of this kind, not confirmed matches.` : '', byName ? 'These matched by name only, so they may not be the right kind of place.' : '', o.openNow ? 'It cannot check what is open now.' : ''].filter(Boolean).join(' ') }
  })
}
const order = (phoneFirst?: boolean) => (a: Place, b: Place) => (phoneFirst ? Number(!a.phone) - Number(!b.phone) : 0) || a.distanceKm! - b.distanceKm!
/** The nearest places, but always with a couple that can be called when the area has any. */
const pick = (all: Place[], limit: number, phoneFirst?: boolean) => {
  const sorted = all.sort(order(phoneFirst)), top = sorted.slice(0, limit), need = Math.min(2, limit) - top.filter(p => p.phone).length
  const extra = need > 0 ? sorted.slice(limit).filter(p => p.phone).slice(0, need) : []
  for (const _ of extra) top.splice(top.findLastIndex(p => !p.phone), 1)
  return [...top, ...extra]
}
async function google(textQuery: string, category: string, near: Loc, radius: number, limit: number, o: { phoneFirst?: boolean; sort?: 'distance' | 'rating'; openNow?: boolean }): Promise<Place[]> {
  const F = ['displayName', 'formattedAddress', 'location', 'internationalPhoneNumber', 'websiteUri', 'rating', 'userRatingCount', 'googleMapsUri', 'currentOpeningHours.openNow', 'businessStatus']
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST', signal: AbortSignal.timeout(10_000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': config.googleKey, 'x-goog-fieldmask': F.map(f => 'places.' + f).join(',') },
    body: JSON.stringify({ textQuery, pageSize: 20, ...(o.openNow ? { openNow: true } : {}), regionCode: 'IN', locationBias: { circle: { center: { latitude: near.lat, longitude: near.lon }, radius } } }),
  })
  if (!r.ok) throw new Error(`Google Places returned ${r.status}`)
  const j = await r.json() as { places?: any[] }
  return (j.places ?? []).filter(p => p.businessStatus !== 'CLOSED_PERMANENTLY').map((p): Place => ({
    type: 'place', name: p.displayName?.text, category, address: p.formattedAddress, phone: normPhone(p.internationalPhoneNumber), website: p.websiteUri, rating: p.rating, ratings: p.userRatingCount,
    hours: p.currentOpeningHours?.openNow == null ? undefined : p.currentOpeningHours.openNow ? 'Open now' : 'Closed now', mapsUrl: p.googleMapsUri,
    lat: p.location.latitude, lon: p.location.longitude, distanceKm: +km(near, { lat: p.location.latitude, lon: p.location.longitude }).toFixed(1), source: 'Google Places',
  })).filter(p => p.distanceKm! <= radius / 1000 * 1.5).sort(o.sort === 'rating' ? (a, b) => rank(b) - rank(a) : order(o.phoneFirst)).slice(0, limit)
}
/** After every map server has failed, searches fail at once for a short while instead of making people wait again. */
let mapDown = 0
async function overpass(category: string, filters: string[], near: Loc, radius: number, limit: number, phoneFirst?: boolean): Promise<Place[]> {
  const body = new URLSearchParams({ data: `[out:json][timeout:20];(${filters.map(f => `nwr${f}(around:${radius},${near.lat},${near.lon});`).join('')});out center tags 600;` })
  if (Date.now() < mapDown) throw new Error('Place search is busy right now. Try again in half a minute.')
  let last: unknown
  const end = Date.now() + 20_000
  for (const url of [...config.overpassUrls, config.overpassUrls[0]]) {
    const left = end - Date.now()
    if (left < 1000) break
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'user-agent': USER_AGENT }, body, signal: AbortSignal.timeout(Math.min(left, 12_000)) })
      if (!r.ok) throw new Error(`Overpass returned ${r.status}`)
      const j = await r.json() as { elements: any[] }
      const seen = new Set<string>()
      return pick(j.elements.flatMap((e): Place[] => {
        const t = e.tags ?? {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon, name = t['name:en'] ?? t.name ?? t.brand
        if (!name || lat == null || seen.has(name + lat.toFixed(2))) return []
        seen.add(name + lat.toFixed(2))
        const address = t['addr:full'] ?? ([t['addr:housenumber'], t['addr:street'], t['addr:suburb'], t['addr:city'], t['addr:postcode']].filter(Boolean).join(', ') || undefined)
        return [{ type: 'place', name, category, address, phone: normPhone(t.phone ?? t['contact:phone'] ?? t['contact:mobile']), website: t.website ?? t['contact:website'], hours: t.opening_hours,
          mapsUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`, lat, lon, distanceKm: +km(near, { lat, lon }).toFixed(1), source: 'OpenStreetMap' }]
      }), limit, phoneFirst)
    } catch (e) { last = e; log('warn', 'places.overpass', { e: errText(e) }) }
  }
  mapDown = Date.now() + 30_000
  throw new Error(`Place search is unavailable right now (${errText(last)}).`)
}

export const weather = (l: Loc) => cached(`w:${l.lat.toFixed(2)},${l.lon.toFixed(2)}`, 9e5, () =>
  get(`https://api.open-meteo.com/v1/forecast?latitude=${l.lat}&longitude=${l.lon}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max&forecast_days=5&timezone=auto`))
export const route = (a: Loc, b: Loc) => cached(`rt:${a.lat},${a.lon}|${b.lat},${b.lon}`, 36e5, async () => {
  const j = await get(`https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`)
  if (!j.routes?.[0]) throw new Error('No driving route found.')
  return { km: +(j.routes[0].distance / 1000).toFixed(1), minutes: Math.round(j.routes[0].duration / 60) }
})
