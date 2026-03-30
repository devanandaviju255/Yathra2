import React, { useEffect, useState, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { GoogleGenAI, Modality } from "@google/genai";
import { BusStop, TripStats, NavigationStep, Route } from '../types';
import { BUS_STOPS } from '../constants';
import { useTheme } from '../ThemeContext';
import { cn } from '../lib/utils';
import { Navigation, Plus, Minus, FileText, Bus, ChevronRight, Download } from 'lucide-react';
import { toPng } from 'html-to-image';

// Fix for default marker icons in Leaflet with React
const markerIcon2x = 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png';
const markerIcon = 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png';
const markerShadow = 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png';

// Custom icons
const stopIcon = L.icon({
  iconUrl: 'https://cdn-icons-png.flaticon.com/512/3448/3448339.png', // Blue bus icon
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -14],
});

const busIcon = L.icon({
  iconUrl: 'https://cdn-icons-png.flaticon.com/512/1042/1042263.png', // Moving bus icon
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

const userIcon = (heading: number) => L.divIcon({
  className: 'user-location-marker',
  html: `<div style="transform: rotate(${heading}deg); transition: transform 0.2s ease;">
          <div class="w-6 h-6 bg-blue-500 rounded-full border-2 border-white shadow-lg flex items-center justify-center">
            <div class="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[8px] border-b-white mb-1"></div>
          </div>
        </div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

const destinationIcon = L.icon({
  iconUrl: 'https://cdn-icons-png.flaticon.com/512/1483/1483336.png',
  iconSize: [32, 32],
  iconAnchor: [16, 32],
});

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

interface MapProps {
  selectedStops?: BusStop[];
  selectedRoute?: Route | null;
  fromStopId?: string;
  toStopId?: string;
  center?: [number, number];
  userLocation?: [number, number];
  userHeading?: number;
  onRouteStats?: (stats: TripStats) => void;
  isTracking?: boolean;
  onToggleTracking?: (tracking: boolean) => void;
  navigationSteps?: NavigationStep[];
  onStopSelect?: (stopId: string) => void;
  onJourneyComplete?: () => void;
  onProgressUpdate?: (progress: number) => void;
}

function MapController({ 
  center, 
  zoom, 
  polyline, 
  walkingPolyline, 
  stops, 
  isTracking,
  isJourneyFinished,
  userLocation,
  busPosition,
  isFollowing,
  onFollowChange
}: { 
  center: [number, number], 
  zoom?: number,
  polyline: [number, number][],
  walkingPolyline: [number, number][],
  stops: BusStop[],
  isTracking: boolean,
  isJourneyFinished: boolean,
  userLocation?: [number, number],
  busPosition?: [number, number],
  isFollowing: boolean,
  onFollowChange: (following: boolean) => void
}) {
  const map = useMap();

  useMapEvents({
    dragstart: () => onFollowChange(false),
    zoomstart: () => onFollowChange(false),
  });

  // Handle Zoom Events
  useEffect(() => {
    const zoomIn = () => map.zoomIn();
    const zoomOut = () => map.zoomOut();
    const fitBounds = (e: any) => {
      if (e.detail?.points?.length > 1) {
        map.fitBounds(L.latLngBounds(e.detail.points), { padding: [50, 50], maxZoom: 16 });
      }
    };

    window.addEventListener('map-zoom-in', zoomIn);
    window.addEventListener('map-zoom-out', zoomOut);
    window.addEventListener('map-fit-bounds', fitBounds);

    return () => {
      window.removeEventListener('map-zoom-in', zoomIn);
      window.removeEventListener('map-zoom-out', zoomOut);
      window.removeEventListener('map-fit-bounds', fitBounds);
    };
  }, [map]);

  // Handle View Changes
  useEffect(() => {
    if (isTracking) {
      if (isFollowing) {
        if (busPosition && busPosition[0] !== 0) {
          map.setView(busPosition, 18, { animate: true, duration: 1.0 });
        } else if (userLocation) {
          map.setView(userLocation, 18, { animate: true, duration: 1.5 });
        } else if (stops.length > 0) {
          map.setView([stops[0].lat, stops[0].lng], 18, { animate: true, duration: 1.5 });
        }
      }
    } else if (!isTracking && !isJourneyFinished) {
      const allPoints = [...walkingPolyline, ...polyline];
      if (allPoints.length > 1) {
        try {
          map.fitBounds(L.latLngBounds(allPoints), { padding: [50, 50], maxZoom: 16 });
        } catch (e) {
          console.error("Fit bounds failed", e);
        }
      } else if (stops.length > 0) {
        map.setView([stops[0].lat, stops[0].lng], 15, { animate: true });
      } else if (userLocation) {
        map.setView(userLocation, 15, { animate: true });
      } else {
        map.setView(center, zoom || 13, { animate: true });
      }
    }
  }, [map, isTracking, isJourneyFinished, isFollowing, userLocation, busPosition, polyline, walkingPolyline, stops, center, zoom]);

  // Handle Resize
  useEffect(() => {
    const timer = setTimeout(() => {
      if (map) map.invalidateSize();
    }, 100);
    return () => clearTimeout(timer);
  }, [map]);

  return null;
}

export default function Map({ 
  selectedStops = [], 
  selectedRoute = null,
  fromStopId,
  toStopId,
  center = [8.4831, 76.9504],
  userLocation,
  userHeading = 0,
  onRouteStats,
  isTracking = false,
  onToggleTracking,
  navigationSteps = [],
  onStopSelect,
  onJourneyComplete,
  onProgressUpdate
}: MapProps) {
  const [routePolyline, setRoutePolyline] = useState<[number, number][]>([]);
  const [walkingPolyline, setWalkingPolyline] = useState<[number, number][]>([]);
  const [eta, setEta] = useState<number | null>(null);
  const [distance, setDistance] = useState<number | null>(null);
  const [showAllStops, setShowAllStops] = useState(false);
  const [busProgress, setBusProgress] = useState(0);
  const [approachingStop, setApproachingStop] = useState<string | null>(null);
  const [isFollowing, setIsFollowing] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isJourneyFinished, setIsJourneyFinished] = useState(false);
  const startTimeRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);

  const getDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371e3; // metres
    const φ1 = lat1 * Math.PI/180;
    const φ2 = lat2 * Math.PI/180;
    const Δφ = (lat2-lat1) * Math.PI/180;
    const Δλ = (lon2-lon1) * Math.PI/180;
    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ/2) * Math.sin(Δλ/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  };

  const speakStopName = async (name: string) => {
    if (isSpeaking) return;
    setIsSpeaking(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: `Say clearly: ${name}` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        const binary = atob(base64Audio);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: 'audio/wav' });
        const url = URL.createObjectURL(blob);
        
        if (audioRef.current) {
          audioRef.current.src = url;
          audioRef.current.play();
          audioRef.current.onended = () => {
            setIsSpeaking(false);
            URL.revokeObjectURL(url);
          };
        }
      } else {
        setIsSpeaking(false);
      }
    } catch (error) {
      console.error('TTS failed:', error);
      setIsSpeaking(false);
    }
  };

  // Reset following when tracking starts
  useEffect(() => {
    if (isTracking) {
      setIsFollowing(true);
      setIsJourneyFinished(false);
    }
  }, [isTracking]);

  // Reset journey finished when route changes
  useEffect(() => {
    setIsJourneyFinished(false);
  }, [selectedStops]);

  // Bus Animation Logic
  useEffect(() => {
    if (!isTracking || routePolyline.length < 2 || !eta) {
      startTimeRef.current = null;
      setBusProgress(0);
      setApproachingStop(null);
      return;
    }

    if (!startTimeRef.current) {
      startTimeRef.current = Date.now();
    }

    const SIMULATION_SPEED = 12; // Adjusted speed for better visibility and realism
    const totalDurationMs = (eta * 60 * 1000) / SIMULATION_SPEED;
    const intervalTime = 100; // Update every 100ms for smooth movement

    const animationInterval = setInterval(() => {
      if (!startTimeRef.current) return;
      
      const elapsed = Date.now() - startTimeRef.current;
      const progress = Math.min(elapsed / totalDurationMs, 1);
      setBusProgress(progress);
      onProgressUpdate?.(progress);

      // Check for approaching stops
      if (selectedStops.length > 1) {
        const currentPos = getPointAtProgress(routePolyline, progress);
        selectedStops.forEach((stop, index) => {
          // Skip the first stop (starting point)
          if (index === 0) return;
          
          const dist = L.latLng(currentPos).distanceTo(L.latLng(stop.lat, stop.lng));
          if (dist < 300 && dist > 50) { // Within 300m but not yet reached
            setApproachingStop(stop.name);
          } else if (dist <= 50) {
            setApproachingStop(null); // Clear when reached
          }
        });
      }

      if (progress >= 1) {
        clearInterval(animationInterval);
        setTimeout(() => {
          setIsJourneyFinished(true);
          onJourneyComplete?.();
          startTimeRef.current = null; // Reset for next time
        }, 1000);
      }
    }, intervalTime);

    return () => clearInterval(animationInterval);
  }, [isTracking, routePolyline, eta, selectedStops, onJourneyComplete]);

  // Helper to get coordinate at progress
  const getPointAtProgress = (polyline: [number, number][], progress: number): [number, number] => {
    if (polyline.length === 0) return [0, 0];
    if (progress <= 0) return polyline[0];
    if (progress >= 1) return polyline[polyline.length - 1];

    const totalPoints = polyline.length;
    const index = progress * (totalPoints - 1);
    const lowerIndex = Math.floor(index);
    const upperIndex = Math.ceil(index);
    const fraction = index - lowerIndex;

    if (lowerIndex === upperIndex) return polyline[lowerIndex];

    const p1 = polyline[lowerIndex];
    const p2 = polyline[upperIndex];

    return [
      p1[0] + (p2[0] - p1[0]) * fraction,
      p1[1] + (p2[1] - p1[1]) * fraction
    ];
  };

  const busPosition = getPointAtProgress(routePolyline, busProgress);

  // Listen for "Pick on Map" mode
  useEffect(() => {
    const handleShowStops = () => {
      setShowAllStops(true);
      // Auto-hide after 10 seconds if no stop selected
      const timer = setTimeout(() => setShowAllStops(false), 10000);
      return () => clearTimeout(timer);
    };
    window.addEventListener('show-all-stops', handleShowStops);
    return () => window.removeEventListener('show-all-stops', handleShowStops);
  }, []);

  // Fetch OSRM Route
  useEffect(() => {
    if (selectedStops.length < 2) {
      setRoutePolyline([]);
      setWalkingPolyline([]);
      setEta(null);
      setDistance(null);
      return;
    }

    const fetchRoute = async (retryCount = 0) => {
      try {
        // 1. Fetch Walking Route to first stop if user location is available
        if (userLocation) {
          const walkCoords = `${userLocation[1]},${userLocation[0]};${selectedStops[0].lng},${selectedStops[0].lat}`;
          // Use routing.openstreetmap.de as it's often more stable than the main OSRM demo server
          const walkResponse = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${walkCoords}?overview=full&geometries=geojson&snapping=any`);
          
          if (walkResponse.ok) {
            const walkData = await walkResponse.json();
            if (walkData.code === 'Ok' && walkData.routes.length > 0) {
              setWalkingPolyline(walkData.routes[0].geometry.coordinates.map((c: any) => [c[1], c[0]] as [number, number]));
            }
          }
        } else {
          setWalkingPolyline([]);
        }

        // 2. Fetch Bus Route between stops
        const coords = selectedStops.map(s => `${s.lng},${s.lat}`).join(';');
        const radiuses = selectedStops.map(() => '200').join(';');
        
        // Try routing.openstreetmap.de first, then fallback to main OSRM if that fails
        const url = retryCount === 0 
          ? `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coords}?overview=full&geometries=geojson&radiuses=${radiuses}&continue_straight=true`
          : `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&radiuses=${radiuses}&continue_straight=true`;

        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        
        const data = await response.json();

        if (data.code === 'Ok' && data.routes.length > 0) {
          const polyline = data.routes[0].geometry.coordinates.map((c: any) => [c[1], c[0]] as [number, number]);
          setRoutePolyline(polyline);
          
          const stats: TripStats = {
            distance: selectedRoute?.distance ?? (data.routes[0].distance / 1000),
            duration: selectedRoute?.duration ?? (data.routes[0].duration / 60),
            polyline
          };
          setEta(Math.round(stats.duration));
          setDistance(stats.distance);
          onRouteStats?.(stats);
        } else if (retryCount < 2) {
          setTimeout(() => fetchRoute(retryCount + 1), 1000);
        } else {
          throw new Error(`OSRM returned ${data.code}`);
        }
      } catch (error) {
        console.warn('Routing fetch failed, trying fallback...', error);
        if (retryCount < 2) {
          setTimeout(() => fetchRoute(retryCount + 1), 1000);
          return;
        }
        
        // Final fallback to direct lines
        const direct = selectedStops.map(s => [s.lat, s.lng] as [number, number]);
        setRoutePolyline(direct);
        
        if (selectedRoute) {
          const stats: TripStats = {
            distance: selectedRoute.distance || 0,
            duration: selectedRoute.duration || 0,
            polyline: direct
          };
          setEta(Math.round(stats.duration));
          setDistance(stats.distance);
          onRouteStats?.(stats);
        }
      }
    };

    fetchRoute();
    
    // Refresh route every 30s if tracking
    let interval: any;
    if (isTracking) {
      interval = setInterval(fetchRoute, 30000);
    }
    return () => clearInterval(interval);
  }, [selectedStops, isTracking, userLocation, selectedRoute]);

  const handleDownloadGuide = () => {
    if (navigationSteps.length === 0) return;

    const text = `Yathra - Offline Journey Guide\n\n` + 
                 `Date: ${new Date().toLocaleString()}\n` +
                 `From: ${selectedStops[0]?.name || 'Unknown'}\n` +
                 `To: ${selectedStops[selectedStops.length - 1]?.name || 'Unknown'}\n\n` +
                 `OFFLINE TRANSCRIPT:\n` +
                 `-------------------\n` +
                 navigationSteps.map((s, i) => `${i + 1}. ${s.instruction}`).join('\n');
    
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yathra-offline-guide.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };
  
  const handleDownloadMap = async () => {
    if (!mapContainerRef.current) return;
    
    try {
      // Hide UI elements temporarily for a clean screenshot
      const controls = mapContainerRef.current.querySelector('.leaflet-control-container') as HTMLElement;
      const customControls = mapContainerRef.current.querySelectorAll('.absolute') as NodeListOf<HTMLElement>;
      
      if (controls) controls.style.display = 'none';
      customControls.forEach(c => c.style.display = 'none');
      
      const dataUrl = await toPng(mapContainerRef.current, {
        cacheBust: true,
        backgroundColor: '#f4f4f5',
        style: {
          borderRadius: '0'
        }
      });
      
      // Restore UI elements
      if (controls) controls.style.display = '';
      customControls.forEach(c => c.style.display = '');
      
      const link = document.createElement('a');
      link.download = `yathra-map-${new Date().getTime()}.png`;
      link.href = dataUrl;
      link.click();
    } catch (error) {
      console.error('Map download failed:', error);
      alert('Failed to download map. Please try again.');
    }
  };

  // Determine which stops to show
  const visibleStops = BUS_STOPS.filter(stop => {
    if (showAllStops) return true;
    if (selectedStops.some(s => s.id === stop.id)) return true;
    if (stop.id === fromStopId || stop.id === toStopId) return true;
    return false;
  });

  return (
    <div ref={mapContainerRef} className="relative w-full h-full rounded-2xl overflow-hidden shadow-inner bg-zinc-200">
      <audio ref={audioRef} className="hidden" />
      <MapContainer 
        center={center} 
        zoom={13} 
        zoomControl={false}
        style={{ height: '100%', width: '100%' }}
        className="z-0"
      >
        <MapController 
          center={center}
          polyline={routePolyline}
          walkingPolyline={walkingPolyline}
          stops={selectedStops}
          isTracking={isTracking}
          isJourneyFinished={isJourneyFinished}
          userLocation={userLocation}
          busPosition={busPosition}
          isFollowing={isFollowing}
          onFollowChange={setIsFollowing}
        />
        <TileLayer 
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" 
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />

        {visibleStops.map((stop) => (
          <Marker 
            key={stop.id} 
            position={[stop.lat, stop.lng]}
            icon={selectedStops.find(s => s.id === stop.id) && stop.id === selectedStops[selectedStops.length - 1].id ? destinationIcon : stopIcon}
            eventHandlers={{
              click: () => {
                onStopSelect?.(stop.id);
                speakStopName(stop.name);
                if (showAllStops) setShowAllStops(false);
              }
            }}
          >
            <Popup>
              <div className="p-1 min-w-[150px]">
                <div className="flex items-center gap-2 mb-1">
                  <Bus className="w-4 h-4 text-blue-600" />
                  <p className="font-bold text-zinc-900">{stop.name}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">
                    {(() => {
                      const idx = selectedStops.findIndex(s => s.id === stop.id);
                      if (idx === -1) return 'Bus Stop';
                      if (idx === 0) return 'Start Stop';
                      if (idx === selectedStops.length - 1) return 'Destination';
                      return 'Intermediate Stop';
                    })()}
                  </p>
                  {userLocation && (
                    <p className="text-[10px] text-zinc-500">
                      Distance from you: <span className="font-bold text-zinc-700">
                        {(getDistance(userLocation[0], userLocation[1], stop.lat, stop.lng) / 1000).toFixed(2)} km
                      </span>
                    </p>
                  )}
                  {(() => {
                    const idx = selectedStops.findIndex(s => s.id === stop.id);
                    if (idx === -1) return (
                      <p className="text-[10px] text-zinc-400 italic mt-1">
                        Click to select as destination
                      </p>
                    );
                    return null;
                  })()}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

        {walkingPolyline.length > 1 && (
          <>
            {/* Glow effect for walking */}
            <Polyline 
              positions={walkingPolyline} 
              color="#94a3b8" 
              weight={10} 
              opacity={0.15} 
            />
            <Polyline 
              positions={walkingPolyline} 
              color="#94a3b8" 
              weight={4} 
              opacity={0.6} 
              dashArray="10, 10"
            />
            <Marker position={walkingPolyline[Math.floor(walkingPolyline.length / 2)]} icon={L.divIcon({
              className: 'walking-label',
              html: `<div class="bg-zinc-500 text-white text-[8px] px-1.5 py-0.5 rounded-full font-bold shadow-sm whitespace-nowrap">WALK</div>`,
              iconSize: [40, 16],
              iconAnchor: [20, 8]
            })} />
          </>
        )}

        {routePolyline.length > 1 && (
          <>
            {/* Glow effect for bus route */}
            <Polyline 
              positions={routePolyline} 
              color="#2563eb" 
              weight={12} 
              opacity={0.2} 
            />
            <Polyline 
              positions={routePolyline} 
              color="#2563eb" 
              weight={6} 
              opacity={0.8} 
            />
            {eta !== null && routePolyline.length > 0 && (
              <Marker position={routePolyline[Math.floor(routePolyline.length / 2)]} icon={L.divIcon({
                className: 'eta-label',
                html: `<div class="bg-blue-600 text-white text-[10px] px-2 py-0.5 rounded-full font-bold shadow-lg whitespace-nowrap">${isTracking ? 'LIVE ' : ''}ETA: ${eta}m</div>`,
                iconSize: [80, 20],
                iconAnchor: [40, 10]
              })} />
            )}
          </>
        )}

        {userLocation && !isTracking && (
          <Marker 
            position={userLocation} 
            icon={userIcon(userHeading)}
          >
            <Popup>You are here</Popup>
          </Marker>
        )}

        {routePolyline.length > 1 && (
          <Marker 
            position={busPosition} 
            icon={busIcon}
            zIndexOffset={1000}
          >
            <Popup>{isTracking ? 'Live Bus Location' : 'Bus at Starting Point'}</Popup>
          </Marker>
        )}

        {/* Custom Zoom Controls */}
        <div className="absolute bottom-6 right-6 z-[1000] flex flex-col gap-2">
          {navigationSteps.length > 0 && (
            <button 
              onClick={handleDownloadGuide}
              className="w-10 h-10 bg-blue-600 border border-blue-700 rounded-xl shadow-lg flex items-center justify-center text-white hover:bg-blue-700 transition-all active:scale-90"
              title="Download Text Guide"
            >
              <FileText className="w-5 h-5" />
            </button>
          )}
          <button 
            onClick={handleDownloadMap}
            className="w-10 h-10 bg-zinc-800 border border-zinc-900 rounded-xl shadow-lg flex items-center justify-center text-white hover:bg-zinc-900 transition-all active:scale-90"
            title="Download Map Image"
          >
            <Download className="w-5 h-5" />
          </button>
          <button 
            onClick={() => {
              if (routePolyline.length > 1 || walkingPolyline.length > 1) {
                const allPoints = [...walkingPolyline, ...routePolyline];
                window.dispatchEvent(new CustomEvent('map-fit-bounds', { detail: { points: allPoints } }));
              }
            }}
            className="w-10 h-10 bg-white border border-zinc-200 rounded-xl shadow-lg flex items-center justify-center text-zinc-600 hover:bg-zinc-50 transition-all active:scale-90"
            title="Recenter Route"
          >
            <Navigation className="w-5 h-5" />
          </button>
          <button 
            onClick={() => window.dispatchEvent(new CustomEvent('map-zoom-in'))}
            className="w-10 h-10 bg-white border border-zinc-200 rounded-xl shadow-lg flex items-center justify-center text-zinc-600 hover:bg-zinc-50 transition-all active:scale-90"
            title="Zoom In"
          >
            <Plus className="w-5 h-5" />
          </button>
          
          {isTracking && !isFollowing && (
            <button 
              onClick={() => setIsFollowing(true)}
              className="w-10 h-10 bg-blue-600 border border-blue-700 rounded-xl shadow-lg flex items-center justify-center text-white hover:bg-blue-700 transition-all active:scale-90 animate-in zoom-in duration-300"
              title="Recenter on Bus"
            >
              <Bus className="w-5 h-5" />
            </button>
          )}
          <button 
            onClick={() => window.dispatchEvent(new CustomEvent('map-zoom-out'))}
            className="w-10 h-10 bg-white border border-zinc-200 rounded-xl shadow-lg flex items-center justify-center text-zinc-600 hover:bg-zinc-50 transition-all active:scale-90"
            title="Zoom Out"
          >
            <Minus className="w-5 h-5" />
          </button>
        </div>
      </MapContainer>

      {/* Start Journey Button */}
      {selectedStops.length > 0 && (
        <div className="absolute top-6 left-6 z-[1000]">
          <button
            onClick={() => onToggleTracking?.(!isTracking)}
            className={cn(
              "px-6 py-3 rounded-xl shadow-2xl font-bold flex items-center gap-2 transition-all active:scale-95",
              isTracking 
                ? "bg-red-600 text-white hover:bg-red-700" 
                : "bg-blue-600 text-white hover:bg-blue-700"
            )}
          >
            {isTracking ? (
              <>
                <div className="w-2 h-2 bg-white rounded-full animate-pulse" />
                Stop Journey
              </>
            ) : (
              <>
                <Navigation className="w-5 h-5" />
                Start Journey
              </>
            )}
          </button>
        </div>
      )}

      {/* Live Stats Overlay (when tracking) */}
      {isTracking && distance !== null && eta !== null && (
        <div className="absolute top-20 left-6 z-[1000] flex flex-col gap-3 animate-in slide-in-from-left-4 duration-500">
          {approachingStop && (
            <div className="bg-blue-600 text-white p-4 rounded-2xl shadow-2xl border border-blue-500 animate-bounce flex items-center gap-3">
              <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center">
                <Bus className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase opacity-80">Approaching</p>
                <p className="text-sm font-bold">{approachingStop}</p>
              </div>
            </div>
          )}
          
          <div className="bg-white/90 backdrop-blur-md p-4 rounded-2xl border border-zinc-200 shadow-xl flex flex-col gap-2 min-w-[200px]">
            {selectedStops.length > 0 && (
              <div className="flex flex-col gap-2 border-b border-zinc-100 pb-2 mb-1">
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-[8px] font-bold text-zinc-400 uppercase">From</span>
                    <span className="text-[11px] font-bold text-zinc-700 truncate max-w-[90px]">
                      {selectedStops[0].name}
                    </span>
                  </div>
                  <ChevronRight className="w-3 h-3 text-zinc-300 mx-1" />
                  <div className="flex flex-col items-end">
                    <span className="text-[8px] font-bold text-zinc-400 uppercase">To</span>
                    <span className="text-[11px] font-bold text-zinc-700 truncate max-w-[90px]">
                      {selectedStops[selectedStops.length - 1].name}
                    </span>
                  </div>
                </div>
                {selectedRoute?.busNumber && (
                  <div className="flex items-center justify-center gap-1 bg-blue-50 py-1 rounded-lg">
                    <Bus className="w-3 h-3 text-blue-600" />
                    <span className="text-[10px] font-bold text-blue-600">Bus: {selectedRoute.busNumber}</span>
                  </div>
                )}
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-zinc-500 uppercase">Distance</span>
              <span className="text-sm font-bold text-blue-600">{distance.toFixed(1)} km</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-zinc-500 uppercase">Remaining</span>
              <span className="text-sm font-bold text-green-600">{Math.max(0, Math.round(eta * (1 - busProgress)))} mins</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
