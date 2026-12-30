import gsap from 'gsap'

/**
 * One master timeline (~30 s) drives the flower, the camera AND the side-by-side
 * reveal of the Living ASCII Portrait panel so they stay perfectly in step.
 *
 *  0–5   a tiny closed bud of sentences appears on a short stem
 *  5–10  the bud grows, the stem rises, sentences keep arriving, sepals and leaves form
 *  10–16 outer petals unfold one by one
 *  16–23 inner petals assemble and bloom; the spiral centre forms
 *  23–27 full bloom settles
 *  27–30 flower glides cleanly left while the ASCII portrait slides in from the right,
 *        then free orbit + zoom stay live beside the living ASCII portrait
 */
export const DURATION = 30
export const PORTRAIT_ENTER_AT = 27

/**
 * Deterministic ease-matching helper for deriving side-by-side split progress
 * from any timeline timestamp `t` (matches GSAP `sine.inOut` over 27–30s).
 */
export function getSplitProgress(t) {
  if (!Number.isFinite(t) || t <= PORTRAIT_ENTER_AT) return 0
  if (t >= DURATION) return 1
  const p = (t - PORTRAIT_ENTER_AT) / (DURATION - PORTRAIT_ENTER_AT)
  return -(Math.cos(Math.PI * p) - 1) / 2
}

export function createGrowthTimeline(
  u,
  cam,
  layout,
  { onComplete, onPortraitEnter, onLayoutUpdate } = {}
) {
  const set = {
    uGrow: 0.06,
    uAssemble: 0,
    uBudScale: 0.16,
    uBloom: 0,
    uLeaf: 0,
    uLeafOpen: 0,
    uSway: 0,
    uDust: 0,
  }
  for (const [k, v] of Object.entries(set)) u[k].value = v
  Object.assign(cam, { radius: 4.2, az: 32, el: 13, follow: 1, ty: 1.2 })
  layout.split = 0
  onLayoutUpdate?.(0)

  let portraitEntered = false
  const ensurePortraitEntered = () => {
    if (!portraitEntered) {
      portraitEntered = true
      onPortraitEnter?.()
    }
  }

  const tl = gsap.timeline({
    defaults: { lazy: false },
    onComplete: () => {
      ensurePortraitEntered()
      layout.split = 1
      onLayoutUpdate?.(1)
      onComplete?.()
    },
  })
  tl.to(u.uDust, { value: 1, duration: 4, ease: 'sine.out' }, 0)
    .to(u.uAssemble, { value: 1, duration: 22, ease: 'none' }, 0.4)
    .to(u.uBudScale, { value: 1, duration: 10, ease: 'power1.inOut' }, 0.4)
    .to(u.uGrow, { value: 1, duration: 13.5, ease: 'sine.inOut' }, 1.0)
    .to(u.uLeaf, { value: 1, duration: 8.5, ease: 'sine.inOut' }, 4.5)
    .to(u.uLeafOpen, { value: 1, duration: 7.5, ease: 'sine.inOut' }, 8.5)
    .to(u.uBloom, { value: 1, duration: 13, ease: 'sine.inOut' }, 10)
    .to(u.uSway, { value: 1, duration: 4, ease: 'sine.inOut' }, 22)
    // camera: three-quarter on the bud, follow the growth, circle the bloom, then pull back
    .to(cam, { radius: 7.2, az: 68, el: 14, duration: 10, ease: 'sine.inOut' }, 0)
    .to(cam, { radius: 9.2, az: 112, el: 19, duration: 6, ease: 'sine.inOut' }, 10)
    .to(cam, { radius: 10.5, az: 162, el: 30, follow: 0.6, ty: 5.6, duration: 7, ease: 'sine.inOut' }, 16)
    .to(cam, { radius: 23, az: 206, el: 6, follow: 0, ty: 1.4, duration: 4, ease: 'sine.inOut' }, 23)
    // 27–30s: pull back slightly further while sliding flower left & portrait in from the right
    .call(ensurePortraitEntered, null, PORTRAIT_ENTER_AT)
    .to(
      cam,
      { radius: 25, az: 224, el: 6, ty: 1.1, duration: DURATION - PORTRAIT_ENTER_AT, ease: 'sine.inOut' },
      PORTRAIT_ENTER_AT
    )
    .to(
      layout,
      {
        split: 1,
        duration: DURATION - PORTRAIT_ENTER_AT,
        ease: 'sine.inOut',
        onUpdate: () => {
          if (layout.split > 0) ensurePortraitEntered()
          onLayoutUpdate?.(layout.split)
        },
      },
      PORTRAIT_ENTER_AT
    )
  return tl
}
