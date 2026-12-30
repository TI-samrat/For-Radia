import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { STEM } from '../utils/petalCoordinates'

const DEG = Math.PI / 180

/**
 * Scripted cinematography while the flower grows (values tweened by the master timeline),
 * smoothly shifting the frustum window so the flower rests cleanly on the left while
 * the Living ASCII Portrait enters from the right, then hands over to mouse/touch orbit + zoom.
 *
 * Using camera.setViewOffset keeps the flower at world origin [0, 0, 0] so wordShaders.js,
 * contact shadows, MeshReflectorMaterial reflections, and OrbitControls' pivot stay perfectly aligned.
 */
export default function CameraController({ cam, layout, uniforms, free }) {
  const { camera, size } = useThree()
  const controls = useRef()
  const target = useRef(new THREE.Vector3(0, 1, 0))
  const fixed = useMemo(() => new THREE.Vector3(), [])
  const curve = useMemo(() => new THREE.CubicBezierCurve3(STEM.P0, STEM.P1, STEM.P2, STEM.P3), [])
  const tmp = useMemo(() => new THREE.Vector3(), [])
  const lastViewKey = useRef('')
  const hasPositioned = useRef(false)

  const view = useMemo(
    () => new URLSearchParams(window.location.search).get('view')?.split(',').map(Number),
    []
  )

  const applyScriptedCamera = (aspect) => {
    if (view) Object.assign(cam, { radius: view[0], az: view[1], el: view[2], ty: view[3], follow: 0 })
    if (cam.radius === undefined) return
    curve.getPoint(uniforms.uGrow.value, tmp)
    tmp.y += 0.3 + 0.5 * uniforms.uBudScale.value
    fixed.set(0, cam.ty, 0)
    target.current.copy(fixed).lerp(tmp, cam.follow)

    const r = cam.radius / Math.min(1, aspect * 0.95)
    const az = cam.az * DEG
    const el = cam.el * DEG
    camera.position.set(
      target.current.x + r * Math.cos(el) * Math.sin(az),
      Math.max(0.25, target.current.y + r * Math.sin(el)),
      target.current.z + r * Math.cos(el) * Math.cos(az)
    )
    camera.lookAt(target.current)
    hasPositioned.current = true
  }

  useFrame(() => {
    // Keep camera frustum offset synchronized with layout.split (even after free orbit begins & on resize)
    const split = layout.split || 0
    const aspect = size.width / Math.max(1, size.height)
    const isStacked = aspect < 1.05
    const ox = isStacked ? 0 : Math.round(split * size.width * 0.25)
    const oy = isStacked ? Math.round(split * size.height * 0.22) : 0
    const key = `${size.width}x${size.height}:${ox},${oy}`
    if (key !== lastViewKey.current) {
      lastViewKey.current = key
      if (ox !== 0 || oy !== 0) {
        camera.setViewOffset(size.width, size.height, ox, oy, size.width, size.height)
      } else {
        camera.clearViewOffset()
        camera.updateProjectionMatrix()
      }
    }

    if (free) {
      if (!hasPositioned.current) {
        applyScriptedCamera(aspect)
        if (controls.current) {
          controls.current.target.copy(target.current)
          controls.current.update()
        }
      }
      return
    }
    applyScriptedCamera(aspect)
  })

  // Ensure viewOffset is cleanly cleared on unmount / replay (R)
  useEffect(() => {
    return () => {
      camera.clearViewOffset()
      camera.updateProjectionMatrix()
    }
  }, [camera])

  useEffect(() => {
    if (free && controls.current) {
      if (!hasPositioned.current) {
        applyScriptedCamera(size.width / Math.max(1, size.height))
      }
      controls.current.target.copy(target.current)
      controls.current.update()
    }
  }, [free])

  return (
    <OrbitControls
      ref={controls}
      enabled={free}
      enableDamping
      dampingFactor={0.06}
      autoRotate={free}
      autoRotateSpeed={0.35}
      minDistance={2.5}
      maxDistance={32}
      maxPolarAngle={Math.PI / 2 - 0.04}
      enablePan={false}
    />
  )
}
