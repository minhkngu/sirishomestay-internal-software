'use client'

import { useEffect, useRef, useState } from 'react'
import {
  CrosshairIcon as Crosshair,
  MagnifyingGlassIcon as Search,
  MapPinIcon as MapPin,
  MinusIcon as Minus,
  PlusIcon as Plus,
} from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const TILE_SIZE = 256
const DEFAULT_CENTER = { lat: 10.776889, lng: 106.700806 }

type GeoResult = {
  place_id: number
  display_name: string
  lat: string
  lon: string
}

function clampLat(lat: number) {
  return Math.max(-85, Math.min(85, lat))
}

function wrapLng(lng: number) {
  return ((((lng + 180) % 360) + 360) % 360) - 180
}

function lngToX(lng: number, worldSize: number) {
  return ((lng + 180) / 360) * worldSize
}

function xToLng(x: number, worldSize: number) {
  return (x / worldSize) * 360 - 180
}

function latToY(lat: number, worldSize: number) {
  const s = Math.sin((clampLat(lat) * Math.PI) / 180)
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * worldSize
}

function yToLat(y: number, worldSize: number) {
  const n = Math.PI - (2 * Math.PI * y) / worldSize
  return clampLat((180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))))
}

/** Tách cặp toạ độ từ chuỗi số (`10.77, 106.70`) hoặc link Google Maps (`@lat,lng`, `?q=lat,lng`, `!3dlat!4dlng`). */
export function parseCoordsFromText(raw: string): { lat: number; lng: number } | null {
  const s = raw.trim()
  const pairMatch =
    s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ??
    s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ??
    s.match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/) ??
    s.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/)
  if (!pairMatch) return null
  const lat = Number(pairMatch[1])
  const lng = Number(pairMatch[2])
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null
  }
  return { lat, lng }
}

/**
 * Bản đồ tương tác OpenStreetMap để ghim địa điểm chấm công:
 * tìm địa chỉ hoặc dán link Google Maps, kéo bản đồ để di chuyển, bấm lên bản đồ để ghim và xem vùng bán kính.
 */
