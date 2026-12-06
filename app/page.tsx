'use client';
import { useContextMenuShare } from '@/components/useContextMenuShare';
import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowUp } from 'lucide-react';
import TopHeader from '@/components/TopHeader';
import AuthModal from '@/components/AuthModal';
import LeftNav from '@/components/LeftNav';
import type { LayoutMode } from '@/components/LayoutModeToggle';
import GalleryGrid from '@/components/GalleryGrid';
import SignalTicker from '@/components/SignalTicker';
import KaliOracleView from '@/components/KaliOracleView';
import ProductsSection from '@/components/ProductsSection';
import TenForwardSection from '@/components/TenForwardSection';
import Reveal from '@/components/Reveal';

// Continuous Stack (Layout 1) mounts Home/Radio/Pods as sibling sections
// (ids stack-section-aione/radio/pods — see the layoutMode === 'stack'
// block below) instead of swapping a single active one. Sidebar nav calls
// this unconditionally on every click regardless of layout mode; it's a
// harmless no-op the rest of the time since those ids only exist in the
// DOM when Stack mode is actually rendered.
function scrollToStackSection(tab: string) {
  document.getElementById(`stack-section-${tab}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Fixed (not Math.random()-per-render) sparkle layout for the Star Tracker
// background -- see the .star-tracker-sparkle-layer comment in globals.css.
// Hand-picked scatter of position/size/duration/delay so the dots read as
// independent, slow, randomly-timed twinkles rather than one uniform pulse,
// without reshuffling on every re-render.
//
// Paused on request (2026-12-06): the Star Tracker background is plain
// black for now (see the wrapper div below) while this night-sky/drift/
// sparkle treatment is saved for reuse elsewhere later. Left this array,
// the .star-tracker-drift-layer/.star-tracker-sparkle-layer CSS in
// globals.css, and the photo at public/star-tracker/night-sky-background.png
// all in place and untouched -- nothing here was deleted, just unplugged.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept for reuse, see comment above
const STAR_TRACKER_SPARKLES = [
  { top: '8%', left: '14%', size: 2, dur: 7, delay: 0, peak: 0.9 },
  { top: '22%', left: '68%', size: 1.5, dur: 9, delay: 1.5, peak: 0.7 },
  { top: '15%', left: '42%', size: 1.5, dur: 8, delay: 3, peak: 0.8 },
  { top: '35%', left: '85%', size: 2, dur: 10, delay: 0.8, peak: 0.85 },
  { top: '48%', left: '6%', size: 1.5, dur: 7.5, delay: 4, peak: 0.75 },
  { top: '58%', left: '30%', size: 2, dur: 11, delay: 2, peak: 0.9 },
  { top: '65%', left: '78%', size: 1.5, dur: 8.5, delay: 5, peak: 0.7 },
  { top: '78%', left: '18%', size: 2, dur: 9.5, delay: 1, peak: 0.85 },
  { top: '82%', left: '55%', size: 1.5, dur: 7, delay: 3.5, peak: 0.8 },
  { top: '12%', left: '92%', size: 1.5, dur: 10.5, delay: 2.5, peak: 0.75 },
  { top: '40%', left: '58%', size: 1.5, dur: 8, delay: 6, peak: 0.7 },
  { top: '70%', left: '40%', size: 2, dur: 9, delay: 0.4, peak: 0.9 },
] as const;

// New ambient background for the plain-black Star Tracker view
// (2026-12-06, revised same day for a livelier "deep sky" feel -- first
// pass was too subtle to notice at all). Calm and slow still, just more
// present -- see the long comment above .star-tracker-void-nebula-layer
// in globals.css for the full rationale and how these numbers were
// generated. STAR_TRACKER_VOID_NEBULA drives four large, soft color
// washes (purple/blue/gold/indigo) that slowly drift and breathe;
// STAR_TRACKER_VOID_TWINKLES drives the independently-timed slow
// blinking dots; STAR_TRACKER_VOID_WARPS drives the slow outward drift
// meant to read as gentle forward motion. All three are fixed arrays,
// not Math.random() per render, for the same reason as
// STAR_TRACKER_SPARKLES above (no reshuffling, no hydration mismatch).
const STAR_TRACKER_VOID_NEBULA = [
  // Deep violet-purple, upper-left.
  { top: '2%', left: '-12%', size: '50vw', color: 'rgba(147,51,234,0.9)', dur: 115, delay: -20, peak: 0.16, dx: '7vw', dy: '-4vh' },
  // Sky blue, right side.
  { top: '38%', left: '58%', size: '56vw', color: 'rgba(56,130,246,0.85)', dur: 135, delay: -70, peak: 0.14, dx: '-6vw', dy: '5vh' },
  // Faint gold, lower-center.
  { top: '68%', left: '18%', size: '42vw', color: 'rgba(234,179,8,0.75)', dur: 98, delay: -45, peak: 0.1, dx: '5vw', dy: '-3vh' },
  // Deep indigo, broad wash behind everything.
  { top: '18%', left: '22%', size: '64vw', color: 'rgba(76,29,149,0.85)', dur: 150, delay: -95, peak: 0.12, dx: '-5vw', dy: '4vh' },
] as const;

const STAR_TRACKER_VOID_TWINKLES = [
  { top: '74.5%', left: '14.5%', size: 1.6, dur: 12.4, delay: 3.9, peak: 0.87 },
  { top: '34.9%', left: '23.6%', size: 1.9, dur: 8.7, delay: 1.2, peak: 0.71 },
  { top: '49.7%', left: '91.5%', size: 1.8, dur: 11.3, delay: 7.4, peak: 0.77 },
  { top: '79.5%', left: '41.7%', size: 2.3, dur: 9.0, delay: 10.1, peak: 0.65 },
  { top: '12.8%', left: '22.2%', size: 2.3, dur: 9.6, delay: 3.0, peak: 0.63 },
  { top: '97.9%', left: '76.6%', size: 2.2, dur: 10.6, delay: 4.8, peak: 0.88 },
  { top: '2.8%', left: '9.4%', size: 2.4, dur: 13.2, delay: 11.9, peak: 0.58 },
  { top: '15.7%', left: '34.3%', size: 2.4, dur: 15.3, delay: 0.5, peak: 0.65 },
  { top: '57.1%', left: '95.2%', size: 2.6, dur: 12.7, delay: 11.2, peak: 0.67 },
  { top: '76.9%', left: '98.5%', size: 1.9, dur: 14.2, delay: 11.3, peak: 0.58 },
  { top: '41.7%', left: '84.8%', size: 1.8, dur: 10.9, delay: 1.7, peak: 0.62 },
  { top: '96.1%', left: '83.3%', size: 2.3, dur: 9.6, delay: 0.1, peak: 0.66 },
  { top: '66.2%', left: '97.7%', size: 1.9, dur: 9.6, delay: 9.5, peak: 0.73 },
  { top: '20.2%', left: '32.5%', size: 2.0, dur: 12.4, delay: 7.7, peak: 0.58 },
  { top: '87.6%', left: '14.2%', size: 2.0, dur: 10.3, delay: 3.7, peak: 0.86 },
  { top: '14.1%', left: '83.6%', size: 2.0, dur: 11.3, delay: 10.4, peak: 0.88 },
  { top: '39.0%', left: '8.8%', size: 2.3, dur: 9.6, delay: 0.1, peak: 0.85 },
  { top: '88.4%', left: '59.0%', size: 2.0, dur: 15.1, delay: 5.5, peak: 0.6 },
  { top: '86.7%', left: '76.0%', size: 2.2, dur: 15.3, delay: 1.1, peak: 0.76 },
  { top: '13.7%', left: '15.1%', size: 1.7, dur: 10.3, delay: 6.3, peak: 0.86 },
] as const;

const STAR_TRACKER_VOID_WARPS = [
  { dx: 50.3, dy: -6.9, dur: 36.5, delay: -1.2, size: 2.1, peak: 0.35 },
  { dx: 54.5, dy: 24.1, dur: 30.7, delay: -29.1, size: 3.1, peak: 0.42 },
  { dx: 41.9, dy: 32.8, dur: 36.8, delay: -30.9, size: 2.9, peak: 0.38 },
  { dx: 41.8, dy: 39.1, dur: 36.9, delay: -30.1, size: 2.1, peak: 0.42 },
  { dx: 24.2, dy: 42.5, dur: 24.2, delay: -18.2, size: 2.8, peak: 0.55 },
  { dx: 21.3, dy: 47.5, dur: 35.6, delay: -34.2, size: 3.0, peak: 0.35 },
  { dx: -1.8, dy: 51.9, dur: 33.3, delay: -23.1, size: 2.4, peak: 0.47 },
  { dx: -12.6, dy: 52.4, dur: 30.0, delay: -16.8, size: 1.8, peak: 0.48 },
  { dx: -23.0, dy: 40.1, dur: 35.7, delay: -7.9, size: 2.4, peak: 0.37 },
  { dx: -30.8, dy: 31.3, dur: 24.3, delay: -13.8, size: 1.9, peak: 0.43 },
  { dx: -37.1, dy: 21.2, dur: 33.5, delay: -30.7, size: 2.8, peak: 0.52 },
  { dx: -41.6, dy: 11.0, dur: 31.1, delay: -19.3, size: 3.1, peak: 0.36 },
  { dx: -59.4, dy: -7.4, dur: 35.2, delay: -6.5, size: 2.1, peak: 0.58 },
  { dx: -57.2, dy: -15.2, dur: 38.5, delay: -32.1, size: 2.9, peak: 0.56 },
  { dx: -45.0, dy: -17.6, dur: 35.6, delay: -29.9, size: 3.1, peak: 0.39 },
  { dx: -27.9, dy: -34.8, dur: 31.0, delay: -2.5, size: 2.1, peak: 0.39 },
  { dx: -23.8, dy: -41.4, dur: 22.7, delay: -18.6, size: 2.0, peak: 0.56 },
  { dx: -11.5, dy: -57.0, dur: 25.0, delay: -5.4, size: 2.0, peak: 0.46 },
  { dx: 2.3, dy: -48.4, dur: 37.7, delay: -16.8, size: 2.6, peak: 0.55 },
  { dx: 7.4, dy: -59.4, dur: 33.3, delay: -20.2, size: 2.9, peak: 0.39 },
  { dx: 33.5, dy: -40.3, dur: 28.5, delay: -6.7, size: 2.4, peak: 0.37 },
  { dx: 32.8, dy: -27.6, dur: 36.8, delay: -27.5, size: 2.7, peak: 0.58 },
  { dx: 47.5, dy: -25.5, dur: 27.6, delay: -27.6, size: 1.8, peak: 0.36 },
  { dx: 48.6, dy: -10.9, dur: 31.2, delay: -3.3, size: 2.0, peak: 0.38 },
] as const;

// Two more layers (2026-12-06, same session): STAR_TRACKER_VOID_FLARES
// drives small, brief "swelling light" bursts that each spend most of
// their own cycle invisible before flashing once and fading -- every
// entry has its own duration AND delay, so the 16 flashes land at
// unpredictable-feeling moments relative to each other rather than all
// firing together. STAR_TRACKER_VOID_CLOUDS drives a handful of large,
// near-transparent cloud puffs that fade in, drift a good distance
// across the screen, and fade out again, instead of breathing in place
// like the nebula blobs above. See the long comment above
// .star-tracker-void-flare-layer in globals.css for the full rationale.
const STAR_TRACKER_VOID_FLARES = [
  { top: '75.1%', left: '33.0%', size: 2.5, dur: 51.3, delay: -5.9, peak: 0.77, glow: 14 },
  { top: '58.4%', left: '16.4%', size: 3.4, dur: 39.0, delay: -33.2, peak: 0.61, glow: 18 },
  { top: '19.4%', left: '77.8%', size: 3.1, dur: 51.8, delay: -9.5, peak: 0.71, glow: 9 },
  { top: '73.3%', left: '52.1%', size: 2.5, dur: 27.3, delay: -2.2, peak: 0.67, glow: 14 },
  { top: '43.0%', left: '67.8%', size: 2.2, dur: 51.9, delay: -51.0, peak: 0.86, glow: 15 },
  { top: '79.6%', left: '11.7%', size: 3.0, dur: 23.0, delay: -18.0, peak: 0.79, glow: 9 },
  { top: '43.6%', left: '74.5%', size: 3.2, dur: 24.6, delay: -23.0, peak: 0.62, glow: 16 },
  { top: '90.7%', left: '72.1%', size: 4.1, dur: 40.2, delay: -8.8, peak: 0.77, glow: 15 },
  { top: '72.4%', left: '38.4%', size: 4.1, dur: 21.3, delay: -10.6, peak: 0.61, glow: 12 },
  { top: '92.0%', left: '13.8%', size: 4.2, dur: 54.4, delay: -37.4, peak: 0.62, glow: 13 },
  { top: '65.6%', left: '11.8%', size: 2.7, dur: 23.5, delay: -19.8, peak: 0.92, glow: 17 },
  { top: '70.8%', left: '56.0%', size: 2.1, dur: 38.3, delay: -29.1, peak: 0.86, glow: 8 },
  { top: '4.7%', left: '11.1%', size: 4.0, dur: 24.3, delay: -9.5, peak: 0.77, glow: 17 },
  { top: '16.1%', left: '27.1%', size: 3.7, dur: 23.3, delay: -3.8, peak: 0.61, glow: 18 },
  { top: '24.8%', left: '49.1%', size: 2.8, dur: 57.3, delay: -40.8, peak: 0.81, glow: 13 },
  { top: '27.8%', left: '80.2%', size: 2.2, dur: 43.6, delay: -12.9, peak: 0.7, glow: 13 },
] as const;

const STAR_TRACKER_VOID_CLOUDS = [
  { top: '15.1%', left: '35.3%', size: '15.1vw', dur: 76.7, delay: -10.8, peak: 0.06, dx: '51.3vw', dy: '6.3vh' },
  { top: '62.3%', left: '-0.9%', size: '29.2vw', dur: 109.6, delay: -50.4, peak: 0.09, dx: '-45.9vw', dy: '-5.3vh' },
  { top: '66.3%', left: '21.4%', size: '18.0vw', dur: 152.8, delay: -133.2, peak: 0.12, dx: '34.7vw', dy: '8.6vh' },
  { top: '77.6%', left: '49.2%', size: '30.0vw', dur: 118.0, delay: -88.4, peak: 0.11, dx: '-40.7vw', dy: '13.3vh' },
  { top: '20.4%', left: '67.5%', size: '28.0vw', dur: 150.9, delay: -99.4, peak: 0.12, dx: '33.2vw', dy: '-6.5vh' },
  { top: '28.8%', left: '51.4%', size: '14.8vw', dur: 157.0, delay: -92.5, peak: 0.09, dx: '45.3vw', dy: '2.7vh' },
  { top: '68.5%', left: '66.7%', size: '15.9vw', dur: 137.3, delay: -17.6, peak: 0.11, dx: '-44.6vw', dy: '-8.5vh' },
  { top: '41.3%', left: '38.0%', size: '29.3vw', dur: 82.8, delay: -58.2, peak: 0.06, dx: '38.6vw', dy: '-8.9vh' },
  { top: '59.9%', left: '-2.3%', size: '20.5vw', dur: 163.3, delay: -138.9, peak: 0.06, dx: '25.1vw', dy: '-1.0vh' },
] as const;
import Starfield from '@/components/Starfield';
import FactChecker from '@/components/FactChecker';
import PodsModule, { type StudioOneHandoffTrack } from '@/components/PodsModule';
import CosmicVaultAuth from '@/components/CosmicVaultAuth';
import AiOneHome from '@/components/AiOneHome';
import RadioCentralConsoleView from '@/components/radio/RadioCentralConsoleView';
import SiteFooter from '@/components/SiteFooter';
import ISSFeedModal from '@/components/ISSFeedModal';
import StarTrackerView from '@/components/StarTrackerView';
import VaultSearchModal from '@/components/VaultSearchModal';
import { useRadioPlayer } from '@/components/radio/RadioPlayerContext';
import { CartProvider } from '@/lib/cart';
import { useWeatherLocation } from '@/lib/useWeatherLocation';
import type { VaultDrawer } from '@/lib/vaultRegistry';

function HomeInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Radio Central is a real bare standalone route (/radio) now, not a Hub
  // tab — 'aione' (the Home hero) is the sane Hub-mode fallback in its
  // place. Its old Hub-tab render below is gone; Continuous Stack mode's
  // own inline Radio section (further down) is untouched, since that's a
  // deliberate, separately opted-into "everything on one page" layout.
  const [activeTab, setActiveTab] = useState<string>('aione');
  // GlobalPlayerBar now mounts globally in app/layout.tsx, above every
  // route — this is the one remaining way this specific tab can still hide
  // it while Pods/Studio One (a video-only workspace) is active. Cleanup
  // resets it on unmount so navigating away from '/' entirely (e.g. to
  // /products) never leaves the bar stuck hidden.
  const { setPlayerBarHidden } = useRadioPlayer();
  // Mirrors AiOneHome/CenterHero/CosmicCanvas's own activeView — 'clock'
  // unless the Kali Oracle sub-view is actually open.
  const [cosmicView, setCosmicView] = useState<'clock' | 'weather' | 'kali'>('clock');
  // Shared by TopHeader's Pricing button and SiteFooter (Earth Time/Kali
  // Yuga/social links) — Kali and Studio One are both focused, full-screen
  // workspaces where that chrome is just clutter eating into real vertical
  // space, especially on mobile. Independent of showBottomChrome below,
  // which is specifically about GlobalPlayerBar (see RadioPlayerContext) —
  // the two used to be the same boolean, but the player bar's visibility
  // rule is now scoped to Radio Central/Media Flow only, not "every view
  // except Pods/Kali".
  const hideBottomChrome = activeTab === 'pods' || (activeTab === 'aione' && cosmicView === 'kali');
  // Set by a Home globe Vault marker's "Open Drawer" link, or a Cmd+K search
  // result, consumed once as CosmicVaultAuth's initial filter — see that
  // component's initialDrawer prop.
  const [pendingVaultDrawer, setPendingVaultDrawer] = useState<VaultDrawer | null>(null);
  const navigateToVaultDrawer = (drawer: VaultDrawer) => {
    setPendingVaultDrawer(drawer);
    setActiveTab('vault');
  };

  // Bumped by LeftNav's Home icon — the one dedicated "ground zero" return
  // path now that Weather/Kali no longer have their own Back buttons. A
  // token (not a boolean) so clicking Home while already on the clock view
  // is still a no-op-safe signal AiOneHome/CosmicCanvas can react to every
  // time, the same pattern homeViewRequest below already uses.
  const [groundZeroToken, setGroundZeroToken] = useState(0);
  const goToGroundZero = () => {
    setActiveTab('aione');
    setGroundZeroToken(Date.now());
    scrollToStackSection('aione');
  };

  // Set by LeftNav's Preferences modal — the only remaining front door into
  // the Vault now that its sidebar button is gone. Handed to CosmicVaultAuth
  // as initialRoleKey, which still does its own real verification; this
  // just gets the user there.
  const [pendingVaultKey, setPendingVaultKey] = useState<string | null>(null);
  const unlockVault = (roleKey: string) => {
    setPendingVaultKey(roleKey);
    setActiveTab('vault');
  };
  // Owner Vault Access Rule: no key needed at all — CosmicVaultAuth
  // independently confirms the real Supabase admin session and unlocks
  // itself the moment it mounts, so this is just navigation.
  const openVaultForOwner = () => {
    setActiveTab('vault');
  };

  // Set by LeftNav's Weather/Kali Yuga icons — replaces the pill buttons
  // that used to float over the 3D Earth canvas. A token (not just the view
  // name) so clicking the same icon twice in a row still re-triggers the
  // effect that opens it inside CosmicCanvas, which stays mounted between
  // clicks.
  const [homeViewRequest, setHomeViewRequest] = useState<{ view: 'weather' | 'kali'; token: number } | null>(null);
  // AiOneHome/KaliOracleView/AiOneChat's own prefillQuery props are still
  // real, generic, reusable infrastructure — but the one thing that ever
  // populated it at this app/page.tsx level was the legacy StarTrackerView's
  // "Ask Kali" tooltip (askKali()), which has no equivalent yet in the
  // Phase 1 rewrite (see StarTrackerProCanvas). Removed the now-write-less
  // state itself rather than keep threading a permanently-null value
  // through three components; a future phase that reintroduces Kali
  // integration can add a real writer back here.
  const openHomeView = (view: 'weather' | 'kali') => {
    setActiveTab('aione');
    setHomeViewRequest({ view, token: Date.now() });
    // Kali has its own standalone Stack section (KaliSection, also used
    // nested inside CosmicCanvas for Hub/Gallery mode) — Weather doesn't,
    // it's persistent footer chrome in every layout, so 'aione' is a
    // harmless fallback there (that scroll call is moot either way since
    // the weather view itself is a no-op inside CosmicCanvas).
    scrollToStackSection(view === 'kali' ? 'kali' : 'aione');
  };

  // Sidebar's Radio/Pods nav items call this (via LeftNav's setActiveTab
  // prop) — in Stack mode there's no "active" tab to swap to, just a
  // section to scroll to; still updates activeTab too so the sidebar's own
  // highlight styling and the Pods mounted-but-hidden logic (Hub mode)
  // keep working unchanged.
  const navigateTab = (tab: string) => {
    setActiveTab(tab);
    scrollToStackSection(tab);
  };

  // Umbrella icon's inline search + footer forecast stream — persistent
  // chrome, not a "home view" like Weather used to be, so it lives here
  // rather than in homeViewRequest and is available on every tab.
  const weather = useWeatherLocation();

  // Layout Toggle feature — 'gallery' is the deliberate, deterministic
  // landing view for '/' on every load. This used to persist across
  // reloads via localStorage, but that meant the *first* time anyone ever
  // clicked into Hub mode (which every Gallery card that isn't Products
  // does, to land on its feature), 'hub' got written and then silently
  // overrode this default forever after — on every future visit, root
  // would flash the gallery cards for a moment (first paint, this default)
  // and then flip straight to whatever Hub tab was last open. Switching
  // layout modes within a single visit still works instantly via
  // changeLayoutMode below; it just doesn't survive a hard refresh anymore.
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('gallery');
  const changeLayoutMode = (mode: LayoutMode) => {
    setLayoutMode(mode);
  };

  // Floating Back to Top button (Stack mode only) — tracks the Stack
  // layout's own scrollable container (not window.scroll, since the page
  // itself never scrolls; this inner div does).
  const stackScrollRef = useRef<HTMLDivElement>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const handleStackScroll = () => {
    setShowBackToTop((stackScrollRef.current?.scrollTop ?? 0) > 400);
  };

  // GlobalPlayerBar is scoped to Home, Radio Central, and Media Flow (see
  // RadioPlayerContext's playerBarHidden default). In Stack mode all three
  // live as inline sections alongside Pods/Products/Kali on one continuous
  // scroll, so "is one of those the active view" has to mean "is that
  // section actually scrolled into view" — tracked here via a real
  // IntersectionObserver against Stack's own scroll container, not window
  // scroll (see stackScrollRef above).
  const aioneSectionRef = useRef<HTMLDivElement>(null);
  const radioSectionRef = useRef<HTMLDivElement>(null);
  const tenForwardSectionRef = useRef<HTMLDivElement>(null);
  const [stackChromeSectionVisible, setStackChromeSectionVisible] = useState(false);
  useEffect(() => {
    if (layoutMode !== 'stack') {
      return;
    }
    const targets = [aioneSectionRef.current, radioSectionRef.current, tenForwardSectionRef.current].filter(
      (el): el is HTMLDivElement => el !== null
    );
    if (targets.length === 0) return;
    const visible = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
        setStackChromeSectionVisible(visible.size > 0);
      },
      { root: stackScrollRef.current, threshold: 0.4 }
    );
    targets.forEach((t) => observer.observe(t));
    return () => observer.disconnect();
  }, [layoutMode]);

  // Star Tracker / Live ISS — moved out of TopHeader (which used to own
  // both) into LeftNav's icon rail; state lives here now since LeftNav and
  // TopHeader are siblings, and this is also where StarTrackerView/
  // ISSFeedModal are rendered directly rather than from inside TopHeader.
  // Defaults to false — the main Ai One dashboard (hub grid: GalleryGrid,
  // Radio Central, Studio One, Weather, Kali, etc.) is the landing view,
  // per explicit request reverting the earlier Star-Tracker-as-default
  // choice: the gateway link from protolabsglobal-main-shell's "Open Kali
  // AI" button points at this same root domain, and should land visitors
  // on the dashboard, not straight into Star Tracker PRO. Nothing about
  // the route/layout structure changes — Star Tracker PRO is still one
  // click away via LeftNav's own toggle.
 const [isStarTrackerOpen, setIsStarTrackerOpen] = useState(false);
  const [isIssOpen, setIsIssOpen] = useState(false);
  const [isLetsChatOpen, setIsLetsChatOpen] = useState(false);
  // The things allowed to show GlobalPlayerBar within this SPA route: the
  // Media Flow overlay (isLetsChatOpen), the Ai One Home view itself
  // (Gallery mode's grid, or Hub mode's 'aione' tab) as long as Star
  // Tracker isn't open on top of it AND the Kali sub-view isn't open on top
  // of it either (Kali's own minimalist refactor explicitly drops this bar
  // — it was showing through from the gallery grid underneath, since Kali
  // is an overlay on the same 'aione' tab rather than its own tab/layout
  // mode), or Stack mode's Home/Radio Central/Media Flow sections while
  // actually scrolled into view (see stackChromeSectionVisible above).
  // Radio Central's other home, the standalone /radio route, opts in
  // independently since it never mounts this component at all.
  const isHomeVisible =
    !isStarTrackerOpen && cosmicView !== 'kali' && (layoutMode === 'gallery' || (layoutMode === 'hub' && activeTab === 'aione'));
  const showBottomChrome = isLetsChatOpen || isHomeVisible || (layoutMode === 'stack' && stackChromeSectionVisible);
  useEffect(() => {
    setPlayerBarHidden(!showBottomChrome);
    return () => setPlayerBarHidden(true);
  }, [showBottomChrome, setPlayerBarHidden]);
  // "Send to Studio One" hand-off from Media Flow — lifted here since
  // PodsModule has no shared context of its own (unlike Radio Central's
  // RadioPlayerContext) for MediaFlowAudioCenter to call into directly.
  // Cleared by PodsModule itself via onPendingTrackConsumed once applied.
  const [pendingStudioOneTrack, setPendingStudioOneTrack] = useState<StudioOneHandoffTrack | null>(null);
  const handleSendToStudioOne = (track: StudioOneHandoffTrack) => {
    setPendingStudioOneTrack(track);
    setIsLetsChatOpen(false);
    setActiveTab('pods');
    changeLayoutMode('hub');
  };

  const [isVaultSearchOpen, setIsVaultSearchOpen] = useState(false);
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsVaultSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
useContextMenuShare();

  // /dashboard's "Radio Broadcast Hub" link, and Stripe's cancel_url /
  // dashboard's required-plan redirect, land back here with a query param
  // rather than app state — read it once on mount and translate it into
  // this component's own existing state (activeTab / the Pricing section).
  const [pricingRequestToken, setPricingRequestToken] = useState(0);
  // ?auth=login / ?auth=signup — the deep-link the protolabsglobal-main-shell
  // static site's Log In/Sign Up buttons point at, so clicking them opens
  // this real modal directly on arrival instead of requiring an extra click
  // once here. A token (not just the mode) so the same mode requested twice
  // in a row (rare, but e.g. a second click before this state clears) still
  // re-triggers the open.
  const [authModalRequest, setAuthModalRequest] = useState<{ mode: 'login' | 'signup'; token: number } | null>(null);
  useEffect(() => {
    // Radio Central moved to its own standalone route — an old ?tab=radio
    // link should land there instead of a now-nonexistent Hub tab.
    if (searchParams.get('tab') === 'radio') {
      router.replace('/radio');
      return;
    }

    const checkout = searchParams.get('checkout');
    if (checkout === 'cancelled' || checkout === 'required') {
      // Pricing lives in the hub layout; the landing layout is the gallery,
      // which would otherwise swallow this request (same as ?view=kali).
      changeLayoutMode('hub');
      setActiveTab('aione');
      setPricingRequestToken(Date.now());
    }

    const auth = searchParams.get('auth');
    if (auth === 'login' || auth === 'signup') {
      setAuthModalRequest({ mode: auth, token: Date.now() });
    }

    // ?view=kali — real deep-link for external sites (e.g. the
    // protolabsglobal-main-shell static site's Kali AI card) to land
    // directly on the Kali chat section instead of the default tab.
    // changeLayoutMode('hub') first: openHomeView alone only sets activeTab,
    // and the default landing layoutMode is 'gallery' (GalleryGrid, which
    // ignores activeTab entirely) — without this the Kali sub-view never
    // actually renders. Mirrors GalleryGrid's own onOpenKali handler.
    if (searchParams.get('view') === 'kali') {
      changeLayoutMode('hub');
      openHomeView('kali');
    }

    // /kali and /star (see app/kali/page.tsx, app/star/page.tsx) are real,
    // shareable URLs for the dashboard's Kali Console and Star Tracker
    // cards — thin pages that redirect straight back here with these
    // params, so the cards keep opening the same in-hub views (no
    // duplicated component tree, no change to what's mounted) instead of
    // becoming separate standalone pages.
    if (searchParams.get('tracker') === 'open') {
      setIsStarTrackerOpen(true);
    }

    // Only ever consumed once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Triggers AiOneHome's Pricing section from TopHeader, now that the
  // Pricing button lives there instead of AiOneHome's own sub-nav — reuses
  // the same pricingRequestToken mechanism Stripe's cancel_url already
  // drives above.
  const openPricing = () => {
    setActiveTab('aione');
    setPricingRequestToken(Date.now());
  };

  // ?embed=1&auth=login (or signup) — used when this page is loaded inside
  // an <iframe> from the protolabsglobal-main-shell static site's own
  // modal overlay. Renders just the real auth modal, nothing else (no
  // LeftNav/TopHeader/app chrome), so the iframe shows only the modal
  // itself. Posts a message to the parent window on close/real sign-in so
  // the shell can dismiss its overlay too — real cross-window
  // communication, not a guess at timing.
  if (searchParams.get('embed') === '1' && authModalRequest) {
    return (
      <div className="flex items-center justify-center w-full h-screen bg-transparent">
        <AuthModal
          isOpen
          initialMode={authModalRequest.mode}
          onClose={() => {
            if (window.parent !== window) {
              window.parent.postMessage({ type: 'cosmic-auth-closed' }, '*');
            }
          }}
        />
      </div>
    );
  }

  return (
    <CartProvider>
      {/* Edge-to-edge at every viewport size — small screens use the real
          device width/height now that the internal layout (sidebar drawer,
          collapsible header pills, single-column grids) is genuinely
          responsive, rather than being shrunk into a fake phone-mockup
          bezel. */}
      {/* h-dvh (dynamic viewport height), not h-screen (100vh) - on iOS
          Safari, 100vh includes the space behind the address bar even
          when it's actually showing, so the real visible area is
          shorter than h-screen claims. dvh tracks the real visible
          height as the browser chrome shows/hides; identical to vh on
          desktop, where there's no such chrome to account for. */}
      <div className="w-screen bg-black h-dvh">
        <main className="relative flex w-screen h-dvh overflow-hidden bg-[#0a0a0c]">
        <Starfield />
        <LeftNav
          activeTab={activeTab}
          setActiveTab={navigateTab}
          onUnlockVault={unlockVault}
          onOpenVaultForOwner={openVaultForOwner}
          onOpenHomeView={openHomeView}
          onGroundZero={goToGroundZero}
          onWeatherClick={weather.toggleSearch}
          onWeatherDoubleClick={weather.quickView}
          weatherActive={weather.weatherActive}
          isStackMode={layoutMode === 'stack'}
          onProductsClick={() => scrollToStackSection('products')}
          isStarTrackerOpen={isStarTrackerOpen}
          onToggleStarTracker={() => setIsStarTrackerOpen((v) => !v)}
          onOpenLetsChat={() => setIsLetsChatOpen(true)}
          layoutMode={layoutMode}
          onChangeLayoutMode={changeLayoutMode}
        />

        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <TopHeader
            activeTab={activeTab}
            onOpenPricing={openPricing}
            authModalRequest={authModalRequest}
            hidePricing={hideBottomChrome}
          />

          {/* Classic Hub (default, unchanged) — the existing tab-swap
              behavior below, exactly as it's always worked. Gallery/Stack
              are being built one at a time per the agreed pacing; this
              round only wires up the toggle + persistence + an honest
              placeholder for the other two modes, not their real layouts
              yet. */}
          {layoutMode === 'hub' && (
            <div className="relative flex-1 overflow-hidden">
              {activeTab === 'vault' && (
                <CosmicVaultAuth
                  initialDrawer={pendingVaultDrawer ?? undefined}
                  initialRoleKey={pendingVaultKey ?? undefined}
                />
              )}

              {activeTab === 'aione' && (
                <AiOneHome
                  onNavigateToVaultDrawer={navigateToVaultDrawer}
                  homeViewRequest={homeViewRequest}
                  groundZeroToken={groundZeroToken}
                  pricingRequestToken={pricingRequestToken}
                  onCosmicViewChange={setCosmicView}
                  onGoHome={() => changeLayoutMode('gallery')}
                />
              )}

              {activeTab === 'fact-checker' && (
                <div className="w-full h-full p-6 overflow-auto">
                  <FactChecker />
                </div>
              )}

              {/* Pods stays mounted (just hidden) instead of unmounting on tab
                  switch — it holds local file uploads as in-memory blob URLs,
                  which die the instant the component unmounts. Unlike a real
                  page reload (where blob URLs are gone regardless), switching
                  tabs within this single-page app doesn't need to destroy them.
                  overflow-y-auto - confirmed body.scrollHeight === body.
                  clientHeight (no scroll at all) on mobile, and PodsModule's
                  own Studio One console has no page-level scroll of its own
                  (only a small max-h-56 track-list sub-scroll) - its real
                  content can be taller than this wrapper's fixed h-full
                  allocation, and the ancestor chain up to app/page.tsx's own
                  hub-mode wrapper is overflow-hidden the whole way, so that
                  excess was completely unreachable. */}
              <div className={activeTab === 'pods' ? 'w-full h-full overflow-y-auto' : 'hidden'}>
                {/* Standalone, outer-level back button — deliberately NOT
                    routed through PodsModule's own onGoHome prop or any
                    nested callback chain. Calls changeLayoutMode('gallery')
                    directly, in normal document flow above PodsModule's
                    own header (not fixed/absolute), so it can't collide
                    with LeftNav's fixed mobile hamburger trigger
                    (top-3 left-3) regardless of viewport size. This is in
                    addition to, not a replacement for, PodsModule's own
                    Home button — both call the same real function. */}
                {activeTab === 'pods' && (
                  <div className="p-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => changeLayoutMode('gallery')}
                      className="flex items-center gap-1.5 h-8 px-3 text-[11px] font-mono uppercase tracking-wide rounded border transition bg-slate-900/60 border-neutral-700 text-white/70 hover:border-neutral-500 hover:text-white hover:bg-white/10"
                    >
                      &laquo; Main Console
                    </button>
                  </div>
                )}
                {/* changeLayoutMode('gallery'), not setActiveTab('aione') —
                    "Home" from Studio One means the actual 9-card
                    dashboard grid (Radio Central/Studio One/Star
                    Tracker/Products), not AiOneHome's own hero/clock
                    view within Hub mode. setActiveTab alone left the
                    user stuck in Hub mode looking at that hero view
                    instead, which is what was being reported as "the
                    blank landing view with the PRICING header." */}
                <PodsModule
                  isActive={activeTab === 'pods'}
                  onGoHome={() => changeLayoutMode('gallery')}
                  pendingTrack={pendingStudioOneTrack}
                  onPendingTrackConsumed={() => setPendingStudioOneTrack(null)}
                />
              </div>
            </div>
          )}

          {layoutMode === 'gallery' && (
            // min-h-0 overrides flexbox's default min-height:auto on a
            // flex-1 child — without it, this wrapper (and the h-screen
            // chain above it) refuses to actually shrink to the space
            // it's allocated, so GalleryGrid's own content pushes past
            // the visible viewport instead of scrolling inside its own
            // overflow-y-auto. That's what was shoving the reserved
            // spacer + SiteFooter down behind the fixed-position
            // GlobalPlayerBar, making the footer's social icons
            // unreachable on real (non-tiny) viewport heights.
            <div className="relative flex-1 min-h-0 overflow-hidden">
              <GalleryGrid
                onOpenPods={() => {
                  setActiveTab('pods');
                  changeLayoutMode('hub');
                }}
                onOpenLetsChat={() => setIsLetsChatOpen(true)}
                weatherActive={weather.weatherActive}
              />
            </div>
          )}

          {/* A slim Signal ticker between the hub cards and the footer row. */}
          {layoutMode === 'gallery' && !hideBottomChrome && <SignalTicker />}

          {/* Continuous Stack (Layout 1) — Home/Radio/Pods/Products/Kali
              mounted together as sibling sections in one scrollable
              container, rather than one active tab swapping inside it.
              Each is min-h-full (at least the height a single Hub-mode view
              would get, more if its real content needs it) so scrolling
              from one to the next lands cleanly at its top, with a visible
              border-t divider and each section's own internal padding
              (Radio/Pods' existing headers, Products' py-16, Kali's p-4)
              keeping content from crowding across the seam. Sidebar nav
              (via navigateTab/goToGroundZero/openHomeView above) scrolls
              here by id instead of switching activeTab.
              Vault deliberately isn't a stacked section — it's
              access-gated and never a public nav destination (see
              LeftNav's NAV_ITEMS comment) — and Weather stays persistent
              footer chrome exactly as in every other layout mode, not a
              section of its own. Products is real product data (not the
              literal /products route component — see ProductsSection.tsx
              for why) and Kali is now a genuine standalone section
              (KaliSection.tsx, extracted out of CosmicCanvas so Hub/Gallery
              mode's nested Kali sub-view can share the same component). */}
          {layoutMode === 'stack' && (
            <div ref={stackScrollRef} onScroll={handleStackScroll} className="relative flex-1 overflow-y-auto">
              <div id="stack-section-aione" ref={aioneSectionRef} className="w-full min-h-full">
                <Reveal className="w-full h-full">
                  <AiOneHome
                    onNavigateToVaultDrawer={navigateToVaultDrawer}
                    homeViewRequest={homeViewRequest}
                    groundZeroToken={groundZeroToken}
                    pricingRequestToken={pricingRequestToken}
                    />
                </Reveal>
              </div>
              <div id="stack-section-radio" ref={radioSectionRef} className="w-full min-h-full border-t border-slate-800/80">
                <Reveal className="w-full h-full">
                  <RadioCentralConsoleView />
                </Reveal>
              </div>
              <div id="stack-section-pods" className="w-full min-h-full border-t border-slate-800/80">
                <Reveal className="w-full h-full">
                  <PodsModule
                    isActive
                    pendingTrack={pendingStudioOneTrack}
                    onPendingTrackConsumed={() => setPendingStudioOneTrack(null)}
                  />
                </Reveal>
              </div>
              <div id="stack-section-products" className="w-full min-h-full border-t border-slate-800/80">
                <Reveal>
                  <ProductsSection />
                </Reveal>
              </div>
              <div id="stack-section-kali" className="w-full min-h-full border-t border-slate-800/80">
                <Reveal className="w-full h-full">
                  <KaliOracleView />
                </Reveal>
              </div>
              <div id="stack-section-tenforward" ref={tenForwardSectionRef} className="w-full min-h-full border-t border-slate-800/80">
                <Reveal>
                  <TenForwardSection onSendToStudioOne={handleSendToStudioOne} />
                </Reveal>
              </div>

            </div>
          )}

          {/* Floating Back to Top — appears once the Stack layout's own
              scroll container (not the window) has been scrolled past the
              hero; fixed to the viewport corner, offset above
              GlobalPlayerBar + SiteFooter's combined height so it doesn't
              sit on top of them. */}
          {layoutMode === 'stack' && showBackToTop && (
            <button
              onClick={() => scrollToStackSection('aione')}
              aria-label="Back to top"
              className="fixed z-30 flex items-center justify-center w-10 h-10 transition-all border rounded-full shadow-lg cursor-pointer bottom-28 right-6 bg-neutral-900/90 border-neutral-700 text-neutral-300 hover:text-white hover:border-neutral-500 backdrop-blur-sm"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          )}

          {/* Earth Time / Kali Yuga / social links — same hideBottomChrome
              as the audio player and Pricing button, for the same reason:
              Kali and Studio One are focused, full-screen workspaces where
              this is clutter eating into real vertical space on mobile. */}
          {!hideBottomChrome && (
            <SiteFooter
              weatherSearchOpen={weather.searchOpen}
              weatherLoading={weather.loading}
              weatherError={weather.error}
              weatherForecastText={weather.forecastText}
              weatherCurrentTemp={weather.currentTemp}
              onWeatherSubmit={weather.submitLocation}
            />
          )}
          {/* GlobalPlayerBar itself now mounts globally in app/layout.tsx
              as a fixed-to-viewport overlay, shown only while showBottomChrome
              is true (Media Flow open, or Stack mode scrolled to its Radio
              Central/Media Flow section — see the effect above). This spacer
              reserves the same h-14 of room at the very bottom of the flex
              column so SiteFooter isn't covered by it whenever it's actually
              rendering — it has to come AFTER SiteFooter (not before) to
              actually push the footer up above where the fixed bar sits;
              placed before it instead just pushed SiteFooter down into that
              exact region, which is what was covering the footer's own
              social icons. */}
          {showBottomChrome && <div className="h-14 shrink-0" />}
        </div>
        </main>
      </div>

      <VaultSearchModal
        isOpen={isVaultSearchOpen}
        onClose={() => setIsVaultSearchOpen(false)}
        onNavigateToVaultDrawer={navigateToVaultDrawer}
      />

      {/* ISS Stream Modal + Star Tracker — both moved here from TopHeader,
          now triggered from LeftNav instead. Star Tracker is a dedicated
          full-screen view (fixed z-50), not a stacked modal.
          StarTrackerProBackground (the invisible WebGL starfield this used
          to be layered over) was removed on request earlier: its
          OrbitControls (rotateEnabled, full-screen, no pointer-events-none
          on its wrapper) was capturing touch-drag gestures on iPad/iPhone
          before they ever reached the actual HUD -- that's what "fighting
          the screen" was.

          Background paused on request (2026-12-06): this view was using a
          static CSS background-image (the night-sky photo at
          public/star-tracker/night-sky-background.png) plus two CSS-only
          motion layers, .star-tracker-drift-layer (a tiled star field
          panned via background-position) and .star-tracker-sparkle-layer
          (individually-timed twinkling dots, positions in
          STAR_TRACKER_SPARKLES above). The owner wants that background
          reserved for another place in the app, so all three stay
          unplugged below -- not deleted: the photo file, the two CSS
          classes in globals.css, and the sparkle position data above are
          all still in place, ready to reattach here or wire up elsewhere
          later.

          In its place, a new plain-black-friendly ambient background
          (also 2026-12-06, revised same day for a livelier "deep sky"
          feel -- see the long comment above .star-tracker-void-nebula-layer
          in globals.css): four large, slow-drifting color washes behind
          everything, a denser static star scatter, ~20 slow independent
          twinkles, and ~24 stars drifting slowly outward from center to
          suggest gentle forward motion -- still calm and low-contrast by
          design, not a flashy loop, so it stays in the background during
          ordinary use. StarTrackerView itself stays
          transparent/pointer-events-none by design (see that component),
          so it sits cleanly on top with nothing to change there.
          onAskKali omitted, same as the standalone /star-tracker route —
          no real "hand off to Kali chat" integration point exists at
          this call site yet. */}
      <ISSFeedModal isOpen={isIssOpen} onClose={() => setIsIssOpen(false)} />
      {isStarTrackerOpen && (
        <div className="fixed inset-0 z-50 w-full h-screen overflow-hidden bg-black">
          <div className="star-tracker-void-nebula-layer">
            {STAR_TRACKER_VOID_NEBULA.map((b, i) => (
              <div
                key={i}
                className="star-tracker-void-nebula-blob"
                style={
                  {
                    top: b.top,
                    left: b.left,
                    width: b.size,
                    height: b.size,
                    background: `radial-gradient(circle, ${b.color}, transparent 70%)`,
                    filter: 'blur(60px)',
                    '--dur': `${b.dur}s`,
                    '--delay': `${b.delay}s`,
                    '--peak': b.peak,
                    '--dx': b.dx,
                    '--dy': b.dy,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
          <div className="star-tracker-void-cloud-layer">
            {STAR_TRACKER_VOID_CLOUDS.map((c, i) => (
              <div
                key={i}
                className="star-tracker-void-cloud"
                style={
                  {
                    top: c.top,
                    left: c.left,
                    width: c.size,
                    height: c.size,
                    '--dur': `${c.dur}s`,
                    '--delay': `${c.delay}s`,
                    '--peak': c.peak,
                    '--dx': c.dx,
                    '--dy': c.dy,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
          <div className="star-tracker-void-static" />
          <div className="star-tracker-void-twinkle-layer">
            {STAR_TRACKER_VOID_TWINKLES.map((s, i) => (
              <span
                key={i}
                className="star-tracker-void-twinkle"
                style={
                  {
                    top: s.top,
                    left: s.left,
                    '--size': `${s.size}px`,
                    '--dur': `${s.dur}s`,
                    '--delay': `${s.delay}s`,
                    '--peak': s.peak,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
          <div className="star-tracker-void-warp-layer">
            {STAR_TRACKER_VOID_WARPS.map((s, i) => (
              <span
                key={i}
                className="star-tracker-void-warp"
                style={
                  {
                    '--size': `${s.size}px`,
                    '--dur': `${s.dur}s`,
                    '--delay': `${s.delay}s`,
                    '--peak': s.peak,
                    '--dx': `${s.dx}vmax`,
                    '--dy': `${s.dy}vmax`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
          <div className="star-tracker-void-flare-layer">
            {STAR_TRACKER_VOID_FLARES.map((f, i) => (
              <span
                key={i}
                className="star-tracker-void-flare"
                style={
                  {
                    top: f.top,
                    left: f.left,
                    '--size': `${f.size}px`,
                    '--dur': `${f.dur}s`,
                    '--delay': `${f.delay}s`,
                    '--peak': f.peak,
                    '--glow': `${f.glow}px`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
          <StarTrackerView onBack={() => setIsStarTrackerOpen(false)} />
        </div>
      )}
      {isLetsChatOpen && (
        <TenForwardSection onBack={() => setIsLetsChatOpen(false)} onSendToStudioOne={handleSendToStudioOne} />
      )}
    </CartProvider>
  );
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeInner />
    </Suspense>
  );
}