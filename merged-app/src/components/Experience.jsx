import { useLayoutEffect, useMemo, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import gsap from 'gsap'
import TypographyFlower from './TypographyFlower'
import ReflectiveFloor from './ReflectiveFloor'
import ParticleSystem from './ParticleSystem'
import CameraController from './CameraController'
import {
  createGrowthTimeline,
  DURATION,
  getSplitProgress,
  PORTRAIT_ENTER_AT,
} from '../animations/growthTimeline'
import { STEM } from '../utils/petalCoordinates'

function Lighting() {
  // lights for the glossy floor; the sentences carry their own pink key / champagne rim in-shader
  return (
    <>
      <ambientLight intensity={1} color="#ffe6ee" />
      <pointLight position={[3, 8, 5]} intensity={40} distance={30} color="#ffb3c8" />
      <spotLight position={[-6, 10, -4]} angle={0.5} penumbra={1} intensity={60} color="#ffe2b8" />
    </>
  )
}

export default function Experience({
  atlas,
  flower,
  playId,
  panelRef,
  onPortraitState,
}) {
  const [free, setFree] = useState(false)
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uGrow: { value: 0 },
      uAssemble: { value: 0 },
      uBudScale: { value: 0.16 },
      uBloom: { value: 0 },
      uLeaf: { value: 0 },
      uLeafOpen: { value: 0 },
      uSway: { value: 0 },
      uDust: { value: 0 },
      uB0: { value: STEM.P0 },
      uB1: { value: STEM.P1 },
      uB2: { value: STEM.P2 },
      uB3: { value: STEM.P3 },
      uHeadBase: { value: flower.headBase },
    }),
    [flower]
  )
  const cam = useMemo(() => ({}), [])
  const layout = useMemo(() => ({ split: 0 }), [])

  useLayoutEffect(() => {
    setFree(false)

    const applyPanel = (s = layout.split) => {
      const el = panelRef?.current
      if (!el) return
      const clamped = Math.max(0, Math.min(1, s))
      const isStacked = window.innerWidth / Math.max(1, window.innerHeight) < 1.05
      gsap.set(el, {
        x: 0,
        y: 0,
        xPercent: isStacked ? 0 : (1 - clamped) * 100,
        yPercent: isStacked ? (1 - clamped) * 100 : 0,
        opacity: clamped,
        visibility: clamped > 0.001 ? 'visible' : 'hidden',
      })
    }

    // Dev helpers: ?seek=12 jumps into the growth, &pause freezes it there, &view=r,az,el,ty sets camera
    const q = new URLSearchParams(window.location.search)
    const seekRaw = q.get('seek')
    const hasSeek = seekRaw !== null && seekRaw !== '' && Number.isFinite(Number(seekRaw))
    const seek = hasSeek ? Math.max(0, Number(seekRaw)) : 0
    const isPaused = q.has('pause')
    const seekingThisRun = hasSeek && playId === 0

    // Derive initial portrait active state deterministically from seek time before creating timeline
    if (seekingThisRun && seek >= PORTRAIT_ENTER_AT) {
      onPortraitState?.({
        active: true,
        paused: isPaused,
        initialElapsed: seek - PORTRAIT_ENTER_AT,
      })
    } else {
      onPortraitState?.({ active: false, paused: false, initialElapsed: null })
    }

    const tl = createGrowthTimeline(uniforms, cam, layout, {
      onPortraitEnter: () => {
        onPortraitState?.({ active: true, paused: false, initialElapsed: 0 })
      },
      onLayoutUpdate: applyPanel,
      onComplete: () => setFree(true),
    })

    if (seekingThisRun) {
      const targetT = Math.min(seek, DURATION)
      tl.seek(targetT, true)
      layout.split = getSplitProgress(seek)
      applyPanel(layout.split)
      if (seek >= DURATION && !isPaused) {
        setFree(true)
      }
      if (isPaused) {
        tl.pause()
      }
    }

    const onResize = () => applyPanel(layout.split)
    window.addEventListener('resize', onResize)

    return () => {
      window.removeEventListener('resize', onResize)
      tl.kill()
    }
  }, [uniforms, cam, layout, playId, panelRef, onPortraitState])

  useFrame((_, dt) => {
    uniforms.uTime.value += Math.min(dt, 0.05)
  })

  return (
    <>
      <color attach="background" args={['#070306']} />
      <fogExp2 attach="fog" args={['#070306', 0.03]} />
      <Lighting />
      <TypographyFlower atlas={atlas} flower={flower} uniforms={uniforms} />
      <ParticleSystem uniforms={uniforms} />
      <ReflectiveFloor />
      <CameraController cam={cam} layout={layout} uniforms={uniforms} free={free} />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.86} luminanceSmoothing={0.2} intensity={0.35} radius={0.6} />
        <Vignette eskil={false} offset={0.3} darkness={0.6} />
      </EffectComposer>
    </>
  )
}
