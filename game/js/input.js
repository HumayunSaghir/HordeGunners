// Input: drag (mouse or touch) and A/D or arrow keys to slide the squad; P/Esc to pause.
// The game runs inside an iframe on portals, so no key, wheel or touch gesture may scroll the host
// page, zoom the page, or trigger pull-to-refresh.
'use strict'
const Input = {
  touchUI: false,     // touch-first layout and hints (set from the platform's device type when known)
  dragPx: 0,          // horizontal drag in CSS pixels since the last consume()
  dragging: false,
  left: false, right: false,
  moved: 0,           // total movement input, for the "drag to move" hint
  enabled: true,      // false while an ad plays
  onPause: null,      // called once per P/Esc press
  _id: null, _lastX: 0,

  init(stage) {
    this.touchUI = this.guessTouch()
    const blockKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown', 'Home', 'End'])
    window.addEventListener('keydown', e => {
      if (e.target.matches?.('input[type=range]') && e.code!=='Escape')return
      if (blockKeys.has(e.code)) e.preventDefault()
      if (!this.enabled) return
      if (e.code === 'Space' && !e.repeat) Game.overdrive()
      if (e.code === 'KeyP' || e.code === 'Escape') {
        // One physical press toggles pause exactly once: key repeats are ignored and the event is not
        // passed on, so the pause menu that just opened can't see the same press and close again.
        e.preventDefault(); e.stopImmediatePropagation()
        if (!e.repeat) {
          if (e.code==='Escape' && UI.back())return
          if (this.onPause)this.onPause()
        }
        return
      }
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.left = true
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.right = true
    }, true)
    window.addEventListener('keyup', e => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.left = false
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.right = false
    }, true)
    window.addEventListener('blur', () => { this.left = this.right = false; this.dragging = false; this._id = null })

    // Pointer drag anywhere on the play area. Relative drag: the squad moves with the finger.
    stage.addEventListener('pointerdown', e => {
      if (!this.enabled) return
      if (e.pointerType === 'touch') this.touchUI = true
      this.dragging = true; this._id = e.pointerId; this._lastX = e.clientX
      try { stage.setPointerCapture(e.pointerId) } catch (err) { }
      if (typeof Sound !== 'undefined') Sound.unlock()
    })
    stage.addEventListener('pointermove', e => {
      if (!this.dragging || e.pointerId !== this._id) return
      const dx = e.clientX - this._lastX
      this._lastX = e.clientX
      if (this.enabled) { this.dragPx += dx; this.moved += Math.abs(dx) }
    })
    const end = e => { if (e.pointerId === this._id) { this.dragging = false; this._id = null } }
    stage.addEventListener('pointerup', end)
    stage.addEventListener('pointercancel', end)

    // Never scroll or zoom the host page.
    // Mouse wheel and finger scrolling work only inside windows and lists that really scroll.
    const scrolls = el => {
      for (; el && el !== document.body; el = el.parentElement) {
        if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true
      }
      return false
    }
    window.addEventListener('wheel', e => { if (e.ctrlKey || !scrolls(e.target)) e.preventDefault() }, { passive: false })
    document.addEventListener('touchmove', e => {
      if (e.touches.length > 1) { e.preventDefault(); return }
      if (!scrolls(e.target)) e.preventDefault()
    }, { passive: false })
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), { passive: false })
    document.addEventListener('contextmenu', e => e.preventDefault())
    document.addEventListener('dblclick', e => e.preventDefault(), { passive: false })
    // First input anywhere unlocks audio (browsers require a user gesture).
    const unlock = () => { if (typeof Sound !== 'undefined') Sound.unlock() }
    // Touch counts as a gesture only when the finger lifts, so listen for that too.
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, unlock, true)
  },

  guessTouch() {
    try { return matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches } catch (e) { return 'ontouchstart' in window }
  },
  setTouch(on) { this.touchUI = !!on; document.body.classList.toggle('touch', this.touchUI) },

  // Movement this frame in world units: dragging plus keys.
  consume(dt, worldPerPx) {
    let dx = this.dragPx * worldPerPx
    this.dragPx = 0
    const k = (this.right ? 1 : 0) - (this.left ? 1 : 0)
    if (k) { dx += k * 11 * dt; this.moved += 6 }
    return dx
  },
  reset() { this.dragPx = 0; this.left = this.right = false },
}
