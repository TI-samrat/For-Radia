import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import gsap from 'gsap'
import languages from './utils/languageData.json'
import { loadFonts } from './utils/fonts'
import { buildAtlas } from './utils/textAtlas'
import { buildFlower } from './utils/petalCoordinates'
import Experience from './components/Experience'
import AsciiPortraitPanel from './components/AsciiPortraitPanel'
import { getSplitProgress, PORTRAIT_ENTER_AT } from './animations/growthTimeline'

function getInitialSeekParams() {
  const q = new URLSearchParams(window.location.search)
  const seekRaw = q.get('seek')
  const hasSeek = seekRaw !== null && seekRaw !== '' && Number.isFinite(Number(seekRaw))
  const seek = hasSeek ? Math.max(0, Number(seekRaw)) : 0
  const isPaused = q.has('pause')
  if (hasSeek && seek >= PORTRAIT_ENTER_AT) {
    return {
      active: true,
      paused: isPaused,
      initialElapsed: seek - PORTRAIT_ENTER_AT,
      initialSplit: getSplitProgress(seek),
    }
  }
  return { active: false, paused: false, initialElapsed: null, initialSplit: 0 }
}

// No titles, captions, counts or controls on screen: the sentences and ASCII portrait are the only art.
// (Press R to replay both the flower growth and the ASCII portrait reveal.)
export default function App() {
  const [data, setData] = useState(null)
  const [playId, setPlayId] = useState(0)
  const initialSeek = useRef(null)
  if (initialSeek.current === null) {
    initialSeek.current = getInitialSeekParams()
  }
  const [portrait, setPortrait] = useState({
    active: initialSeek.current.active,
    paused: initialSeek.current.paused,
    initialElapsed: initialSeek.current.initialElapsed,
  })
  const panelRef = useRef(null)

  // Ensure initial panel placement matches ?seek= immediately before fonts/WebGL finish loading
  useLayoutEffect(() => {
    const el = panelRef.current
    if (!el) return
    const s = initialSeek.current.initialSplit
    const isStacked = window.innerWidth / Math.max(1, window.innerHeight) < 1.05
    gsap.set(el, {
      x: 0,
      y: 0,
      xPercent: isStacked ? 0 : (1 - s) * 100,
      yPercent: isStacked ? (1 - s) * 100 : 0,
      opacity: s,
      visibility: s > 0.001 ? 'visible' : 'hidden',
    })
  }, [])

  const handlePortraitState = useCallback((next) => {
    setPortrait((prev) =>
      prev.active === next.active &&
      prev.paused === next.paused &&
      prev.initialElapsed === next.initialElapsed
        ? prev
        : next
    )
  }, [])

  useEffect(() => {
    loadFonts().then((stacks) => {
      const atlas = buildAtlas(languages, stacks)
      const small = Math.min(window.innerWidth, window.innerHeight) < 700
      const t0 = performance.now()
      const flower = buildFlower(atlas.entries, { density: small ? 0.6 : 1 })
      console.info(
        `[flower] ${flower.count} sentences · ${flower.languages} languages · ${(performance.now() - t0) | 0} ms`
      )
      setData({ atlas, flower })
    })
    const onKey = (e) => {
      if (e.key === 'r' || e.key === 'R') {
        setPortrait({ active: false, paused: false, initialElapsed: null })
        setPlayId((n) => n + 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="app-stage">
      <div className="flower-layer">
        <Canvas
          dpr={[1, 2]}
          gl={{ antialias: false, powerPreference: 'high-performance' }}
          camera={{ fov: 38, near: 0.05, far: 250, position: [3, 2, 4] }}
        >
          {data && (
            <Experience
              key={playId}
              atlas={data.atlas}
              flower={data.flower}
              playId={playId}
              panelRef={panelRef}
              onPortraitState={handlePortraitState}
            />
          )}
        </Canvas>
      </div>

      <AsciiPortraitPanel
        panelRef={panelRef}
        active={portrait.active}
        paused={portrait.paused}
        initialElapsed={portrait.initialElapsed}
        playId={playId}
      />
    </div>
  )
}
