import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, LoaderCircle, MapPin, RefreshCw, TrainFront } from 'lucide-react';
import type { Venue } from '../lib/types';
import { getNaverVenueUrl, getVenueCoordinates, getVenueStation } from '../lib/venue-map';
import { naverMapClientId } from '../lib/integrations';
import { geocodeNaverAddresses, loadNaverMaps, NaverMapError, onNaverMapAuthFailure } from '../lib/naver-maps';
import type { MapInstance, MarkerInstance, NaverMaps } from '../lib/naver-maps';
import '../styles/venue-map.css';

interface VenueMapProps { venue: Venue; title?: string; className?: string; fixedCenter?: boolean; showStationDetails?: boolean; }
type MapStatus = 'loading' | 'ready' | 'error';
type Station = NonNullable<ReturnType<typeof getVenueStation>>;

export function VenueStationTransfer({ station }: { station: Station }) {
  const { from, line, stop } = station.bus;
  return <div className="venue-map-station-transfer">
    <span>{from}에서 {line} 탑승</span>
    <span>{stop} 방면 · 종점 하차</span>
  </div>;
}

export function VenueStationInfo({ station, showTransfer = false }: { station: Station; showTransfer?: boolean }) {
  return <div className="venue-map-station">
    <div className="venue-map-station-heading">
      <TrainFront size={18} strokeWidth={1.5} aria-hidden="true" />
      <div><strong>{station.name}</strong><span>{station.lines}</span></div>
      <a aria-label={`${station.name} 정보`} href={station.url} target="_blank" rel="noreferrer">역 정보<ArrowUpRight size={13} aria-hidden="true" /></a>
    </div>
    {showTransfer && <VenueStationTransfer station={station} />}
  </div>;
}

function markerLabel(name: string, kind: 'venue' | 'station') {
  const label = document.createElement('div');
  label.className = `venue-map-pin venue-map-pin--${kind}`;
  const dot = document.createElement('span');
  dot.className = 'venue-map-pin-dot'; dot.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span'); text.textContent = name;
  label.append(text, dot);
  return label;
}

