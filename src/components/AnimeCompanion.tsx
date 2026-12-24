import React, { useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  Flame,
  Heart,
  Sparkles,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { CompanionExpressionMeta } from '../types/companion';

export const ISLAND_PEEK_PNG = './assets/anime/island_peek.png';

interface AnimeCompanionAvatarProps {
  meta: CompanionExpressionMeta;
  src: string;
  isCustomPng?: boolean;
  size: number;
  animationSpeed?: number;
  animate?: boolean;
  className?: string;
}

/**
 * Reusable layered expression preview renderer (used inside Dynamic Island settings gallery).
 * No floating desktop widget is exported — the character lives exclusively inside DynamicIsland.
 */
export const AnimeCompanionAvatar: React.FC<AnimeCompanionAvatarProps> = ({
  meta,
  src,
  isCustomPng = false,
  size,
  animationSpeed = 1,
  animate = true,
  className = '',
}) => {
  const [layerA, setLayerA] = useState(src);
  const [layerB, setLayerB] = useState(src);
  const [showA, setShowA] = useState(true);
  const currentRef = useRef(src);

  useEffect(() => {
    if (src === currentRef.current) return;
    currentRef.current = src;
    if (showA) {
      setLayerB(src);
      setShowA(false);
    } else {
      setLayerA(src);
      setShowA(true);
    }
  }, [showA, src]);

  const motionClass =
    !animate || meta.motion === 'none'
      ? ''
      : meta.motion === 'bob'
        ? 'yd-anim-bob'
        : meta.motion === 'tilt'
          ? 'yd-anim-tilt'
          : meta.motion === 'shake'
            ? 'yd-anim-shake'
            : meta.motion === 'bounce'
              ? 'yd-anim-bounce'
              : 'yd-anim-drowsy';

  const speedStyle = {
    '--yd-speed': String(Math.max(0.4, Math.min(2, animationSpeed))),
  } as React.CSSProperties;

  const scale = size / 108;

  return (
    <div
      className={`relative select-none ${motionClass} ${className}`}
      style={{ width: size, height: size, ...speedStyle }}
    >
      <div
        className={`pointer-events-none absolute -inset-1.5 rounded-full blur-md transition-all duration-500 ${
          meta.effect === 'heat' && animate ? 'yd-fx-heat' : ''
        }`}
        style={{
          background: `radial-gradient(circle, ${meta.glowColor}66 0%, rgba(168,85,247,0.28) 48%, rgba(56,189,248,0.12) 72%, transparent 100%)`,
        }}
      />

      <div
        className={`relative h-full w-full overflow-hidden transition-all duration-300 ${
          isCustomPng
            ? 'rounded-2xl'
            : 'rounded-full ring-2 ring-pink-400/55 shadow-[0_8px_22px_rgba(9,5,20,0.6),0_0_18px_rgba(236,72,153,0.35)]'
        }`}
        style={
          isCustomPng
            ? { filter: `drop-shadow(0 6px 14px ${meta.glowColor}66)` }
            : {
                background: 'radial-gradient(circle at 50% 42%, #190d2d 0%, #090514 78%)',
              }
        }
      >
        <img
          src={layerA}
          alt={meta.label}
          referrerPolicy="no-referrer"
          draggable={false}
          className={`pointer-events-none absolute inset-0 h-full w-full transition-all duration-300 ${
            isCustomPng ? 'object-contain' : 'object-cover scale-[1.06]'
          } ${showA ? 'opacity-100' : 'opacity-0'}`}
          style={{ filter: meta.filterCss || 'none' }}
        />
        <img
          src={layerB}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          draggable={false}
          className={`pointer-events-none absolute inset-0 h-full w-full transition-all duration-300 ${
            isCustomPng ? 'object-contain' : 'object-cover scale-[1.06]'
          } ${!showA ? 'opacity-100' : 'opacity-0'}`}
          style={{ filter: meta.filterCss || 'none' }}
        />

        {animate && !isCustomPng && (
          <div
            className="yd-anim-sheen pointer-events-none absolute -top-4 left-1/4 h-1/2 w-1/2 rounded-full"
            style={{
              background: `linear-gradient(120deg, transparent 20%, ${meta.glowColor}40 50%, transparent 80%)`,
            }}
          />
        )}

        {animate && meta.blinkEnabled && !isCustomPng && (
          <div
            className="yd-anim-blink pointer-events-none absolute left-[24%] right-[24%] top-[41%] flex justify-between gap-[10%]"
            style={{ height: '10%' }}
          >
            <div className="h-full flex-1 rounded-b-full bg-gradient-to-b from-[#2a1524] via-[#411d32] to-[#f8d7dc]/70" />
            <div className="h-full flex-1 rounded-b-full bg-gradient-to-b from-[#2a1524] via-[#411d32] to-[#f8d7dc]/70" />
          </div>
        )}

        {meta.overlay === 'dim_sleep' && (
          <div className="pointer-events-none absolute inset-0 bg-[#0b0720]/35" />
        )}

        {!isCustomPng && (
          <div
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{
              boxShadow: `inset 0 0 14px ${meta.glowColor}55, inset 0 1px 0 rgba(255,255,255,0.38)`,
            }}
          />
        )}
      </div>

      {animate && meta.effect === 'hearts' && (
        <Heart
          className="yd-fx-heart pointer-events-none absolute -top-1 right-1 fill-pink-500 text-pink-300"
          style={{ width: 13 * scale, height: 13 * scale }}
        />
      )}
      {animate && meta.effect === 'sparkles' && (
        <Sparkles
          className="yd-fx-sparkle pointer-events-none absolute -top-1 right-0 text-pink-300"
          style={{ width: 14 * scale, height: 14 * scale }}
        />
      )}
    </div>
  );
};