export function CheckinMapPicker({
  lat,
  lng,
  radiusM,
  onPick,
  onSuggestName,
}: {
  lat: number | null
  lng: number | null
  radiusM: number
  onPick: (lat: number, lng: number) => void
  onSuggestName?: (name: string) => void
}) {
  const [zoom, setZoom] = useState(lat !== null && lng !== null ? 16 : 13)
  const [center, setCenter] = useState<{ lat: number; lng: number }>(() =>
    lat !== null && lng !== null ? { lat, lng } : DEFAULT_CENTER,
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<GeoResult[]>([])
  const [notFound, setNotFound] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const [boxSize, setBoxSize] = useState({ width: 520, height: 280 })

  const containerRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    startCenter: { lat: number; lng: number }
    moved: boolean
  } | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect && rect.width > 0 && rect.height > 0) {
        setBoxSize({ width: rect.width, height: rect.height })
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const worldSize = TILE_SIZE * Math.pow(2, zoom)
  const nTiles = Math.pow(2, zoom)
  const centerX = lngToX(center.lng, worldSize)
  const centerY = latToY(center.lat, worldSize)
  const originX = centerX - boxSize.width / 2
  const originY = centerY - boxSize.height / 2

  const minTx = Math.floor(originX / TILE_SIZE)
  const maxTx = Math.floor((originX + boxSize.width) / TILE_SIZE)
  const minTy = Math.max(0, Math.floor(originY / TILE_SIZE))
  const maxTy = Math.min(nTiles - 1, Math.floor((originY + boxSize.height) / TILE_SIZE))

  const tiles: { key: string; url: string; left: number; top: number }[] = []
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const wrappedTx = ((tx % nTiles) + nTiles) % nTiles
      tiles.push({
        key: `${zoom}-${tx}-${ty}`,
        url: `https://tile.openstreetmap.org/${zoom}/${wrappedTx}/${ty}.png`,
        left: tx * TILE_SIZE - originX,
        top: ty * TILE_SIZE - originY,
      })
    }
  }

  const pinPos =
    lat !== null && lng !== null
      ? {
          x: boxSize.width / 2 + (lngToX(lng, worldSize) - centerX),
          y: boxSize.height / 2 + (latToY(lat, worldSize) - centerY),
        }
      : null

  const metersPerPixel = (156543.03392 * Math.cos(((lat ?? center.lat) * Math.PI) / 180)) / Math.pow(2, zoom)
  const radiusPx = Math.max(10, Math.round(radiusM / Math.max(0.01, metersPerPixel)))

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startCenter: center,
      moved: false,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!d.moved && Math.hypot(dx, dy) > 5) d.moved = true
    if (!d.moved) return
    const nextLng = wrapLng(xToLng(lngToX(d.startCenter.lng, worldSize) - dx, worldSize))
    const nextLat = yToLat(latToY(d.startCenter.lat, worldSize) - dy, worldSize)
    setCenter({ lat: nextLat, lng: nextLng })
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    dragRef.current = null
    if (d.moved) return
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    const pickedLng = wrapLng(xToLng(originX + px, worldSize))
    const pickedLat = yToLat(originY + py, worldSize)
    onPick(Number(pickedLat.toFixed(6)), Number(pickedLng.toFixed(6)))
  }

  const locateCurrent = () => {
    if (!navigator.geolocation) {
      toast.error('Trình duyệt không hỗ trợ lấy vị trí')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6))
        const nextLng = Number(pos.coords.longitude.toFixed(6))
        setCenter({ lat: nextLat, lng: nextLng })
        setZoom((z) => Math.max(z, 17))
        onPick(nextLat, nextLng)
        setLocating(false)
        toast.success(`Đã ghim vị trí hiện tại (sai số ${Math.round(pos.coords.accuracy)} m)`)
      },
      () => {
        setLocating(false)
        toast.error('Không lấy được vị trí, hãy cho phép truy cập vị trí')
      },
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  const runSearch = async () => {
    const q = searchQuery.trim()
    if (!q) return
    const parsed = parseCoordsFromText(q)
    if (parsed) {
      const nextLat = Number(parsed.lat.toFixed(6))
      const nextLng = Number(parsed.lng.toFixed(6))
      setCenter({ lat: nextLat, lng: nextLng })
      setZoom((z) => Math.max(z, 17))
      onPick(nextLat, nextLng)
      setResults([])
      return
    }
    setNotFound(null)
    setSearching(true)
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=vn&q=${encodeURIComponent(q)}`,
      )
      if (!res.ok) throw new Error('search_failed')
      const data = (await res.json()) as GeoResult[]
      setResults(data)
      if (data.length === 0) setNotFound(q)
    } catch {
      toast.error('Không tìm được trên bản đồ lúc này, bạn có thể bấm trực tiếp lên bản đồ hoặc nhập toạ độ')
    } finally {
      setSearching(false)
    }
  }

  const selectResult = (r: GeoResult) => {
    const nextLat = Number(Number(r.lat).toFixed(6))
    const nextLng = Number(Number(r.lon).toFixed(6))
    setCenter({ lat: nextLat, lng: nextLng })
    setZoom(17)
    onPick(nextLat, nextLng)
    const shortName = r.display_name.split(',')[0]?.trim()
    if (shortName && onSuggestName) onSuggestName(shortName)
    setResults([])
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setNotFound(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void runSearch()
              }
            }}
            placeholder="Tìm địa chỉ, toà nhà hoặc dán link Google Maps / toạ độ…"
            className="pl-9 text-[13px]"
          />
        </div>
        <Button type="button" variant="outline" disabled={searching} onClick={() => void runSearch()}>
          {searching ? 'Đang tìm…' : 'Tìm'}
        </Button>
      </div>

      {notFound && (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          Bản đồ không có “{notFound}”, tên toà nhà thường chưa được ghi. Thử nhập địa chỉ đường (số nhà, tên đường,
          quận), dán link Google Maps hoặc toạ độ, hoặc bấm thẳng lên bản đồ.
        </p>
      )}

      {results.length > 0 && (
        <ul className="max-h-40 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border bg-card text-xs">
          {results.map((r) => (
            <li key={r.place_id}>
              <button
                type="button"
                onClick={() => selectResult(r)}
                className="flex w-full cursor-pointer items-start gap-2 px-3 py-2 text-left hover:bg-muted/60"
              >
                <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <span className="line-clamp-2 text-foreground">{r.display_name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="relative h-64 w-full cursor-crosshair overflow-hidden rounded-xl border border-border bg-muted select-none touch-none"
      >
        {tiles.map((t) => (
          // eslint-disable-next-line @next/next/no-img-element -- Tile PNG từ OpenStreetMap với toạ độ động
          <img
            key={t.key}
            src={t.url}
            alt=""
            draggable={false}
            style={{ left: t.left, top: t.top, width: TILE_SIZE, height: TILE_SIZE }}
            className="pointer-events-none absolute max-w-none"
          />
        ))}

        {pinPos && (
          <>
            <div
              style={{
                left: pinPos.x,
                top: pinPos.y,
                width: radiusPx * 2,
                height: radiusPx * 2,
              }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary/70 bg-primary/15"
            />
            <div
              style={{ left: pinPos.x, top: pinPos.y }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-full drop-shadow"
            >
              <MapPin weight="fill" className="size-7 text-primary" />
            </div>
          </>
        )}

        <div className="absolute right-2.5 top-2.5 z-10 flex flex-col gap-1">
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label="Phóng to bản đồ"
            className="bg-card/95 shadow-xs"
            onClick={() => setZoom((z) => Math.min(19, z + 1))}
          >
            <Plus className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label="Thu nhỏ bản đồ"
            className="bg-card/95 shadow-xs"
            onClick={() => setZoom((z) => Math.max(11, z - 1))}
          >
            <Minus className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label="Lấy vị trí hiện tại"
            title="Lấy vị trí hiện tại"
            disabled={locating}
            className="bg-card/95 shadow-xs"
            onClick={locateCurrent}
          >
            <Crosshair className="size-4 text-primary" />
          </Button>
        </div>

        <div className="pointer-events-none absolute bottom-2 left-2.5 rounded-md bg-card/90 px-2 py-1 text-[11px] text-muted-foreground shadow-xs backdrop-blur-xs">
          Kéo để di chuyển · Bấm lên bản đồ để ghim vị trí
        </div>
        <div className="pointer-events-none absolute bottom-2 right-2.5 rounded bg-card/85 px-1.5 py-0.5 text-[10px] text-muted-foreground">
          © OpenStreetMap
        </div>
      </div>
    </div>
  )
}