export default function VenueMap({ venue, title, className = '', fixedCenter = false, showStationDetails = false }: VenueMapProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; status: MapStatus }>({ key: '', status: 'loading' });
  const coordinates = getVenueCoordinates(venue);
  const lat = coordinates?.lat, lng = coordinates?.lng;
  const station = getVenueStation(venue);
  const clientId = naverMapClientId(venue.naverMapClientId);
  const address = venue.address.trim();
  const venueName = venue.name || '예식장';
  const mapTitle = title || `${venueName} 위치 지도`;
  const requestKey = `${clientId}:${lat}:${lng}:${address}:${venueName}:${attempt}`;
  const status = state.key === requestKey ? state.status : 'loading';
  const configured = Boolean(clientId);
  const naverReady = configured && status === 'ready';

  useEffect(() => {
    if (!clientId) return;
    setState({ key: requestKey, status: 'loading' });
    let cancelled = false;
    let failed = false;
    let initialized = false;
    let map: MapInstance | undefined;
    const markers: MarkerInstance[] = [];
    let initListener: unknown;
    let idleListener: unknown;
    let maps: NaverMaps | undefined;
    let mapTimer: ReturnType<typeof setTimeout> | undefined;
    let stage = 'sdk';
    const element = canvas.current;
    const container = frame.current;
    let observer: ResizeObserver | undefined;
    const clearReadyListeners = () => {
      if (initListener !== undefined) { maps?.Event.removeListener(initListener); initListener = undefined; }
      if (idleListener !== undefined) { maps?.Event.removeListener(idleListener); idleListener = undefined; }
    };
    const destroy = () => {
      observer?.disconnect();
      clearReadyListeners();
      markers.forEach(marker => marker.setMap(null)); markers.length = 0;
      if (map) { maps?.Event.clearInstanceListeners?.(map); map.destroy?.(); map = undefined; }
      element?.replaceChildren();
    };
    const fail = (reason: unknown) => {
      if (cancelled || failed) return;
      failed = true; clearTimeout(mapTimer); destroy();
      const code = reason instanceof NaverMapError ? reason.code : stage;
      const message = reason instanceof NaverMapError ? reason.message : 'Naver Maps SDK call failed';
      // Keep operational details in developer tools, away from guest-facing copy.
      console.error(`[VenueMap] ${code}: ${message}`, { stage, errorType: reason instanceof Error ? reason.name : 'unknown' });
      setState({ key: requestKey, status: 'error' });
    };
    const stopWatchingAuth = onNaverMapAuthFailure(fail);
    // Wait until the user pauses typing an address before looking it up.
    const debounce = window.setTimeout(() => {
      void loadNaverMaps(clientId).then(async sdk => {
        if (cancelled || failed || !element || !container) return;
        maps = sdk;
        stage = 'geocoding';
        const pin = lat !== undefined && lng !== undefined ? { lat, lng } : (await geocodeNaverAddresses(sdk, clientId, address, 1))[0];
        if (!pin) throw new NaverMapError('geocode-no-match', 'Venue address could not be found');
        if (cancelled || failed) return;
        stage = 'map-initialization';
        const position = new sdk.LatLng(pin.lat, pin.lng);
        const createMap = () => {
          map = new sdk.Map(element, {
            center: position, zoom: 17, zoomControl: !fixedCenter, mapDataControl: true,
            logoControl: true, scaleControl: true, scrollWheel: false,
            ...(fixedCenter && {
              draggable: false, pinchZoom: false, keyboardShortcuts: false,
              disableDoubleClickZoom: true, disableDoubleTapZoom: true,
              disableTwoFingerTapZoom: true, disableKineticPan: true,
            }),
            ...(!fixedCenter && sdk.Position ? { zoomControlOptions: { position: sdk.Position.TOP_RIGHT } } : {}),
          });
          const ready = () => {
            if (cancelled || failed || initialized) return;
            initialized = true;
            clearTimeout(mapTimer); clearReadyListeners();
            setState({ key: requestKey, status: 'ready' });
          };
          mapTimer = setTimeout(() => fail(new NaverMapError('map-initialization-timeout', 'Naver Maps did not report map initialization')), 8_000);
          initListener = sdk.Event.once(map, 'init', ready);
          idleListener = sdk.Event.once(map, 'idle', ready);
          const addMarker = (name: string, label: string, point: unknown, kind: 'venue' | 'station') => {
            markers.push(new sdk.Marker({
              map, position: point, title: name, zIndex: kind === 'venue' ? 20 : 10,
              icon: { content: markerLabel(label, kind), ...(sdk.Point ? { anchor: new sdk.Point(0, 0) } : {}) },
            }));
          };
          addMarker(venueName, station ? '예식장' : venueName, position, 'venue');
          if (station) addMarker(station.name, station.name, new sdk.LatLng(station.lat, station.lng), 'station');
          if (map.isReady) ready();
        };

        // Mobile editor previews can mount hidden, reopen, or change size on rotation.
        // The SDK canvas follows the displayed frame's actual dimensions.
        let lastWidth = 0, lastHeight = 0;
        const syncViewport = () => {
          if (failed || cancelled) return;
          const width = container.clientWidth, height = container.clientHeight;
          if (width === lastWidth && height === lastHeight) return;
          lastWidth = width; lastHeight = height;
          if (!width || !height) return;
          try {
            if (map) {
              map.setSize(new sdk.Size(width, height));
              map.setCenter(position);
            } else {
              createMap();
            }
          } catch (error) { fail(error); }
        };
        observer = new ResizeObserver(syncViewport);
        observer.observe(container);
        syncViewport();
      }).catch(fail);
    }, lat !== undefined && lng !== undefined ? 0 : 600);
    return () => {
      cancelled = true; clearTimeout(debounce); clearTimeout(mapTimer);
      stopWatchingAuth(); destroy();
    };
  }, [clientId, lat, lng, address, venueName, requestKey, station, fixedCenter]);

  return <div className={`venue-map ${className}`} data-map-provider="naver" data-map-state={configured ? status : 'unconfigured'}>
    {!naverReady && <div className="venue-map-status" role={configured ? status === 'error' ? 'alert' : 'status' : 'note'}>
      {configured && status === 'loading' ? <><LoaderCircle className="venue-map-loading" size={20} strokeWidth={1.5} /><p>네이버 지도를 불러오고 있어요.</p></> : <><MapPin size={20} strokeWidth={1.3} /><p>{configured ? '네이버 지도를 불러오지 못했어요.' : '네이버 지도에서 예식장 위치를 확인해 주세요.'}</p></>}
      <div>
        {configured && status === 'error' && <button type="button" onClick={() => setAttempt(value => value + 1)}><RefreshCw size={13} />다시 시도</button>}
        <a href={getNaverVenueUrl(venue)} target="_blank" rel="noreferrer">네이버 지도에서 보기<ArrowUpRight size={13} /></a>
      </div>
    </div>}
    {configured && <div ref={frame} className={`venue-map-frame${fixedCenter ? ' venue-map-frame--fixed' : ''}${naverReady ? ' is-ready' : ' is-pending'}`} aria-hidden={!naverReady}>
      <div className={`venue-map-naver${naverReady ? ' is-ready' : ''}`} ref={canvas} role="region" aria-label={`${mapTitle} · 네이버 지도`} aria-hidden={!naverReady} />
    </div>}
    {showStationDetails && station && <VenueStationInfo station={station} showTransfer={!venue.bus.trim() && !venue.transport.trim()} />}
  </div>;
}
