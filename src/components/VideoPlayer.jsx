/**
 * VideoPlayer.jsx
 *
 * Reusable HTML5 & HLS (.m3u8) video playback component for AnimeDoc streams.
 * Supports multi-source failover, loading state while switching sources,
 * subtitle caption conversion (.srt -> WebVTT), caption language toggling,
 * and auto-next callbacks.
 */
import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { RefreshCw, Subtitles, AlertTriangle, Loader2 } from 'lucide-react';

/**
 * Converts SubRip (.srt) text to WebVTT (.vtt) so HTML5 <track> renders cues natively.
 */
function srtToVtt(srtText) {
  const cleaned = String(srtText || '')
    .replace(/\r+/g, '')
    .replace(/^\uFEFF/, '')
    .trim();

  if (cleaned.startsWith('WEBVTT')) return cleaned;

  const converted = cleaned.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    '$1.$2'
  );
  return `WEBVTT\n\n${converted}\n`;
}

function isHlsSource(source) {
  if (!source) return false;
  if (String(source.format || '').toLowerCase() === 'hls') return true;
  return String(source.url || '').toLowerCase().includes('.m3u8');
}

export default function VideoPlayer({
  sources = [],
  activeSource = null,
  captions = [],
  title = 'Anime Stream',
  poster,
  sourceSwitchNonce = 0,
  onSourceChange,
  onEnded,
  onAllSourcesFailed,
  onRefreshSources,
}) {
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const [failedUrls, setFailedUrls] = useState(() => new Set());
  const [playbackError, setPlaybackError] = useState(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [localRetryNonce, setLocalRetryNonce] = useState(0);
  const [captionUrlMap, setCaptionUrlMap] = useState({});
  const [selectedCaptionId, setSelectedCaptionId] = useState(() => captions[0]?.id || 'off');

  const currentSource = activeSource || sources[0] || null;
  const activeUrl = currentSource?.url || '';
  const isHls = isHlsSource(currentSource);

  // Reset failed-url tracking whenever the source list changes
  useEffect(() => {
    setFailedUrls(new Set());
    setPlaybackError(null);
  }, [sources]);

  // Clear playback error when user manually selects a different source
  useEffect(() => {
    if (sourceSwitchNonce > 0) {
      setPlaybackError(null);
    }
  }, [sourceSwitchNonce]);

  // Select default English caption when captions list updates
  useEffect(() => {
    if (!captions.length) {
      setSelectedCaptionId('off');
      return;
    }
    const en = captions.find((c) => c.lan?.toLowerCase().startsWith('en'));
    setSelectedCaptionId((en || captions[0]).id);
  }, [captions]);

  // Fetch & convert .srt caption files to WebVTT Blob URLs when possible
  useEffect(() => {
    let cancelled = false;
    const createdBlobUrls = [];

    async function loadCaptions() {
      const nextMap = {};
      await Promise.all(
        captions.map(async (cap) => {
          if (!cap?.url) return;
          if (cap.url.toLowerCase().includes('.vtt')) {
            nextMap[cap.id] = cap.url;
            return;
          }
          try {
            const res = await fetch(cap.url);
            if (!res.ok) return;
            const rawText = await res.text();
            const vtt = srtToVtt(rawText);
            const blobUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
            createdBlobUrls.push(blobUrl);
            nextMap[cap.id] = blobUrl;
          } catch {
            // Caption CDN may restrict CORS; skip track silently without breaking playback
          }
        })
      );

      if (!cancelled) {
        setCaptionUrlMap(nextMap);
      }
    }

    if (captions.length > 0) {
      loadCaptions();
    } else {
      setCaptionUrlMap({});
    }

    return () => {
      cancelled = true;
      createdBlobUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [captions]);

  // Sync selected caption track visibility on <video>
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !videoEl.textTracks) return;
    for (let i = 0; i < videoEl.textTracks.length; i += 1) {
      const track = videoEl.textTracks[i];
      track.mode = track.id === String(selectedCaptionId) ? 'showing' : 'hidden';
    }
  }, [selectedCaptionId, captionUrlMap, activeUrl]);

  const handleVideoError = () => {
    setSourceLoading(false);
    if (!currentSource?.url) return;

    const updatedFailed = new Set(failedUrls);
    updatedFailed.add(currentSource.url);
    setFailedUrls(updatedFailed);

    // Try alternate resolution/source URL from AnimeDoc downloads
    const nextCandidate = sources.find((s) => s.url && !updatedFailed.has(s.url));
    if (nextCandidate && onSourceChange) {
      onSourceChange(nextCandidate);
      return;
    }

    // If proxied URL failed, also try direct URL once if different
    if (
      currentSource.directUrl &&
      currentSource.directUrl !== currentSource.url &&
      !updatedFailed.has(currentSource.directUrl) &&
      onSourceChange
    ) {
      onSourceChange({ ...currentSource, url: currentSource.directUrl });
      return;
    }

    const message =
      'Video source unavailable in the browser (the signed URL may have expired or the CDN may require AnimeDoc Stream Proxy).';
    setPlaybackError(message);
    onAllSourcesFailed?.(message);
  };

  // Attach HLS.js when stream is .m3u8 (for browsers without native HLS), or bind native src
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !activeUrl || playbackError) return undefined;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setSourceLoading(true);

    if (isHls) {
      const canPlayNative = Boolean(videoEl.canPlayType('application/vnd.apple.mpegurl'));
      if (canPlayNative) {
        videoEl.src = activeUrl;
        videoEl.load();
        return undefined;
      }

      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
        });
        hlsRef.current = hls;

        let recoveredMedia = false;

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setSourceLoading(false);
          videoEl.play().catch(() => {});
        });

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data?.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMedia) {
            recoveredMedia = true;
            hls.recoverMediaError();
            return;
          }
          hls.destroy();
          hlsRef.current = null;
          handleVideoError();
        });

        hls.loadSource(activeUrl);
        hls.attachMedia(videoEl);

        return () => {
          if (hlsRef.current) {
            hlsRef.current.destroy();
            hlsRef.current = null;
          }
        };
      }

      handleVideoError();
      return undefined;
    }

    // Standard MP4 / WebM playback via native <video src>
    videoEl.src = activeUrl;
    videoEl.load();
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUrl, isHls, playbackError, localRetryNonce]);

  if (!currentSource?.url || playbackError) {
    return (
      <div className="relative flex aspect-video w-full flex-col items-center justify-center gap-3 bg-black p-6 text-center">
        <AlertTriangle className="text-red-500" size={32} />
        <p className="text-sm font-bold text-white">
          {playbackError ? 'Video Source Unavailable' : 'No Streaming Sources Available'}
        </p>
        <p className="max-w-md text-xs text-zinc-400">
          {playbackError ||
            'No playable media sources were returned for this episode.'}
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {currentSource?.url && (
            <button
              onClick={() => {
                setPlaybackError(null);
                setFailedUrls(new Set());
                setLocalRetryNonce((n) => n + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition"
            >
              <RefreshCw size={13} /> Retry Stream
            </button>
          )}
          {sources.length > 1 && onSourceChange && (
            <button
              onClick={() => {
                setPlaybackError(null);
                setFailedUrls(new Set());
                const nextIdx =
                  (sources.findIndex((s) => s.id === currentSource?.id) + 1) % sources.length;
                onSourceChange(sources[nextIdx]);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-bold text-white hover:border-white transition"
            >
              Try Next Source
            </button>
          )}
          {onRefreshSources && (
            <button
              onClick={() => {
                setPlaybackError(null);
                setFailedUrls(new Set());
                onRefreshSources();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-bold text-white hover:border-white transition"
            >
              <RefreshCw size={13} /> Refresh Sources
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full bg-black">
      <div className="relative aspect-video w-full">
        <video
          ref={videoRef}
          key={`${activeUrl}-${localRetryNonce}`}
          poster={poster}
          controls
          autoPlay
          playsInline
          preload="metadata"
          onLoadStart={() => setSourceLoading(true)}
          onLoadedMetadata={() => setSourceLoading(false)}
          onCanPlay={() => setSourceLoading(false)}
          onPlaying={() => setSourceLoading(false)}
          onWaiting={() => setSourceLoading(true)}
          onError={handleVideoError}
          onEnded={onEnded}
          aria-label={title}
          className="h-full w-full bg-black"
        >
          {captions.map((cap) => {
            const trackSrc = captionUrlMap[cap.id];
            if (!trackSrc) return null;
            return (
              <track
                key={cap.id}
                id={String(cap.id)}
                kind="subtitles"
                label={cap.lanName || cap.lan || 'Subtitles'}
                srcLang={cap.lan || 'en'}
                src={trackSrc}
                default={cap.id === selectedCaptionId}
              />
            );
          })}
        </video>

        {sourceLoading && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 backdrop-blur-[1px]">
            <Loader2 size={32} className="animate-spin text-red-500" />
            <span className="text-xs font-semibold text-zinc-200">
              Loading {currentSource?.name || 'video source'}...
            </span>
          </div>
        )}
      </div>

      {/* Caption Track Switcher when subtitles are returned by AnimeDoc */}
      {captions.length > 0 && (
        <div className="flex items-center justify-end gap-2 border-t border-zinc-800/80 bg-zinc-950 px-3 py-1.5 text-[11px] text-zinc-300">
          <Subtitles size={13} className="text-zinc-400" />
          <span className="text-zinc-400">Subtitles:</span>
          <select
            value={selectedCaptionId}
            onChange={(e) => setSelectedCaptionId(e.target.value)}
            className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] text-white outline-none focus:border-red-500"
            aria-label="Subtitle track"
          >
            <option value="off">Off</option>
            {captions.map((cap) => (
              <option key={cap.id} value={cap.id}>
                {cap.lanName || cap.lan || 'Subtitle'}
                {captionUrlMap[cap.id] ? '' : ' (CORS restricted)'}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