interface AnimeIslandPeekerProps {
  meta: CompanionExpressionMeta;
  /** Optional custom transparent PNG override for the current expression */
  overridePngSrc?: string | null;
  width: number;
  animationSpeed?: number;
  animate?: boolean;
  expanded?: boolean;
  opacity?: number;
}

/**
 * Transparent PNG peeking anime character integrated directly on top of the Dynamic Island pill.
 * Only rendered inside DynamicIsland — never floats elsewhere on the desktop.
 */
export const AnimeIslandPeeker: React.FC<AnimeIslandPeekerProps> = ({
  meta,
  overridePngSrc,
  width,
  animationSpeed = 1,
  animate = true,
  expanded = false,
  opacity = 1,
}) => {
  const src = overridePngSrc || ISLAND_PEEK_PNG;
  const isCustomOverride = Boolean(overridePngSrc);

  const motionClass =
    !animate || meta.motion === 'none'
      ? ''
      : meta.motion === 'shake'
        ? 'yd-anim-shake'
        : meta.motion === 'bounce'
          ? 'yd-anim-bounce'
          : meta.motion === 'drowsy'
            ? 'yd-anim-drowsy'
            : meta.motion === 'tilt'
              ? 'yd-anim-tilt'
              : 'yd-anim-bob';

  const speedStyle = {
    '--yd-speed': String(Math.max(0.4, Math.min(2, animationSpeed))),
    opacity: Math.max(0.3, Math.min(1, opacity)),
  } as React.CSSProperties;

  // Dynamic Island peeking PNG height matches 960x366 ratio (approx 0.38125)
  const height = isCustomOverride ? Math.round(width * 0.44) : Math.round(width * 0.382);

  return (
    <div
      className={`pointer-events-none relative flex items-end justify-center select-none transition-all duration-300 ${motionClass}`}
      style={{ width, height, ...speedStyle }}
      aria-hidden="true"
    >
      {/* Subtle neon mood halo behind hair & bow */}
      <div
        className={`absolute inset-x-4 bottom-0 h-[78%] rounded-full blur-xl transition-all duration-500 ${
          meta.effect === 'heat' && animate ? 'yd-fx-heat' : ''
        }`}
        style={{
          background: `radial-gradient(ellipse at 50% 70%, ${meta.glowColor}88 0%, rgba(168,85,247,0.35) 55%, transparent 82%)`,
        }}
      />

      {/* Transparent PNG anime character gripping the top edge of the Dynamic Island */}
      <img
        src={src}
        alt={meta.label}
        referrerPolicy="no-referrer"
        draggable={false}
        className="relative z-10 h-full w-full object-contain object-bottom transition-all duration-300"
        style={{
          filter: `${meta.filterCss ? `${meta.filterCss} ` : ''}drop-shadow(0 0 10px ${meta.glowColor}99)`,
          transform: expanded ? 'scale(1.04)' : 'scale(1)',
        }}
      />

      {/* Automatic soft blink shimmer aligned gently over the peeking eyes */}
      {animate && meta.blinkEnabled && !isCustomOverride && (
        <div
          className="yd-anim-blink pointer-events-none absolute z-20 flex justify-between"
          style={{
            left: '39%',
            right: '37%',
            bottom: '18%',
            height: '14%',
            gap: '22%',
          }}
        >
          <div className="h-full flex-1 rounded-full bg-gradient-to-b from-[#2b1025] via-[#4a1638] to-[#f8c6d8]/75 opacity-85" />
          <div className="h-full flex-1 rounded-full bg-gradient-to-b from-[#2b1025] via-[#4a1638] to-[#f8c6d8]/75 opacity-85" />
        </div>
      )}

      {/* Dim overlay when deeply sleeping / battery empty */}
      {meta.overlay === 'dim_sleep' && (
        <div className="pointer-events-none absolute inset-0 z-20 rounded-t-full bg-[#090418]/28" />
      )}

      {/* Floating Mood Particles */}
      {animate && meta.effect === 'hearts' && (
        <>
          <Heart className="yd-fx-heart pointer-events-none absolute top-0 left-[8%] z-30 h-3.5 w-3.5 fill-pink-500 text-pink-200 drop-shadow-[0_0_6px_rgba(255,77,166,0.95)]" />
          <Heart
            className="yd-fx-heart pointer-events-none absolute top-1 right-[6%] z-30 h-3 w-3 fill-fuchsia-400 text-pink-200 drop-shadow-[0_0_5px_rgba(217,70,239,0.95)]"
            style={{ animationDelay: '0.8s' }}
          />
        </>
      )}

      {animate && meta.effect === 'sparkles' && (
        <>
          <Sparkles className="yd-fx-sparkle pointer-events-none absolute -top-0.5 left-[10%] z-30 h-3.5 w-3.5 text-pink-200 drop-shadow-[0_0_6px_rgba(244,114,182,0.95)]" />
          <Sparkles
            className="yd-fx-sparkle pointer-events-none absolute top-0 right-[8%] z-30 h-3 w-3 text-sky-300 drop-shadow-[0_0_6px_rgba(56,189,248,0.95)]"
            style={{ animationDelay: '0.6s' }}
          />
        </>
      )}

      {animate && meta.effect === 'tears' && (
        <>
          <span className="yd-fx-tear pointer-events-none absolute bottom-[12%] left-[42%] z-30 h-2 w-1 rounded-full bg-sky-300 shadow-[0_0_5px_#38bdf8]" />
          <span
            className="yd-fx-tear pointer-events-none absolute bottom-[12%] right-[40%] z-30 h-2 w-1 rounded-full bg-sky-300 shadow-[0_0_5px_#38bdf8]"
            style={{ animationDelay: '0.65s' }}
          />
        </>
      )}

      {animate && meta.effect === 'lightning' && (
        <>
          <Zap className="yd-fx-zap pointer-events-none absolute -top-1 left-[12%] z-30 h-3.5 w-3.5 fill-amber-300 text-rose-400 drop-shadow-[0_0_6px_rgba(255,51,102,0.95)]" />
          <Zap
            className="yd-fx-zap pointer-events-none absolute top-0 right-[10%] z-30 h-3 w-3 fill-rose-400 text-amber-200"
            style={{ animationDelay: '0.45s' }}
          />
        </>
      )}

      {animate && meta.effect === 'zzz' && (
        <div className="pointer-events-none absolute -top-1 right-[10%] z-30 font-mono font-bold text-indigo-200 drop-shadow-[0_0_6px_rgba(139,92,246,0.95)]">
          <span className="yd-fx-zzz absolute right-2 top-2 text-[10px]">Z</span>
          <span className="yd-fx-zzz absolute right-0 top-0 text-[12px]" style={{ animationDelay: '0.9s' }}>
            Z
          </span>
          <span className="yd-fx-zzz absolute -right-2 -top-2 text-[13px]" style={{ animationDelay: '1.6s' }}>
            z
          </span>
        </div>
      )}

      {meta.effect === 'charging' && (
        <span className="pointer-events-none absolute top-0 right-[14%] z-30 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-emerald-200/80 bg-emerald-500/95 text-white shadow-[0_0_10px_rgba(16,185,129,0.85)]">
          <BatteryCharging className="h-2.5 w-2.5" />
        </span>
      )}

      {meta.effect === 'fast_charge' && (
        <span className="yd-fx-zap pointer-events-none absolute top-0 right-[14%] z-30 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-cyan-100/90 bg-gradient-to-br from-cyan-400 to-blue-600 text-white shadow-[0_0_12px_rgba(34,211,238,0.95)]">
          <Zap className="h-2.5 w-2.5 fill-white" />
        </span>
      )}

      {meta.effect === 'heat' && (
        <span className="yd-fx-heat pointer-events-none absolute top-0 right-[14%] z-30 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-amber-200/90 bg-gradient-to-br from-orange-500 to-red-600 text-white shadow-[0_0_12px_rgba(239,68,68,0.95)]">
          <Flame className="h-2.5 w-2.5" />
        </span>
      )}

      {meta.effect === 'wifi_off' && (
        <span className="pointer-events-none absolute top-0 right-[14%] z-30 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-white/40 bg-slate-900/90 text-rose-300 shadow">
          <WifiOff className="h-2.5 w-2.5" />
        </span>
      )}

      {meta.overlay === 'exclamation' && meta.effect !== 'heat' && (
        <span className="pointer-events-none absolute top-0 left-[14%] z-30 flex h-4 w-4 items-center justify-center rounded-full border border-pink-200/80 bg-gradient-to-br from-pink-500 to-rose-600 text-[9px] font-black text-white shadow-[0_0_8px_rgba(244,63,94,0.85)]">
          !
        </span>
      )}

      {meta.overlay === 'double_exclamation' && (
        <span className="pointer-events-none absolute top-0 left-[12%] z-30 flex h-4 items-center justify-center rounded-full border border-rose-200/90 bg-gradient-to-br from-red-500 to-pink-600 px-1 text-[8px] font-black text-white shadow-[0_0_10px_rgba(239,68,68,0.9)]">
          !!
        </span>
      )}

      {meta.overlay === 'question' && (
        <span className="pointer-events-none absolute top-0 left-[14%] z-30 flex h-4 w-4 items-center justify-center rounded-full border border-sky-200/80 bg-gradient-to-br from-violet-500 to-sky-500 text-[9px] font-black text-white shadow-[0_0_8px_rgba(139,92,246,0.85)]">
          ?
        </span>
      )}

      {meta.overlay === 'sweat' && (
        <span className="pointer-events-none absolute top-[18%] right-[24%] z-30 h-2.5 w-1.5 rounded-b-full rounded-t-[2px] border border-white/70 bg-sky-300/90 shadow-[0_0_6px_rgba(56,189,248,0.85)]" />
      )}
    </div>
  );
};
