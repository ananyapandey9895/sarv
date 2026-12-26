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
  hotel: { osm: ['["tourism"~"^(hotel|guest_house|hostel)$"]'], q: 'hotel' }, restaurant: { osm: ['["amenity"="restaurant"]'], q: 'restaurant' }, cafe: { osm: ['["amenity"="cafe"]'], q: 'cafe' },
  attraction: { osm: ['["tourism"~"^(attraction|museum|viewpoint|gallery)$"]', '["historic"~"^(monument|fort|ruins|memorial)$"]'], q: 'tourist attraction' }, park: { osm: ['["leisure"="park"]["name"]'], q: 'park' },
  school: { osm: ['["amenity"="school"]'], q: 'school' }, college: { osm: ['["amenity"~"^(college|university)$"]'], q: 'college university' }, coaching: { osm: ['["amenity"="training"]', '["office"="educational_institution"]'], q: 'coaching institute' },
  government_office: { osm: ['["office"="government"]', '["amenity"="townhall"]'], q: 'government office common service centre' }, police: { osm: ['["amenity"="police"]'], q: 'police station' }, post_office: { osm: ['["amenity"="post_office"]'], q: 'post office' },
  bank: { osm: ['["amenity"="bank"]'], q: 'bank' }, atm: { osm: ['["amenity"="atm"]'], q: 'ATM' }, agriculture_store: { osm: ['["shop"~"^(agrarian|farm)$"]'], q: 'fertilizer seed pesticide shop krishi kendra' },
  mandi: { osm: ['["amenity"="marketplace"]'], q: 'krishi mandi agricultural market' }, veterinary: { osm: ['["amenity"="veterinary"]'], q: 'veterinary hospital' },
  metro_station: { osm: ['["station"="subway"]'], q: 'metro station' }, railway_station: { osm: ['["railway"="station"]["station"!="subway"]'], q: 'railway station' }, bus_station: { osm: ['["amenity"="bus_station"]'], q: 'bus stand' },
  supermarket: { osm: ['["shop"~"^(supermarket|convenience|mall)$"]'], q: 'supermarket' }, electrician: { osm: ['["craft"="electrician"]'], q: 'electrician' }, plumber: { osm: ['["craft"="plumber"]'], q: 'plumber' },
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

export async function findPlaces(category: string, near: Loc, o: { query?: string; radiusKm?: number; limit?: number } = {}): Promise<{ places: Place[]; source: string; note?: string }> {
  const cat = CATEGORIES[category], limit = o.limit ?? 6, radius = Math.min(o.radiusKm ?? 8, 40) * 1000
  const key = `p:${category}|${o.query ?? ''}|${near.lat.toFixed(3)},${near.lon.toFixed(3)}|${radius}|${limit}`
  return cached(key, 6e5, async () => {
    let note: string | undefined
    if (config.googleKey) {
      try { const places = await google(o.query || cat?.q || category, category, near, radius, limit); if (places.length) return { places, source: 'Google Places' } }
      catch (e) { log('warn', 'places.google', { e: errText(e) }); note = 'Google Places failed, so these are from OpenStreetMap.' }
    }
    if (!cat) throw new Error(`"${category}" can't be searched on OpenStreetMap. Use one of the listed categories.`)
    return { places: await overpass(category, cat.osm, near, radius, limit), source: 'OpenStreetMap', note: note ?? 'OpenStreetMap often has no phone number for a place. Do not guess one.' }
  })
}
async function google(textQuery: string, category: string, near: Loc, radius: number, limit: number): Promise<Place[]> {
  const F = ['displayName', 'formattedAddress', 'location', 'internationalPhoneNumber', 'websiteUri', 'rating', 'userRatingCount', 'googleMapsUri', 'currentOpeningHours.openNow', 'businessStatus']
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST', signal: AbortSignal.timeout(10_000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': config.googleKey, 'x-goog-fieldmask': F.map(f => 'places.' + f).join(',') },
    body: JSON.stringify({ textQuery, pageSize: Math.min(20, limit * 2), regionCode: 'IN', locationBias: { circle: { center: { latitude: near.lat, longitude: near.lon }, radius } } }),
  })
  if (!r.ok) throw new Error(`Google Places returned ${r.status}`)
  const j = await r.json() as { places?: any[] }
  return (j.places ?? []).filter(p => p.businessStatus !== 'CLOSED_PERMANENTLY').map((p): Place => ({
    type: 'place', name: p.displayName?.text, category, address: p.formattedAddress, phone: normPhone(p.internationalPhoneNumber), website: p.websiteUri, rating: p.rating, ratings: p.userRatingCount,
    hours: p.currentOpeningHours?.openNow == null ? undefined : p.currentOpeningHours.openNow ? 'Open now' : 'Closed now', mapsUrl: p.googleMapsUri,
    lat: p.location.latitude, lon: p.location.longitude, distanceKm: +km(near, { lat: p.location.latitude, lon: p.location.longitude }).toFixed(1), source: 'Google Places',
  })).filter(p => p.distanceKm! <= radius / 1000 * 1.5).sort((a, b) => a.distanceKm! - b.distanceKm!).slice(0, limit)
}
async function overpass(category: string, filters: string[], near: Loc, radius: number, limit: number): Promise<Place[]> {
  const body = new URLSearchParams({ data: `[out:json][timeout:20];(${filters.map(f => `nwr${f}(around:${radius},${near.lat},${near.lon});`).join('')});out center tags 150;` })
  let last: unknown
  for (const url of [...config.overpassUrls, config.overpassUrls[0]]) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'user-agent': USER_AGENT }, body, signal: AbortSignal.timeout(20_000) })
      if (!r.ok) throw new Error(`Overpass returned ${r.status}`)
      const j = await r.json() as { elements: any[] }
      const seen = new Set<string>()
      return j.elements.flatMap((e): Place[] => {
        const t = e.tags ?? {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon, name = t['name:en'] ?? t.name ?? t.brand
        if (!name || lat == null || seen.has(name + lat.toFixed(2))) return []
        seen.add(name + lat.toFixed(2))
        const address = t['addr:full'] ?? ([t['addr:housenumber'], t['addr:street'], t['addr:suburb'], t['addr:city'], t['addr:postcode']].filter(Boolean).join(', ') || undefined)
        return [{ type: 'place', name, category, address, phone: normPhone(t.phone ?? t['contact:phone'] ?? t['contact:mobile']), website: t.website ?? t['contact:website'], hours: t.opening_hours,
          mapsUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`, lat, lon, distanceKm: +km(near, { lat, lon }).toFixed(1), source: 'OpenStreetMap' }]
      }).sort((a, b) => a.distanceKm! - b.distanceKm!).slice(0, limit)
    } catch (e) { last = e; log('warn', 'places.overpass', { e: errText(e) }) }
  }
  throw new Error(`Place search is unavailable right now (${errText(last)}).`)
}

export const weather = (l: Loc) => cached(`w:${l.lat.toFixed(2)},${l.lon.toFixed(2)}`, 9e5, () =>
  get(`https://api.open-meteo.com/v1/forecast?latitude=${l.lat}&longitude=${l.lon}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max&forecast_days=5&timezone=auto`))
export const route = (a: Loc, b: Loc) => cached(`rt:${a.lat},${a.lon}|${b.lat},${b.lon}`, 36e5, async () => {
  const j = await get(`https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`)
  if (!j.routes?.[0]) throw new Error('No driving route found.')
  return { km: +(j.routes[0].distance / 1000).toFixed(1), minutes: Math.round(j.routes[0].duration / 60) }
})
